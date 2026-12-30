import uuid
from decimal import Decimal

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.catalog.models import Product
from apps.core.models import Branch, PosTerminal


class SaleTransaction(models.Model):
    """Idempotent POS sale record supporting offline provisional receipts and KRA eTIMS OSCU signing."""

    class PaymentMethod(models.TextChoices):
        CASH = 'CASH', 'Cash (KSh)'
        MPESA_STK = 'MPESA_STK', 'M-Pesa Express STK Push'
        MPESA_OFFLINE_TILL = 'MPESA_OFFLINE_TILL', 'Offline M-Pesa Till Code'
        SPLIT_TENDER = 'SPLIT_TENDER', 'Split Tender (Cash + M-Pesa)'
        DUKA_CREDIT_TAB = 'DUKA_CREDIT_TAB', 'Approved Duka Credit Tab'

    class SyncOrigin(models.TextChoices):
        ONLINE_DIRECT = 'ONLINE_DIRECT', 'Online Direct Checkout'
        OFFLINE_OUTBOX_SYNC = 'OFFLINE_OUTBOX_SYNC', 'Offline Outbox Sync'

    class EtimsStatus(models.TextChoices):
        OFFLINE_QUEUED = 'OFFLINE_QUEUED', 'Offline Provisional (Pending OSCU)'
        ETIMS_SIGNED = 'ETIMS_SIGNED', 'KRA eTIMS OSCU Signed (Demo)'
        VOIDED = 'VOIDED', 'Voided / Cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='sales',
    )
    client_tx_id = models.CharField(max_length=64, db_index=True)
    provisional_receipt_no = models.CharField(max_length=48, db_index=True)
    branch = models.ForeignKey(
        Branch,
        on_delete=models.PROTECT,
        related_name='sales',
    )
    terminal = models.ForeignKey(
        PosTerminal,
        on_delete=models.PROTECT,
        related_name='sales',
    )
    cashier_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sales',
    )
    cashier_name = models.CharField(max_length=120, default='Counter Cashier')
    customer_name = models.CharField(max_length=140, default='Walk-In Customer')
    customer_phone = models.CharField(max_length=32, blank=True)
    customer_kra_pin = models.CharField(max_length=32, blank=True)
    payment_method = models.CharField(
        max_length=24,
        choices=PaymentMethod.choices,
        default=PaymentMethod.CASH,
    )
    mpesa_receipt_code = models.CharField(max_length=40, blank=True)
    subtotal_net_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    total_vat_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    grand_total_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    amount_tendered_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    change_due_ksh = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    sync_origin = models.CharField(
        max_length=24,
        choices=SyncOrigin.choices,
        default=SyncOrigin.ONLINE_DIRECT,
    )
    etims_status = models.CharField(
        max_length=24,
        choices=EtimsStatus.choices,
        default=EtimsStatus.OFFLINE_QUEUED,
    )
    etims_cu_serial = models.CharField(max_length=64, blank=True)
    etims_cu_invoice_no = models.CharField(max_length=64, blank=True, db_index=True)
    etims_signature_hash = models.CharField(max_length=64, blank=True)
    etims_qr_payload = models.TextField(blank=True)
    etims_signed_at = models.DateTimeField(null=True, blank=True)
    has_stock_conflict = models.BooleanField(default=False)
    client_created_at = models.DateTimeField(default=timezone.now)
    synced_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-client_created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'client_tx_id'],
                name='uq_org_client_tx_id',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.provisional_receipt_no} | KSh {self.grand_total_ksh} ({self.etims_status})'


class SaleLineItem(models.Model):
    """Immutable point-in-time line snapshot so catalog price/tax changes never rewrite historical receipts."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    sale = models.ForeignKey(
        SaleTransaction,
        on_delete=models.CASCADE,
        related_name='items',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='sale_lines',
    )
    sku_snapshot = models.CharField(max_length=40)
    product_name_snapshot = models.CharField(max_length=180)
    tax_category_snapshot = models.CharField(max_length=2, default='A')
    quantity = models.PositiveIntegerField()
    unit_price_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    line_net_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    line_vat_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    line_total_ksh = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ['sku_snapshot']

    def __str__(self) -> str:
        return f'{self.sku_snapshot} x{self.quantity} = KSh {self.line_total_ksh}'


class SyncBatchLog(models.Model):
    """Telemetry log for each offline outbox batch flush from Web or Flutter POS."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='sync_batches',
    )
    batch_reference = models.CharField(max_length=64, db_index=True)
    branch = models.ForeignKey(
        Branch,
        on_delete=models.PROTECT,
        related_name='sync_batches',
    )
    terminal = models.ForeignKey(
        PosTerminal,
        on_delete=models.PROTECT,
        related_name='sync_batches',
    )
    submitted_count = models.PositiveIntegerField(default=0)
    newly_committed_count = models.PositiveIntegerField(default=0)
    idempotent_skipped_count = models.PositiveIntegerField(default=0)
    conflicts_flagged_count = models.PositiveIntegerField(default=0)
    payload_bytes = models.PositiveIntegerField(default=0)
    processing_ms = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'batch_reference'],
                name='uq_org_batch_ref',
            ),
        ]

    def __str__(self) -> str:
        return (
            f'{self.batch_reference}: {self.newly_committed_count} committed, '
            f'{self.idempotent_skipped_count} skipped, {self.conflicts_flagged_count} conflicts'
        )


class StockConflictIncident(models.Model):
    """Raised when competing offline devices oversell the same SKU simultaneously."""

    class ConflictStatus(models.TextChoices):
        OPEN_CONFLICT = 'OPEN_CONFLICT', 'Open Stock Conflict'
        RESOLVED_YARD_ADJUST = 'RESOLVED_YARD_ADJUST', 'Resolved — Yard Recount Adjustment'
        RESOLVED_BACKORDER = 'RESOLVED_BACKORDER', 'Resolved — Supplier Backorder Allocated'
        RESOLVED_CREDIT_NOTE = 'RESOLVED_CREDIT_NOTE', 'Resolved — Customer Credit Note Issued'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='conflict_incidents',
    )
    incident_code = models.CharField(max_length=48, db_index=True)
    branch = models.ForeignKey(
        Branch,
        on_delete=models.PROTECT,
        related_name='conflict_incidents',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='conflict_incidents',
    )
    triggering_sale = models.ForeignKey(
        SaleTransaction,
        on_delete=models.CASCADE,
        related_name='conflict_incidents',
    )
    competing_terminal_code = models.CharField(max_length=32)
    expected_stock_on_client = models.IntegerField()
    actual_server_stock_before = models.IntegerField()
    resulting_negative_stock = models.IntegerField()
    oversold_units = models.PositiveIntegerField()
    status = models.CharField(
        max_length=32,
        choices=ConflictStatus.choices,
        default=ConflictStatus.OPEN_CONFLICT,
    )
    resolution_notes = models.TextField(blank=True)
    resolved_by = models.CharField(max_length=120, blank=True)
    resolved_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='resolved_conflicts',
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'incident_code'],
                name='uq_org_incident_code',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.incident_code} ({self.product.sku}: -{self.oversold_units} [{self.status}])'
