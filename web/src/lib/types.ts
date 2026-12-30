export type BranchType = 'RETAIL_DEPOT' | 'MOBILE_VAN';
export type TaxCategory = 'A' | 'E' | 'Z' | 'X';
export type StockStatus = 'HEALTHY' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NEGATIVE_CONFLICT';
export type PaymentMethod =
  | 'CASH'
  | 'MPESA_STK'
  | 'MPESA_OFFLINE_TILL'
  | 'SPLIT_TENDER'
  | 'DUKA_CREDIT_TAB';
export type SyncOrigin = 'ONLINE_DIRECT' | 'OFFLINE_OUTBOX_SYNC';
export type EtimsStatus = 'OFFLINE_QUEUED' | 'ETIMS_SIGNED' | 'VOIDED';
export type ConflictStatus =
  | 'OPEN_CONFLICT'
  | 'RESOLVED_YARD_ADJUST'
  | 'RESOLVED_BACKORDER'
  | 'RESOLVED_CREDIT_NOTE';

export interface Branch {
  id: string;
  code: string;
  name: string;
  branch_type: BranchType;
  kra_pin: string;
  etims_cu_serial: string;
  mpesa_till_number: string;
  location_description: string;
  phone_contact: string;
  is_active: boolean;
}

export interface PosTerminal {
  id: string;
  terminal_code: string;
  name: string;
  branch_code: string;
  device_platform: 'WEB_REGISTER' | 'FLUTTER_TABLET' | 'FLUTTER_VAN_HANDHELD';
  operator_name: string;
  last_heartbeat_at: string;
  is_online: boolean;
  pending_outbox_count: number;
}

export interface Category {
  id: string;
  code: string;
  name: string;
  accent_hex: string;
  display_order: number;
}

export interface ProductWithStock {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category_code: string;
  category_name: string;
  category_accent_hex: string;
  unit_of_measure: string;
  tax_category: TaxCategory;
  tax_rate_percent: number;
  cost_price_ksh: number;
  retail_price_ksh: number;
  wholesale_price_ksh: number;
  reorder_threshold: number;
  quantity_on_hand: number;
  reserved_quantity: number;
  inventory_version: number;
  stock_status: StockStatus;
}

export interface StockMovement {
  id: string;
  branch_code: string;
  sku: string;
  product_name: string;
  terminal_code: string;
  movement_type: string;
  quantity_delta: number;
  balance_before: number;
  balance_after: number;
  reference_code: string;
  client_tx_id: string;
  notes: string;
  recorded_by: string;
  created_at: string;
}

export type StockMovementSortOrder = 'newest' | 'oldest';
export type StockMovementPageSize = 10 | 15 | 20 | 25;

export interface StockMovementPageResponse {
  branch_code: string;
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  sort: StockMovementSortOrder;
  results: StockMovement[];
}

export interface SaleLineItemPayload {
  sku: string;
  quantity: number;
  unit_price_ksh?: number;
  expected_local_stock_before?: number;
  product_name_snapshot?: string;
  tax_category_snapshot?: TaxCategory;
  line_net_ksh?: number;
  line_vat_ksh?: number;
  line_total_ksh?: number;
}

export interface QueuedSaleTransaction {
  client_tx_id: string;
  provisional_receipt_no: string;
  branch_code: string;
  terminal_code: string;
  cashier_name: string;
  customer_name: string;
  customer_phone: string;
  customer_kra_pin: string;
  payment_method: PaymentMethod;
  mpesa_receipt_code: string;
  amount_tendered_ksh: number;
  sync_origin: SyncOrigin;
  client_created_at: string;
  subtotal_net_ksh: number;
  total_vat_ksh: number;
  grand_total_ksh: number;
  items: SaleLineItemPayload[];
}

export interface SaleLineItemRecord {
  id: string;
  sku_snapshot: string;
  product_name_snapshot: string;
  tax_category_snapshot: TaxCategory;
  quantity: number;
  unit_price_ksh: number;
  line_net_ksh: number;
  line_vat_ksh: number;
  line_total_ksh: number;
}

export interface SaleTransactionRecord {
  id: string;
  client_tx_id: string;
  provisional_receipt_no: string;
  branch_code: string;
  branch_name: string;
  branch_kra_pin: string;
  branch_till_number: string;
  terminal_code: string;
  cashier_name: string;
  customer_name: string;
  customer_phone: string;
  customer_kra_pin: string;
  payment_method: PaymentMethod;
  mpesa_receipt_code: string;
  subtotal_net_ksh: number;
  total_vat_ksh: number;
  grand_total_ksh: number;
  amount_tendered_ksh: number;
  change_due_ksh: number;
  sync_origin: SyncOrigin;
  etims_status: EtimsStatus;
  etims_cu_serial: string;
  etims_cu_invoice_no: string;
  etims_signature_hash: string;
  etims_qr_payload: string;
  etims_signed_at: string | null;
  has_stock_conflict: boolean;
  client_created_at: string;
  synced_at: string;
  items: SaleLineItemRecord[];
}

