from django.contrib import admin

from .models import Branch, PosTerminal


@admin.register(Branch)
class BranchAdmin(admin.ModelAdmin):
    list_display = ('code', 'name', 'organization', 'branch_type', 'etims_cu_serial', 'mpesa_till_number', 'is_active')
    list_filter = ('organization', 'branch_type', 'is_active')
    search_fields = ('code', 'name', 'etims_cu_serial')


@admin.register(PosTerminal)
class PosTerminalAdmin(admin.ModelAdmin):
    list_display = ('terminal_code', 'name', 'organization', 'branch', 'device_platform', 'is_online', 'pending_outbox_count')
    list_filter = ('organization', 'branch', 'device_platform', 'is_online')
