import uuid
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.tokens import default_token_generator
from django.core.management import call_command
from django.db import transaction
from django.db.models import Count, DecimalField, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.utils.text import slugify
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView

from apps.catalog.models import BranchInventory, Category, Product, StockMovement
from apps.core.models import Branch, PosTerminal
from apps.core.serializers import BranchSerializer, PosTerminalSerializer
from apps.procurement.models import Supplier

from .emails import (
    send_password_reset_email,
    send_staff_invite_email,
    send_verification_email,
)
from .models import EmailVerificationToken, Organization, StaffInvitation, User
from .permissions import IsManagerOrOwner, IsOrgMember
from .utils import get_user_allowed_branches
from .serializers import (
    AcceptInviteSerializer,
    AuthUserSerializer,
    BranchCreateSerializer,
    DemoLoginSerializer,
    LoginSerializer,
    OrganizationSerializer,
    OrgProductCreateSerializer,
    OrgProductUpdateSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterBusinessSerializer,
    ResendVerificationSerializer,
    StaffInvitationSerializer,
    StaffInviteInputSerializer,
    StaffMemberSerializer,
    StaffStatusSerializer,
    StaffUpdateSerializer,
    VerifyEmailSerializer,
)

DEMO_PERSONAS = [
    {
        'persona': 'owner',
        'label': 'Demo Business Owner',
        'full_name': 'Samuel Kariuki',
        'role': User.Role.OWNER,
        'email': 'owner@dukasync.example',
        'description': 'All branches: full control of POS, GRN, Transfers, Conflicts, eTIMS & Team.',
    },
    {
        'persona': 'manager',
        'label': 'Demo Store Manager',
        'full_name': 'Grace Mwangi',
        'role': User.Role.STORE_MANAGER,
        'email': 'manager@dukasync.example',
        'description': 'All branches: POS Register, GRN Receiving, Van Transfers, Conflicts, eTIMS & Team.',
    },
    {
        'persona': 'cashier',
        'label': 'Demo POS Cashier',
        'full_name': 'Mercy Wanjiku',
        'role': User.Role.CASHIER,
        'email': 'cashier@dukasync.example',
        'description': 'Counter POS & Receipts locked to MAIN-01 (3 mobile tabs; no backoffice).',
    },
    {
        'persona': 'van_sales',
        'label': 'Demo Van-Sales Rep',
        'full_name': 'Peter Njoroge',
        'role': User.Role.VAN_SALES,
        'email': 'van@dukasync.example',
        'description': 'Field van POS & Route Manifest locked to VAN-KBZ419T (4 mobile tabs).',
    },
    {
        'persona': 'accountant',
        'label': 'Demo Accountant',
        'full_name': 'David Ochieng',
        'role': User.Role.ACCOUNTANT,
        'email': 'accountant@dukasync.example',
        'description': 'Web-only read-only KRA eTIMS VAT console, stock & audit ledger (all branches).',
    },
]


def _unique_org_slug(business_name: str) -> str:
    base = slugify(business_name)[:56] or 'dukasync-store'
    slug = base
    while Organization.objects.filter(slug=slug).exists():
        slug = f'{base}-{uuid.uuid4().hex[:5]}'
    return slug


def build_auth_response(user: User) -> dict:
    """Builds unified JWT + workspace bootstrap payload used by both Web and Flutter clients."""
    refresh = RefreshToken.for_user(user)
    org = user.organization
    branches = get_user_allowed_branches(user) if org else Branch.objects.none()
    terminals = (
        PosTerminal.objects.filter(organization=org, branch__in=branches)
        .select_related('branch')
        .order_by('terminal_code')
        if org
        else PosTerminal.objects.none()
    )
    return {
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'user': AuthUserSerializer(user).data,
        'organization': OrganizationSerializer(org).data if org else None,
        'branches': BranchSerializer(branches, many=True).data,
        'terminals': PosTerminalSerializer(terminals, many=True).data,
        'demo_login_enabled': settings.ENABLE_DEMO_LOGIN,
    }


