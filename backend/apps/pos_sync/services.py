import json
import time
import uuid
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from apps.catalog.models import BranchInventory, Product, StockMovement
from apps.core.models import Branch, PosTerminal

from .etims_oscu import sign_sale_with_etims_oscu
from .mpesa_daraja import verify_offline_till_code
from .models import (
    SaleLineItem,
    SaleTransaction,
    StockConflictIncident,
    SyncBatchLog,
)


def compute_vat_split(gross_total: Decimal, tax_rate_percent: Decimal) -> tuple[Decimal, Decimal]:
    """Extract tax-exclusive net amount and VAT amount from VAT-inclusive Kenyan retail prices."""
    if tax_rate_percent <= Decimal('0.00'):
        return gross_total.quantize(Decimal('0.01')), Decimal('0.00')
    divisor = Decimal('1.00') + (tax_rate_percent / Decimal('100.00'))
    net = (gross_total / divisor).quantize(Decimal('0.01'))
    vat = (gross_total - net).quantize(Decimal('0.01'))
    return net, vat


def _next_incident_code(organization, branch_code: str) -> str:
    prefix = branch_code.split('-')[0]
    count = StockConflictIncident.objects.filter(organization=organization).count() + 1
    return f'CNF-{prefix}-{count:04d}'


def process_outbox_batch(
    organization,
    branch_code: str,
    terminal_code: str,
    transactions_payload: list[dict],
    actor_user=None,
) -> dict:
    """
    Atomically ingest a batch of offline-queued or direct POS transactions strictly scoped to `organization`.

    Key distributed-systems guarantees:
    1. Idempotency via `(organization, client_tx_id)`: Retrying the same payload returns the existing
       signed SaleTransaction without double-deducting stock or double-recording revenue.
    2. Deadlock-free Row-Level Locking: Product SKUs in each transaction are sorted before
       acquiring `select_for_update()` on `BranchInventory`.
    3. Zero Revenue Loss on Multi-Device Offline Oversell: If competing offline devices sold
       the same physical units, both financial sales commit and a `StockConflictIncident` is logged.
    """
    started = time.perf_counter()
    branch = Branch.objects.get(organization=organization, code=branch_code)
    terminal = PosTerminal.objects.get(
        organization=organization,
        terminal_code=terminal_code,
        branch=branch,
    )

    newly_committed = 0
    idempotent_skipped = 0
    conflicts_flagged = 0
    committed_sales: list[SaleTransaction] = []
    new_incidents: list[StockConflictIncident] = []

    with transaction.atomic():
        for tx_data in transactions_payload:
            client_tx_id = tx_data['client_tx_id']

            existing_sale = (
                SaleTransaction.objects.select_related('branch', 'terminal')
                .prefetch_related('items')
                .filter(organization=organization, client_tx_id=client_tx_id)
                .first()
            )
            if existing_sale is not None:
                idempotent_skipped += 1
                committed_sales.append(existing_sale)
                continue

            line_inputs = tx_data.get('items', [])
            if not line_inputs:
                raise ValueError(f'Transaction {client_tx_id} has no line items.')

            sorted_lines = sorted(line_inputs, key=lambda item: item['sku'])
            skus = [item['sku'] for item in sorted_lines]
            products_by_sku = {
                p.sku: p
                for p in Product.objects.filter(organization=organization, sku__in=skus)
            }
            missing_skus = [sku for sku in skus if sku not in products_by_sku]
            if missing_skus:
                raise Product.DoesNotExist(
                    f'Unknown SKUs in outbox payload: {", ".join(missing_skus)}'
                )

            inventories_by_sku: dict[str, BranchInventory] = {}
            for sku in skus:
                product = products_by_sku[sku]
                inv, _ = BranchInventory.objects.select_for_update().get_or_create(
                    branch=branch,
                    product=product,
                    defaults={
                        'organization': organization,
                        'quantity_on_hand': 0,
                        'reserved_quantity': 0,
                        'version': 1,
                    },
                )
                inventories_by_sku[sku] = inv

            subtotal_net = Decimal('0.00')
            total_vat = Decimal('0.00')
            grand_total = Decimal('0.00')
            prepared_lines = []

            for line in sorted_lines:
                product = products_by_sku[line['sku']]
                qty = int(line['quantity'])
                if qty <= 0:
                    raise ValueError(f'Invalid quantity {qty} for SKU {product.sku}')

                unit_price = Decimal(
                    str(line.get('unit_price_ksh') or product.retail_price_ksh)
                ).quantize(Decimal('0.01'))
                line_total = (unit_price * qty).quantize(Decimal('0.01'))
                line_net, line_vat = compute_vat_split(line_total, product.tax_rate_percent)

                subtotal_net += line_net
                total_vat += line_vat
                grand_total += line_total
                prepared_lines.append(
                    (product, qty, unit_price, line_net, line_vat, line_total, line)
                )

            mpesa_code = (tx_data.get('mpesa_receipt_code') or '').strip().upper()
            if (
                tx_data.get('payment_method') == SaleTransaction.PaymentMethod.MPESA_OFFLINE_TILL
                and mpesa_code
            ):
                mpesa_code = verify_offline_till_code(mpesa_code, grand_total)[
                    'mpesa_receipt_code'
                ]

            client_created_raw = tx_data.get('client_created_at')
            client_created_at = (
                parse_datetime(client_created_raw)
                if isinstance(client_created_raw, str)
                else client_created_raw
            ) or timezone.now()

            amount_tendered = Decimal(
                str(tx_data.get('amount_tendered_ksh') or grand_total)
            ).quantize(Decimal('0.01'))
            change_due = max(
                Decimal('0.00'),
                (amount_tendered - grand_total).quantize(Decimal('0.01')),
            )
            provisional_no = (
                tx_data.get('provisional_receipt_no')
                or f'PROV-{branch.code.split("-")[0]}-{uuid.uuid4().hex[:5].upper()}'
            )
            resolved_cashier_name = (
                tx_data.get('cashier_name')
                or (actor_user.full_name if actor_user else '')
                or terminal.operator_name
            )

            sale = SaleTransaction.objects.create(
                organization=organization,
                client_tx_id=client_tx_id,
                provisional_receipt_no=provisional_no,
                branch=branch,
                terminal=terminal,
                cashier_user=actor_user,
                cashier_name=resolved_cashier_name,
                customer_name=tx_data.get('customer_name') or 'Walk-In Customer',
                customer_phone=tx_data.get('customer_phone') or '',
                customer_kra_pin=tx_data.get('customer_kra_pin') or '',
                payment_method=tx_data.get('payment_method') or SaleTransaction.PaymentMethod.CASH,
                mpesa_receipt_code=mpesa_code,
                subtotal_net_ksh=subtotal_net,
                total_vat_ksh=total_vat,
                grand_total_ksh=grand_total,
                amount_tendered_ksh=amount_tendered,
                change_due_ksh=change_due,
                sync_origin=tx_data.get('sync_origin') or SaleTransaction.SyncOrigin.OFFLINE_OUTBOX_SYNC,
                etims_status=SaleTransaction.EtimsStatus.OFFLINE_QUEUED,
                has_stock_conflict=False,
                client_created_at=client_created_at,
            )

            sale_has_conflict = False
            for product, qty, unit_price, line_net, line_vat, line_total, raw_line in prepared_lines:
                SaleLineItem.objects.create(
                    sale=sale,
                    product=product,
                    sku_snapshot=product.sku,
                    product_name_snapshot=product.name,
                    tax_category_snapshot=product.tax_category,
                    quantity=qty,
                    unit_price_ksh=unit_price,
                    line_net_ksh=line_net,
                    line_vat_ksh=line_vat,
                    line_total_ksh=line_total,
                )

                inv = inventories_by_sku[product.sku]
                balance_before = inv.quantity_on_hand
                balance_after = balance_before - qty
                inv.quantity_on_hand = balance_after
                inv.version += 1
                inv.save(update_fields=['quantity_on_hand', 'version', 'updated_at'])

                StockMovement.objects.create(
                    organization=organization,
                    branch=branch,
                    product=product,
                    terminal=terminal,
                    movement_type=StockMovement.MovementType.SALE_OUT,
                    quantity_delta=-qty,
                    balance_before=balance_before,
                    balance_after=balance_after,
                    reference_code=sale.provisional_receipt_no,
                    client_tx_id=sale.client_tx_id,
                    notes=f'Synced via {sale.sync_origin} from {terminal.terminal_code}',
                    recorded_by=sale.cashier_name,
                    recorded_by_user=actor_user,
                )

                if balance_after < 0:
                    sale_has_conflict = True
                    conflicts_flagged += 1
                    oversold_units = qty if balance_before <= 0 else abs(balance_after)
                    expected_on_client = int(raw_line.get('expected_local_stock_before', qty))
                    competing_code = (
                        PosTerminal.objects.filter(organization=organization, branch=branch)
                        .exclude(id=terminal.id)
                        .values_list('terminal_code', flat=True)
                        .first()
                        or 'OTHER-DEVICE'
                    )
                    incident = StockConflictIncident.objects.create(
                        organization=organization,
                        incident_code=_next_incident_code(organization, branch.code),
                        branch=branch,
                        product=product,
                        triggering_sale=sale,
                        competing_terminal_code=competing_code,
                        expected_stock_on_client=expected_on_client,
                        actual_server_stock_before=balance_before,
                        resulting_negative_stock=balance_after,
                        oversold_units=oversold_units,
                        status=StockConflictIncident.ConflictStatus.OPEN_CONFLICT,
                        resolution_notes=(
                            f'{terminal.terminal_code} committed {qty}x {product.sku} offline expecting '
                            f'{expected_on_client} available, while server had {balance_before} remaining.'
                        ),
                    )
                    new_incidents.append(incident)

            if sale_has_conflict:
                sale.has_stock_conflict = True
                sale.save(update_fields=['has_stock_conflict'])

            sign_sale_with_etims_oscu(sale)
            sale.refresh_from_db()
            newly_committed += 1
            committed_sales.append(sale)

        terminal.is_online = True
        terminal.pending_outbox_count = 0
        terminal.last_heartbeat_at = timezone.now()
        terminal.save(update_fields=['is_online', 'pending_outbox_count', 'last_heartbeat_at'])

        elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))
        payload_bytes = len(json.dumps(transactions_payload, default=str).encode('utf-8'))
        batch_log = SyncBatchLog.objects.create(
            organization=organization,
            batch_reference=f'BATCH-{timezone.now().strftime("%H%M%S")}-{uuid.uuid4().hex[:6].upper()}',
            branch=branch,
            terminal=terminal,
            submitted_count=len(transactions_payload),
            newly_committed_count=newly_committed,
            idempotent_skipped_count=idempotent_skipped,
            conflicts_flagged_count=conflicts_flagged,
            payload_bytes=payload_bytes,
            processing_ms=elapsed_ms,
        )

    return {
        'batch_log': batch_log,
        'sales': committed_sales,
        'conflicts': new_incidents,
    }


