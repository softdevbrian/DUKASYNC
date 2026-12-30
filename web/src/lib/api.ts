import {
  cacheCatalogLocally,
  getLocalCatalog,
  removeSyncedFromOutbox,
  saveLocalReceipt,
} from './offline-db';
import type {
  AuthConfigResponse,
  AuthSessionResponse,
  Branch,
  CatalogBootstrapResponse,
  ConflictStatus,
  DemoPersonaKey,
  GoodsReceivedNote,
  OrgProductRecord,
  OrgStaffResponse,
  QueuedSaleTransaction,
  SaleTransactionRecord,
  StaffInvitationRecord,
  StockConflictIncident,
  StockMovement,
  StockMovementPageResponse,
  StockMovementPageSize,
  StockMovementSortOrder,
  StockTransferRecord,
  Supplier,
  SyncBatchLog,
  SystemOverviewResponse,
  UserRole,
} from './types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:8000/api/v1';

const ACCESS_KEY = 'dukasync_access_token';
const REFRESH_KEY = 'dukasync_refresh_token';
const SESSION_CACHE_KEY = 'dukasync_session_cache';

export class ApiError extends Error {
  status: number;
  code?: string;
  email?: string;

  constructor(message: string, status: number, code?: string, email?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.email = email;
  }
}

export function getStoredTokens(): { access: string | null; refresh: string | null } {
  if (typeof window === 'undefined') return { access: null, refresh: null };
  return {
    access: window.localStorage.getItem(ACCESS_KEY),
    refresh: window.localStorage.getItem(REFRESH_KEY),
  };
}

export function setStoredTokens(access: string | null, refresh?: string | null): void {
  if (typeof window === 'undefined') return;
  if (access) {
    window.localStorage.setItem(ACCESS_KEY, access);
  } else {
    window.localStorage.removeItem(ACCESS_KEY);
  }
  if (refresh !== undefined) {
    if (refresh) {
      window.localStorage.setItem(REFRESH_KEY, refresh);
    } else {
      window.localStorage.removeItem(REFRESH_KEY);
    }
  }
}

export function saveCachedSessionSnapshot(snapshot: Omit<AuthSessionResponse, 'access' | 'refresh'> | null): void {
  if (typeof window === 'undefined') return;
  if (snapshot) {
    window.localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(snapshot));
  } else {
    window.localStorage.removeItem(SESSION_CACHE_KEY);
  }
}

export function loadCachedSessionSnapshot(): Omit<AuthSessionResponse, 'access' | 'refresh'> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Omit<AuthSessionResponse, 'access' | 'refresh'>) : null;
  } catch {
    return null;
  }
}

let refreshInFlight: Promise<string | null> | null = null;
let onAuthExpiredHandler: (() => void) | null = null;

export function registerAuthExpiredHandler(handler: (() => void) | null): void {
  onAuthExpiredHandler = handler;
}

async function attemptTokenRefresh(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  const { refresh } = getStoredTokens();
  if (!refresh) return null;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/token/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh }),
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as { access: string; refresh?: string };
      setStoredTokens(data.access, data.refresh ?? refresh);
      return data.access;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function parseError(response: Response): Promise<ApiError> {
  let detail = `HTTP ${response.status}`;
  let code: string | undefined;
  let email: string | undefined;

  try {
    const text = await response.text();
    if (text) {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed.detail === 'string') {
        detail = parsed.detail;
      } else {
        const firstVal = Object.values(parsed)[0];
        if (Array.isArray(firstVal) && typeof firstVal[0] === 'string') {
          detail = firstVal[0];
        } else if (typeof firstVal === 'string') {
          detail = firstVal;
        } else {
          detail = text;
        }
      }
      if (typeof parsed.code === 'string') code = parsed.code;
      if (typeof parsed.email === 'string') email = parsed.email;
    }
  } catch {
    // fallback already set
  }
  return new ApiError(detail, response.status, code, email);
}

interface ApiFetchOptions extends RequestInit {
  skipAuth?: boolean;
}

async function apiFetch<T>(path: string, init?: ApiFetchOptions): Promise<T> {
  const { skipAuth, ...fetchInit } = init ?? {};
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((fetchInit.headers as Record<string, string>) ?? {}),
  };

  if (!skipAuth) {
    const { access } = getStoredTokens();
    if (access) {
      headers.Authorization = `Bearer ${access}`;
    }
  }

  let response = await fetch(`${API_BASE_URL}${path}`, {
    ...fetchInit,
    headers,
    cache: 'no-store',
  });

  if (response.status === 401 && !skipAuth) {
    const newAccess = await attemptTokenRefresh();
    if (newAccess) {
      headers.Authorization = `Bearer ${newAccess}`;
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...fetchInit,
        headers,
        cache: 'no-store',
      });
    } else if (onAuthExpiredHandler) {
      onAuthExpiredHandler();
    }
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  return (await response.json()) as T;
}