def _provision_starter_workspace(
    org: Organization,
    owner: User,
    branch_name: str,
    branch_location: str,
    mpesa_till: str,
    seed_starter_catalog: bool,
) -> None:
    """Creates starter Branch, PosTerminal, Categories, Supplier, and optional starter SKUs for a new tenant."""
    clean_kra = org.kra_pin or f'P05{uuid.uuid4().hex[:7].upper()}Z'
    branch = Branch.objects.create(
        organization=org,
        code='MAIN-01',
        name=branch_name or f'{org.name} — Main Store',
        branch_type=Branch.BranchType.RETAIL_DEPOT,
        kra_pin=clean_kra,
        etims_cu_serial=f'KRA-OSCU-{uuid.uuid4().hex[:6].upper()}',
        mpesa_till_number=mpesa_till or '800100',
        location_description=branch_location or 'Main Retail Counter',
        phone_contact=owner.phone or '',
        is_active=True,
    )
    PosTerminal.objects.create(
        organization=org,
        terminal_code='POS-01',
        name='Main Counter Register',
        branch=branch,
        device_platform=PosTerminal.DevicePlatform.WEB_REGISTER,
        operator_name=owner.full_name,
        is_online=True,
    )
    PosTerminal.objects.create(
        organization=org,
        terminal_code='POS-MOB-01',
        name='Mobile Companion Handheld',
        branch=branch,
        device_platform=PosTerminal.DevicePlatform.FLUTTER_TABLET,
        operator_name=owner.full_name,
        is_online=True,
    )

    cat_specs = [
        ('CEMENT', 'Cement & Masonry', '#F59E0B', 1),
        ('PAINT', 'Paints & Coatings', '#2563EB', 2),
        ('ELECTRICAL', 'Electrical & Solar', '#16A34A', 3),
        ('PLUMBING', 'Plumbing & PPR', '#0284C7', 4),
        ('STEEL', 'Steel & Timber', '#DC2626', 5),
    ]
    categories: dict[str, Category] = {}
    for code, name, hex_color, order in cat_specs:
        categories[code] = Category.objects.create(
            organization=org,
            code=code,
            name=name,
            accent_hex=hex_color,
            display_order=order,
        )

    Supplier.objects.create(
        organization=org,
        code='SUP-DEFAULT',
        name='Primary Wholesale Distributor',
        kra_pin='P051100001K',
        phone='+254700000100',
    )

    if not seed_starter_catalog:
        return

    starter_skus = [
        ('SKU-001', '6160001000011', 'Portland Cement 32.5R 50KG', 'CEMENT', 'BAG', Decimal('650.00'), Decimal('750.00'), 40),
        ('SKU-002', '6160001000028', 'Interior Emulsion Paint 4L White', 'PAINT', 'TIN', Decimal('1220.00'), Decimal('1500.00'), 18),
        ('SKU-003', '6160001000035', 'Twin & Earth Copper Cable 2.5mm (90m)', 'ELECTRICAL', 'ROLL', Decimal('7900.00'), Decimal('9200.00'), 8),
        ('SKU-004', '6160001000042', 'PPR Hot/Cold Pipe 20mm (4m)', 'PLUMBING', 'PC', Decimal('280.00'), Decimal('380.00'), 60),
        ('SKU-005', '6160001000059', 'Deformed Steel Bar Y12 (12m)', 'STEEL', 'BAR', Decimal('1140.00'), Decimal('1350.00'), 35),
    ]
    for sku, barcode, name, cat_code, uom, cost, retail, qty in starter_skus:
        product = Product.objects.create(
            organization=org,
            sku=sku,
            barcode=barcode,
            name=name,
            category=categories[cat_code],
            unit_of_measure=uom,
            tax_category=Product.TaxCategory.RATE_A_16,
            tax_rate_percent=Decimal('16.00'),
            cost_price_ksh=cost,
            retail_price_ksh=retail,
            wholesale_price_ksh=retail - Decimal('40.00'),
            reorder_threshold=10,
        )
        BranchInventory.objects.create(
            organization=org,
            branch=branch,
            product=product,
            quantity_on_hand=qty,
        )


