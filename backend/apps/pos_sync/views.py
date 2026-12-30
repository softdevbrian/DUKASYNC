import uuid

from django.core.management import call_command
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import (
    CanOperatePos,
    IsDemoWorkspaceAndEnabled,
    IsManagerOrOwner,
    IsOrgMember,
)
from apps.accounts.utils import resolve_org_branch
from apps.catalog.models import BranchInventory, Product
from apps.core.models import Branch, PosTerminal

from .models import SaleTransaction, StockConflictIncident
from .mpesa_daraja import initiate_simulated_stk_push
from .serializers import (
    OutboxBatchRequestSerializer,
    ResolveConflictInputSerializer,
    SaleTransactionSerializer,
    StkPushInputSerializer,
    StockConflictIncidentSerializer,
    SyncBatchLogSerializer,
)
from .services import process_outbox_batch, resolve_stock_conflict


class SaleListView(APIView):
    """Lists committed sales and eTIMS OSCU fiscal receipt telemetry for a tenant branch."""

    permission_classes = [IsOrgMember]

    @extend_schema(
        summary='List POS sale transactions and KRA eTIMS fiscal telemetry',
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        org = request.user.organization
        branch = resolve_org_branch(org, request.query_params.get('branch'), user=request.user)

        qs = (
            SaleTransaction.objects.filter(organization=org, branch=branch)
            .select_related('branch', 'terminal')
            .prefetch_related('items')
        )
        etims_status = request.query_params.get('etims_status')
        if etims_status:
            qs = qs.filter(etims_status=etims_status)

        return Response(
            {
                'branch_code': branch.code,
                'count': qs.count(),
                'results': SaleTransactionSerializer(qs[:75], many=True).data,
            }
        )


class OutboxSyncView(APIView):
    """Idempotent offline-to-online batch outbox ingestion endpoint scoped to tenant."""

    permission_classes = [CanOperatePos]

    @extend_schema(
        request=OutboxBatchRequestSerializer,
        summary='Ingest offline POS outbox batch idempotently with conflict detection & eTIMS signing',
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = OutboxBatchRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        allowed_branch = resolve_org_branch(
            request.user.organization,
            data['branch_code'],
            user=request.user,
        )

        try:
            result = process_outbox_batch(
                organization=request.user.organization,
                branch_code=allowed_branch.code,
                terminal_code=data['terminal_code'],
                transactions_payload=data['transactions'],
                actor_user=request.user,
            )
        except Exception as exc:
            if exc.__class__.__name__ == 'DoesNotExist':
                return Response({'detail': str(exc)}, status=status.HTTP_404_NOT_FOUND)
            if isinstance(exc, ValueError):
                return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
            raise

        return Response(
            {
                'batch': SyncBatchLogSerializer(result['batch_log']).data,
                'sales': SaleTransactionSerializer(result['sales'], many=True).data,
                'conflicts': StockConflictIncidentSerializer(result['conflicts'], many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class StockConflictListView(APIView):
    """Lists multi-device offline stock oversell incidents strictly for the tenant."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(
        summary='List multi-device offline StockConflictIncident records',
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        org = request.user.organization
        branch = resolve_org_branch(org, request.query_params.get('branch'), user=request.user)

        qs = StockConflictIncident.objects.filter(
            organization=org,
            branch=branch,
        ).select_related('branch', 'product', 'triggering_sale', 'triggering_sale__terminal')
        status_filter = request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter)

        return Response(
            {
                'branch_code': branch.code,
                'count': qs.count(),
                'results': StockConflictIncidentSerializer(qs, many=True).data,
            }
        )


class StockConflictResolveView(APIView):
    """Resolves a StockConflictIncident (Manager/Owner only)."""

    permission_classes = [IsManagerOrOwner]

    @extend_schema(
        request=ResolveConflictInputSerializer,
        summary='Resolve a multi-device stock conflict incident',
        responses={200: StockConflictIncidentSerializer},
    )
    def post(self, request, pk):
        serializer = ResolveConflictInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            incident = resolve_stock_conflict(
                organization=request.user.organization,
                incident_id=pk,
                resolution_action=data['resolution_action'],
                notes=data['notes'],
                resolved_by=data.get('resolved_by') or request.user.full_name,
                actor_user=request.user,
            )
        except StockConflictIncident.DoesNotExist:
            return Response(
                {'detail': 'Conflict incident not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(StockConflictIncidentSerializer(incident).data, status=status.HTTP_200_OK)


class MpesaStkPushView(APIView):
    """Simulated M-Pesa Daraja 3.0 Express STK Push trigger."""

    permission_classes = [CanOperatePos]

    @extend_schema(
        request=StkPushInputSerializer,
        summary='Trigger simulated M-Pesa Daraja 3.0 STK Push',
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = StkPushInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        branch = resolve_org_branch(
            request.user.organization,
            data.get('branch_code'),
            user=request.user,
        )
        result = initiate_simulated_stk_push(
            phone=data['phone'],
            amount_ksh=data['amount_ksh'],
            till_number=branch.mpesa_till_number,
        )
        return Response(result, status=status.HTTP_200_OK)


class DemoSimulateConflictView(APIView):
    """
    1-Click Demo endpoint (enabled ONLY when ENABLE_DEMO_LOGIN=True & user is in demo org):
    simulates two competing offline terminals selling SKU-ELC-001 concurrently.
    """

    permission_classes = [IsDemoWorkspaceAndEnabled]

    @extend_schema(
        summary='1-Click Demo: Simulate competing dual-terminal offline oversell conflict',
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        org = request.user.organization
        branch = (
            Branch.objects.filter(
                organization=org,
                branch_type=Branch.BranchType.RETAIL_DEPOT,
                is_active=True,
            )
            .order_by('code')
            .first()
            or Branch.objects.filter(organization=org, is_active=True).order_by('code').first()
        )
        if branch is None:
            return Response({'detail': 'No active depot branch found.'}, status=status.HTTP_404_NOT_FOUND)

        cable = (
            Product.objects.filter(organization=org, sku='SKU-ELC-001').first()
            or Product.objects.filter(organization=org, is_active=True).order_by('sku').first()
        )
        if cable is None:
            return Response({'detail': 'No active product SKU found.'}, status=status.HTTP_404_NOT_FOUND)

        inv, _ = BranchInventory.objects.get_or_create(
            branch=branch,
            product=cable,
            defaults={'organization': org, 'quantity_on_hand': 3, 'reserved_quantity': 0, 'version': 1},
        )
        if inv.quantity_on_hand <= 0:
            inv.quantity_on_hand = 3
            inv.save(update_fields=['quantity_on_hand', 'updated_at'])
        available_before = inv.quantity_on_hand

        terminals = list(
            PosTerminal.objects.filter(organization=org, branch=branch).order_by('terminal_code')[:2]
        )
        term_1 = terminals[0].terminal_code if terminals else 'POS-01'
        term_2 = terminals[1].terminal_code if len(terminals) > 1 else term_1

        qty_counter_1 = available_before
        qty_counter_2 = 2
        now = timezone.now()

        res_1 = process_outbox_batch(
            organization=org,
            branch_code=branch.code,
            terminal_code=term_1,
            transactions_payload=[
                {
                    'client_tx_id': f'demo-c1-{uuid.uuid4()}',
                    'provisional_receipt_no': f'PROV-C1-{uuid.uuid4().hex[:5].upper()}',
                    'cashier_name': 'Mercy Wanjiku',
                    'customer_name': 'Kiambu Electrical Contractor A',
                    'payment_method': SaleTransaction.PaymentMethod.CASH,
                    'sync_origin': SaleTransaction.SyncOrigin.OFFLINE_OUTBOX_SYNC,
                    'client_created_at': now.isoformat(),
                    'items': [
                        {
                            'sku': cable.sku,
                            'quantity': qty_counter_1,
                            'expected_local_stock_before': available_before,
                        }
                    ],
                }
            ],
            actor_user=request.user,
        )

        res_2 = process_outbox_batch(
            organization=org,
            branch_code=branch.code,
            terminal_code=term_2,
            transactions_payload=[
                {
                    'client_tx_id': f'demo-c2-{uuid.uuid4()}',
                    'provisional_receipt_no': f'PROV-C2-{uuid.uuid4().hex[:5].upper()}',
                    'cashier_name': 'Grace Mwangi',
                    'customer_name': 'Ruaka Site Foreman B',
                    'payment_method': SaleTransaction.PaymentMethod.MPESA_OFFLINE_TILL,
                    'mpesa_receipt_code': f'SJK{uuid.uuid4().hex[:7].upper()}',
                    'sync_origin': SaleTransaction.SyncOrigin.OFFLINE_OUTBOX_SYNC,
                    'client_created_at': now.isoformat(),
                    'items': [
                        {
                            'sku': cable.sku,
                            'quantity': qty_counter_2,
                            'expected_local_stock_before': available_before,
                        }
                    ],
                }
            ],
            actor_user=request.user,
        )

        return Response(
            {
                'message': (
                    f'Simulated offline dual-terminal conflict on {cable.sku}: '
                    f'{term_1} sold {qty_counter_1} and {term_2} sold {qty_counter_2} '
                    f'against {available_before} in stock.'
                ),
                'pos_1_batch': SyncBatchLogSerializer(res_1['batch_log']).data,
                'pos_2_batch': SyncBatchLogSerializer(res_2['batch_log']).data,
                'conflicts_created': StockConflictIncidentSerializer(res_2['conflicts'], many=True).data,
            },
            status=status.HTTP_201_CREATED,
        )


class DemoResetView(APIView):
    """Resets ONLY the Demo organization baseline without touching other tenant workspaces."""

    permission_classes = [IsDemoWorkspaceAndEnabled]

    @extend_schema(
        summary='Reset Kiambu Builders Hardware & Field Van KBZ 419T demo database state',
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        call_command('seed_dukasync')
        return Response(
            {
                'status': 'reset_complete',
                'message': 'Kiambu Builders Hardware & Field Van KBZ 419T demo baseline restored.',
            },
            status=status.HTTP_200_OK,
        )