// ---------------------------------------------------------------------------
// Authentication, Multi-Tenant Onboarding & Brevo Email Endpoints
// ---------------------------------------------------------------------------

export async function fetchAuthConfig(): Promise<AuthConfigResponse> {
  return apiFetch<AuthConfigResponse>('/auth/config/', { skipAuth: true });
}

export async function registerBusiness(payload: {
  full_name: string;
  email: string;
  password: string;
  phone?: string;
  business_name: string;
  kra_pin?: string;
  branch_name?: string;
  branch_location?: string;
  mpesa_till_number?: string;
  seed_starter_catalog?: boolean;
}): Promise<{
  status: string;
  email: string;
  organization_name: string;
  email_sent: boolean;
  message: string;
}> {
  return apiFetch('/auth/register/', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

export async function verifyEmailApi(payload: {
  token?: string;
  email?: string;
  code?: string;
}): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>('/auth/verify-email/', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

export async function resendVerificationApi(email: string): Promise<{
  status: string;
  email_sent: boolean;
  message: string;
}> {
  return apiFetch('/auth/resend-verification/', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipAuth: true,
  });
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>('/auth/login/', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
    skipAuth: true,
  });
}

export async function loginWithDemo(
  persona: DemoPersonaKey = 'manager'
): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>('/auth/demo-login/', {
    method: 'POST',
    body: JSON.stringify({ persona }),
    skipAuth: true,
  });
}

export async function fetchCurrentSession(): Promise<Omit<AuthSessionResponse, 'access' | 'refresh'>> {
  return apiFetch('/auth/me/');
}

export async function requestPasswordResetApi(email: string): Promise<{ message: string }> {
  return apiFetch('/auth/password-reset/', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipAuth: true,
  });
}

