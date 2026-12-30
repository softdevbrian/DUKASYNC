import secrets
import uuid

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.utils import timezone


class Organization(models.Model):
    """Multi-tenant business workspace owning isolated branches, SKUs, staff, sales & eTIMS receipts."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=80, unique=True, db_index=True)
    kra_pin = models.CharField(max_length=32, blank=True, default='')
    is_demo = models.BooleanField(default=False, db_index=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self) -> str:
        badge = ' [DEMO]' if self.is_demo else ''
        return f'{self.name}{badge}'


class UserManager(BaseUserManager):
    """Email-first user manager for DukaSync multi-tenant accounts."""

    use_in_migrations = True

    def _create_user(self, email: str, password: str | None, **extra_fields):
        if not email:
            raise ValueError('An email address is required.')
        normalized = self.normalize_email(email).lower()
        user = self.model(email=normalized, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_user(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault('is_staff', False)
        extra_fields.setdefault('is_superuser', False)
        return self._create_user(email, password, **extra_fields)

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_email_verified', True)
        extra_fields.setdefault('role', User.Role.OWNER)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')
        return self._create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """Tenant-scoped operator account (Owner, Store Manager, Cashier, Van Sales, Accountant)."""

    class Role(models.TextChoices):
        OWNER = 'OWNER', 'Business Owner'
        STORE_MANAGER = 'STORE_MANAGER', 'Store Manager'
        CASHIER = 'CASHIER', 'POS Cashier'
        VAN_SALES = 'VAN_SALES', 'Van-Sales Representative'
        ACCOUNTANT = 'ACCOUNTANT', 'Tax & Inventory Accountant'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, db_index=True)
    full_name = models.CharField(max_length=140)
    phone = models.CharField(max_length=32, blank=True, default='')
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name='users',
        null=True,
        blank=True,
    )
    role = models.CharField(max_length=24, choices=Role.choices, default=Role.CASHIER)
    assigned_branches = models.ManyToManyField(
        'core.Branch',
        blank=True,
        related_name='assigned_users',
    )
    offline_pin_hash = models.CharField(max_length=128, blank=True, default='')
    is_email_verified = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['full_name']

    class Meta:
        ordering = ['email']

    def set_offline_pin(self, raw_pin: str) -> None:
        cleaned = (raw_pin or '').strip()
        if cleaned:
            self.offline_pin_hash = make_password(cleaned)

    def check_offline_pin(self, raw_pin: str) -> bool:
        if not self.offline_pin_hash:
            return False
        return check_password((raw_pin or '').strip(), self.offline_pin_hash)

    def __str__(self) -> str:
        return f'{self.full_name} <{self.email}> [{self.role}]'


def _generate_6_digit_otp() -> str:
    return f'{secrets.randbelow(900000) + 100000}'


class EmailVerificationToken(models.Model):
    """Stores both a 6-digit OTP and UUID link token for Brevo email verification."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='verification_tokens',
    )
    token = models.UUIDField(default=uuid.uuid4, unique=True, db_index=True)
    code = models.CharField(max_length=6, default=_generate_6_digit_otp)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def is_valid(self) -> bool:
        return self.used_at is None and timezone.now() <= self.expires_at


class StaffInvitation(models.Model):
    """Organization invitation sent via Brevo SMTP to add staff accounts cleanly."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name='invitations',
    )
    email = models.EmailField(db_index=True)
    full_name = models.CharField(max_length=140)
    role = models.CharField(
        max_length=24,
        choices=User.Role.choices,
        default=User.Role.CASHIER,
    )
    assigned_branches = models.ManyToManyField(
        'core.Branch',
        blank=True,
        related_name='assigned_invitations',
    )
    invited_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sent_invitations',
    )
    token = models.UUIDField(default=uuid.uuid4, unique=True, db_index=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def is_valid(self) -> bool:
        return self.accepted_at is None and timezone.now() <= self.expires_at
