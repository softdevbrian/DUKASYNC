from django.contrib import admin

from .models import SaleLineItem, SaleTransaction, StockConflictIncident, SyncBatchLog


class SaleLineItemInline(admin.TabularInline):
    model = SaleLineItem
    extra = 0


@admin.register(SaleTransaction)
class SaleTransactionAdmin(admin.ModelAdmin):
    list_display = (
        'provisional_receipt_no',
        'organization',
        'client_tx_id',
        'branch',
        'terminal',
        'grand_total_ksh',
        'etims_status',
        'has_stock_conflict',
        'client_created_at',
    )
    list_filter = ('organization', 'branch', 'etims_status', 'sync_origin', 'has_stock_conflict')
    search_fields = ('provisional_receipt_no', 'client_tx_id', 'etims_cu_invoice_no', 'mpesa_receipt_code')
    inlines = [SaleLineItemInline]


@admin.register(SyncBatchLog)
class SyncBatchLogAdmin(admin.ModelAdmin):
    list_display = (
        'batch_reference',
        'organization',
        'branch',
        'terminal',
        'submitted_count',
        'newly_committed_count',
        'idempotent_skipped_count',
        'conflicts_flagged_count',
        'created_at',
    )
    list_filter = ('organization', 'branch')


@admin.register(StockConflictIncident)
class StockConflictIncidentAdmin(admin.ModelAdmin):
    list_display = (
        'incident_code',
        'organization',
        'branch',
        'product',
        'competing_terminal_code',
        'oversold_units',
        'status',
        'created_at',
    )
    list_filter = ('organization', 'branch', 'status')
