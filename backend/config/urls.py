from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.permissions import AllowAny

from apps.catalog.views import CatalogBootstrapView, StockMovementLedgerView
from apps.core.views import SystemOverviewView
from apps.pos_sync.views import (
    DemoResetView,
    DemoSimulateConflictView,
    MpesaStkPushView,
    OutboxSyncView,
    SaleListView,
    StockConflictListView,
    StockConflictResolveView,
)
from apps.procurement.views import (
    GrnListCreateView,
    StockTransferListCreateView,
    SupplierListView,
)

urlpatterns = [
    path('admin/', admin.site.urls),
    path(
        'api/schema/',
        SpectacularAPIView.as_view(permission_classes=[AllowAny]),
        name='schema',
    ),
    path(
        'api/docs/',
        SpectacularSwaggerView.as_view(url_name='schema', permission_classes=[AllowAny]),
        name='swagger-ui',
    ),
    # Authentication & Multi-Tenant Organization Onboarding
    path('', include('apps.accounts.urls')),
    # Core & System Telemetry
    path('api/v1/system/overview/', SystemOverviewView.as_view(), name='system-overview'),
    # Catalog & Append-Only Stock Ledger
    path('api/v1/catalog/bootstrap/', CatalogBootstrapView.as_view(), name='catalog-bootstrap'),
    path('api/v1/catalog/movements/', StockMovementLedgerView.as_view(), name='catalog-movements'),
    # Offline Outbox Sync, Sales, eTIMS, M-Pesa & Conflict Resolution
    path('api/v1/sales/', SaleListView.as_view(), name='sales-list'),
    path('api/v1/sync/outbox/', OutboxSyncView.as_view(), name='sync-outbox'),
    path('api/v1/sync/conflicts/', StockConflictListView.as_view(), name='sync-conflicts-list'),
    path(
        'api/v1/sync/conflicts/<uuid:pk>/resolve/',
        StockConflictResolveView.as_view(),
        name='sync-conflicts-resolve',
    ),
    path('api/v1/mpesa/stk-push/', MpesaStkPushView.as_view(), name='mpesa-stk-push'),
    path('api/v1/demo/simulate-conflict/', DemoSimulateConflictView.as_view(), name='demo-simulate-conflict'),
    path('api/v1/demo/reset/', DemoResetView.as_view(), name='demo-reset'),
    # Procurement & Goods Received Notes / Inter-Branch Transfers
    path('api/v1/procurement/suppliers/', SupplierListView.as_view(), name='procurement-suppliers'),
    path('api/v1/procurement/grns/', GrnListCreateView.as_view(), name='procurement-grns'),
    path('api/v1/procurement/transfers/', StockTransferListCreateView.as_view(), name='procurement-transfers'),
]
