from rest_framework import serializers

from .models import (
    SaleLineItem,
    SaleTransaction,
    StockConflictIncident,
    SyncBatchLog,
)


class SaleLineItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SaleLineItem
        fields = (
            'id',
            'sku_snapshot',
            'product_name_snapshot',
            'tax_category_snapshot',
            'quantity',
            'unit_price_ksh',
            'line_net_ksh',
            'line_vat_ksh',
            'line_total_ksh',
        )


class SaleTransactionSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source='branch.code', read_only=True)
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    branch_kra_pin = serializers.CharField(source='branch.kra_pin', read_only=True)
    branch_till_number = serializers.CharField(source='branch.mpesa_till_number', read_only=True)
    terminal_code = serializers.CharField(source='terminal.terminal_code', read_only=True)
    items = SaleLineItemSerializer(many=True, read_only=True)

    class Meta:
        model = SaleTransaction
        fields = (
            'id',
            'client_tx_id',
            'provisional_receipt_no',
            'branch_code',
            'branch_name',
            'branch_kra_pin',
            'branch_till_number',
            'terminal_code',
            'cashier_name',
            'customer_name',
            'customer_phone',
            'customer_kra_pin',
            'payment_method',
            'mpesa_receipt_code',
            'subtotal_net_ksh',
            'total_vat_ksh',
            'grand_total_ksh',
            'amount_tendered_ksh',
            'change_due_ksh',
            'sync_origin',
            'etims_status',
            'etims_cu_serial',
            'etims_cu_invoice_no',
            'etims_signature_hash',
            'etims_qr_payload',
            'etims_signed_at',
            'has_stock_conflict',
            'client_created_at',
            'synced_at',
            'items',
        )


class OutboxLineInputSerializer(serializers.Serializer):
    sku = serializers.CharField(max_length=40)
    quantity = serializers.IntegerField(min_value=1)
    unit_price_ksh = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)
    expected_local_stock_before = serializers.IntegerField(required=False)


class OutboxSaleInputSerializer(serializers.Serializer):
    client_tx_id = serializers.CharField(max_length=64)
    provisional_receipt_no = serializers.CharField(max_length=48, required=False, allow_blank=True)
    cashier_name = serializers.CharField(max_length=120, required=False, allow_blank=True)
    customer_name = serializers.CharField(max_length=140, required=False, allow_blank=True)
    customer_phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    customer_kra_pin = serializers.CharField(max_length=32, required=False, allow_blank=True)
    payment_method = serializers.ChoiceField(
        choices=SaleTransaction.PaymentMethod.choices,
        default=SaleTransaction.PaymentMethod.CASH,
    )
    mpesa_receipt_code = serializers.CharField(max_length=40, required=False, allow_blank=True)
    amount_tendered_ksh = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)
    sync_origin = serializers.ChoiceField(
        choices=SaleTransaction.SyncOrigin.choices,
        default=SaleTransaction.SyncOrigin.OFFLINE_OUTBOX_SYNC,
    )
    client_created_at = serializers.DateTimeField(required=False)
    items = OutboxLineInputSerializer(many=True, allow_empty=False)


class OutboxBatchRequestSerializer(serializers.Serializer):
    branch_code = serializers.CharField(max_length=32, default='RUIRU-HQ')
    terminal_code = serializers.CharField(max_length=32, default='POS-RUIRU-01')
    transactions = OutboxSaleInputSerializer(many=True, allow_empty=False)


class SyncBatchLogSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source='branch.code', read_only=True)
    terminal_code = serializers.CharField(source='terminal.terminal_code', read_only=True)

    class Meta:
        model = SyncBatchLog
        fields = (
            'id',
            'batch_reference',
            'branch_code',
            'terminal_code',
            'submitted_count',
            'newly_committed_count',
            'idempotent_skipped_count',
            'conflicts_flagged_count',
            'payload_bytes',
            'processing_ms',
            'created_at',
        )


class StockConflictIncidentSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source='branch.code', read_only=True)
    sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    unit_of_measure = serializers.CharField(source='product.unit_of_measure', read_only=True)
    triggering_receipt_no = serializers.CharField(source='triggering_sale.provisional_receipt_no', read_only=True)
    triggering_terminal_code = serializers.CharField(source='triggering_sale.terminal.terminal_code', read_only=True)
    triggering_client_tx_id = serializers.CharField(source='triggering_sale.client_tx_id', read_only=True)

    class Meta:
        model = StockConflictIncident
        fields = (
            'id',
            'incident_code',
            'branch_code',
            'sku',
            'product_name',
            'unit_of_measure',
            'triggering_receipt_no',
            'triggering_terminal_code',
            'triggering_client_tx_id',
            'competing_terminal_code',
            'expected_stock_on_client',
            'actual_server_stock_before',
            'resulting_negative_stock',
            'oversold_units',
            'status',
            'resolution_notes',
            'resolved_by',
            'resolved_at',
            'created_at',
        )


class ResolveConflictInputSerializer(serializers.Serializer):
    resolution_action = serializers.ChoiceField(
        choices=[
            StockConflictIncident.ConflictStatus.RESOLVED_YARD_ADJUST,
            StockConflictIncident.ConflictStatus.RESOLVED_BACKORDER,
            StockConflictIncident.ConflictStatus.RESOLVED_CREDIT_NOTE,
        ]
    )
    notes = serializers.CharField(required=False, allow_blank=True, default='')
    resolved_by = serializers.CharField(max_length=120, required=False, default='Store Manager')


class StkPushInputSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=32)
    amount_ksh = serializers.DecimalField(max_digits=12, decimal_places=2)
    branch_code = serializers.CharField(max_length=32, default='RUIRU-HQ')
