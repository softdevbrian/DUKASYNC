from rest_framework import serializers

from .models import GoodsReceivedNote, GrnLineItem, Supplier


class SupplierSerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = ('id', 'code', 'name', 'kra_pin', 'phone', 'email', 'lead_time_days')


class GrnLineItemSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    unit_of_measure = serializers.CharField(source='product.unit_of_measure', read_only=True)

    class Meta:
        model = GrnLineItem
        fields = (
            'id',
            'sku',
            'product_name',
            'unit_of_measure',
            'quantity_received',
            'unit_cost_ksh',
            'line_total_cost_ksh',
        )


class GoodsReceivedNoteSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source='branch.code', read_only=True)
    supplier_code = serializers.CharField(source='supplier.code', read_only=True)
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    items = GrnLineItemSerializer(many=True, read_only=True)

    class Meta:
        model = GoodsReceivedNote
        fields = (
            'id',
            'grn_number',
            'branch_code',
            'supplier_code',
            'supplier_name',
            'supplier_invoice_no',
            'received_by',
            'total_cost_ksh',
            'notes',
            'created_at',
            'items',
        )


class GrnLineInputSerializer(serializers.Serializer):
    sku = serializers.CharField(max_length=40)
    quantity_received = serializers.IntegerField(min_value=1)
    unit_cost_ksh = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)


class GrnCreateInputSerializer(serializers.Serializer):
    branch_code = serializers.CharField(max_length=32, required=False, allow_blank=True, default='')
    supplier_code = serializers.CharField(max_length=32)
    supplier_invoice_no = serializers.CharField(max_length=64, required=False, allow_blank=True, default='')
    received_by = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    notes = serializers.CharField(required=False, allow_blank=True, default='')
    items = GrnLineInputSerializer(many=True, allow_empty=False)


class TransferLineInputSerializer(serializers.Serializer):
    sku = serializers.CharField(max_length=40)
    quantity = serializers.IntegerField(min_value=1)


class StockTransferCreateInputSerializer(serializers.Serializer):
    source_branch_code = serializers.CharField(max_length=32)
    destination_branch_code = serializers.CharField(max_length=32)
    notes = serializers.CharField(required=False, allow_blank=True, default='')
    items = TransferLineInputSerializer(many=True, allow_empty=False)