def resolve_stock_conflict(
    organization,
    incident_id,
    resolution_action: str,
    notes: str = '',
    resolved_by: str = 'Store Manager',
    actor_user=None,
) -> StockConflictIncident:
    """Resolve an open offline stock conflict strictly within `organization`."""
    valid_actions = {
        StockConflictIncident.ConflictStatus.RESOLVED_YARD_ADJUST,
        StockConflictIncident.ConflictStatus.RESOLVED_BACKORDER,
        StockConflictIncident.ConflictStatus.RESOLVED_CREDIT_NOTE,
    }
    if resolution_action not in valid_actions:
        raise ValueError(f'Unsupported resolution_action: {resolution_action}')

    with transaction.atomic():
        incident = StockConflictIncident.objects.select_for_update().select_related(
            'branch', 'product', 'triggering_sale'
        ).get(id=incident_id, organization=organization)

        if incident.status != StockConflictIncident.ConflictStatus.OPEN_CONFLICT:
            return incident

        resolved_name = (actor_user.full_name if actor_user else '') or resolved_by

        if resolution_action == StockConflictIncident.ConflictStatus.RESOLVED_YARD_ADJUST:
            inv = BranchInventory.objects.select_for_update().get(
                branch=incident.branch,
                product=incident.product,
            )
            balance_before = inv.quantity_on_hand
            adjustment = abs(balance_before) if balance_before < 0 else incident.oversold_units
            if adjustment > 0:
                balance_after = balance_before + adjustment
                inv.quantity_on_hand = balance_after
                inv.version += 1
                inv.save(update_fields=['quantity_on_hand', 'version', 'updated_at'])

                StockMovement.objects.create(
                    organization=organization,
                    branch=incident.branch,
                    product=incident.product,
                    terminal=incident.triggering_sale.terminal,
                    movement_type=StockMovement.MovementType.CONFLICT_RECONCILE,
                    quantity_delta=adjustment,
                    balance_before=balance_before,
                    balance_after=balance_after,
                    reference_code=incident.incident_code,
                    client_tx_id=incident.triggering_sale.client_tx_id,
                    notes=notes or f'Physical yard recount reconciliation for {incident.incident_code}',
                    recorded_by=resolved_name,
                    recorded_by_user=actor_user,
                )

        incident.status = resolution_action
        if notes:
            incident.resolution_notes = notes
        incident.resolved_by = resolved_name
        incident.resolved_by_user = actor_user
        incident.resolved_at = timezone.now()
        incident.save(
            update_fields=[
                'status',
                'resolution_notes',
                'resolved_by',
                'resolved_by_user',
                'resolved_at',
            ]
        )

    return incident
