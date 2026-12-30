from django.contrib import admin

from .models import GoodsReceivedNote, GrnLineItem, Supplier


class GrnLineItemInline(admin.TabularInline):
    model = GrnLineItem
    extra = 0


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ('code', 'name', 'organization', 'kra_pin', 'phone', 'lead_time_days')
    list_filter = ('organization',)


@admin.register(GoodsReceivedNote)
class GoodsReceivedNoteAdmin(admin.ModelAdmin):
    list_display = ('grn_number', 'organization', 'branch', 'supplier', 'supplier_invoice_no', 'total_cost_ksh', 'created_at')
    list_filter = ('organization', 'branch')
    inlines = [GrnLineItemInline]