export async function confirmPasswordResetApi(payload: {
  uid: string;
  token: string;
  new_password: string;
}): Promise<{ message: string }> {
  return apiFetch('/auth/password-reset-confirm/', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

export async function acceptInviteApi(payload: {
  token: string;
  password: string;
  phone?: string;
  offline_pin?: string;
}): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>('/auth/accept-invite/', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

export async function fetchOrgStaff(): Promise<OrgStaffResponse> {
  return apiFetch<OrgStaffResponse>('/org/staff/');
}

export async function inviteStaffApi(payload: {
  email: string;
  full_name: string;
  role: UserRole;
  assigned_branch_codes?: string[];
}): Promise<StaffInvitationRecord> {
  return apiFetch<StaffInvitationRecord>('/org/staff/invite/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resendStaffInviteApi(
  invitationId: string
): Promise<StaffInvitationRecord> {
  return apiFetch<StaffInvitationRecord>(
    `/org/staff/invitations/${invitationId}/resend/`,
    { method: 'POST' }
  );
}

export async function revokeStaffInviteApi(
  invitationId: string
): Promise<{ status: string; detail: string }> {
  return apiFetch(`/org/staff/invitations/${invitationId}/`, {
    method: 'DELETE',
  });
}

export async function updateStaffMemberApi(
  userId: string,
  payload: {
    full_name?: string;
    phone?: string;
    role?: UserRole;
    assigned_branch_codes?: string[];
  }
): Promise<AuthSessionResponse['user']> {
  return apiFetch(`/org/staff/${userId}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function setStaffStatusApi(
  userId: string,
  isActive: boolean
): Promise<AuthSessionResponse['user']> {
  return apiFetch(`/org/staff/${userId}/status/`, {
    method: 'POST',
    body: JSON.stringify({ is_active: isActive }),
  });
}

export async function createBranchApi(payload: {
  code: string;
  name: string;
  branch_type: 'RETAIL_DEPOT' | 'MOBILE_VAN';
  location_description?: string;
  mpesa_till_number?: string;
}): Promise<Branch> {
  return apiFetch<Branch>('/org/branches/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createProductApi(payload: {
  sku: string;
  barcode?: string;
  name: string;
  category_code: string;
  unit_of_measure: string;
  tax_category: 'A' | 'E' | 'Z' | 'X';
  tax_rate_percent: number;
  cost_price_ksh: number;
  retail_price_ksh: number;
  wholesale_price_ksh?: number;
  reorder_threshold?: number;
  initial_quantity: number;
  branch_code?: string;
}): Promise<OrgProductRecord> {
  return apiFetch('/org/products/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchOrgProducts(
  branchCode?: string,
  includeInactive = true
): Promise<OrgProductRecord[]> {
  const params = new URLSearchParams();
  if (branchCode) params.set('branch', branchCode);
  if (includeInactive) params.set('include_inactive', '1');
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<{ results: OrgProductRecord[] }>(`/org/products/${qs}`);
  return res.results;
}

export async function updateOrgProductApi(
  productId: string,
  payload: {
    name?: string;
    category_code?: string;
    unit_of_measure?: string;
    tax_category?: 'A' | 'E' | 'Z' | 'X';
    tax_rate_percent?: number;
    cost_price_ksh?: number;
    retail_price_ksh?: number;
    wholesale_price_ksh?: number;
    reorder_threshold?: number;
    is_active?: boolean;
    branch_code?: string;
    adjusted_quantity?: number;
    adjustment_reason?: string;
  }
): Promise<OrgProductRecord> {
  return apiFetch<OrgProductRecord>(`/org/products/${productId}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// ---------------------------------------------------------------------------
// Tenant-Scoped POS, Inventory, eTIMS & Procurement Endpoints
// ---------------------------------------------------------------------------

export async function fetchSystemOverview(
  branchCode?: string
): Promise<SystemOverviewResponse> {
  const qs = branchCode ? `?branch=${encodeURIComponent(branchCode)}` : '';
  return apiFetch<SystemOverviewResponse>(`/system/overview/${qs}`);
}

export async function fetchCatalogBootstrap(
  branchCode = '',
  forceOffline = false
): Promise<{ data: CatalogBootstrapResponse; fromCache: boolean }> {
  const browserOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  if (!forceOffline && !browserOffline) {
    try {
      const qs = branchCode ? `?branch=${encodeURIComponent(branchCode)}` : '';
      const data = await apiFetch<CatalogBootstrapResponse>(`/catalog/bootstrap/${qs}`);
      await cacheCatalogLocally(data.branch.code, data.categories, data.products);
      return { data, fromCache: false };
    } catch {
      // Fall through to IndexedDB snapshot if backend is unreachable
    }
  }

  const cached = branchCode ? await getLocalCatalog(branchCode) : null;
  if (cached) {
    const snap = loadCachedSessionSnapshot();
    const matchedBranch =
      snap?.branches.find((b) => b.code === branchCode) ?? snap?.branches[0];
    return {
      data: {
        branch: matchedBranch ?? {
          id: 'local-cache',
          code: branchCode,
          name: `${branchCode} (Cached Offline)`,
          branch_type: 'RETAIL_DEPOT',
          kra_pin: snap?.organization?.kra_pin || 'P051000000Z',
          etims_cu_serial: 'OFFLINE-LOCAL-CU',
          mpesa_till_number: '800100',
          location_description: 'Cached Offline Snapshot',
          phone_contact: '',
          is_active: true,
        },
        categories: cached.categories,
        products: cached.products,
      },
      fromCache: true,
    };
  }

  throw new Error('Network offline and no local IndexedDB catalog cached for this branch yet.');
}

export async function syncOutboxBatch(
  branchCode: string,
  terminalCode: string,
  transactions: QueuedSaleTransaction[],
  removeFromIndexedDb = true
): Promise<{
  batch: SyncBatchLog;
  sales: SaleTransactionRecord[];
  conflicts: StockConflictIncident[];
}> {
  const result = await apiFetch<{
    batch: SyncBatchLog;
    sales: SaleTransactionRecord[];
    conflicts: StockConflictIncident[];
  }>('/sync/outbox/', {
    method: 'POST',
    body: JSON.stringify({
      branch_code: branchCode,
      terminal_code: terminalCode,
      transactions,
    }),
  });

  for (const sale of result.sales) {
    await saveLocalReceipt(sale);
  }
  if (removeFromIndexedDb) {
    await removeSyncedFromOutbox(result.sales.map((s) => s.client_tx_id));
  }

  return result;
}

export async function fetchSales(branchCode?: string): Promise<SaleTransactionRecord[]> {
  const qs = branchCode ? `?branch=${encodeURIComponent(branchCode)}` : '';
  const res = await apiFetch<{ results: SaleTransactionRecord[] }>(`/sales/${qs}`);
  return res.results;
}

export async function fetchStockMovements(branchCode?: string): Promise<StockMovement[]> {
  const qs = branchCode ? `?branch=${encodeURIComponent(branchCode)}` : '';
  const res = await apiFetch<{ results: StockMovement[] }>(`/catalog/movements/${qs}`);
  return res.results;
}

export async function fetchStockMovementsPage(params: {
  branchCode: string;
  movementType?: string;
  searchQuery?: string;
  sort?: StockMovementSortOrder;
  page?: number;
  pageSize?: StockMovementPageSize;
}): Promise<StockMovementPageResponse> {
  const qs = new URLSearchParams();
  qs.set('branch', params.branchCode);
  if (params.movementType && params.movementType !== 'ALL') {
    qs.set('movement_type', params.movementType);
  }
  const trimmedQ = params.searchQuery?.trim();
  if (trimmedQ) qs.set('q', trimmedQ);
  qs.set('sort', params.sort ?? 'newest');
  qs.set('page', String(params.page ?? 1));
  qs.set('page_size', String(params.pageSize ?? 25));
  return apiFetch<StockMovementPageResponse>(`/catalog/movements/?${qs.toString()}`);
}

export async function fetchStockConflicts(
  branchCode?: string
): Promise<StockConflictIncident[]> {
  const qs = branchCode ? `?branch=${encodeURIComponent(branchCode)}` : '';
  const res = await apiFetch<{ results: StockConflictIncident[] }>(`/sync/conflicts/${qs}`);
  return res.results;
}

export async function resolveStockConflictApi(
  incidentId: string,
  resolutionAction: Exclude<ConflictStatus, 'OPEN_CONFLICT'>,
  notes: string,
  resolvedBy = 'Store Manager'
): Promise<StockConflictIncident> {
  return apiFetch<StockConflictIncident>(`/sync/conflicts/${incidentId}/resolve/`, {
    method: 'POST',
    body: JSON.stringify({
      resolution_action: resolutionAction,
      notes,
      resolved_by: resolvedBy,
    }),
  });
}

export async function triggerMpesaStkPush(
  phone: string,
  amountKsh: number,
  branchCode?: string
): Promise<{
  checkout_request_id: string;
  customer_message: string;
  simulated_mpesa_receipt_code: string;
}> {
  return apiFetch('/mpesa/stk-push/', {
    method: 'POST',
    body: JSON.stringify({
      phone,
      amount_ksh: amountKsh,
      branch_code: branchCode || '',
    }),
  });
}

export async function fetchSuppliers(): Promise<Supplier[]> {
  const res = await apiFetch<{ results: Supplier[] }>('/procurement/suppliers/');
  return res.results;
}

export async function fetchGrns(branchCode?: string): Promise<GoodsReceivedNote[]> {
  const qs = branchCode ? `?branch=${encodeURIComponent(branchCode)}` : '';
  const res = await apiFetch<{ results: GoodsReceivedNote[] }>(`/procurement/grns/${qs}`);
  return res.results;
}

export async function createGrn(payload: {
  branch_code: string;
  supplier_code: string;
  supplier_invoice_no: string;
  received_by: string;
  notes: string;
  items: { sku: string; quantity_received: number; unit_cost_ksh?: number }[];
}): Promise<GoodsReceivedNote> {
  return apiFetch<GoodsReceivedNote>('/procurement/grns/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchStockTransfers(
  branchCode?: string
): Promise<StockTransferRecord[]> {
  const qs = branchCode ? `?branch=${encodeURIComponent(branchCode)}` : '';
  const res = await apiFetch<{ results: StockTransferRecord[] }>(
    `/procurement/transfers/${qs}`
  );
  return res.results;
}

export async function createStockTransfer(payload: {
  source_branch_code: string;
  destination_branch_code: string;
  notes: string;
  items: { sku: string; quantity: number }[];
}): Promise<StockTransferRecord> {
  return apiFetch<StockTransferRecord>('/procurement/transfers/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function triggerDemoConflictApi(): Promise<{
  message: string;
  conflicts_created: StockConflictIncident[];
}> {
  return apiFetch('/demo/simulate-conflict/', { method: 'POST' });
}

export async function resetDemoStateApi(): Promise<{ status: string; message: string }> {
  return apiFetch('/demo/reset/', { method: 'POST' });
}
