from decimal import Decimal

from django.db.models import F, Sum
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsOrgMember
from apps.accounts.utils import get_user_allowed_branches, resolve_org_branch
from apps.catalog.models import BranchInventory
from apps.pos_sync.models import SaleTransaction, StockConflictIncident, SyncBatchLog
from apps.pos_sync.serializers import SyncBatchLogSerializer

from .models import Branch, PosTerminal
from .serializers import BranchSerializer, PosTerminalSerializer


class SystemOverviewView(APIView):
    """Returns active branches, terminals, KPI summary metrics, and recent outbox batch logs for the tenant."""

    permission_classes = [IsOrgMember]

    @extend_schema(
        summary='System overview, branches, terminals, and live sync KPIs',
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        org = request.user.organization
        active_branch = resolve_org_branch(org, request.query_params.get('branch'), user=request.user)

        branches = get_user_allowed_branches(request.user)
        terminals = PosTerminal.objects.filter(
            organization=org,
            branch__in=branches,
        ).select_related('branch')
        branch_sales = SaleTransaction.objects.filter(organization=org, branch=active_branch)

        revenue_agg = branch_sales.aggregate(total=Sum('grand_total_ksh'))
        total_revenue = revenue_agg['total'] or Decimal('0.00')
        etims_signed_count = branch_sales.filter(
            etims_status=SaleTransaction.EtimsStatus.ETIMS_SIGNED
        ).count()
        offline_queued_count = branch_sales.filter(
            etims_status=SaleTransaction.EtimsStatus.OFFLINE_QUEUED
        ).count()
        open_conflicts_count = StockConflictIncident.objects.filter(
            organization=org,
            branch=active_branch,
            status=StockConflictIncident.ConflictStatus.OPEN_CONFLICT,
        ).count()
        low_stock_count = BranchInventory.objects.filter(
            organization=org,
            branch=active_branch,
            quantity_on_hand__lte=F('product__reorder_threshold'),
        ).count()

        recent_batches = SyncBatchLog.objects.filter(
            organization=org,
            branch=active_branch,
        ).select_related('branch', 'terminal')[:10]

        return Response(
            {
                'active_branch': BranchSerializer(active_branch).data,
                'branches': BranchSerializer(branches, many=True).data,
                'terminals': PosTerminalSerializer(terminals, many=True).data,
                'kpis': {
                    'total_revenue_ksh': total_revenue,
                    'total_sales_count': branch_sales.count(),
                    'etims_signed_count': etims_signed_count,
                    'offline_queued_count': offline_queued_count,
                    'open_conflicts_count': open_conflicts_count,
                    'low_stock_count': low_stock_count,
                },
                'recent_sync_batches': SyncBatchLogSerializer(recent_batches, many=True).data,
            }
        )
