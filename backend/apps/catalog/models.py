import uuid
from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.core.models import Branch, PosTerminal


class Category(models.Model):
    """Hardware & retail product taxonomy scoped per organization."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='categories',
    )
    code = models.CharField(max_length=24, db_index=True)
    name = models.CharField(max_length=100)
    accent_hex = models.CharField(max_length=16, default='#F59E0B')
    display_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['display_order', 'name']
        verbose_name_plural = 'Categories'
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'code'],
                name='uq_org_category_code',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.code} — {self.name}'


class Product(models.Model):
    """Master SKU catalog with Kenyan KRA eTIMS 4-tier VAT categorization."""

    class TaxCategory(models.TextChoices):
        RATE_A_16 = 'A', 'Rate A — 16% Standard VAT'
        RATE_E_8 = 'E', 'Rate E — 8% Special / Fuel VAT'
        RATE_Z_0 = 'Z', 'Rate Z — 0% Zero-Rated'
        RATE_X_EXEMPT = 'X', 'Rate X — VAT Exempt'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='products',
    )
    sku = models.CharField(max_length=40, db_index=True)
    barcode = models.CharField(max_length=64, db_index=True)
    name = models.CharField(max_length=180)
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name='products',
    )
    unit_of_measure = models.CharField(max_length=32, default='PCS')
    tax_category = models.CharField(
        max_length=2,
        choices=TaxCategory.choices,
        default=TaxCategory.RATE_A_16,
    )
    tax_rate_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('16.00'),
    )
    cost_price_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    retail_price_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    wholesale_price_ksh = models.DecimalField(max_digits=12, decimal_places=2)
    reorder_threshold = models.PositiveIntegerField(default=10)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['sku']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'sku'],
                name='uq_org_product_sku',
            ),
            models.UniqueConstraint(
                fields=['organization', 'barcode'],
                name='uq_org_product_barcode',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.sku} — {self.name}'


class BranchInventory(models.Model):
    """Current mutable stock snapshot per branch/van, locked via select_for_update()."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='branch_inventories',
    )
    branch = models.ForeignKey(
        Branch,
        on_delete=models.CASCADE,
        related_name='inventory_items',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='branch_inventories',
    )
    quantity_on_hand = models.IntegerField(default=0)
    reserved_quantity = models.IntegerField(default=0)
    version = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['branch', 'product'],
                name='uq_branch_product_inventory',
            ),
        ]
        ordering = ['branch__code', 'product__sku']
        verbose_name_plural = 'Branch Inventories'

    def __str__(self) -> str:
        return f'{self.branch.code} | {self.product.sku}: {self.quantity_on_hand}'


class StockMovement(models.Model):
    """Immutable append-only stock audit ledger tracking every unit delta."""

    class MovementType(models.TextChoices):
        SALE_OUT = 'SALE_OUT', 'POS Sale Deduction'
        INBOUND_GRN = 'INBOUND_GRN', 'Inbound Supplier GRN'
        RETURN_IN = 'RETURN_IN', 'Customer Return'
        DAMAGE_ADJUST = 'DAMAGE_ADJUST', 'Damage / Breakage Adjustment'
        VAN_TRANSFER_OUT = 'VAN_TRANSFER_OUT', 'Van Load-Out Transfer'
        VAN_TRANSFER_IN = 'VAN_TRANSFER_IN', 'Van Load-In Receipt'
        CONFLICT_RECONCILE = 'CONFLICT_RECONCILE', 'Offline Conflict Reconciliation'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='stock_movements',
    )
    branch = models.ForeignKey(
        Branch,
        on_delete=models.PROTECT,
        related_name='stock_movements',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='stock_movements',
    )
    terminal = models.ForeignKey(
        PosTerminal,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='stock_movements',
    )
    movement_type = models.CharField(max_length=24, choices=MovementType.choices)
    quantity_delta = models.IntegerField()
    balance_before = models.IntegerField()
    balance_after = models.IntegerField()
    reference_code = models.CharField(max_length=64, db_index=True)
    client_tx_id = models.CharField(max_length=64, db_index=True, blank=True)
    notes = models.TextField(blank=True)
    recorded_by = models.CharField(max_length=120, default='System')
    recorded_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='recorded_stock_movements',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self) -> str:
        sign = '+' if self.quantity_delta > 0 else ''
        return f'{self.movement_type} {self.product.sku} ({sign}{self.quantity_delta}) -> {self.balance_after}'