class AuthConfigView(APIView):
    """Public auth capabilities endpoint controlled by Django settings.ENABLE_DEMO_LOGIN."""

    permission_classes = [AllowAny]

    @extend_schema(summary='Fetch auth configuration and conditional Demo Login toggle', responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        enabled = bool(settings.ENABLE_DEMO_LOGIN)
        return Response(
            {
                'demo_login_enabled': enabled,
                'demo_personas': DEMO_PERSONAS if enabled else [],
            }
        )


class RegisterBusinessView(APIView):
    """Creates a new multi-tenant business organization, Owner account, starter store, and sends Brevo OTP."""

    permission_classes = [AllowAny]

    @extend_schema(request=RegisterBusinessSerializer, responses={201: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = RegisterBusinessSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            org = Organization.objects.create(
                name=data['business_name'].strip(),
                slug=_unique_org_slug(data['business_name']),
                kra_pin=data.get('kra_pin', '').strip().upper(),
                is_demo=False,
                is_active=True,
            )
            user = User.objects.create_user(
                email=data['email'],
                password=data['password'],
                full_name=data['full_name'].strip(),
                phone=data.get('phone', '').strip(),
                organization=org,
                role=User.Role.OWNER,
                is_email_verified=False,
                is_active=True,
            )
            _provision_starter_workspace(
                org=org,
                owner=user,
                branch_name=data.get('branch_name', '').strip(),
                branch_location=data.get('branch_location', '').strip(),
                mpesa_till=data.get('mpesa_till_number', '').strip(),
                seed_starter_catalog=data.get('seed_starter_catalog', False),
            )
            verification = EmailVerificationToken.objects.create(
                user=user,
                expires_at=timezone.now() + timedelta(hours=24),
            )

        email_sent, email_error = send_verification_email(user, verification)
        return Response(
            {
                'status': 'verification_required',
                'email': user.email,
                'organization_name': org.name,
                'email_sent': email_sent,
                'message': (
                    f'Workspace "{org.name}" created. Enter the 6-digit code sent to {user.email}.'
                    if email_sent
                    else f'Workspace "{org.name}" created, though SMTP delivery reported an issue ({email_error}). You may retry resend verification.'
                ),
            },
            status=status.HTTP_201_CREATED,
        )


class VerifyEmailView(APIView):
    """Verifies a new user account via link token or 6-digit OTP and returns JWT tokens."""

    permission_classes = [AllowAny]

    @extend_schema(request=VerifyEmailSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = VerifyEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        token_obj = None
        if data.get('token'):
            token_obj = (
                EmailVerificationToken.objects.select_related('user', 'user__organization')
                .filter(token=data['token'])
                .first()
            )
        else:
            email = data['email'].strip().lower()
            code = data['code'].strip()
            token_obj = (
                EmailVerificationToken.objects.select_related('user', 'user__organization')
                .filter(user__email__iexact=email, code=code, used_at__isnull=True)
                .order_by('-created_at')
                .first()
            )

        if token_obj is None or not token_obj.is_valid():
            return Response(
                {'detail': 'Verification link or 6-digit code is invalid or expired.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            token_obj.used_at = timezone.now()
            token_obj.save(update_fields=['used_at'])
            user = token_obj.user
            if not user.is_email_verified:
                user.is_email_verified = True
                user.save(update_fields=['is_email_verified'])

        return Response(build_auth_response(user), status=status.HTTP_200_OK)


class ResendVerificationView(APIView):
    """Generates a fresh 6-digit OTP & token and dispatches via Brevo SMTP."""

    permission_classes = [AllowAny]

    @extend_schema(request=ResendVerificationSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = ResendVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email'].strip().lower()
        user = User.objects.select_related('organization').filter(email__iexact=email).first()

        if user and not user.is_email_verified:
            verification = EmailVerificationToken.objects.create(
                user=user,
                expires_at=timezone.now() + timedelta(hours=24),
            )
            email_sent, email_error = send_verification_email(user, verification)
            return Response(
                {
                    'status': 'sent' if email_sent else 'delivery_warning',
                    'email_sent': email_sent,
                    'message': (
                        f'Fresh verification code dispatched to {email}.'
                        if email_sent
                        else f'Unable to dispatch email right now: {email_error}'
                    ),
                },
                status=status.HTTP_200_OK,
            )

        return Response(
            {
                'status': 'accepted',
                'email_sent': True,
                'message': 'If that unverified account exists, a verification code has been sent.',
            },
            status=status.HTTP_200_OK,
        )


class LoginView(APIView):
    """Authenticates tenant user with email + password and issues SimpleJWT tokens."""

    permission_classes = [AllowAny]

    @extend_schema(request=LoginSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email'].strip().lower()
        password = serializer.validated_data['password']

        user = authenticate(request, username=email, password=password)
        if user is None:
            return Response(
                {'detail': 'Invalid email or password.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        if not user.is_active:
            return Response(
                {'detail': 'This user account has been deactivated.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not user.is_email_verified:
            return Response(
                {
                    'detail': 'Please verify your email address before signing in.',
                    'code': 'EMAIL_NOT_VERIFIED',
                    'email': user.email,
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        if user.organization_id is None or not user.organization.is_active:
            return Response(
                {'detail': 'Your business organization is inactive or missing.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response(build_auth_response(user), status=status.HTTP_200_OK)


class DemoLoginView(APIView):
    """
    1-Click Demo login restricted strictly by settings.ENABLE_DEMO_LOGIN.
    Returns 403 Forbidden whenever ENABLE_DEMO_LOGIN=False.
    """

    permission_classes = [AllowAny]

    @extend_schema(request=DemoLoginSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        if not settings.ENABLE_DEMO_LOGIN:
            return Response(
                {'detail': 'Demo login is currently disabled by server configuration.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = DemoLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        persona = serializer.validated_data['persona']
        persona_email_map = {
            'owner': 'owner@dukasync.example',
            'manager': 'manager@dukasync.example',
            'cashier': 'cashier@dukasync.example',
            'van_sales': 'van@dukasync.example',
            'accountant': 'accountant@dukasync.example',
        }
        target_email = persona_email_map[persona]

        demo_user = (
            User.objects.select_related('organization')
            .prefetch_related('assigned_branches')
            .filter(email=target_email, organization__is_demo=True, is_active=True)
            .first()
        )
        if demo_user is None:
            call_command('seed_dukasync')
            demo_user = (
                User.objects.select_related('organization')
                .prefetch_related('assigned_branches')
                .filter(email=target_email, organization__is_demo=True, is_active=True)
                .first()
            )

        if demo_user is None:
            return Response(
                {'detail': 'Demo workspace user unavailable.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(build_auth_response(demo_user), status=status.HTTP_200_OK)


class PublicTokenRefreshView(TokenRefreshView):
    permission_classes = [AllowAny]


class LogoutView(APIView):
    """Stateless client logout acknowledgement endpoint."""

    permission_classes = [IsOrgMember]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        return Response({'detail': 'Session closed.'}, status=status.HTTP_200_OK)


class MeView(APIView):
    """Returns current user, organization, branches, terminals, and live demo toggle state."""

    permission_classes = [IsOrgMember]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        org = request.user.organization
        branches = get_user_allowed_branches(request.user)
        terminals = (
            PosTerminal.objects.filter(organization=org, branch__in=branches)
            .select_related('branch')
            .order_by('terminal_code')
        )
        return Response(
            {
                'user': AuthUserSerializer(request.user).data,
                'organization': OrganizationSerializer(org).data,
                'branches': BranchSerializer(branches, many=True).data,
                'terminals': PosTerminalSerializer(terminals, many=True).data,
                'demo_login_enabled': settings.ENABLE_DEMO_LOGIN,
            }
        )


class PasswordResetRequestView(APIView):
    """Sends a password reset email via Brevo SMTP if the account exists."""

    permission_classes = [AllowAny]

    @extend_schema(request=PasswordResetRequestSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email'].strip().lower()
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if user is not None:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            send_password_reset_email(user, uid, token)
        return Response(
            {
                'status': 'accepted',
                'message': 'If that email is registered, a password reset link has been sent.',
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    """Validates uid & Django token to apply a new password."""

    permission_classes = [AllowAny]

    @extend_schema(request=PasswordResetConfirmSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        uid = serializer.validated_data['uid']
        token = serializer.validated_data['token']
        new_password = serializer.validated_data['new_password']

        try:
            user_pk = force_str(urlsafe_base64_decode(uid))
            user = User.objects.get(pk=user_pk)
        except Exception:
            return Response(
                {'detail': 'Invalid password reset token.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not default_token_generator.check_token(user, token):
            return Response(
                {'detail': 'Password reset link is invalid or expired.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.save(update_fields=['password'])
        return Response(
            {'status': 'password_updated', 'message': 'Password updated. You can now sign in.'},
            status=status.HTTP_200_OK,
        )


def _resolve_assigned_branches_input(organization, raw_codes: list[str]):
    """Validate & resolve deduplicated branch codes strictly within `organization`."""
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in raw_codes:
        code = (raw or '').strip()
        if code and code not in seen:
            seen.add(code)
            cleaned.append(code)
    if not cleaned:
        return [], []
    matched = list(Branch.objects.filter(organization=organization, code__in=cleaned, is_active=True))
    matched_codes = {b.code for b in matched}
    missing = [code for code in cleaned if code not in matched_codes]
    return matched, missing


def _annotated_org_staff(org):
    """Returns org staff annotated with preserved POS, GRN & conflict audit counts."""
    return (
        User.objects.filter(organization=org)
        .prefetch_related('assigned_branches')
        .annotate(
            sales_count=Count('sales', filter=Q(sales__organization=org), distinct=True),
            sales_total_ksh=Coalesce(
                Sum('sales__grand_total_ksh', filter=Q(sales__organization=org)),
                Value(Decimal('0.00')),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            ),
            grns_count=Count('received_grns', filter=Q(received_grns__organization=org), distinct=True),
            conflicts_resolved_count=Count(
                'resolved_conflicts',
                filter=Q(resolved_conflicts__organization=org),
                distinct=True,
            ),
        )
        .order_by('-is_active', 'role', 'full_name')
    )


class OrgStaffListView(APIView):
    """Lists active & deactivated organization staff with audit metrics and pending invitations."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        org = request.user.organization
        staff = _annotated_org_staff(org)
        invitations = (
            StaffInvitation.objects.filter(
                organization=org,
                accepted_at__isnull=True,
            )
            .select_related('invited_by')
            .prefetch_related('assigned_branches')
        )
        is_manager = request.user.role in {User.Role.OWNER, User.Role.STORE_MANAGER}
        return Response(
            {
                'staff': StaffMemberSerializer(staff, many=True).data,
                'invitations': StaffInvitationSerializer(
                    invitations,
                    many=True,
                    context={'include_invite_link': is_manager},
                ).data,
            }
        )


class OrgStaffDetailView(APIView):
    """Inspect or edit a single staff member's profile (name, phone, role) within the tenant."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(responses={200: StaffMemberSerializer})
    def get(self, request, pk):
        member = _annotated_org_staff(request.user.organization).filter(id=pk).first()
        if member is None:
            return Response({'detail': 'Staff member not found.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(StaffMemberSerializer(member).data, status=status.HTTP_200_OK)

    @extend_schema(request=StaffUpdateSerializer, responses={200: StaffMemberSerializer})
    def patch(self, request, pk):
        member = _annotated_org_staff(request.user.organization).filter(id=pk).first()
        if member is None:
            return Response({'detail': 'Staff member not found.'}, status=status.HTTP_404_NOT_FOUND)

        if member.role == User.Role.OWNER and request.user.role != User.Role.OWNER:
            return Response(
                {'detail': 'Only a Business Owner can edit an Owner profile.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = StaffUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        updated_fields: list[str] = []
        if 'full_name' in data and data['full_name'].strip():
            member.full_name = data['full_name'].strip()
            updated_fields.append('full_name')
        if 'phone' in data:
            member.phone = data['phone'].strip()
            updated_fields.append('phone')
        if 'role' in data:
            if member.role == User.Role.OWNER:
                return Response(
                    {'detail': 'Business Owner role cannot be reassigned here.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if member.id == request.user.id and data['role'] != member.role:
                return Response(
                    {'detail': 'You cannot change your own role.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            member.role = data['role']
            updated_fields.append('role')

        if updated_fields:
            member.save(update_fields=updated_fields)

        if 'assigned_branch_codes' in data:
            matched_branches, missing_codes = _resolve_assigned_branches_input(
                request.user.organization,
                data['assigned_branch_codes'],
            )
            if missing_codes:
                return Response(
                    {'detail': f'Unknown branch code(s): {", ".join(missing_codes)}'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            member.assigned_branches.set(matched_branches)

        refreshed = _annotated_org_staff(request.user.organization).get(id=member.id)
        return Response(StaffMemberSerializer(refreshed).data, status=status.HTTP_200_OK)


class OrgStaffStatusView(APIView):
    """Soft-deactivate (offboard) or reactivate a staff member while preserving all historical audit records."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(request=StaffStatusSerializer, responses={200: StaffMemberSerializer})
    def post(self, request, pk):
        member = _annotated_org_staff(request.user.organization).filter(id=pk).first()
        if member is None:
            return Response({'detail': 'Staff member not found.'}, status=status.HTTP_404_NOT_FOUND)

        serializer = StaffStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        next_active = bool(serializer.validated_data['is_active'])

        if member.id == request.user.id and not next_active:
            return Response(
                {'detail': 'You cannot deactivate your own active account.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if member.role == User.Role.OWNER and request.user.role != User.Role.OWNER:
            return Response(
                {'detail': 'Only a Business Owner can deactivate or reactivate an Owner.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        if member.role == User.Role.OWNER and not next_active:
            active_owners = User.objects.filter(
                organization=request.user.organization,
                role=User.Role.OWNER,
                is_active=True,
            ).count()
            if active_owners <= 1:
                return Response(
                    {'detail': 'At least one active Business Owner must remain.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        member.is_active = next_active
        member.save(update_fields=['is_active'])

        refreshed = _annotated_org_staff(request.user.organization).get(id=member.id)
        return Response(StaffMemberSerializer(refreshed).data, status=status.HTTP_200_OK)


class OrgStaffInviteView(APIView):
    """Owner/Store Manager invites a new staff member to the organization via Brevo SMTP."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(request=StaffInviteInputSerializer, responses={201: StaffInvitationSerializer})
    def post(self, request):
        serializer = StaffInviteInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        email = data['email'].strip().lower()

        if User.objects.filter(email__iexact=email).exists():
            return Response(
                {'detail': 'A DukaSync account with this email already exists.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if StaffInvitation.objects.filter(
            organization=request.user.organization,
            email__iexact=email,
            accepted_at__isnull=True,
        ).exists():
            return Response(
                {'detail': 'A pending invitation for this email already exists. Use Resend / Renew instead.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        matched_branches = []
        if 'assigned_branch_codes' in data:
            matched_branches, missing_codes = _resolve_assigned_branches_input(
                request.user.organization,
                data['assigned_branch_codes'],
            )
            if missing_codes:
                return Response(
                    {'detail': f'Unknown branch code(s): {", ".join(missing_codes)}'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        invitation = StaffInvitation.objects.create(
            organization=request.user.organization,
            email=email,
            full_name=data['full_name'].strip(),
            role=data['role'],
            invited_by=request.user,
            expires_at=timezone.now() + timedelta(hours=72),
        )
        if matched_branches:
            invitation.assigned_branches.set(matched_branches)
        email_sent, _ = send_staff_invite_email(invitation)
        payload = StaffInvitationSerializer(
            invitation,
            context={'include_invite_link': True},
        ).data
        payload['email_sent'] = email_sent
        return Response(payload, status=status.HTTP_201_CREATED)


class OrgStaffInviteResendView(APIView):
    """Resends a pending invitation email; if expired, rotates the token & extends expiry by 72h."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(responses={200: StaffInvitationSerializer})
    def post(self, request, pk):
        invitation = StaffInvitation.objects.filter(
            id=pk,
            organization=request.user.organization,
            accepted_at__isnull=True,
        ).first()
        if invitation is None:
            return Response(
                {'detail': 'Pending invitation not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        renewed = False
        if not invitation.is_valid():
            invitation.token = uuid.uuid4()
            invitation.expires_at = timezone.now() + timedelta(hours=72)
            invitation.save(update_fields=['token', 'expires_at'])
            renewed = True

        email_sent, _ = send_staff_invite_email(invitation)
        payload = StaffInvitationSerializer(
            invitation,
            context={'include_invite_link': True},
        ).data
        payload['email_sent'] = email_sent
        payload['renewed'] = renewed
        return Response(payload, status=status.HTTP_200_OK)


class OrgStaffInviteRevokeView(APIView):
    """Cancels/deletes a pending staff invitation so the link can no longer be accepted."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def delete(self, request, pk):
        invitation = StaffInvitation.objects.filter(
            id=pk,
            organization=request.user.organization,
            accepted_at__isnull=True,
        ).first()
        if invitation is None:
            return Response(
                {'detail': 'Pending invitation not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        email = invitation.email
        invitation.delete()
        return Response(
            {'status': 'revoked', 'detail': f'Invitation for {email} cancelled.'},
            status=status.HTTP_200_OK,
        )


class AcceptInviteView(APIView):
    """Accepts a StaffInvitation token, creates the verified staff user, and returns JWT tokens."""

    permission_classes = [AllowAny]

    @extend_schema(request=AcceptInviteSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = AcceptInviteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        invitation = (
            StaffInvitation.objects.select_related('organization')
            .prefetch_related('assigned_branches')
            .filter(token=data['token'])
            .first()
        )
        if invitation is None or not invitation.is_valid():
            return Response(
                {'detail': 'Invitation link is invalid or expired.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if User.objects.filter(email__iexact=invitation.email).exists():
            return Response(
                {'detail': 'An account with this invited email already exists.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user = User.objects.create_user(
                email=invitation.email,
                password=data['password'],
                full_name=invitation.full_name,
                phone=data.get('phone', '').strip(),
                organization=invitation.organization,
                role=invitation.role,
                is_email_verified=True,
                is_active=True,
            )
            assigned = list(invitation.assigned_branches.all())
            if assigned:
                user.assigned_branches.set(assigned)
            if data.get('offline_pin'):
                user.set_offline_pin(data['offline_pin'])
                user.save(update_fields=['offline_pin_hash'])
            invitation.accepted_at = timezone.now()
            invitation.save(update_fields=['accepted_at'])

        return Response(build_auth_response(user), status=status.HTTP_200_OK)


class OrgBranchListCreateView(APIView):
    """Lists branches in the user's organization or creates a new branch + default register."""

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsManagerOrOwner()]
        return [IsOrgMember()]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        branches = Branch.objects.filter(organization=request.user.organization).order_by('code')
        return Response({'results': BranchSerializer(branches, many=True).data})

    @extend_schema(request=BranchCreateSerializer, responses={201: BranchSerializer})
    def post(self, request):
        serializer = BranchCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        org = request.user.organization
        code = data['code'].strip().upper()

        if Branch.objects.filter(organization=org, code=code).exists():
            return Response(
                {'detail': f'Branch code "{code}" already exists in {org.name}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            branch = Branch.objects.create(
                organization=org,
                code=code,
                name=data['name'].strip(),
                branch_type=data['branch_type'],
                kra_pin=org.kra_pin or 'P051000000Z',
                etims_cu_serial=data.get('etims_cu_serial') or f'KRA-OSCU-{uuid.uuid4().hex[:6].upper()}',
                mpesa_till_number=data.get('mpesa_till_number') or '800100',
                location_description=data.get('location_description', ''),
                phone_contact=data.get('phone_contact', ''),
                is_active=True,
            )
            prefix = code.split('-')[0]
            terminal_code = f'POS-{prefix}-{PosTerminal.objects.filter(organization=org).count() + 1:02d}'
            PosTerminal.objects.create(
                organization=org,
                branch=branch,
                terminal_code=terminal_code,
                name=f'{branch.name} Counter',
                device_platform=(
                    PosTerminal.DevicePlatform.FLUTTER_VAN_HANDHELD
                    if branch.branch_type == Branch.BranchType.MOBILE_VAN
                    else PosTerminal.DevicePlatform.WEB_REGISTER
                ),
                operator_name=request.user.full_name,
            )

        return Response(BranchSerializer(branch).data, status=status.HTTP_201_CREATED)


def _serialize_org_product(product: Product, qty_on_hand: int = 0) -> dict:
    return {
        'id': str(product.id),
        'sku': product.sku,
        'barcode': product.barcode,
        'name': product.name,
        'category_code': product.category.code,
        'category_name': product.category.name,
        'unit_of_measure': product.unit_of_measure,
        'tax_category': product.tax_category,
        'tax_rate_percent': float(product.tax_rate_percent),
        'cost_price_ksh': float(product.cost_price_ksh),
        'retail_price_ksh': float(product.retail_price_ksh),
        'wholesale_price_ksh': float(product.wholesale_price_ksh),
        'reorder_threshold': product.reorder_threshold,
        'is_active': product.is_active,
        'quantity_on_hand': qty_on_hand,
    }


class OrgProductListCreateView(APIView):
    """Allows Store Managers / Owners to list and add SKUs into their organization's catalog."""

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsManagerOrOwner()]
        return [IsOrgMember()]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        org = request.user.organization
        include_inactive = request.query_params.get('include_inactive', '').lower() in ('1', 'true', 'yes')
        qs = Product.objects.filter(organization=org).select_related('category').order_by('-is_active', 'sku')
        if not include_inactive:
            qs = qs.filter(is_active=True)

        branch_code = request.query_params.get('branch', '').strip()
        inv_map: dict = {}
        if branch_code:
            branch = Branch.objects.filter(organization=org, code=branch_code).first()
            if branch is not None:
                inv_map = {
                    inv.product_id: inv.quantity_on_hand
                    for inv in BranchInventory.objects.filter(organization=org, branch=branch)
                }

        return Response(
            {
                'results': [_serialize_org_product(p, inv_map.get(p.id, 0)) for p in qs],
            }
        )

    @extend_schema(request=OrgProductCreateSerializer, responses={201: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = OrgProductCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        org = request.user.organization
        sku = data['sku'].strip().upper()
        barcode = (data.get('barcode') or f'616{uuid.uuid4().int % 10**10:010d}').strip()

        if Product.objects.filter(organization=org, sku=sku).exists():
            return Response(
                {'detail': f'SKU "{sku}" already exists in your catalog.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if Product.objects.filter(organization=org, barcode=barcode).exists():
            return Response(
                {'detail': f'Barcode "{barcode}" already exists in your catalog.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cat_code = data['category_code'].strip().upper()
        category = Category.objects.filter(organization=org, code=cat_code).first()
        if category is None:
            category = Category.objects.create(
                organization=org,
                code=cat_code,
                name=cat_code.title(),
                accent_hex='#F59E0B',
                display_order=Category.objects.filter(organization=org).count() + 1,
            )

        with transaction.atomic():
            wholesale = data.get('wholesale_price_ksh') or data['retail_price_ksh']
            product = Product.objects.create(
                organization=org,
                sku=sku,
                barcode=barcode,
                name=data['name'].strip(),
                category=category,
                unit_of_measure=data['unit_of_measure'].strip().upper(),
                tax_category=data['tax_category'],
                tax_rate_percent=data['tax_rate_percent'],
                cost_price_ksh=data['cost_price_ksh'],
                retail_price_ksh=data['retail_price_ksh'],
                wholesale_price_ksh=wholesale,
                reorder_threshold=data['reorder_threshold'],
            )
            org_branches = list(Branch.objects.filter(organization=org, is_active=True))
            target_code = data.get('branch_code', '').strip()
            initial_qty = int(data['initial_quantity'])

            for branch in org_branches:
                qty = initial_qty if (not target_code or branch.code == target_code) else 0
                BranchInventory.objects.create(
                    organization=org,
                    branch=branch,
                    product=product,
                    quantity_on_hand=qty,
                )
                if qty > 0:
                    StockMovement.objects.create(
                        organization=org,
                        branch=branch,
                        product=product,
                        movement_type=StockMovement.MovementType.INBOUND_GRN,
                        quantity_delta=qty,
                        balance_before=0,
                        balance_after=qty,
                        reference_code=f'OPENING-{sku}',
                        notes='Opening stock upon SKU creation',
                        recorded_by=request.user.full_name,
                        recorded_by_user=request.user,
                    )

        return Response(
            _serialize_org_product(product, initial_qty if target_code else 0),
            status=status.HTTP_201_CREATED,
        )


class OrgProductDetailView(APIView):
    """Edit product metadata/pricing/tax and optionally apply an audited branch stock count correction."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(request=OrgProductUpdateSerializer, responses={200: OpenApiTypes.OBJECT})
    def patch(self, request, pk):
        org = request.user.organization
        product = (
            Product.objects.select_related('category')
            .filter(id=pk, organization=org)
            .first()
        )
        if product is None:
            return Response({'detail': 'Product SKU not found.'}, status=status.HTTP_404_NOT_FOUND)

        serializer = OrgProductUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            updated_fields: list[str] = []
            if 'name' in data and data['name'].strip():
                product.name = data['name'].strip()
                updated_fields.append('name')
            if 'category_code' in data and data['category_code'].strip():
                cat_code = data['category_code'].strip().upper()
                category = Category.objects.filter(organization=org, code=cat_code).first()
                if category is None:
                    category = Category.objects.create(
                        organization=org,
                        code=cat_code,
                        name=cat_code.title(),
                        accent_hex='#F59E0B',
                        display_order=Category.objects.filter(organization=org).count() + 1,
                    )
                product.category = category
                updated_fields.append('category')
            if 'unit_of_measure' in data and data['unit_of_measure'].strip():
                product.unit_of_measure = data['unit_of_measure'].strip().upper()
                updated_fields.append('unit_of_measure')
            if 'tax_category' in data:
                product.tax_category = data['tax_category']
                updated_fields.append('tax_category')
            if 'tax_rate_percent' in data:
                product.tax_rate_percent = data['tax_rate_percent']
                updated_fields.append('tax_rate_percent')
            if 'cost_price_ksh' in data:
                product.cost_price_ksh = data['cost_price_ksh']
                updated_fields.append('cost_price_ksh')
            if 'retail_price_ksh' in data:
                product.retail_price_ksh = data['retail_price_ksh']
                updated_fields.append('retail_price_ksh')
            if 'wholesale_price_ksh' in data:
                product.wholesale_price_ksh = data['wholesale_price_ksh']
                updated_fields.append('wholesale_price_ksh')
            if 'reorder_threshold' in data:
                product.reorder_threshold = data['reorder_threshold']
                updated_fields.append('reorder_threshold')
            if 'is_active' in data:
                product.is_active = bool(data['is_active'])
                updated_fields.append('is_active')

            if updated_fields:
                product.save(update_fields=updated_fields)

            current_qty = 0
            branch_code = data.get('branch_code', '').strip()
            if 'adjusted_quantity' in data:
                branch = (
                    Branch.objects.filter(organization=org, code=branch_code).first()
                    if branch_code
                    else Branch.objects.filter(organization=org, is_active=True).order_by('code').first()
                )
                if branch is None:
                    return Response(
                        {'detail': 'Target branch not found for stock correction.'},
                        status=status.HTTP_404_NOT_FOUND,
                    )
                inv, _ = BranchInventory.objects.select_for_update().get_or_create(
                    branch=branch,
                    product=product,
                    defaults={
                        'organization': org,
                        'quantity_on_hand': 0,
                        'reserved_quantity': 0,
                        'version': 1,
                    },
                )
                before_qty = inv.quantity_on_hand
                target_qty = int(data['adjusted_quantity'])
                delta = target_qty - before_qty
                if delta != 0:
                    inv.quantity_on_hand = target_qty
                    inv.version += 1
                    inv.save(update_fields=['quantity_on_hand', 'version', 'updated_at'])
                    reason = data.get('adjustment_reason', '').strip() or 'Manual physical stock count correction'
                    StockMovement.objects.create(
                        organization=org,
                        branch=branch,
                        product=product,
                        terminal=None,
                        movement_type=StockMovement.MovementType.DAMAGE_ADJUST,
                        quantity_delta=delta,
                        balance_before=before_qty,
                        balance_after=target_qty,
                        reference_code=f'ADJ-{product.sku}',
                        client_tx_id='',
                        notes=reason,
                        recorded_by=request.user.full_name,
                        recorded_by_user=request.user,
                    )
                current_qty = inv.quantity_on_hand
            elif branch_code:
                inv = BranchInventory.objects.filter(
                    organization=org,
                    branch__code=branch_code,
                    product=product,
                ).first()
                current_qty = inv.quantity_on_hand if inv else 0

        return Response(_serialize_org_product(product, current_qty), status=status.HTTP_200_OK)
