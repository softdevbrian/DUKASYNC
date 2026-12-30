from rest_framework import serializers

from .models import BranchInventory, Category, Product, StockMovement


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ('id', 'code', 'name', 'accent_hex', 'display_order')


class ProductWithInventorySerializer(serializers.ModelSerializer):
    category_code = serializers.CharField(source='category.code', read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True)
    category_accent_hex = serializers.CharField(source='category.accent_hex', read_only=True)
    quantity_on_hand = serializers.SerializerMethodField()
    reserved_quantity = serializers.SerializerMethodField()
    inventory_version = serializers.SerializerMethodField()
    stock_status = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = (
            'id',
            'sku',
            'barcode',
            'name',
            'category_code',
            'category_name',
            'category_accent_hex',
            'unit_of_measure',
            'tax_category',
            'tax_rate_percent',
            'cost_price_ksh',
            'retail_price_ksh',
            'wholesale_price_ksh',
            'reorder_threshold',
            'quantity_on_hand',
            'reserved_quantity',
            'inventory_version',
            'stock_status',
        )

    def _get_inventory(self, obj: Product) -> BranchInventory | None:
        inventory_map = self.context.get('inventory_map', {})
        return inventory_map.get(obj.id)

    def get_quantity_on_hand(self, obj: Product) -> int:
        inv = self._get_inventory(obj)
        return inv.quantity_on_hand if inv else 0

    def get_reserved_quantity(self, obj: Product) -> int:
        inv = self._get_inventory(obj)
        return inv.reserved_quantity if inv else 0

    def get_inventory_version(self, obj: Product) -> int:
        inv = self._get_inventory(obj)
        return inv.version if inv else 1

    def get_stock_status(self, obj: Product) -> str:
        qty = self.get_quantity_on_hand(obj)
        if qty < 0:
            return 'NEGATIVE_CONFLICT'
        if qty == 0:
            return 'OUT_OF_STOCK'
        if qty <= obj.reorder_threshold:
            return 'LOW_STOCK'
        return 'HEALTHY'


class StockMovementSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source='branch.code', read_only=True)
    sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    terminal_code = serializers.CharField(source='terminal.terminal_code', read_only=True, default='')

    class Meta:
        model = StockMovement
        fields = (
            'id',
            'branch_code',
            'sku',
            'product_name',
            'terminal_code',
            'movement_type',
            'quantity_delta',
            'balance_before',
            'balance_after',
            'reference_code',
            'client_tx_id',
            'notes',
            'recorded_by',
            'created_at',
        )
