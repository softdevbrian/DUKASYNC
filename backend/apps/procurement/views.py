import uuid
from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsFinanceOrManager, IsManagerOrOwner
from apps.accounts.utils import resolve_org_branch
from apps.catalog.models import BranchInventory, Product, StockMovement

from .models import GoodsReceivedNote, GrnLineItem, Supplier
from .serializers import (
    GoodsReceivedNoteSerializer,
    GrnCreateInputSerializer,
    StockTransferCreateInputSerializer,
    SupplierSerializer,
)


class SupplierListView(APIView):
    """Lists registered hardware & wholesale suppliers for the tenant."""

    permission_classes = [IsFinanceOrManager]

    @extend_schema(
        summary='List suppliers for inbound GRN procurement',
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        suppliers = Supplier.objects.filter(organization=request.user.organization)
        return Response({'results': SupplierSerializer(suppliers, many=True).data})


class GrnListCreateView(APIView):
    """Lists or commits inbound Goods Received Notes (GRNs) strictly within the tenant."""

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsManagerOrOwner()]
        return [IsFinanceOrManager()]

    @extend_schema(
        summary='List Goods Received Notes (GRNs) for a tenant branch',
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        org = request.user.organization
        branch = resolve_org_branch(org, request.query_params.get('branch'), user=request.user)
        grns = (
            GoodsReceivedNote.objects.filter(organization=org, branch=branch)
            .select_related('branch', 'supplier')
            .prefetch_related('items__product')
        )
        return Response(
            {
                'branch_code': branch.code,
                'results': GoodsReceivedNoteSerializer(grns, many=True).data,
            }
        )

    @extend_schema(
        request=GrnCreateInputSerializer,
        summary='Commit an inbound supplier GRN and write +INBOUND_GRN StockMovements',
        responses={201: GoodsReceivedNoteSerializer},
    )
    def post(self, request):
        serializer = GrnCreateInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        org = request.user.organization
        branch = resolve_org_branch(org, data.get('branch_code'))
        supplier = get_object_or_404(Supplier, organization=org, code=data['supplier_code'])
        sorted_items = sorted(data['items'], key=lambda item: item['sku'])
        skus = [item['sku'] for item in sorted_items]
        products_by_sku = {
            p.sku: p
            for p in Product.objects.filter(organization=org, sku__in=skus)
        }
        missing = [sku for sku in skus if sku not in products_by_sku]
        if missing:
            return Response(
                {'detail': f'Unknown SKUs: {", ".join(missing)}'},
                status=status.HTTP_404_NOT_FOUND,
            )

        with transaction.atomic():
            grn_number = f'GRN-{branch.code.split("-")[0]}-{uuid.uuid4().hex[:6].upper()}'
            received_by_name = (data.get('received_by') or '').strip() or request.user.full_name
            grn_notes = (data.get('notes') or '').strip()
            movement_notes = (
                f'Inbound GRN from {supplier.name} — {grn_notes}'
                if grn_notes
                else f'Inbound GRN from {supplier.name}'
            )
            grn = GoodsReceivedNote.objects.create(
                organization=org,
                grn_number=grn_number,
                branch=branch,
                supplier=supplier,
                supplier_invoice_no=data.get('supplier_invoice_no', ''),
                received_by=received_by_name,
                received_by_user=request.user,
                total_cost_ksh=Decimal('0.00'),
                notes=grn_notes,
            )

            total_cost = Decimal('0.00')
            for item in sorted_items:
                product = products_by_sku[item['sku']]
                qty = int(item['quantity_received'])
                unit_cost = Decimal(
                    str(item.get('unit_cost_ksh') or product.cost_price_ksh)
                ).quantize(Decimal('0.01'))
                line_cost = (unit_cost * qty).quantize(Decimal('0.01'))
                total_cost += line_cost

                GrnLineItem.objects.create(
                    grn=grn,
                    product=product,
                    quantity_received=qty,
                    unit_cost_ksh=unit_cost,
                    line_total_cost_ksh=line_cost,
                )

                inv, _ = BranchInventory.objects.select_for_update().get_or_create(
                    branch=branch,
                    product=product,
                    defaults={
                        'organization': org,
                        'quantity_on_hand': 0,
                        'reserved_quantity': 0,
                        'version': 1,
                    },
                )
                before_qty = inv.quantity_on_hand
                after_qty = before_qty + qty
                inv.quantity_on_hand = after_qty
                inv.version += 1
                inv.save(update_fields=['quantity_on_hand', 'version', 'updated_at'])

                StockMovement.objects.create(
                    organization=org,
                    branch=branch,
                    product=product,
                    terminal=None,
                    movement_type=StockMovement.MovementType.INBOUND_GRN,
                    quantity_delta=qty,
                    balance_before=before_qty,
                    balance_after=after_qty,
                    reference_code=grn.grn_number,
                    client_tx_id='',
                    notes=movement_notes,
                    recorded_by=received_by_name,
                    recorded_by_user=request.user,
                )

            grn.total_cost_ksh = total_cost
            grn.save(update_fields=['total_cost_ksh'])

        grn.refresh_from_db()
        return Response(GoodsReceivedNoteSerializer(grn).data, status=status.HTTP_201_CREATED)


class StockTransferListCreateView(APIView):
    """
    Executes atomic double-entry inter-branch / Branch-to-Van stock transfers.
    Writes paired VAN_TRANSFER_OUT (-qty) and VAN_TRANSFER_IN (+qty) rows sharing one TRF-* code.
    """

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsManagerOrOwner()]
        return [IsFinanceOrManager()]

    @extend_schema(
        summary='List recent Branch-to-Van / inter-branch stock transfers',
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        org = request.user.organization
        branch_param = (request.query_params.get('branch') or '').strip()

        qs = (
            StockMovement.objects.filter(
                organization=org,
                movement_type__in=[
                    StockMovement.MovementType.VAN_TRANSFER_OUT,
                    StockMovement.MovementType.VAN_TRANSFER_IN,
                ],
                reference_code__startswith='TRF-',
            )
            .select_related('branch', 'product')
            .order_by('-created_at')
        )
        if branch_param:
            target_branch = resolve_org_branch(org, branch_param, user=request.user)
            ref_codes = list(
                qs.filter(branch=target_branch)
                .values_list('reference_code', flat=True)
                .distinct()[:50]
            )
            qs = qs.filter(reference_code__in=ref_codes)
        else:
            qs = qs[:200]

        grouped: dict[str, dict] = {}
        for mov in qs:
            entry = grouped.setdefault(
                mov.reference_code,
                {
                    'reference_code': mov.reference_code,
                    'source_branch_code': '',
                    'source_branch_name': '',
                    'destination_branch_code': '',
                    'destination_branch_name': '',
                    'recorded_by': mov.recorded_by,
                    'notes': '',
                    'created_at': mov.created_at.isoformat(),
                    'total_units': 0,
                    'items_map': {},
                },
            )
            if mov.movement_type == StockMovement.MovementType.VAN_TRANSFER_OUT:
                entry['source_branch_code'] = mov.branch.code
                entry['source_branch_name'] = mov.branch.name
                qty = abs(mov.quantity_delta)
                entry['total_units'] += qty
                if not entry['notes'] and ' — ' in mov.notes:
                    entry['notes'] = mov.notes.split(' — ', 1)[1]
                elif not entry['notes']:
                    entry['notes'] = mov.notes
                entry['items_map'][mov.product.sku] = {
                    'sku': mov.product.sku,
                    'product_name': mov.product.name,
                    'unit_of_measure': mov.product.unit_of_measure,
                    'quantity': qty,
                    'source_before': mov.balance_before,
                    'source_after': mov.balance_after,
                    'destination_before': None,
                    'destination_after': None,
                }
            else:
                entry['destination_branch_code'] = mov.branch.code
                entry['destination_branch_name'] = mov.branch.name
                line = entry['items_map'].setdefault(
                    mov.product.sku,
                    {
                        'sku': mov.product.sku,
                        'product_name': mov.product.name,
                        'unit_of_measure': mov.product.unit_of_measure,
                        'quantity': abs(mov.quantity_delta),
                        'source_before': None,
                        'source_after': None,
                        'destination_before': None,
                        'destination_after': None,
                    },
                )
                line['destination_before'] = mov.balance_before
                line['destination_after'] = mov.balance_after

        results = []
        for ref, entry in sorted(
            grouped.items(),
            key=lambda kv: kv[1]['created_at'],
            reverse=True,
        ):
            items = sorted(entry.pop('items_map').values(), key=lambda i: i['sku'])
            entry['items'] = items
            results.append(entry)

        return Response({'results': results[:25]})

    @extend_schema(
        request=StockTransferCreateInputSerializer,
        summary='Execute an atomic double-entry stock transfer between two branches',
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = StockTransferCreateInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        org = request.user.organization
        source_branch = resolve_org_branch(org, data['source_branch_code'])
        dest_branch = resolve_org_branch(org, data['destination_branch_code'])

        if source_branch.id == dest_branch.id:
            return Response(
                {'detail': 'Source and destination branches must be different.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Aggregate duplicate SKU lines cleanly and lock in deterministic order.
        qty_by_sku: dict[str, int] = {}
        for item in data['items']:
            sku = item['sku'].strip()
            qty_by_sku[sku] = qty_by_sku.get(sku, 0) + int(item['quantity'])

        sorted_skus = sorted(qty_by_sku.keys())
        products_by_sku = {
            p.sku: p
            for p in Product.objects.filter(organization=org, sku__in=sorted_skus)
        }
        missing = [sku for sku in sorted_skus if sku not in products_by_sku]
        if missing:
            return Response(
                {'detail': f'Unknown SKUs: {", ".join(missing)}'},
                status=status.HTTP_404_NOT_FOUND,
            )

        user_notes = (data.get('notes') or '').strip()
        out_notes = (
            f'Transfer to {dest_branch.code} ({dest_branch.name}) — {user_notes}'
            if user_notes
            else f'Transfer to {dest_branch.code} ({dest_branch.name})'
        )
        in_notes = (
            f'Transfer from {source_branch.code} ({source_branch.name}) — {user_notes}'
            if user_notes
            else f'Transfer from {source_branch.code} ({source_branch.name})'
        )
        recorded_by_name = request.user.full_name
        ref_code = f'TRF-{source_branch.code.split("-")[0]}-{uuid.uuid4().hex[:6].upper()}'

        with transaction.atomic():
            # Deterministic lock ordering across (branch_id, product_id) prevents deadlocks.
            inv_pairs: list[tuple] = []
            for sku in sorted_skus:
                product = products_by_sku[sku]
                inv_pairs.append((source_branch, product))
                inv_pairs.append((dest_branch, product))
            inv_pairs.sort(key=lambda pair: (str(pair[0].id), str(pair[1].id)))

            locked_inv: dict[tuple, BranchInventory] = {}
            for br, prod in inv_pairs:
                inv, _ = BranchInventory.objects.select_for_update().get_or_create(
                    branch=br,
                    product=prod,
                    defaults={
                        'organization': org,
                        'quantity_on_hand': 0,
                        'reserved_quantity': 0,
                        'version': 1,
                    },
                )
                locked_inv[(br.id, prod.id)] = inv

            # Validate sufficient stock across ALL lines before writing any changes.
            for sku in sorted_skus:
                product = products_by_sku[sku]
                qty = qty_by_sku[sku]
                src_inv = locked_inv[(source_branch.id, product.id)]
                if src_inv.quantity_on_hand < qty:
                    return Response(
                        {
                            'detail': (
                                f'Insufficient stock at {source_branch.code} for {sku}: '
                                f'{src_inv.quantity_on_hand} {product.unit_of_measure} available, '
                                f'{qty} requested.'
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            transfer_items = []
            total_units = 0
            created_at_iso = ''
            for sku in sorted_skus:
                product = products_by_sku[sku]
                qty = qty_by_sku[sku]
                total_units += qty

                src_inv = locked_inv[(source_branch.id, product.id)]
                src_before = src_inv.quantity_on_hand
                src_after = src_before - qty
                src_inv.quantity_on_hand = src_after
                src_inv.version += 1
                src_inv.save(update_fields=['quantity_on_hand', 'version', 'updated_at'])

                dst_inv = locked_inv[(dest_branch.id, product.id)]
                dst_before = dst_inv.quantity_on_hand
                dst_after = dst_before + qty
                dst_inv.quantity_on_hand = dst_after
                dst_inv.version += 1
                dst_inv.save(update_fields=['quantity_on_hand', 'version', 'updated_at'])

                out_mov = StockMovement.objects.create(
                    organization=org,
                    branch=source_branch,
                    product=product,
                    terminal=None,
                    movement_type=StockMovement.MovementType.VAN_TRANSFER_OUT,
                    quantity_delta=-qty,
                    balance_before=src_before,
                    balance_after=src_after,
                    reference_code=ref_code,
                    client_tx_id='',
                    notes=out_notes,
                    recorded_by=recorded_by_name,
                    recorded_by_user=request.user,
                )
                StockMovement.objects.create(
                    organization=org,
                    branch=dest_branch,
                    product=product,
                    terminal=None,
                    movement_type=StockMovement.MovementType.VAN_TRANSFER_IN,
                    quantity_delta=qty,
                    balance_before=dst_before,
                    balance_after=dst_after,
                    reference_code=ref_code,
                    client_tx_id='',
                    notes=in_notes,
                    recorded_by=recorded_by_name,
                    recorded_by_user=request.user,
                )
                created_at_iso = out_mov.created_at.isoformat()
                transfer_items.append(
                    {
                        'sku': sku,
                        'product_name': product.name,
                        'unit_of_measure': product.unit_of_measure,
                        'quantity': qty,
                        'source_before': src_before,
                        'source_after': src_after,
                        'destination_before': dst_before,
                        'destination_after': dst_after,
                    }
                )

        return Response(
            {
                'reference_code': ref_code,
                'source_branch_code': source_branch.code,
                'source_branch_name': source_branch.name,
                'destination_branch_code': dest_branch.code,
                'destination_branch_name': dest_branch.name,
                'recorded_by': recorded_by_name,
                'notes': user_notes,
                'created_at': created_at_iso,
                'total_units': total_units,
                'items': transfer_items,
            },
            status=status.HTTP_201_CREATED,
        )
