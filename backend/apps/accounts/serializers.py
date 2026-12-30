from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from apps.catalog.models import Category, Product
from apps.core.models import Branch, PosTerminal

from .models import Organization, StaffInvitation, User


class OrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = ('id', 'name', 'slug', 'kra_pin', 'is_demo', 'is_active', 'created_at')


class AuthUserSerializer(serializers.ModelSerializer):
    assigned_branch_codes = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id',
            'email',
            'full_name',
            'phone',
            'role',
            'assigned_branch_codes',
            'is_email_verified',
            'is_active',
            'date_joined',
        )

    def get_assigned_branch_codes(self, obj: User) -> list[str]:
        return sorted(b.code for b in obj.assigned_branches.all() if b.is_active)


class StaffMemberSerializer(serializers.ModelSerializer):
    has_offline_pin = serializers.SerializerMethodField()
    assigned_branch_codes = serializers.SerializerMethodField()
    sales_count = serializers.IntegerField(read_only=True, default=0)
    sales_total_ksh = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        read_only=True,
        default=0,
    )
    grns_count = serializers.IntegerField(read_only=True, default=0)
    conflicts_resolved_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = User
        fields = (
            'id',
            'email',
            'full_name',
            'phone',
            'role',
            'assigned_branch_codes',
            'is_email_verified',
            'is_active',
            'last_login',
            'date_joined',
            'has_offline_pin',
            'sales_count',
            'sales_total_ksh',
            'grns_count',
            'conflicts_resolved_count',
        )

    def get_has_offline_pin(self, obj: User) -> bool:
        return bool(obj.offline_pin_hash)

    def get_assigned_branch_codes(self, obj: User) -> list[str]:
        return sorted(b.code for b in obj.assigned_branches.all() if b.is_active)


class StaffUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=140, required=False)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    role = serializers.ChoiceField(
        choices=[
            User.Role.STORE_MANAGER,
            User.Role.CASHIER,
            User.Role.VAN_SALES,
            User.Role.ACCOUNTANT,
        ],
        required=False,
    )
    assigned_branch_codes = serializers.ListField(
        child=serializers.CharField(max_length=32),
        required=False,
    )


class StaffStatusSerializer(serializers.Serializer):
    is_active = serializers.BooleanField()


class RegisterBusinessSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=140)
    email = serializers.EmailField()
    password = serializers.CharField(min_length=8, write_only=True)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default='')
    business_name = serializers.CharField(max_length=160)
    kra_pin = serializers.CharField(max_length=32, required=False, allow_blank=True, default='')
    branch_name = serializers.CharField(
        max_length=160,
        required=False,
        allow_blank=True,
        default='Main Store',
    )
    branch_location = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='',
    )
    mpesa_till_number = serializers.CharField(
        max_length=32,
        required=False,
        allow_blank=True,
        default='800100',
    )
    seed_starter_catalog = serializers.BooleanField(required=False, default=False)

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError('An account with this email already exists.')
        return normalized


class VerifyEmailSerializer(serializers.Serializer):
    token = serializers.UUIDField(required=False)
    email = serializers.EmailField(required=False)
    code = serializers.CharField(max_length=6, required=False)

    def validate(self, attrs):
        has_token = bool(attrs.get('token'))
        has_otp = bool(attrs.get('email') and attrs.get('code'))
        if not has_token and not has_otp:
            raise serializers.ValidationError(
                'Provide either a verification token or both email and 6-digit code.'
            )
        return attrs


class ResendVerificationSerializer(serializers.Serializer):
    email = serializers.EmailField()


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


class DemoLoginSerializer(serializers.Serializer):
    persona = serializers.ChoiceField(
        choices=['owner', 'manager', 'cashier', 'van_sales', 'accountant'],
        required=False,
        default='manager',
    )


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(min_length=8, write_only=True)


