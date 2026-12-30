import math

from django.db.models import Q
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsFinanceOrManager, IsOrgMember
from apps.accounts.utils import resolve_org_branch
from apps.core.serializers import BranchSerializer

from .models import BranchInventory, Category, Product, StockMovement
from .serializers import (
    CategorySerializer,
    ProductWithInventorySerializer,
    StockMovementSerializer,
)


class CatalogBootstrapView(APIView):
    """Hydrates IndexedDB / Flutter SQLite local catalog strictly for the authenticated tenant."""

    permission_classes = [IsOrgMember]

    @extend_schema(
        summary='Bootstrap branch catalog & stock levels for offline-first POS',
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        org = request.user.organization
        branch = resolve_org_branch(org, request.query_params.get('branch'), user=request.user)

        categories = Category.objects.filter(organization=org)
        products = Product.objects.filter(organization=org, is_active=True).select_related('category')
        inventories = BranchInventory.objects.filter(
            organization=org,
            branch=branch,
        ).select_related('product')
        inventory_map = {inv.product_id: inv for inv in inventories}

        return Response(
            {
                'branch': BranchSerializer(branch).data,
                'categories': CategorySerializer(categories, many=True).data,
                'products': ProductWithInventorySerializer(
                    products,
                    many=True,
                    context={'inventory_map': inventory_map},
                ).data,
            }
        )


class StockMovementLedgerView(APIView):
    """Returns paginated, sortable append-only StockMovement audit entries for the tenant."""

    ALLOWED_PAGE_SIZES = (10, 15, 20, 25)
    DEFAULT_PAGE_SIZE = 25
    MAX_PAGE_SIZE = 25

    permission_classes = [IsFinanceOrManager]

    @extend_schema(
        summary='List immutable append-only StockMovement ledger entries (sorted & paginated)',
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        org = request.user.organization
        branch = resolve_org_branch(org, request.query_params.get('branch'), user=request.user)
        movement_type = (request.query_params.get('movement_type') or '').strip()
        search_q = (request.query_params.get('q') or '').strip()
        sort_param = (request.query_params.get('sort') or 'newest').strip().lower()

        if sort_param not in ('newest', 'oldest'):
            sort_param = 'newest'

        raw_page_size = request.query_params.get('page_size')
        try:
            parsed_size = int(raw_page_size) if raw_page_size is not None else self.DEFAULT_PAGE_SIZE
        except (TypeError, ValueError):
            parsed_size = self.DEFAULT_PAGE_SIZE
        if parsed_size not in self.ALLOWED_PAGE_SIZES:
            parsed_size = min(max(parsed_size, 1), self.MAX_PAGE_SIZE)
            if parsed_size not in self.ALLOWED_PAGE_SIZES:
                parsed_size = self.DEFAULT_PAGE_SIZE

        raw_page = request.query_params.get('page')
        try:
            page = max(1, int(raw_page)) if raw_page is not None else 1
        except (TypeError, ValueError):
            page = 1

        qs = StockMovement.objects.filter(
            organization=org,
            branch=branch,
        ).select_related('branch', 'product', 'terminal')

        if movement_type and movement_type.upper() != 'ALL':
            qs = qs.filter(movement_type=movement_type)

        if search_q:
            qs = qs.filter(
                Q(product__sku__icontains=search_q)
                | Q(product__name__icontains=search_q)
                | Q(reference_code__icontains=search_q)
                | Q(client_tx_id__icontains=search_q)
                | Q(notes__icontains=search_q)
            )

        if sort_param == 'oldest':
            qs = qs.order_by('created_at', 'id')
        else:
            qs = qs.order_by('-created_at', '-id')

        total_count = qs.count()
        total_pages = max(1, math.ceil(total_count / parsed_size)) if total_count > 0 else 1
        if page > total_pages:
            page = total_pages

        offset = (page - 1) * parsed_size
        page_rows = qs[offset : offset + parsed_size]

        return Response(
            {
                'branch_code': branch.code,
                'count': total_count,
                'page': page,
                'page_size': parsed_size,
                'total_pages': total_pages,
                'sort': sort_param,
                'results': StockMovementSerializer(page_rows, many=True).data,
            }
        )
