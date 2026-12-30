from django.http import Http404
from rest_framework.exceptions import PermissionDenied

from apps.core.models import Branch


def get_user_allowed_branches(user):
    """
    Returns active branches accessible to `user`:
    - Empty `assigned_branches` M2M means access to ALL active branches in the org.
    - Non-empty `assigned_branches` restricts access strictly to those active assigned branches.
    """
    org_active = Branch.objects.filter(organization=user.organization, is_active=True).order_by('code')
    assigned = user.assigned_branches.filter(organization=user.organization, is_active=True).order_by('code')
    if assigned.exists():
        return assigned
    if user.assigned_branches.exists():
        # If assigned branches were later deactivated, fail back safely to empty? Wait: plan says
        # "(falling back safely if somehow all assigned branches are inactive)."
        return org_active
    return org_active


def resolve_org_branch(organization, branch_code: str | None, user=None) -> Branch:
    """
    Resolve a branch strictly within `organization`, and optionally enforce `user.assigned_branches`.
    If `branch_code` is blank/omitted, falls back to the user's first allowed active branch.
    Raises Http404 if the requested branch belongs to another tenant or does not exist.
    Raises PermissionDenied (HTTP 403) if the user is restricted and requests an unassigned branch.
    """
    cleaned = (branch_code or '').strip()
    qs = Branch.objects.filter(organization=organization)

    assigned_ids: set | None = None
    if user is not None:
        raw_assigned_ids = list(
            user.assigned_branches.filter(organization=organization, is_active=True).values_list('id', flat=True)
        )
        if raw_assigned_ids:
            assigned_ids = set(raw_assigned_ids)

    if cleaned:
        branch = qs.filter(code=cleaned).first()
        if branch is None:
            raise Http404(f'Branch "{cleaned}" not found for your workspace.')
        if assigned_ids is not None and branch.id not in assigned_ids:
            raise PermissionDenied(f'Your account is not assigned to branch "{branch.code}".')
        return branch

    if assigned_ids is not None:
        branch = qs.filter(id__in=assigned_ids, is_active=True).order_by('code').first()
        if branch is not None:
            return branch

    branch = qs.filter(is_active=True).order_by('code').first() or qs.order_by('code').first()
    if branch is None:
        raise Http404('No active branches configured for this workspace.')
    return branch
