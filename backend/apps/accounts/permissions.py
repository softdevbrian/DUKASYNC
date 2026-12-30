from django.conf import settings
from rest_framework.permissions import BasePermission

from .models import User


class IsOrgMember(BasePermission):
    """Allows any authenticated user attached to an active organization."""

    message = 'Authentication and an active business workspace are required.'

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.organization_id is not None
            and user.organization.is_active
        )


class IsManagerOrOwner(IsOrgMember):
    """Restricts sensitive inventory/conflict/team mutations to Owners and Store Managers."""

    message = 'Store Manager or Business Owner permissions are required for this action.'

    def has_permission(self, request, view) -> bool:
        if not super().has_permission(request, view):
            return False
        return request.user.role in {User.Role.OWNER, User.Role.STORE_MANAGER}


class IsFinanceOrManager(IsOrgMember):
    """Allows Owners, Store Managers, and Accountants."""

    message = 'Manager, Owner, or Accountant permissions are required.'

    def has_permission(self, request, view) -> bool:
        if not super().has_permission(request, view):
            return False
        return request.user.role in {
            User.Role.OWNER,
            User.Role.STORE_MANAGER,
            User.Role.ACCOUNTANT,
        }


class CanOperatePos(IsOrgMember):
    """Allows counter/van POS operators and managers, explicitly excluding Accountants."""

    message = 'Accountants have read-only finance access and cannot ring up POS sales.'

    def has_permission(self, request, view) -> bool:
        if not super().has_permission(request, view):
            return False
        return request.user.role in {
            User.Role.OWNER,
            User.Role.STORE_MANAGER,
            User.Role.CASHIER,
            User.Role.VAN_SALES,
        }


class IsDemoWorkspaceAndEnabled(IsOrgMember):
    """Enforces BOTH ENABLE_DEMO_LOGIN=True in Django settings AND user belonging to the demo org."""

    message = 'Demo sandbox endpoints are disabled or unavailable outside the demo workspace.'

    def has_permission(self, request, view) -> bool:
        if not settings.ENABLE_DEMO_LOGIN:
            return False
        if not super().has_permission(request, view):
            return False
        return bool(request.user.organization.is_demo)
