# DukaSync — Current State & User Flow Audit (Source-Code Verified)

> **Audit Scope:** Read-only inspection of actual source code in `backend/`, `web/`, `mobile/`, and root launcher `dukasync.py`. No docs (`docs/Phase_*`, `DUKASYNC_BUILD_GUIDE.md`, `README.md`) were used as evidence. No application code, configs, or existing docs were modified. No secret keys, SMTP keys, or passwords are included.

## Table of Contents

- [1. Entry Points, Auth & Onboarding Reality Check](#1-entry-points-auth--onboarding-reality-check)
- [2. Actual Screen-by-Screen User Flows (Web & Flutter)](#2-actual-screen-by-screen-user-flows-web--flutter)
- [3. Complete Backend API & Data Model Map (`backend/`)](#3-complete-backend-api--data-model-map-backend)
- [4. Local Persistence, Sync Loop & Hardcoded/Seeded Data Inventory](#4-local-persistence-sync-loop--hardcodedseeded-data-inventory)
- [5. Local Startup, Env Vars & Android Emulator Connectivity Audit](#5-local-startup-env-vars--android-emulator-connectivity-audit)
- [6. Confirmed Gaps, Mismatches & Potential First-Run Blockers](#6-confirmed-gaps-mismatches--potential-first-run-blockers)

---

## 1. Entry Points, Auth & Onboarding Reality Check

### 1.1 Very First Screen on Launch

- **Web App (`web/src/app/`):**
  - Root layout (`web/src/app/layout.tsx`) wraps all routes in `ThemeProvider` -> `AuthProvider` -> `DukaSyncShellProvider`, and runs an inline zero-flash script reading `localStorage['dukasync-theme-mode']` (default `'system'`, matching `prefers-color-scheme: dark`).
  - `AuthProvider` (`web/src/components/auth/AuthProvider.tsx:103-147`) checks `localStorage` for `dukasync_access_token` + `dukasync_session_cache`, fetches `GET /api/v1/auth/config/` (`skipAuth: true`) to populate `demoLoginEnabled` & `demoPersonas`, and if an access token exists, calls `GET /api/v1/auth/me/` to refresh the workspace snapshot (falling back to cached snapshot if offline).
  - Opening `/` renders the public Neo-Brutalist **Landing Page** (`web/src/app/page.tsx`) — no auth required. Primary CTA buttons link to `/login` (`GET STARTED`) and `/signup` (`CREATE BUSINESS ACCOUNT`), or `/pos` if already authenticated.
  - Opening any protected route (`/pos`, `/inventory`, `/conflicts`, `/etims`, `/team`) wraps content in `<AuthGuard>` (`web/src/components/auth/AuthGuard.tsx`), which redirects unauthenticated users via `router.replace('/login')` or renders an access-restricted card when the user's `role` is not in `allowedRoles`.

- **Flutter Mobile App (`mobile/lib/main.dart`):**
  - `main()` calls `WidgetsFlutterBinding.ensureInitialized()` and mounts `DukaSyncMobileApp` -> `OutboxSyncController().initialize()`.
  - `initialize()` (`mobile/lib/core/sync/outbox_sync_controller.dart:138-181`) restores `dukasync_mobile_theme_mode`, `dukasync_mobile_access`, `dukasync_mobile_refresh`, and `dukasync_mobile_session` from `SharedPreferences`, then calls `GET /api/v1/auth/config/` (3s timeout) when online.
  - If no session is saved, `home` renders `LoginScreen` (`mobile/lib/features/auth/login_screen.dart`). If a cached session exists, it renders `_DukaSyncShell` (4-tab `IndexedStack`: `REGISTER`, `VAN ROUTE`, `OUTBOX`, `RECEIPTS`) and calls `loadBranchWorkspace(branchCode)`.
  - Unlike Web, there is no landing page and no role-based UI hiding inside Flutter's 4 tabs.

### 1.2 Authentication, Users, Roles & Onboarding Reality Check

Full multi-tenant JWT authentication, email verification, staff invitations, password reset, and conditional Demo Login **DO exist** across all three tiers:

| Capability | Backend (`backend/`) | Web (`web/`) | Flutter (`mobile/`) |
| :--- | :--- | :--- | :--- |
| Custom `User` model (email login) & `Organization` tenant | **Yes** — `backend/apps/accounts/models.py` (`AUTH_USER_MODEL = 'accounts.User'`, `settings.py:45`) | **Yes** — `web/src/lib/types.ts` | **Yes** — `mobile/lib/core/auth/auth_models.dart` |
| JWT Access/Refresh (`SimpleJWT`, 60m / 14d, rotation on) | **Yes** — `settings.py:152-171`, `accounts/urls.py` | **Yes** — `web/src/lib/api.ts` (auto-refresh on `401`) | **Yes** — `outbox_sync_controller.dart:451-502` (auto-refresh on `401`) |
| Roles (`OWNER`, `STORE_MANAGER`, `CASHIER`, `VAN_SALES`, `ACCOUNTANT`) | **Yes** — `accounts/models.py:66-71`, `accounts/permissions.py` | **Yes** — `AuthGuard.tsx`, `CommandHeader.tsx:31-58` | **Stored/displayed only** (no role guards in UI) |
| Business Registration + Starter Workspace Provisioning | **Yes** — `POST /api/v1/auth/register/` (`accounts/views.py:194-265`) | **Yes** — `/signup` (`web/src/app/signup/page.tsx`) | **Yes** — `SignupScreen` (`mobile/lib/features/auth/signup_screen.dart`) |
| Brevo SMTP Email Verification (6-digit OTP + UUID link) | **Yes** — `accounts/emails.py`, `accounts/views.py:268-354` | **Yes** — `/verify-email` (`web/src/app/verify-email/page.tsx`) | **OTP only** — `SignupScreen` (`_awaitingOtp` step); no resend button or link handling |
| Password Reset (Request + Confirm) | **Yes** — `POST /api/v1/auth/password-reset/` & `-confirm/` | **Yes** — `/forgot-password`, `/reset-password` | **Missing** |
| Staff Invitations via Brevo SMTP | **Yes** — `POST /api/v1/org/staff/invite/`, `POST /api/v1/auth/accept-invite/` | **Yes** — `/team`, `/accept-invite` | **Missing** |
| Conditional 1-Click Demo Login (`ENABLE_DEMO_LOGIN`) | **Yes** — `settings.py:130`, `AuthConfigView`, `DemoLoginView`, `IsDemoWorkspaceAndEnabled` | **Yes** — `login/page.tsx:212-327` | **Yes** — `login_screen.dart:270-335` (hidden if `demoLoginEnabled == false`) |
| Offline PIN (`offline_pin_hash` / `check_offline_pin`) | **Model only** — `accounts/models.py:85,98-107`, set by `seed_dukasync.py` & `AcceptInviteView` | **Capture only** — optional field on `/accept-invite` | **Missing** (never verified or prompted anywhere) |

### 1.3 How Entities Are Created, Edited, or Switched

| Entity | Create | Edit / Delete | Switch Active Context |
| :--- | :--- | :--- | :--- |
| **Organizations (`Organization`)** | `/signup` (Web & Flutter) -> `POST /api/v1/auth/register/`; `seed_dukasync` (demo org); Django Admin (`/admin/`) | Django Admin only | Logout and log in as another org's user |
| **Branches / Vans (`Branch`)** | Auto-created on signup (`MAIN-01`); Web `/team` -> `POST /api/v1/org/branches/` (Manager/Owner only); `seed_dukasync` (`RUIRU-HQ`, `VAN-KBZ419T`); Django Admin | Django Admin only | Web `CommandHeader` `<select>`; Flutter top bar `DropdownButton<String>` |
| **POS Terminals (`PosTerminal`)** | Auto-created on signup (`POS-01`, `POS-MOB-01`) and on branch creation (`POS-<prefix>-NN`); `seed_dukasync` (`POS-RUIRU-01`, `POS-RUIRU-02`, `VAN-POS-01`); Django Admin | Django Admin only | Automatic selection per branch (`CommandHeader` picks `WEB_REGISTER` or first branch terminal; Flutter picks first branch terminal or falls back to `VAN-POS-01` / `POS-01`) |
| **Staff / Operators (`User`)** | Owner signup; Web `/team` invite -> Brevo email -> `/accept-invite`; `seed_dukasync` (`demo.manager@dukasync.co.ke`, `demo.cashier@dukasync.co.ke`); Django Admin | Django Admin only (no role edit/deactivate API) | Logout and sign in as another user |
| **Categories (`Category`)** | Auto-created on signup (5 hardware categories); auto-created on `POST /api/v1/org/products/` if `category_code` does not exist; `seed_dukasync`; Django Admin | Django Admin only | Filter chips on Web POS & Flutter Register |
| **Products (`Product`)** | Optional 5 starter SKUs on signup (`seed_starter_catalog=true`); Web `/team` -> `POST /api/v1/org/products/` (Manager/Owner only); `seed_dukasync` (12 SKUs); Django Admin | Django Admin only | N/A |
| **Suppliers (`Supplier`)** | Auto-created on signup (`SUP-DEFAULT`); `seed_dukasync` (`SUP-BAMBURI`, `SUP-CROWN`); Django Admin | Django Admin only (API is `GET` list only) | Dropdown in Web `GrnSplitBuilder` |

---

## 2. Actual Screen-by-Screen User Flows (Web & Flutter)

### 2.1 Web App Routes (`web/src/app/`)

Total App Router pages found: **12 routes** (plus `web/src/app/icon.svg` favicon).

#### `/` — Public Landing Page (`web/src/app/page.tsx`)
- **Guard:** None (public).
- **Actions & Behavior:**
  - Header (`AuthHeader.tsx`): Logo link (`/`), anchor links (`#capabilities`, `#resilience`, `#compliance` with smooth scroll & `scroll-mt-24`), 3-way theme toggle (`SYS` / `LGT` / `DRK` -> writes `localStorage['dukasync-theme-mode']` & toggles `.dark` class on `<html>`), `REGISTER DUKA` (`/signup`), `GET STARTED` (`/login`, or `OPEN <ORG>` -> `/pos` if authenticated).
  - Hero/CTA buttons: `GET STARTED` -> `/login` (or `/pos`), `CREATE BUSINESS ACCOUNT` / `SIGN UP FREE` -> `/signup`, conditional link to `/login` when `demoLoginEnabled` is true.
  - Footer links: `/login`, `/signup`, `/forgot-password`.
- **API / Storage:** None beyond `AuthProvider` bootstrap (`GET /api/v1/auth/config/` and optionally `GET /api/v1/auth/me/`).

#### `/login` — Sign In & Conditional Demo Sandbox (`web/src/app/login/page.tsx`)
- **Guard:** Redirects authenticated users to `/pos`.
- **Actions & Behavior:**
  - Email + password form with show/hide password eye toggle -> `POST /api/v1/auth/login/` -> stores tokens + snapshot -> navigates to `/pos`.
  - If server returns `403` with `code: 'EMAIL_NOT_VERIFIED'`, renders inline `RESEND OTP & VERIFY EMAIL` button (`POST /api/v1/auth/resend-verification/` -> routes to `/verify-email?email=...`) and direct link to `/verify-email`.
  - `Forgot password?` -> `/forgot-password`; `CREATE BUSINESS ACCOUNT` -> `/signup`.
  - **Conditional Demo Panel** (rendered only when `demoLoginEnabled === true`): Two persona buttons (`ENTER AS MANAGER`, `ENTER AS CASHIER`) -> `POST /api/v1/auth/demo-login/` -> stores tokens + snapshot -> navigates to `/pos`.

#### `/signup` — Register Business Workspace (`web/src/app/signup/page.tsx`)
- **Guard:** None (public).
- **Form Fields:** Owner Full Name, Work Email, Password (min 8), Phone (optional), Business/Duka Name, Main Branch Name (default `'Main Store'`), KRA PIN (optional), M-Pesa Till/Paybill (default `'800100'`), checkbox `Include 5 starter Kenyan hardware SKUs` (default checked).
- **Action:** Submit -> `POST /api/v1/auth/register/` -> redirects to `/verify-email?email=...&msg=...`.

#### `/verify-email` — Email Verification (`web/src/app/verify-email/page.tsx`)
- **Guard:** None (public, wrapped in `<Suspense>`).
- **Actions & Behavior:**
  - On mount, if URL contains `?token=<uuid>`, auto-calls `POST /api/v1/auth/verify-email/` with `{ token }` -> logs user in -> `router.replace('/pos')`.
  - Manual form: Email + 6-digit OTP (digits stripped of non-numeric chars) -> `POST /api/v1/auth/verify-email/` with `{ email, code }` -> logs user in -> `router.replace('/pos')`.
  - `Resend Verification Code` button -> `POST /api/v1/auth/resend-verification/`.

#### `/forgot-password` (`web/src/app/forgot-password/page.tsx`)
- **Guard:** None (public).
- **Action:** Email input -> `POST /api/v1/auth/password-reset/` -> displays confirmation banner.

#### `/reset-password` (`web/src/app/reset-password/page.tsx`)
- **Guard:** None (public, wrapped in `<Suspense>`).
- **Actions & Behavior:** Reads `?uid=&token=` query params (shows error banner if missing). New + Confirm password form (client equality check, min 8 chars) -> `POST /api/v1/auth/password-reset-confirm/` -> after 1.5s timeout redirects to `/login`.

#### `/accept-invite` (`web/src/app/accept-invite/page.tsx`)
- **Guard:** None (public, wrapped in `<Suspense>`).
- **Actions & Behavior:** Reads `?token=` query param. Password (min 8), optional Phone, optional 4–6 digit Offline PIN -> `POST /api/v1/auth/accept-invite/` -> stores session -> `router.replace('/pos')`.

#### `/pos` — POS Register & Demo Blackout Lab (`web/src/app/pos/page.tsx`)
- **Guard:** `<AuthGuard>` (any authenticated org member).
- **Shared Chrome (`CommandHeader.tsx`):**
  - Branch `<select>` switches active `branchCode` (triggers catalog reload & outbox recount).
  - Role-filtered nav tabs: `POS REGISTER` (all), `STOCK & GRN` (`OWNER`, `STORE_MANAGER`, `ACCOUNTANT`), `CONFLICTS` (`OWNER`, `STORE_MANAGER`), `KRA eTIMS` (`OWNER`, `STORE_MANAGER`, `ACCOUNTANT`), `TEAM & CATALOG` (`OWNER`, `STORE_MANAGER`).
  - Barcode/SKU search input (`Alt+K` focuses & selects).
  - Network Kill-Switch pill toggles `isOfflineSimulated` (`ONLINE` / `OFFLINE BLACKOUT`), showing amber warning banner when active.
  - Outbox counter pill opens `OutboxSyncDrawer`; `SYNC` button drains IndexedDB outbox (`POST /api/v1/sync/outbox/`).
  - 3-way theme toggle (`SYS` / `LGT` / `DRK`).
  - `EXIT` button: if `outboxCount > 0`, reveals inline warning strip with `SYNC OUTBOX NOW`, `SIGN OUT ANYWAY`, `CANCEL`; otherwise logs out and navigates to `/login`.
- **Recruiter Demo Arena (`RecruiterDemoArena.tsx`)** — shown ONLY when `organization.is_demo && demoLoginEnabled`:
  - `[1] KSh 4,500 OFFLINE SALE`: Turns kill-switch OFFLINE, commits 4x `SKU-CEM-001` + 1x `SKU-PNT-001` via Cash to IndexedDB outbox.
  - `[2] DUAL-CASHIER CONFLICT`: Forces online, calls `POST /api/v1/demo/simulate-conflict/`.
  - `[3] RESTORE ONLINE & DRAIN`: Turns kill-switch ONLINE, flushes IndexedDB outbox to `POST /api/v1/sync/outbox/`.
  - `[4] RE-SEND LAST BATCH`: Re-sends `lastSyncedPayload` with `removeFromIndexedDb=false` to prove `client_tx_id` idempotency.
  - `RESET LAB`: Clears IndexedDB `outbox_queue` & `local_receipts` (`clearLocalReceipts()`), calls `POST /api/v1/demo/reset/`, clears cart/state.
- **Main POS Actions:**
  - Category filter chips (`ALL` + tenant categories) & SKU tile click (`SkuRegisterGrid.tsx`) adds/increments item in React cart state.
  - Active cart +/- quantity buttons & `CLEAR` button.
  - Thermal receipt tape (`ThermalReceiptPreview.tsx`): `PAPER VIEW` / `AUTO TAPE` toggle (forces `#FAF8F2` paper surface), `NEW CART` clears `activeReceipt`, renders deterministic 21×21 SVG pseudo-QR code.
  - Recent Counter Receipts strip (up to 6 cards): clicking selects receipt into Thermal Preview.
  - Tender selector: `CASH`, `MPESA_STK` (reveals Safaricom phone input; calls `POST /api/v1/mpesa/stk-push/` when online), `MPESA_OFFLINE_TILL` (reveals M-Pesa ref input), `DUKA_CREDIT_TAB`. Customer name input.
  - Checkout button or **`F9` hotkey**:
    - Offline: decrements IndexedDB `catalog_skus`, puts payload into `outbox_queue` with UUIDv7, puts provisional receipt into `local_receipts`, shows provisional receipt.
    - Online: decrements IndexedDB `catalog_skus`, calls `POST /api/v1/sync/outbox/`, saves server-signed receipt to `local_receipts`, removes `client_tx_id` from `outbox_queue`, shows eTIMS-signed receipt.
- **Outbox Drawer (`OutboxSyncDrawer.tsx`):** Lists pending IndexedDB `outbox_queue` items, recent server `SyncBatchLog` entries, and provides `DRAIN OUTBOX` button.

#### `/inventory` — Stock Snapshot, GRN Builder & Ledger (`web/src/app/inventory/page.tsx`)
- **Guard:** `<AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER', 'ACCOUNTANT']}>`.
- **Actions & Behavior:**
  - Loads branch catalog (cache fallback if offline). When online, also loads `GET /api/v1/catalog/movements/`, `GET /api/v1/procurement/suppliers/`, `GET /api/v1/procurement/grns/`, `GET /api/v1/system/overview/`.
  - Displays live SKU stock cards with version (`vN`) and color states (red negative, amber low, green healthy).
  - **GRN Split Builder (`GrnSplitBuilder.tsx`):** Supplier `<select>`, Supplier Invoice No, Received By, dynamic SKU line rows (`ADD SKU LINE`, SKU `<select>`, qty, unit cost, trash button), notes, live total cost summary, recent GRNs list (up to 4), submit -> `POST /api/v1/procurement/grns/` (note: backend enforces `IsManagerOrOwner`, so `ACCOUNTANT` sees the page & button but receives `403` on submit!).
  - **Stock Movement Table (`StockMovementTable.tsx`):** Filter chips (`ALL`, `SALE_OUT`, `INBOUND_GRN`, `CONFLICT_RECONCILE`, `RETURN_IN`, `DAMAGE_ADJUST`) + respects header search input (`searchQuery`).

#### `/conflicts` — Multi-Device Stock Conflict Workbench (`web/src/app/conflicts/page.tsx`)
- **Guard:** `<AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER']}>`.
- **Actions & Behavior:**
  - Online: fetches `GET /api/v1/sync/conflicts/?branch=...` and `GET /api/v1/system/overview/?branch=...`.
  - Conditional `TRIGGER SIMULATED MULTI-TERMINAL CONFLICT` button (only when `organization.is_demo && demoLoginEnabled`) -> `POST /api/v1/demo/simulate-conflict/`.
  - Each `ConflictResolutionCard.tsx` displays triggering vs competing terminal diff and (when `OPEN_CONFLICT`) audit notes input + 3 resolution buttons -> `POST /api/v1/sync/conflicts/<uuid>/resolve/`:
    - `[A] YARD COUNT (+COMPENSATING STOCK)` -> `RESOLVED_YARD_ADJUST`
    - `[B] ALLOCATE SUPPLIER BACKORDER` -> `RESOLVED_BACKORDER`
    - `[C] ISSUE CREDIT NOTE / REFUND` -> `RESOLVED_CREDIT_NOTE`

#### `/etims` — KRA eTIMS OSCU Fiscal Console (`web/src/app/etims/page.tsx`)
- **Guard:** `<AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER', 'ACCOUNTANT']}>`.
- **Actions & Behavior:**
  - Merges local IndexedDB receipts (not yet on server) with `GET /api/v1/sales/?branch=...`.
  - Shows 4 client-computed KPI cards: Total Gross Sales (+ Net), Output VAT 16% (+ Zero-Rated Z/X), eTIMS Signed count, Offline Provisional Queued count.
  - Clicking any invoice table row displays it in `ThermalReceiptPreview` (NOTE: causes redundant re-fetch bug documented in Section 6).

#### `/team` — Staff, Branches & Catalog Console (`web/src/app/team/page.tsx`)
- **Guard:** `<AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER']}>`.
- **Actions & Behavior:**
  - On mount: calls `GET /api/v1/org/staff/`.
  - Invite Staff form (`Full Name`, `Email`, `Role` dropdown excluding `OWNER`) -> `POST /api/v1/org/staff/invite/`. Displays active staff list and pending invitations list.
  - Add Branch / Mobile Van form (`Code`, `Name`, `RETAIL_DEPOT`/`MOBILE_VAN`) -> `POST /api/v1/org/branches/` -> calls `refreshSession()`.
  - Add New Product SKU form (`SKU`, `Name`, `Category` dropdown, `Cost`, `Retail`, `Opening Qty`) -> `POST /api/v1/org/products/` (hardcodes `unit_of_measure: 'PCS'`, `tax_category: 'A'`, `tax_rate_percent: 16`, sends active `branch_code`).

### 2.2 Flutter Mobile App Screens (`mobile/lib/`)

#### `LoginScreen` (`mobile/lib/features/auth/login_screen.dart`)
- **Actions:** Compact `SYS`/`LGT`/`DRK` theme rocker, email + password fields with obscure toggle, `SIGN IN TO POS` (`POST /api/v1/auth/login/`), `REGISTER NEW BUSINESS WORKSPACE` -> pushes `SignupScreen`.
- If `403 EMAIL_NOT_VERIFIED` returned, shows button `ENTER 6-DIGIT BREVO OTP CODE ->` pushing `SignupScreen(initialVerifyEmail)`.
- **Conditional Demo Card** (only when `controller.demoLoginEnabled == true`): `ENTER AS DEMO MANAGER` / `ENTER AS DEMO CASHIER` -> `POST /api/v1/auth/demo-login/`.

#### `SignupScreen` (`mobile/lib/features/auth/signup_screen.dart`)
- **Step 1 (Register):** Owner Full Name, Work Email, Password, Business Name, Main Branch Name (`'Main Store'`), KRA PIN (optional) -> `POST /api/v1/auth/register/` (`seed_starter_catalog: true`).
- **Step 2 (OTP):** 6-digit OTP input -> `POST /api/v1/auth/verify-email/` -> saves session and pops back into `_DukaSyncShell`.

#### `_DukaSyncShell` (`mobile/lib/main.dart`)
- **Top App Bar:** Active branch dropdown (`switchBranch` clears cart/receipt and loads SQLite or calls `/catalog/bootstrap/`), `ONLINE`/`OFFLINE` kill-switch pill, `SYS`/`LGT`/`DRK` theme rocker, logout icon button (shows confirmation dialog if `pendingOutbox.isNotEmpty`).
- **4-Tab Bottom `NavigationBar` (`IndexedStack`):**
  1. **`REGISTER` (`PosRegisterScreen`):** Search bar, hardcoded category chips (`ALL`, `CEMENT`, `PAINT`, `ELECTRICAL`, `PLUMBING`, `STEEL`), responsive SKU tile grid (tapping adds/increments cart). Wide screens (`>=820px`) show side cart panel; narrow screens show bottom bar `OPEN TICKET` modal sheet. Tender `ChoiceChip`s: `CASH`, `MPESA_STK`, `MPESA_OFFLINE_TILL`, `DUKA_CREDIT_TAB`. Customer name & M-Pesa ref fields (manual text only — no HTTP call for STK!). Checkout (`completeSale`): always writes locally to SQLite (`isSynced: false`, `OFFLINE_QUEUED`) and decrements local stock; if online, immediately invokes `flushOutboxToServer()`. Switches tab to `RECEIPTS`.
  2. **`VAN ROUTE` (`VanRouteScreen`):** Displays hardcoded `VAN-KBZ419T` route metrics & 3 static `VanRouteStop` cards (`STOP-01`..`STOP-03`). `LOG RETURN` and `CONFIRM DROP` buttons update in-memory `_vanStops` status ONLY (no SQLite persistence, no Django HTTP request).
  3. **`OUTBOX` (`SyncQueueScreen`):** Displays pending outbox count, payload bytes, status message, `FLUSH OUTBOX TO DJANGO SERVER` button (`POST /api/v1/sync/outbox/`), and pending transaction cards.
  4. **`RECEIPTS` (`_ReceiptsTab` + `ThermalReceiptSheet`):** Horizontal chip strip to select any SQLite-cached receipt (provisional or eTIMS-signed) and render 80mm zigzag receipt with deterministic 21×21 `CustomPaint` QR code.

---

## 3. Complete Backend API & Data Model Map (`backend/`)

### 3.1 Registered URL Endpoints (`config/urls.py` + `apps/accounts/urls.py`)

Global DRF defaults (`backend/config/settings.py:149-160`): `JWTAuthentication`, `IsAuthenticated`, `COERCE_DECIMAL_TO_STRING: False`.

| Method | Path | View / Serializer | Permissions | Required Inputs | Key Response Fields | DB Tables Read / Written |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET/POST` | `/admin/` | Django Admin | Staff session | Django admin auth | HTML | All registered models |
| `GET` | `/api/schema/` | `SpectacularAPIView` | `AllowAny` | None | OpenAPI 3.0 schema | None |
| `GET` | `/api/docs/` | `SpectacularSwaggerView` | `AllowAny` | None | Swagger UI HTML | None |
| `GET` | `/api/v1/auth/config/` | `AuthConfigView` | `AllowAny` | None | `demo_login_enabled`, `demo_personas[]` | None (reads `settings.ENABLE_DEMO_LOGIN`) |
| `POST` | `/api/v1/auth/register/` | `RegisterBusinessView` / `RegisterBusinessSerializer` | `AllowAny` | `full_name`, `email`, `password` (min 8), `business_name` | `status`, `email`, `organization_name`, `email_sent`, `message` | **W:** `Organization`, `User`, `Branch`, `PosTerminal` (×2), `Category` (×5), `Supplier`, optional `Product` (×5) + `BranchInventory` (×5), `EmailVerificationToken` |
| `POST` | `/api/v1/auth/verify-email/` | `VerifyEmailView` / `VerifyEmailSerializer` | `AllowAny` | `token` OR (`email` + `code`) | `access`, `refresh`, `user`, `organization`, `branches[]`, `terminals[]`, `demo_login_enabled` | **R/W:** `EmailVerificationToken`, `User`; **R:** `Organization`, `Branch`, `PosTerminal` |
| `POST` | `/api/v1/auth/resend-verification/` | `ResendVerificationView` / `ResendVerificationSerializer` | `AllowAny` | `email` | `status`, `email_sent`, `message` | **R:** `User`; **W:** `EmailVerificationToken` |
| `POST` | `/api/v1/auth/login/` | `LoginView` / `LoginSerializer` | `AllowAny` | `email`, `password` | Same JWT + bootstrap payload as `verify-email` | **R:** `User`, `Organization`, `Branch`, `PosTerminal`; **W:** `User.last_login` |
| `POST` | `/api/v1/auth/demo-login/` | `DemoLoginView` / `DemoLoginSerializer` | `AllowAny` (returns `403` if `ENABLE_DEMO_LOGIN=False`) | Optional `persona` (`manager`\|`cashier`) | Same JWT + bootstrap payload | **R:** `User`, `Organization`, `Branch`, `PosTerminal` (calls `seed_dukasync` if demo user missing) |
| `POST` | `/api/v1/auth/token/refresh/` | `PublicTokenRefreshView` | `AllowAny` | `refresh` | `access`, rotated `refresh` | None (`BLACKLIST_AFTER_ROTATION=False`) |
| `POST` | `/api/v1/auth/logout/` | `LogoutView` | `IsOrgMember` | Bearer JWT | `detail` | None (stateless ack) |
| `GET` | `/api/v1/auth/me/` | `MeView` | `IsOrgMember` | Bearer JWT | `user`, `organization`, `branches[]`, `terminals[]`, `demo_login_enabled` | **R:** `User`, `Organization`, `Branch`, `PosTerminal` |
| `POST` | `/api/v1/auth/password-reset/` | `PasswordResetRequestView` / `PasswordResetRequestSerializer` | `AllowAny` | `email` | `status`, `message` | **R:** `User` |
| `POST` | `/api/v1/auth/password-reset-confirm/` | `PasswordResetConfirmView` / `PasswordResetConfirmSerializer` | `AllowAny` | `uid`, `token`, `new_password` (min 8) | `status`, `message` | **R/W:** `User.password` |
| `POST` | `/api/v1/auth/accept-invite/` | `AcceptInviteView` / `AcceptInviteSerializer` | `AllowAny` | `token`, `password` (min 8); opt `phone`, `offline_pin` | Same JWT + bootstrap payload | **R/W:** `StaffInvitation`, **W:** `User` |
| `GET` | `/api/v1/org/staff/` | `OrgStaffListView` | `IsOrgMember` | Bearer JWT | `staff[]`, `invitations[]` | **R:** `User`, `StaffInvitation` |
| `POST` | `/api/v1/org/staff/invite/` | `OrgStaffInviteView` / `StaffInviteInputSerializer` | `IsManagerOrOwner` | `email`, `full_name`, `role` | `StaffInvitationSerializer` + `email_sent` | **R:** `User`; **W:** `StaffInvitation` |
| `GET` | `/api/v1/org/branches/` | `OrgBranchListCreateView` | `IsOrgMember` | Bearer JWT | `results[]` (`BranchSerializer`) | **R:** `Branch` |
| `POST` | `/api/v1/org/branches/` | `OrgBranchListCreateView` / `BranchCreateSerializer` | `IsManagerOrOwner` | `code`, `name`, `branch_type` | `BranchSerializer` | **W:** `Branch`, `PosTerminal` |
| `GET` | `/api/v1/org/products/` | `OrgProductListCreateView` | `IsOrgMember` | Bearer JWT | `results[]` (minimal product summary) | **R:** `Product`, `Category` |
| `POST` | `/api/v1/org/products/` | `OrgProductListCreateView` / `OrgProductCreateSerializer` | `IsManagerOrOwner` | `sku`, `name`, `cost_price_ksh`, `retail_price_ksh` | `id`, `sku`, `barcode`, `name`, `category_code`, `retail_price_ksh` | **R/W:** `Category`, `Product`, `BranchInventory`, `StockMovement` |
| `GET` | `/api/v1/system/overview/` | `SystemOverviewView` | `IsOrgMember` | Opt `?branch=` | `active_branch`, `branches[]`, `terminals[]`, `kpis`, `recent_sync_batches[]` | **R:** `Branch`, `PosTerminal`, `SaleTransaction`, `StockConflictIncident`, `BranchInventory`, `SyncBatchLog` |
| `GET` | `/api/v1/catalog/bootstrap/` | `CatalogBootstrapView` | `IsOrgMember` | Opt `?branch=` | `branch`, `categories[]`, `products[]` (with stock) | **R:** `Branch`, `Category`, `Product`, `BranchInventory` |
| `GET` | `/api/v1/catalog/movements/` | `StockMovementLedgerView` | `IsOrgMember` | Opt `?branch=`, `?movement_type=` | `branch_code`, `count`, `results[]` (max 100) | **R:** `StockMovement`, `Branch`, `Product`, `PosTerminal` |
| `GET` | `/api/v1/sales/` | `SaleListView` | `IsOrgMember` | Opt `?branch=`, `?etims_status=` | `branch_code`, `count`, `results[]` (max 75) | **R:** `SaleTransaction`, `SaleLineItem`, `Branch`, `PosTerminal` |
| `POST` | `/api/v1/sync/outbox/` | `OutboxSyncView` / `OutboxBatchRequestSerializer` | `IsOrgMember` | `branch_code`, `terminal_code`, `transactions[]` (`client_tx_id`, `items[]`) | `batch`, `sales[]`, `conflicts[]` | **R/W:** `Branch`, `PosTerminal`, `Product`, `BranchInventory`, `SaleTransaction`, `SaleLineItem`, `StockMovement`, `StockConflictIncident`, `SyncBatchLog` |
| `GET` | `/api/v1/sync/conflicts/` | `StockConflictListView` | `IsOrgMember` | Opt `?branch=`, `?status=` | `branch_code`, `count`, `results[]` | **R:** `StockConflictIncident`, `Branch`, `Product`, `SaleTransaction`, `PosTerminal` |
| `POST` | `/api/v1/sync/conflicts/<uuid:pk>/resolve/` | `StockConflictResolveView` / `ResolveConflictInputSerializer` | `IsManagerOrOwner` | `resolution_action` | `StockConflictIncidentSerializer` | **R/W:** `StockConflictIncident`, conditional **W:** `BranchInventory`, `StockMovement` |
| `POST` | `/api/v1/mpesa/stk-push/` | `MpesaStkPushView` / `StkPushInputSerializer` | `IsOrgMember` | `phone`, `amount_ksh` (opt `branch_code`) | `mode`, `merchant_request_id`, `checkout_request_id`, `simulated_mpesa_receipt_code`, etc. | **R:** `Branch` (simulation only, no DB writes) |
| `POST` | `/api/v1/demo/simulate-conflict/` | `DemoSimulateConflictView` | `IsDemoWorkspaceAndEnabled` | Bearer JWT (demo org) | `message`, `pos_1_batch`, `pos_2_batch`, `conflicts_created[]` | **Broken — missing `Branch` import (`views.py:207`)**; intended **W** via `process_outbox_batch` |
| `POST` | `/api/v1/demo/reset/` | `DemoResetView` | `IsDemoWorkspaceAndEnabled` | Bearer JWT (demo org) | `status`, `message` | Calls `seed_dukasync` (resets demo org tables only) |
| `GET` | `/api/v1/procurement/suppliers/` | `SupplierListView` | `IsOrgMember` | Bearer JWT | `results[]` (`SupplierSerializer`) | **R:** `Supplier` |
| `GET` | `/api/v1/procurement/grns/` | `GrnListCreateView` | `IsOrgMember` | Opt `?branch=` | `branch_code`, `results[]` | **R:** `GoodsReceivedNote`, `GrnLineItem`, `Branch`, `Supplier`, `Product` |
| `POST` | `/api/v1/procurement/grns/` | `GrnListCreateView` / `GrnCreateInputSerializer` | `IsManagerOrOwner` | `supplier_code`, `items[]` (opt `branch_code`) | `GoodsReceivedNoteSerializer` | **R/W:** `Branch`, `Supplier`, `Product`, `GoodsReceivedNote`, `GrnLineItem`, `BranchInventory`, `StockMovement` |

### 3.2 Django Models, Constraints, Locking & State Transitions

- **`accounts.Organization`** (`UUID PK`): `slug` unique; `is_demo`, `is_active`.
- **`accounts.User`** (`UUID PK`, `USERNAME_FIELD='email'`): `email` unique; `organization` FK (nullable for superusers); `role` (`OWNER`\|`STORE_MANAGER`\|`CASHIER`\|`VAN_SALES`\|`ACCOUNTANT`); `offline_pin_hash`; `is_email_verified`.
- **`accounts.EmailVerificationToken`** (`UUID PK`): `token` unique UUID; 6-digit `code`; `expires_at`, `used_at`. Transition: unused + unexpired -> `used_at` set & `user.is_email_verified = True`.
- **`accounts.StaffInvitation`** (`UUID PK`): `token` unique UUID; `expires_at`, `accepted_at`. Transition: unaccepted + unexpired -> `accepted_at` set & `User` created verified.
- **`core.Branch`** (`UUID PK`): `UniqueConstraint(organization, code)` (`uq_org_branch_code`).
- **`core.PosTerminal`** (`UUID PK`): `UniqueConstraint(organization, terminal_code)` (`uq_org_terminal_code`).
- **`catalog.Category`** (`UUID PK`): `UniqueConstraint(organization, code)` (`uq_org_category_code`).
- **`catalog.Product`** (`UUID PK`): `UniqueConstraint(organization, sku)` (`uq_org_product_sku`), `UniqueConstraint(organization, barcode)` (`uq_org_product_barcode`). Tax categories: `A` (16%), `E` (8%), `Z` (0%), `X` (Exempt).
- **`catalog.BranchInventory`** (`UUID PK`): `UniqueConstraint(branch, product)` (`uq_branch_product_inventory`). `version` increments on every mutation. **Row-level locking (`select_for_update()`)** used in:
  - `pos_sync/services.py:101-114` (SKUs sorted alphabetically before locking to prevent deadlocks).
  - `pos_sync/services.py:322-330` (during conflict resolution `RESOLVED_YARD_ADJUST`).
  - `procurement/views.py:114-125` (SKUs sorted alphabetically before locking during GRN commit).
- **`catalog.StockMovement`** (`UUID PK`): Append-only ledger (`SALE_OUT`, `INBOUND_GRN`, `RETURN_IN`, `DAMAGE_ADJUST`, `VAN_TRANSFER_OUT`, `VAN_TRANSFER_IN`, `CONFLICT_RECONCILE`). No update/delete endpoints.
- **`pos_sync.SaleTransaction`** (`UUID PK`): `UniqueConstraint(organization, client_tx_id)` (`uq_org_client_tx_id`) provides idempotency. State transition on `etims_status`: created as `OFFLINE_QUEUED` -> immediately upgraded to `ETIMS_SIGNED` via `sign_sale_with_etims_oscu(sale)` (`VOIDED` choice exists but has no endpoint).
- **`pos_sync.SaleLineItem`** (`UUID PK`): Point-in-time snapshots (`sku_snapshot`, `product_name_snapshot`, `tax_category_snapshot`, `unit_price_ksh`, `line_net_ksh`, `line_vat_ksh`, `line_total_ksh`).
- **`pos_sync.SyncBatchLog`** (`UUID PK`): `UniqueConstraint(organization, batch_reference)` (`uq_org_batch_ref`).
- **`pos_sync.StockConflictIncident`** (`UUID PK`): `UniqueConstraint(organization, incident_code)` (`uq_org_incident_code`). State transition: `OPEN_CONFLICT` -> `RESOLVED_YARD_ADJUST` (adds compensating `BranchInventory` & `CONFLICT_RECONCILE` `StockMovement` to restore balance to 0 if negative, or adds `oversold_units` if >= 0) | `RESOLVED_BACKORDER` (status/notes only) | `RESOLVED_CREDIT_NOTE` (status/notes only). Locked via `select_for_update()` (`pos_sync/services.py:310-313`).
- **`procurement.Supplier`** (`UUID PK`): `UniqueConstraint(organization, code)` (`uq_org_supplier_code`).
- **`procurement.GoodsReceivedNote`** (`UUID PK`): `UniqueConstraint(organization, grn_number)` (`uq_org_grn_number`).
- **`procurement.GrnLineItem`** (`UUID PK`).

---

## 4. Local Persistence, Sync Loop & Hardcoded/Seeded Data Inventory

### 4.1 Web IndexedDB (`web/src/lib/offline-db.ts`)
- **DB Name:** `dukasync_local_pos_${activeOrgScope}_v1` (version `1`), partitioned per tenant `organization.id` (`anonymous` when signed out).
- **Object Stores:**
  - `catalog_skus` (keyPath: `branch_code`): `{ branch_code, categories[], products[], hydrated_at }`
  - `outbox_queue` (keyPath: `client_tx_id`): full `QueuedSaleTransaction` payloads with RFC 9562 UUIDv7 `client_tx_id`.
  - `local_receipts` (keyPath: `client_tx_id`): `SaleTransactionRecord` snapshots (both provisional offline and eTIMS-signed).
- **`localStorage` keys:**
  - `dukasync-theme-mode` (`system`\|`light`\|`dark`)
  - `dukasync_access_token`, `dukasync_refresh_token`, `dukasync_session_cache`
- **Offline Checkout & Sync Loop:**
  - Checkout always decrements local `catalog_skus` via `decrementLocalSkuStock()`.
  - When offline: appends to `outbox_queue` + `local_receipts` (`OFFLINE_QUEUED`), updates telemetry counter.
  - When online or draining: `syncOutboxBatch()` posts `{ branch_code, terminal_code, transactions }` to `POST /api/v1/sync/outbox/`, writes signed `SaleTransactionRecord`s to `local_receipts`, and deletes synced `client_tx_id`s from `outbox_queue`.
  - **No automatic background sync** on reconnect (`window` `online` listener only updates `browserOffline` flag in `DukaSyncShellProvider.tsx:78-89`); user must click `SYNC`, `DRAIN OUTBOX`, or Demo Lab button `[3]`.

### 4.2 Flutter SQLite (`mobile/lib/core/database/local_pos_store.dart`)
- **DB File:** `dukasync_mobile_pos_v2.db` (version `2`) via `sqflite`.
- **Tables:**
  - `catalog_skus` (`organization_id`, `branch_code`, `sku`, `payload_json`; PK: `(organization_id, branch_code, sku)`).
  - `offline_sales` (`organization_id`, `client_tx_id`, `branch_code`, `is_synced`, `client_created_at`, `payload_json`; PK: `(organization_id, client_tx_id)`).
- **Fallback Behavior:** If `openDatabase()` throws (e.g., headless widget tests), falls back silently to org-partitioned in-memory maps (`_memoryCatalog`, `_memorySales`). On `loadBranchWorkspace()`, if SQLite catalog is empty and `org.isDemo == true`, seeds 6 hardcoded fallback SKUs (`_seedOfflineDemoFallbackCatalog`, `outbox_sync_controller.dart:801-902`).
- **`SharedPreferences` keys:** `dukasync_mobile_theme_mode`, `dukasync_mobile_access`, `dukasync_mobile_refresh`, `dukasync_mobile_session`.
- **Exact Outbox Payload (`POST /api/v1/sync/outbox/`):**
  - Envelope: `{ branch_code, terminal_code, transactions: [...] }`
  - Per transaction (`toOutboxPayload()`): `{ client_tx_id, provisional_receipt_no, cashier_name, customer_name, payment_method, mpesa_receipt_code, amount_tendered_ksh, sync_origin: 'OFFLINE_OUTBOX_SYNC', client_created_at, items: [{ sku, quantity, unit_price_ksh, expected_local_stock_before }] }`.
  - On HTTP `200`, updates matching SQLite `offline_sales` rows to `is_synced = 1` with server-returned eTIMS fields.

### 4.3 Seeded & Hardcoded Data Inventory

- **`seed_dukasync` (`backend/apps/core/management/commands/seed_dukasync.py`):**
  - **Organization:** `Ruiru Builders Hardware (Demo)` (`slug: ruiru-hardware-demo`, `kra_pin: P051884921M`, `is_demo: True`).
  - **Users:** `demo.manager@dukasync.co.ke` (`STORE_MANAGER`) and `demo.cashier@dukasync.co.ke` (`CASHIER`) — password & offline PIN set in code (omitted here per security rule).
  - **Branches (2):** `RUIRU-HQ` (Retail Depot, CU `KRA-OSCU-RUIRU-01`, Till `849210`), `VAN-KBZ419T` (Mobile Van, CU `KRA-OSCU-VAN-02`, Till `849211`).
  - **Terminals (3):** `POS-RUIRU-01` (Web Register, Wanjiku Kamau, online), `POS-RUIRU-02` (Flutter Tablet, Brian Ochieng, online), `VAN-POS-01` (Flutter Van Handheld, Peter Njoroge, offline).
  - **Categories (5):** `CEMENT`, `PAINT`, `ELECTRICAL`, `PLUMBING`, `STEEL`.
  - **Products (12):** `SKU-CEM-001`..`003`, `SKU-PNT-001`..`002`, `SKU-ELC-001`..`002`, `SKU-SOL-001` (Rate Z 0%), `SKU-PLM-001`..`002`, `SKU-STL-001`..`002`.
  - **Suppliers (2):** `SUP-BAMBURI`, `SUP-CROWN`.
  - **GRN (1):** `GRN-RUIRU-2026-0104` (100 bags `SKU-CEM-001`, KSh 64,000.00).
  - **Sales (4 signed):** `PROV-RUIRU-00478`..`00481` (all `ETIMS_SIGNED`, `CU-INV-20261114-008478`..`008481`).
  - **Conflict (1 open):** `CNF-RUIRU-0001` on `SKU-ELC-001` (`oversold_units=1`, `resulting_negative_stock=-1`).
  - **SyncBatchLog (1):** `BATCH-SEED-0001`.
  - **Isolation:** Deletes ONLY rows belonging to `demo_org` (`seed_dukasync.py:89-96`).
- **Simulated Server Integrations:**
  - **KRA eTIMS OSCU (`backend/apps/pos_sync/etims_oscu.py`):** Computes deterministic HMAC-SHA256 signature (`ETIMS_SIM_HMAC_SECRET`), sequential `CU-INV-YYYYMMDD-NNNNNN` starting at `8482`, and synthetic QR URL `https://etims-sim.kra.go.ke/verify?...`. No real KRA HTTP calls.
  - **M-Pesa Daraja 3.0 (`backend/apps/pos_sync/mpesa_daraja.py`):** Returns synthetic `SIMULATED_DARAJA_3_0` response with `SJK...` receipt code immediately. No Safaricom API calls.
- **Hardcoded Client Arrays / Defaults:**
  - **Flutter `_vanStops`** (`outbox_sync_controller.dart:62-89`): 3 static route stops (`STOP-01` Kamiti Corner Builders, `STOP-02` Gatundu Timber & Hardware, `STOP-03` Juja Farm Agro-Hardware).
  - **Flutter `_seedOfflineDemoFallbackCatalog`** (`outbox_sync_controller.dart:801-902`): 6 fallback SKUs for demo org offline cold start.
  - **Flutter hardcoded category chips** (`pos_register_screen.dart:23-30`): `ALL`, `CEMENT`, `PAINT`, `ELECTRICAL`, `PLUMBING`, `STEEL`.
  - **Web `LoginPage` fallback demo personas** (`web/src/app/login/page.tsx:238-259`): Used if `demoLoginEnabled` is true and `demoPersonas` array is empty.
  - **Web `GrnSplitBuilder` defaults** (`GrnSplitBuilder.tsx:32-34`): Hardcoded invoice `'INV-SUP-2026-091'`, `'Kamau Mwangi (Store Manager)'`, `'Scheduled restock verified at Ruiru loading bay.'`.
  - **Web `pos/page.tsx` default tender inputs:** Phone `'0712345678'`, offline M-Pesa ref `'SJK8912M4P'`, customer `'Walk-In Customer'`.
  - **Web `RecruiterDemoArena`** (`pos/page.tsx`): 4-button lab for demo org.

---

## 5. Local Startup, Env Vars & Android Emulator Connectivity Audit

### 5.1 Environment Files Present vs. Missing

| Path | Status | Notes |
| :--- | :--- | :--- |
| `backend/.env` | **Present** | Contains keys: `DEBUG`, `SECRET_KEY`, `ALLOWED_HOSTS`, `CORS_ALLOW_ALL_ORIGINS`, `CORS_ALLOWED_ORIGINS`, `FRONTEND_BASE_URL`, `ENABLE_DEMO_LOGIN`, `BREVO_SMTP_LOGIN`, `BREVO_SMTP_KEY`, `DEFAULT_FROM_EMAIL`, `ETIMS_SIM_HMAC_SECRET`. (`DATABASE_URL` is absent -> uses SQLite.) |
| `backend/.env.example` | **Present** | Template documenting all 11 keys above + commented `DATABASE_URL`. |
| `web/.env.local` | **Missing** | Not present locally; manual `npm run dev` falls back to `http://127.0.0.1:8000/api/v1` (`web/src/lib/api.ts:27`). |
| `web/.env.local.example` | **Present** | `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/v1`. |
| `backend/db.sqlite3` | **Present** | Pre-existing local SQLite DB. |
| `backend/venv/` & `backend/.venv/` | **Both Present** | `dukasync.py` prefers `backend/venv/`. |
| `web/node_modules/` | **Present** | Installed. |

### 5.2 Backend `settings.py` Defaults (Secrets Omitted)

| Env Variable | Default in `backend/config/settings.py` | Behavior |
| :--- | :--- | :--- |
| `SECRET_KEY` | Non-empty dev fallback string (line 13, omitted) | Used if unset |
| `DEBUG` | `'True'` (line 17) | `True` for `'1'`, `'true'`, `'yes'` |
| `ALLOWED_HOSTS` | `'127.0.0.1,localhost'` (line 21) | Comma-separated list — **does NOT include `'10.0.2.2'`** |
| `DATABASE_URL` | Unset (line 78) | Uses `db.sqlite3` when unset; `dj_database_url.parse()` when set |
| `CORS_ALLOW_ALL_ORIGINS` | `'True'` (line 115) | Allows all origins when true |
| `CORS_ALLOWED_ORIGINS` | `'http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:3003'` (line 123) | Comma-separated |
| `ENABLE_DEMO_LOGIN` | `'True'` (line 130) | Controls `AuthConfigView`, `DemoLoginView`, `IsDemoWorkspaceAndEnabled` |
| `FRONTEND_BASE_URL` | `'http://localhost:3000'` (line 131) | Base URL for Brevo email links |
| `BREVO_SMTP_LOGIN` | `''` (line 134) | `smtp-relay.brevo.com:587` TLS |
| `BREVO_SMTP_KEY` | `''` (line 135) | If empty, falls back to `console.EmailBackend` (line 136-140) |
| `DEFAULT_FROM_EMAIL` | `'DukaSync <noreply@example.com>'` (line 150) | Sender header |
| `ETIMS_SIM_HMAC_SECRET` | Non-empty dev fallback string (line 195, omitted) | HMAC key for simulated OSCU signatures |

### 5.3 Local Startup Commands

- **Unified launcher:** `python dukasync.py` (flags: `--backend-port`, `--frontend-port`, `--check-only`). Checks IPv4/IPv6 + Windows `SO_EXCLUSIVEADDRUSE` port occupancy, injects `NEXT_PUBLIC_API_URL`, `FRONTEND_BASE_URL`, and `CORS_ALLOWED_ORIGINS` dynamically, runs `migrate` + `seed_dukasync` only if `db.sqlite3` is missing, spawns `manage.py runserver 127.0.0.1:<port> --noreload` and `npm run dev -- --port <port>`, terminates both process trees on `Ctrl+C`.
- **Manual Backend:** `cd backend && venv\Scripts\python manage.py runserver 127.0.0.1:8000` (or `0.0.0.0:8000` for LAN/device access).
- **Manual Web:** `cd web && npm run dev`.
- **Flutter:** `cd mobile && flutter run`.

### 5.4 Android Emulator Connectivity Audit

- **Web API URL:** `process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:8000/api/v1'` (`web/src/lib/api.ts:26-27`).
- **Flutter API URL:** Hardcoded `this.apiBaseUrl = 'http://10.0.2.2:8000/api/v1'` (`mobile/lib/core/sync/outbox_sync_controller.dart:14`). No `--dart-define`, `.env`, or runtime settings UI exists to override it for iOS Simulator (`127.0.0.1`), physical phones, or production (`https://dukasync.duckdns.org`).
- **VERDICT — BLOCKED AS CURRENTLY CODED:**
  1. An Android Emulator reaching `http://10.0.2.2:8000/api/v1` sends HTTP header `Host: 10.0.2.2:8000`.
  2. Django's `ALLOWED_HOSTS` defaults to `'127.0.0.1,localhost'` (`backend/config/settings.py:19-22`, and `.env.example:6`), so unless the developer manually adds `10.0.2.2` to `backend/.env`, **every Flutter request from Android Emulator fails with HTTP `400 Bad Request` (`DisallowedHost`)**!
  3. Furthermore, if `dukasync.py` shifts Django off port `8000` due to collision, Flutter's hardcoded `:8000` will miss it.

---

## 6. Confirmed Gaps, Mismatches & Potential First-Run Blockers

### Critical / Functional Bugs

1. **Missing `Branch` import crashes Demo Conflict endpoint (`NameError`):**
   - `backend/apps/pos_sync/views.py:18, 207`: Line 207 calls `get_object_or_404(Branch, organization=org, code='RUIRU-HQ')`, but `Branch` is never imported in `views.py`. Calling `POST /api/v1/demo/simulate-conflict/` (Demo Arena button `[2]` or `/conflicts` simulate button) throws `NameError: name 'Branch' is not defined`.
2. **Android Emulator blocked by `ALLOWED_HOSTS`:**
   - `backend/config/settings.py:21` & `backend/.env.example:6` omit `10.0.2.2`, while `mobile/lib/core/sync/outbox_sync_controller.dart:14` hardcodes `http://10.0.2.2:8000/api/v1`.
3. **Flutter Light-Mode Dark-on-Dark Contrast Bug:**
   - `mobile/lib/features/auth/login_screen.dart:274` (Demo card), `mobile/lib/features/register/pos_register_screen.dart:654` (cart total box), and `mobile/lib/features/van_sales/van_route_screen.dart:257` (van metric pills) paint `tokens.surfaceChassis` (`#121214` dark background in Light Mode) behind `tokens.textPrimary` (`#09090B`) / `tokens.textSecondary` (`#3F3F46`) — unreadable in Light Mode. Same low contrast on unselected `_ThemeModeRocker` labels (`mobile/lib/main.dart:393`) and black-on-blue text (`pos_register_screen.dart:618-622`, `van_route_screen.dart:213, 223`).
4. **Web `/etims` Re-Fetch Loop on Row Click:**
   - `web/src/app/etims/page.tsx:18, 34, 46`: `loadReceipts` includes `selectedSale` in its `useCallback` dependency array, so selecting any receipt row re-runs `useEffect` and triggers fresh `/sales/` + `/system/overview/` requests every click.
5. **Seeded Data Ledger Math & Signature Format Mismatches:**
   - `backend/apps/core/management/commands/seed_dukasync.py:205` vs `464`: `SKU-CEM-001` `BranchInventory` is `48`, while the seeded GRN `StockMovement` logs `balance_after=100`.
   - `seed_dukasync.py:614`: All 4 seeded sales compute `balance_before = inv.quantity_on_hand + qty` against the *final* quantity rather than walking stock balances chronologically.
   - `seed_dukasync.py:280` vs `628-636`: `SKU-ELC-001` starts at `ruiru_qty=3`, yet `CNF-RUIRU-0001` reports `expected_stock_on_client=2`, `actual_server_stock_before=1`, `resulting_negative_stock=-1`.
   - `seed_dukasync.py:477, 493, 509, 525`: Hardcodes `CU-INV-20261114-...` invoice date while `client_created_at` uses live `timezone.now()`.
   - `seed_dukasync.py:33` vs `backend/apps/pos_sync/etims_oscu.py:40`: Different HMAC-SHA256 input message formats (seeded omits `client_tx_id` & `total_vat_ksh`).

### Cross-Tier Mismatches & Hardcoded Tenant Leaks

6. **Hardcoded Ruiru/Demo names shown to real tenants:**
   - `backend/apps/procurement/serializers.py:60, 63` defaults `branch_code='RUIRU-HQ'`, `received_by='Kamau Mwangi (Store Manager)'`.
   - `backend/apps/pos_sync/serializers.py:100, 101, 175` defaults `branch_code='RUIRU-HQ'`, `terminal_code='POS-RUIRU-01'`.
   - `web/src/components/inventory/GrnSplitBuilder.tsx:32-33, 46` hardcodes Ruiru/Kamau defaults and looks up `SKU-CEM-001`.
   - `web/src/components/pos/ThermalReceiptPreview.tsx:143-147` falls back to `'RUIRU MAIN HARDWARE & BUILDERS DEPOT'`, `'P051884921M'`, `'849210'`.
   - `mobile/lib/features/receipt/thermal_receipt_sheet.dart:212, 244` hardcodes `'DUKASYNC HARDWARE LTD'` and `'PIN: P051842910Z'` (mismatches backend `'P051884921M'`).
   - `mobile/lib/features/van_sales/van_route_screen.dart:40, 70` hardcodes `'VAN-KBZ419T'` and `'Kiambu Hardware Depot -> Ruaka -> Banana -> Gatundu South'` (mismatches `seed_dukasync.py` `'Ruiru -> Juja -> Gatundu'`).
7. **VAT label mismatch for mixed tax rates:**
   - `ThermalReceiptPreview.tsx:215` and `thermal_receipt_sheet.dart:388` label `totalVatKsh` as `VAT 16% (RATE A)` / `TOTAL VAT (16%)` even if Rate E (8%), Z (0%), or X items are present.
8. **Role permission mismatch on Web `/inventory`:**
   - `web/src/app/inventory/page.tsx` allows `ACCOUNTANT` access to the page including `GrnSplitBuilder`, but `POST /api/v1/procurement/grns/` enforces `IsManagerOrOwner` (`backend/apps/procurement/views.py:42-44`) -> `ACCOUNTANT` hits `403` on submit.
9. **Flutter `pos_register_screen.dart` mismatches:**
   - Hardcoded category chips (`pos_register_screen.dart:23-30`) ignore API categories.
   - `MPESA_STK` tender (`pos_register_screen.dart:32-37`) never calls `POST /api/v1/mpesa/stk-push/`.
   - No logout/clear-session when refresh token fails (`outbox_sync_controller.dart:451-502`).
   - `fetchAuthConfig()` fails silently when offline/unreachable (`outbox_sync_controller.dart:235`), leaving Demo card hidden with no retry UI.
10. **Web `/team` Add Product form omits supported fields:**
    - `web/src/app/team/page.tsx:117-119` hardcodes `unit_of_measure: 'PCS'`, `tax_category: 'A'`, `tax_rate_percent: 16`, and 5 static categories, hiding fields supported by `OrgProductCreateSerializer`.
11. **Missing `SPLIT_TENDER` UI option:**
    - Defined in `SaleTransaction.PaymentMethod` and `web/src/lib/types.ts`, omitted from both Web (`pos/page.tsx`) and Flutter (`pos_register_screen.dart:32-37`) tender buttons.

### Unwired Features, Missing CRUD & Operational Caveats

12. **`POST /api/v1/auth/logout/` unused & no JWT blacklisting:** Neither Web nor Flutter calls it; `BLACKLIST_AFTER_ROTATION` is `False` (`backend/config/settings.py:168`).
13. **Offline PIN unused:** `User.offline_pin_hash` / `check_offline_pin` (`backend/apps/accounts/models.py`) has no API endpoint or UI verification flow.
14. **Flutter Van Route stops are purely in-memory:** `completeVanStop` (`outbox_sync_controller.dart:788-799`) does not write to SQLite or call Django.
15. **No Edit/Delete/Deactivate CRUD** for Products, Categories, Branches, Terminals, Suppliers, or Staff roles (Django Admin only).
16. **Missing Flutter auth flows:** No forgot-password, reset-password, resend-OTP, or accept-invite screens.
17. **Web `CommandHeader.tsx:295-296` logout-warning quirk:** Clicking `SYNC OUTBOX NOW` awaits `triggerOutboxFlush()` and immediately hides the warning strip without checking if the flush succeeded or logging the user out.
18. **Web offline gaps on backoffice pages:** `/inventory` leaves movements/suppliers/GRNs empty while offline; `/conflicts` stays stale/empty while offline; `/team` has no offline guard.
19. **Non-atomic `terminal_code` sequence:** `backend/apps/accounts/views.py:693` uses `.count() + 1` which can collide after terminal deletion or concurrent branch creation.
20. **Misleading helper name:** `clearLocalReceipts()` (`web/src/lib/offline-db.ts:237-244`) clears **both** `outbox_queue` AND `local_receipts`.
21. **Two Python virtualenvs present:** Both `backend/venv/` and `backend/.venv/` exist locally (`dukasync.py` picks `backend/venv/`).
22. **Missing `web/.env.local`:** Only `web/.env.local.example` exists (harmless when using `python dukasync.py`, relies on hardcoded fallback `http://127.0.0.1:8000/api/v1` when running `npm run dev` directly).