class StaffInvitationSerializer(serializers.ModelSerializer):
    invited_by_name = serializers.CharField(
        source='invited_by.full_name',
        read_only=True,
        default='',
    )
    assigned_branch_codes = serializers.SerializerMethodField()
    is_expired = serializers.SerializerMethodField()
    invite_url = serializers.SerializerMethodField()

    class Meta:
        model = StaffInvitation
        fields = (
            'id',
            'email',
            'full_name',
            'role',
            'assigned_branch_codes',
            'invited_by_name',
            'expires_at',
            'accepted_at',
            'created_at',
            'is_expired',
            'invite_url',
        )

    def get_assigned_branch_codes(self, obj: StaffInvitation) -> list[str]:
        return sorted(b.code for b in obj.assigned_branches.all() if b.is_active)

    def get_is_expired(self, obj: StaffInvitation) -> bool:
        return obj.accepted_at is None and timezone.now() > obj.expires_at

    def get_invite_url(self, obj: StaffInvitation) -> str | None:
        if not self.context.get('include_invite_link'):
            return None
        if obj.accepted_at is not None:
            return None
        return f'{settings.FRONTEND_BASE_URL}/accept-invite?token={obj.token}'


class StaffInviteInputSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=140)
    role = serializers.ChoiceField(
        choices=[
            User.Role.STORE_MANAGER,
            User.Role.CASHIER,
            User.Role.VAN_SALES,
            User.Role.ACCOUNTANT,
        ],
        default=User.Role.CASHIER,
    )
    assigned_branch_codes = serializers.ListField(
        child=serializers.CharField(max_length=32),
        required=False,
    )


class AcceptInviteSerializer(serializers.Serializer):
    token = serializers.UUIDField()
    password = serializers.CharField(min_length=8, write_only=True)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default='')
    offline_pin = serializers.CharField(
        max_length=6,
        min_length=4,
        required=False,
        allow_blank=True,
        default='',
    )


class BranchCreateSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=32)
    name = serializers.CharField(max_length=160)
    branch_type = serializers.ChoiceField(
        choices=Branch.BranchType.choices,
        default=Branch.BranchType.RETAIL_DEPOT,
    )
    etims_cu_serial = serializers.CharField(
        max_length=64,
        required=False,
        allow_blank=True,
        default='',
    )
    mpesa_till_number = serializers.CharField(
        max_length=32,
        required=False,
        allow_blank=True,
        default='800100',
    )
    location_description = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='',
    )
    phone_contact = serializers.CharField(
        max_length=32,
        required=False,
        allow_blank=True,
        default='',
    )


class OrgProductCreateSerializer(serializers.Serializer):
    sku = serializers.CharField(max_length=40)
    barcode = serializers.CharField(max_length=64, required=False, allow_blank=True, default='')
    name = serializers.CharField(max_length=180)
    category_code = serializers.CharField(max_length=24, default='CEMENT')
    unit_of_measure = serializers.CharField(max_length=32, default='PCS')
    tax_category = serializers.ChoiceField(
        choices=Product.TaxCategory.choices,
        default=Product.TaxCategory.RATE_A_16,
    )
    tax_rate_percent = serializers.DecimalField(max_digits=5, decimal_places=2, default=16)
    cost_price_ksh = serializers.DecimalField(max_digits=12, decimal_places=2)
    retail_price_ksh = serializers.DecimalField(max_digits=12, decimal_places=2)
    wholesale_price_ksh = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        required=False,
    )
    reorder_threshold = serializers.IntegerField(min_value=0, default=10)
    initial_quantity = serializers.IntegerField(min_value=0, default=20)
    branch_code = serializers.CharField(max_length=32, required=False, allow_blank=True, default='')


class OrgProductUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=180, required=False)
    category_code = serializers.CharField(max_length=24, required=False)
    unit_of_measure = serializers.CharField(max_length=32, required=False)
    tax_category = serializers.ChoiceField(
        choices=Product.TaxCategory.choices,
        required=False,
    )
    tax_rate_percent = serializers.DecimalField(max_digits=5, decimal_places=2, required=False)
    cost_price_ksh = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)
    retail_price_ksh = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)
    wholesale_price_ksh = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)
    reorder_threshold = serializers.IntegerField(min_value=0, required=False)
    is_active = serializers.BooleanField(required=False)
    branch_code = serializers.CharField(max_length=32, required=False, allow_blank=True)
    adjusted_quantity = serializers.IntegerField(min_value=0, required=False)
    adjustment_reason = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='',
    )


class CategoryQuickSerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ('id', 'code', 'name', 'accent_hex')


class TerminalSummarySerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source='branch.code', read_only=True)

    class Meta:
        model = PosTerminal
        fields = ('id', 'terminal_code', 'name', 'branch_code', 'device_platform')
