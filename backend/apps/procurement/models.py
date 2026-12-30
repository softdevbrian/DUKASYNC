import uuid
from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.catalog.models import Product
from apps.core.models import Branch


class Supplier(models.Model):
    """Kenyan hardware & wholesale supplier entity scoped per organization."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='suppliers',
    )
    code = models.CharField(max_length=32, db_index=True)
    name = models.CharField(max_length=160)
    kra_pin = models.CharField(max_length=32, blank=True)
    phone = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)
    lead_time_days = models.PositiveSmallIntegerField(default=3)

    class Meta:
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'code'],
                name='uq_org_supplier_code',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.code} — {self.name}'


class GoodsReceivedNote(models.Model):
    """Inbound stock receiving document writing +INBOUND_GRN entries to StockMovement."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='grns',
    )
    grn_number = models.CharField(max_length=48, db_index=True)
    branch = models.ForeignKey(
        Branch,
        on_delete=models.PROTECT,
        related_name='grns',
    )
    supplier = models.ForeignKey(
        Supplier,
        on_delete=models.PROTECT,
        related_name='grns',
    )
    supplier_invoice_no = models.CharField(max_length=64, blank=True)
    received_by = models.CharField(max_length=120, default='Store Manager')
    received_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='received_grns',
    )
    total_cost_ksh = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'grn_number'],
                name='uq_org_grn_number',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.grn_number} ({self.supplier.name})'


class GrnLineItem(models.Model):
    """Line item on a GoodsReceivedNote."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    grn = models.ForeignKey(
        GoodsReceivedNote,
        on_delete=models.CASCADE,
        related_name='items',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='grn_lines',
    )
    quantity_received = models.PositiveIntegerField()
    unit_cost_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    line_total_cost_ksh = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ['product__sku']

    def __str__(self) -> str:
        return f'{self.grn.grn_number} | {self.product.sku} +{self.quantity_received}'
