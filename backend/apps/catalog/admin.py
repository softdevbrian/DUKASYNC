from django.contrib import admin

from .models import BranchInventory, Category, Product, StockMovement


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('code', 'name', 'organization', 'accent_hex', 'display_order')
    list_filter = ('organization',)


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('sku', 'name', 'organization', 'category', 'tax_category', 'retail_price_ksh', 'reorder_threshold', 'is_active')
    list_filter = ('organization', 'category', 'tax_category', 'is_active')
    search_fields = ('sku', 'barcode', 'name')


@admin.register(BranchInventory)
class BranchInventoryAdmin(admin.ModelAdmin):
    list_display = ('organization', 'branch', 'product', 'quantity_on_hand', 'reserved_quantity', 'version', 'updated_at')
    list_filter = ('organization', 'branch')


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ('created_at', 'organization', 'branch', 'product', 'movement_type', 'quantity_delta', 'balance_after', 'reference_code')
    list_filter = ('organization', 'branch', 'movement_type')
    search_fields = ('reference_code', 'client_tx_id', 'product__sku')
