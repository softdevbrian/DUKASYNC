import uuid

from django.db import models
from django.utils import timezone


class Branch(models.Model):
    """Represents a physical hardware depot/retail store or a mobile van-sales unit."""

    class BranchType(models.TextChoices):
        RETAIL_DEPOT = 'RETAIL_DEPOT', 'Retail Depot / Hardware Store'
        MOBILE_VAN = 'MOBILE_VAN', 'Mobile Van-Sales Unit'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='branches',
    )
    code = models.CharField(max_length=32, db_index=True)
    name = models.CharField(max_length=160)
    branch_type = models.CharField(
        max_length=24,
        choices=BranchType.choices,
        default=BranchType.RETAIL_DEPOT,
    )
    kra_pin = models.CharField(max_length=32, default='P051884921M')
    etims_cu_serial = models.CharField(max_length=64)
    mpesa_till_number = models.CharField(max_length=32)
    location_description = models.CharField(max_length=255, blank=True)
    phone_contact = models.CharField(max_length=32, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['code']
        verbose_name_plural = 'Branches'
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'code'],
                name='uq_org_branch_code',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.code} — {self.name} ({self.organization.slug})'


class PosTerminal(models.Model):
    """Registered POS counter or mobile handheld that synchronizes offline sales."""

    class DevicePlatform(models.TextChoices):
        WEB_REGISTER = 'WEB_REGISTER', 'Next.js Web Counter Register'
        FLUTTER_TABLET = 'FLUTTER_TABLET', 'Flutter Yard / Counter Tablet'
        FLUTTER_VAN_HANDHELD = 'FLUTTER_VAN_HANDHELD', 'Flutter Van-Sales Handheld'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='terminals',
    )
    terminal_code = models.CharField(max_length=32, db_index=True)
    name = models.CharField(max_length=120)
    branch = models.ForeignKey(
        Branch,
        on_delete=models.CASCADE,
        related_name='terminals',
    )
    device_platform = models.CharField(
        max_length=32,
        choices=DevicePlatform.choices,
        default=DevicePlatform.WEB_REGISTER,
    )
    operator_name = models.CharField(max_length=120, default='Counter Cashier')
    last_heartbeat_at = models.DateTimeField(default=timezone.now)
    is_online = models.BooleanField(default=True)
    pending_outbox_count = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['terminal_code']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'terminal_code'],
                name='uq_org_terminal_code',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.terminal_code} ({self.branch.code})'