export interface SyncBatchLog {
  id: string;
  batch_reference: string;
  branch_code: string;
  terminal_code: string;
  submitted_count: number;
  newly_committed_count: number;
  idempotent_skipped_count: number;
  conflicts_flagged_count: number;
  payload_bytes: number;
  processing_ms: number;
  created_at: string;
}

export interface StockConflictIncident {
  id: string;
  incident_code: string;
  branch_code: string;
  sku: string;
  product_name: string;
  unit_of_measure: string;
  triggering_receipt_no: string;
  triggering_terminal_code: string;
  triggering_client_tx_id: string;
  competing_terminal_code: string;
  expected_stock_on_client: number;
  actual_server_stock_before: number;
  resulting_negative_stock: number;
  oversold_units: number;
  status: ConflictStatus;
  resolution_notes: string;
  resolved_by: string;
  resolved_at: string | null;
  created_at: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  kra_pin: string;
  phone: string;
  email: string;
  lead_time_days: number;
}

export interface GoodsReceivedNote {
  id: string;
  grn_number: string;
  branch_code: string;
  supplier_code: string;
  supplier_name: string;
  supplier_invoice_no: string;
  received_by: string;
  total_cost_ksh: number;
  notes: string;
  created_at: string;
  items: {
    id: string;
    sku: string;
    product_name: string;
    unit_of_measure: string;
    quantity_received: number;
    unit_cost_ksh: number;
    line_total_cost_ksh: number;
  }[];
}

export interface SystemOverviewResponse {
  active_branch: Branch;
  branches: Branch[];
  terminals: PosTerminal[];
  kpis: {
    total_revenue_ksh: number;
    total_sales_count: number;
    etims_signed_count: number;
    offline_queued_count: number;
    open_conflicts_count: number;
    low_stock_count: number;
  };
  recent_sync_batches: SyncBatchLog[];
}

export interface CatalogBootstrapResponse {
  branch: Branch;
  categories: Category[];
  products: ProductWithStock[];
}

export type UserRole =
  | 'OWNER'
  | 'STORE_MANAGER'
  | 'CASHIER'
  | 'VAN_SALES'
  | 'ACCOUNTANT';

export function getDefaultRouteForRole(role?: UserRole | null): string {
  return role === 'ACCOUNTANT' ? '/etims' : '/pos';
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: UserRole;
  assigned_branch_codes?: string[];
  is_email_verified: boolean;
  is_active?: boolean;
  last_login?: string | null;
  date_joined: string;
  has_offline_pin?: boolean;
  sales_count?: number;
  sales_total_ksh?: number;
  grns_count?: number;
  conflicts_resolved_count?: number;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  kra_pin: string;
  is_demo: boolean;
  is_active: boolean;
  created_at: string;
}

export type DemoPersonaKey = 'owner' | 'manager' | 'cashier' | 'van_sales' | 'accountant';

export interface DemoPersona {
  persona: DemoPersonaKey;
  label: string;
  full_name: string;
  role: UserRole;
  email: string;
  description: string;
}

export interface AuthConfigResponse {
  demo_login_enabled: boolean;
  demo_personas: DemoPersona[];
}

export interface AuthSessionResponse {
  access: string;
  refresh: string;
  user: AuthUser;
  organization: OrganizationSummary;
  branches: Branch[];
  terminals: PosTerminal[];
  demo_login_enabled: boolean;
}

export interface StaffInvitationRecord {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  assigned_branch_codes?: string[];
  invited_by_name: string;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
  email_sent?: boolean;
  is_expired?: boolean;
  invite_url?: string | null;
  renewed?: boolean;
}

export interface OrgStaffResponse {
  staff: AuthUser[];
  invitations: StaffInvitationRecord[];
}

export interface OrgProductRecord {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category_code: string;
  category_name: string;
  unit_of_measure: string;
  tax_category: TaxCategory;
  tax_rate_percent: number;
  cost_price_ksh: number;
  retail_price_ksh: number;
  wholesale_price_ksh: number;
  reorder_threshold: number;
  is_active: boolean;
  quantity_on_hand: number;
}

export interface StockTransferLine {
  sku: string;
  product_name: string;
  unit_of_measure: string;
  quantity: number;
  source_before: number | null;
  source_after: number | null;
  destination_before: number | null;
  destination_after: number | null;
}

export interface StockTransferRecord {
  reference_code: string;
  source_branch_code: string;
  source_branch_name: string;
  destination_branch_code: string;
  destination_branch_name: string;
  recorded_by: string;
  notes: string;
  created_at: string;
  total_units: number;
  items: StockTransferLine[];
}
