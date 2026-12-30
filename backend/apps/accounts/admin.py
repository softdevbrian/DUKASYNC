from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import EmailVerificationToken, Organization, StaffInvitation, User


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = ('name', 'slug', 'kra_pin', 'is_demo', 'is_active', 'created_at')
    list_filter = ('is_demo', 'is_active')
    search_fields = ('name', 'slug', 'kra_pin')


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ('email',)
    list_display = ('email', 'full_name', 'organization', 'role', 'is_email_verified', 'is_active')
    list_filter = ('role', 'is_email_verified', 'is_active', 'organization')
    search_fields = ('email', 'full_name')
    fieldsets = (
        (None, {'fields': ('email', 'password')}),
        ('Profile & Workspace', {'fields': ('full_name', 'phone', 'organization', 'role')}),
        ('Status & Permissions', {'fields': ('is_email_verified', 'is_active', 'is_staff', 'is_superuser', 'groups', 'user_permissions')}),
        ('Dates', {'fields': ('last_login', 'date_joined')}),
    )
    add_fieldsets = (
        (
            None,
            {
                'classes': ('wide',),
                'fields': ('email', 'full_name', 'organization', 'role', 'password1', 'password2', 'is_email_verified'),
            },
        ),
    )


@admin.register(EmailVerificationToken)
class EmailVerificationTokenAdmin(admin.ModelAdmin):
    list_display = ('user', 'code', 'expires_at', 'used_at', 'created_at')
    search_fields = ('user__email', 'code')


@admin.register(StaffInvitation)
class StaffInvitationAdmin(admin.ModelAdmin):
    list_display = ('email', 'organization', 'role', 'invited_by', 'accepted_at', 'expires_at')
    list_filter = ('role', 'organization')
    search_fields = ('email', 'full_name')
