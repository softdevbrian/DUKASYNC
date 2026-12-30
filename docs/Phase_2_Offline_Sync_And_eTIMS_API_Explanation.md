# Phase 2 Explanation: Idempotent Offline Outbox Sync API, Conflict Detector, KRA eTIMS OSCU Signer & M-Pesa Simulator

> **Phase:** Phase 2 of 7  
> **Scope:** Building the complete `/api/v1/` REST API layer, simulated KRA eTIMS OSCU fiscal signer, simulated M-Pesa Daraja 3.0 STK Push & offline Till reconciler, atomic outbox ingestion engine with deadlock-free locking, and 1-click recruiter conflict simulation endpoints.

---

## Table of Contents

- [1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)](#1-chronological-build-walkthrough-step-by-step-beginner-guide)
  - [Step 1: Building the Simulated KRA eTIMS OSCU Fiscal Signer (etims_oscu.py)](#step-1-building-the-simulated-kra-etims-oscu-fiscal-signer-etims_oscupy)
  - [Step 2: Building the Simulated M-Pesa Daraja 3.0 Engine (mpesa_daraja.py)](#step-2-building-the-simulated-m-pesa-daraja-30-engine-mpesa_darajapy)
  - [Step 3: Engineering the Atomic Outbox Sync & Conflict Engine (services.py)](#step-3-engineering-the-atomic-outbox-sync--conflict-engine-servicespy)
  - [Step 4: Creating DRF Serializers (JSON Translators & Input Guards)](#step-4-creating-drf-serializers-json-translators--input-guards)
  - [Step 5: Exposing REST API Views & 1-Click Recruiter Demo Endpoints](#step-5-exposing-rest-api-views--1-click-recruiter-demo-endpoints)
  - [Step 6: Mounting Endpoints & OpenAPI Swagger Docs (config/urls.py)](#step-6-mounting-endpoints--openapi-swagger-docs-configurlspy)
- [2. File-by-File Architecture Map](#2-file-by-file-architecture-map)
- [3. Deep-Dive on Advanced Code Patterns](#3-deep-dive-on-advanced-code-patterns)
  - [3.1 Line-by-Line Walkthrough of process_outbox_batch()](#31-line-by-line-walkthrough-of-process_outbox_batch)
  - [3.2 Preventing Database Deadlocks with Deterministic SKU Sorting](#32-preventing-database-deadlocks-with-deterministic-sku-sorting)
  - [3.3 Compensating Ledger Entries in resolve_stock_conflict()](#33-compensating-ledger-entries-in-resolve_stock_conflict)
- [4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)](#4-interview-defense-cheat-sheet-kenyan-cto-questions)
- [5. How You Can Test This Right Now (Manual Verification Walkthrough)](#5-how-you-can-test-this-right-now-manual-verification-walkthrough)

---

## 1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)

In Phase 1, we built our database tables—like building shelves and filing cabinets inside a shop. In Phase 2, we built the **shop attendants and security protocols** (our API endpoints and business logic) so that cashiers' tablets, the web POS, and mobile vans can safely send sales, receive products, and resolve stock conflicts over HTTP using JSON.

### Step 1: Building the Simulated KRA eTIMS OSCU Fiscal Signer (etims_oscu.py)

**File created:** `backend/apps/pos_sync/etims_oscu.py`

* **What is KRA eTIMS OSCU in plain English?**
  In Kenya, businesses send receipt details to the Kenya Revenue Authority (KRA) through an Online Sales Control Unit (OSCU), which stamps the receipt with a unique invoice number, digital signature, and QR code.
* **Why we built `etims_oscu.py` first:**
  When a cashier is offline, they print a **Provisional Receipt** (`PROV-RUIRU-00482`) so the customer doesn't wait. The moment internet returns and the receipt arrives at our Django server, we need a service ready to stamp it as `ETIMS_SIGNED`.
* **How `sign_sale_with_etims_oscu(sale)` works:**
  1. Looks up the branch's Control Unit serial (`KRA-OSCU-RUIRU-01`).
  2. Assigns the next sequential simulated CU invoice number (`CU-INV-20261114-008482`).
  3. Uses **HMAC-SHA256** (a cryptographic tamper-proof seal) combining the CU serial, CU invoice number, `client_tx_id`, total amount, and VAT amount with our server's secret key (`ETIMS_SIM_HMAC_SECRET`). It formats the first 16 characters into readable uppercase blocks like `7F4A-99C1-E82B-44D0`.
  4. Builds a verifiable QR code URL string and saves `etims_status = 'ETIMS_SIGNED'` to the database.
  *Note: This module is explicitly documented as an engineering demonstration of Kenyan fiscal workflows, not certified KRA hardware.*

### Step 2: Building the Simulated M-Pesa Daraja 3.0 Engine (mpesa_daraja.py)

**File created:** `backend/apps/pos_sync/mpesa_daraja.py`

* **Why Kenyan POS systems need TWO M-Pesa modes:**
  1. **Online Mode (`initiate_simulated_stk_push`):** When the shop has internet, the cashier enters the customer's phone (`0712...` or `+254712...`), our `normalize_kenyan_phone()` converts it to Safaricom's required `254712...` format, and Daraja triggers the M-Pesa PIN popup on the customer's phone, returning a `CheckoutRequestID` and receipt code (e.g. `SJK...`).
  2. **Offline Mode (`verify_offline_till_code`):** When the shop's Wi-Fi is down, the customer's phone still has Safaricom SIM signal! They pay the shop's **Buy Goods Till** (`849210`) directly via M-Pesa SIM Toolkit. The cashier types the 10-character SMS confirmation code (`SJK8912M4P`) into the offline POS. Once internet returns, `verify_offline_till_code()` cleans and validates the format for C2B reconciliation.

### Step 3: Engineering the Atomic Outbox Sync & Conflict Engine (services.py)

**File created:** `backend/apps/pos_sync/services.py`

* **Why put business logic in `services.py` instead of inside views?**
  Views should only handle HTTP requests and return JSON. Putting heavy database logic inside `services.py` keeps the code clean, reusable (both the `/api/v1/sync/outbox/` endpoint and `/api/v1/demo/simulate-conflict/` call the exact same `process_outbox_batch()` function), and much easier to read.
* **What `process_outbox_batch()` guarantees:**
  1. **All-or-Nothing Safety (`transaction.atomic()`):** If anything crashes halfway through saving a receipt and updating stock, the database rolls back completely so you never end up with a saved receipt whose stock wasn't deducted.
  2. **Duplicate Protection (Idempotency):** Checks `client_tx_id` before touching inventory. If the same receipt is sent twice because of flaky 3G, it skips re-processing and returns the already-signed receipt.
  3. **Conflict Detection:** If two offline counters sold the same remaining items, stock dips below `0`, both sales are preserved, and a `StockConflictIncident` is opened for the Store Manager.
* **What `resolve_stock_conflict()` does:**
  Allows a manager to close an incident by choosing `RESOLVED_YARD_ADJUST` (which posts a compensating `+CONFLICT_RECONCILE` entry to `StockMovement`), `RESOLVED_BACKORDER`, or `RESOLVED_CREDIT_NOTE`.

### Step 4: Creating DRF Serializers (JSON Translators & Input Guards)

**Files created:** `apps/core/serializers.py`, `apps/catalog/serializers.py`, `apps/pos_sync/serializers.py`, `apps/procurement/serializers.py`

* **What is a Serializer in plain English?**
  Databases speak SQL rows and Python objects; web browsers and mobile apps speak **JSON** text. A Django REST Framework (DRF) **Serializer** is a two-way translator and bouncer:
  1. **Outbound (ModelSerializer):** Converts Python `Product`, `BranchInventory`, `SaleTransaction`, and `StockMovement` objects into clean JSON dictionaries.
  2. **Inbound (Input Serializer):** Acts as a strict bouncer—for example, `OutboxBatchRequestSerializer` verifies that `transactions` is not empty, every item has a valid `sku`, and `quantity >= 1` *before* our service touches the database.

### Step 5: Exposing REST API Views & 1-Click Recruiter Demo Endpoints

**Files created:** `apps/core/views.py`, `apps/catalog/views.py`, `apps/pos_sync/views.py`, `apps/procurement/views.py`

* **What endpoints did we build?**
  * `SystemOverviewView` (`GET /api/v1/system/overview/`): Returns active branches, terminals, live revenue/eTIMS/conflict KPIs, and recent outbox sync batch logs.
  * `CatalogBootstrapView` (`GET /api/v1/catalog/bootstrap/`): Sends all categories, SKUs, tax bands, and current stock counts in one fast request so Next.js IndexedDB and Flutter SQLite can work offline.
  * `StockMovementLedgerView` (`GET /api/v1/catalog/movements/`): Displays the immutable stock audit trail.
  * `OutboxSyncView` (`POST /api/v1/sync/outbox/`): The heart of DukaSync—accepts 1 or more offline sales and returns batch stats + signed eTIMS receipts + any flagged conflicts.
  * `SaleListView`, `StockConflictListView`, `StockConflictResolveView`, `MpesaStkPushView`, `SupplierListView`, and `GrnListCreateView`: Full read/write operations for sales, conflict resolution, M-Pesa STK Push, and inbound supplier deliveries (GRNs).
  * `DemoSimulateConflictView` & `DemoResetView`: Let recruiters trigger a realistic dual-terminal offline conflict or reset the Ruiru Hardware database in 1 click.

### Step 6: Mounting Endpoints & OpenAPI Swagger Docs (config/urls.py)

**File modified:** `backend/config/urls.py`

* Connects every `/api/v1/...` web address to its matching View class and exposes interactive Swagger documentation at `/api/docs/` powered by `drf-spectacular`.

---

## 2. File-by-File Architecture Map

| File | Responsibility | Connections / Data Flow |
| :--- | :--- | :--- |
| `backend/apps/pos_sync/etims_oscu.py` | Simulated KRA eTIMS OSCU fiscal signer | Called by `process_outbox_batch()` to upgrade `OFFLINE_QUEUED` -> `ETIMS_SIGNED` |
| `backend/apps/pos_sync/mpesa_daraja.py` | Simulated Daraja 3.0 STK Push & offline Till verifier | Called by `MpesaStkPushView` and `process_outbox_batch()` |
| `backend/apps/pos_sync/services.py` | Atomic outbox ingestion & conflict resolution engine | Locks `BranchInventory`, writes `SaleTransaction` + `StockMovement` + `StockConflictIncident` |
| `backend/apps/core/serializers.py` & `views.py` | Branch, Terminal & KPI Overview API | Serves `GET /api/v1/system/overview/` |
| `backend/apps/catalog/serializers.py` & `views.py` | Offline catalog bootstrap & movement audit API | Serves `GET /api/v1/catalog/bootstrap/` & `/movements/` |
| `backend/apps/pos_sync/serializers.py` & `views.py` | Outbox sync, sales, conflicts, M-Pesa & demo APIs | Serves `/api/v1/sync/*`, `/sales/`, `/mpesa/`, `/demo/*` |
| `backend/apps/procurement/serializers.py` & `views.py` | Supplier list & inbound GRN receiving API | Serves `/api/v1/procurement/suppliers/` & `/grns/` |
| `backend/config/urls.py` | Master URL router | Maps `/api/v1/...`, `/api/schema/`, `/api/docs/`, `/admin/` |

---

## 3. Deep-Dive on Advanced Code Patterns

### 3.1 Line-by-Line Walkthrough of `process_outbox_batch()`
Inside `backend/apps/pos_sync/services.py`:
1. **`with transaction.atomic():`** opens a single database transaction for the batch.
2. **Idempotency lookup:**
   ```python
   existing_sale = SaleTransaction.objects.filter(client_tx_id=client_tx_id).first()
   if existing_sale is not None:
       idempotent_skipped += 1
       committed_sales.append(existing_sale)
       continue
   ```
   If the client already synced this `client_tx_id` on an earlier attempt, we skip inventory deduction completely and still return the signed receipt so the client can safely clear it from its local outbox.
3. **Row-level locking (`select_for_update()`):**
   ```python
   inv, _ = BranchInventory.objects.select_for_update().get_or_create(...)
   ```
   In PostgreSQL, `SELECT ... FOR UPDATE` places an exclusive row lock on that SKU's branch inventory row until the transaction finishes. If Terminal 1 and Terminal 2 hit the server in the exact same millisecond, Terminal 2 waits cleanly for Terminal 1's lock to release, ensuring `balance_before` and `balance_after` never overwrite each other (no "lost updates").
4. **Negative-stock conflict detection:**
   ```python
   if balance_after < 0:
       sale_has_conflict = True
       conflicts_flagged += 1
       StockConflictIncident.objects.create(...)
   ```
   Instead of throwing an error, the financial sale is preserved, `StockMovement` logs the exact drop below zero, and a `StockConflictIncident` captures `expected_stock_on_client`, `actual_server_stock_before`, `resulting_negative_stock`, and `oversold_units`.
5. **Fiscal upgrade & telemetry:** `sign_sale_with_etims_oscu(sale)` signs the sale, and `SyncBatchLog` records `submitted_count`, `newly_committed_count`, `idempotent_skipped_count`, `conflicts_flagged_count`, `payload_bytes`, and `processing_ms`.

### 3.2 Preventing Database Deadlocks with Deterministic SKU Sorting
Suppose Batch A sells `[SKU-CEM-001, SKU-PNT-001]` while Batch B simultaneously sells `[SKU-PNT-001, SKU-CEM-001]`.
- Without sorting, Batch A locks `CEM` and waits for `PNT`, while Batch B locks `PNT` and waits for `CEM` -> **classic database deadlock**.
- Because we execute `sorted_lines = sorted(line_inputs, key=lambda item: item['sku'])` *before* calling `select_for_update()`, **both transactions always acquire locks in strict alphabetical SKU order** (`SKU-CEM-001` first, `SKU-PNT-001` second), mathematically eliminating circular wait deadlocks!

### 3.3 Compensating Ledger Entries in `resolve_stock_conflict()`
When a manager resolves a conflict via `RESOLVED_YARD_ADJUST`, DukaSync **never edits** the old `SALE_OUT` row in `StockMovement`. Instead, it locks `BranchInventory`, calculates the adjustment needed, increments `quantity_on_hand`, and appends a new `CONFLICT_RECONCILE` movement row—preserving a 100% honest forensic trail.

---

## 4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)

1. **Q: Two tablets sync outbox batches at the exact same millisecond containing overlapping SKUs. How do you prevent race conditions and PostgreSQL deadlocks?**
   > **Answer:** Every batch sorts its line items deterministically by `sku` before acquiring PostgreSQL row locks via `BranchInventory.objects.select_for_update()` inside `transaction.atomic()`. Lock ordering prevents circular deadlocks, and `select_for_update()` serializes concurrent updates to the same SKU row so `balance_before -> balance_after` calculations are never stale.
2. **Q: A cashier's phone loses 4G signal right after our server commits the sale, before the phone receives HTTP 200. What happens when the phone retries 10 seconds later?**
   > **Answer:** Because the phone attaches its locally generated `client_tx_id` (UUIDv7) to every payload, our `process_outbox_batch()` detects the existing `SaleTransaction`, increments `idempotent_skipped_count`, skips stock deduction, and returns the already-signed `ETIMS_SIGNED` receipt. Zero duplicate revenue and zero double stock deduction.
3. **Q: How do you handle KRA eTIMS OSCU requirements when internet is down for 4 hours?**
   > **Answer:** The client issues a clearly marked **Offline Provisional Receipt** (`PROV-...`) persisted in local SQLite/IndexedDB with `etims_status = OFFLINE_QUEUED`. On reconnection, the outbox drains chronologically to Django, which signs each queued transaction through the OSCU integration pipeline (`etims_oscu.py`) to attach the Control Unit serial, sequential CU invoice number, HMAC signature, and QR payload.

---

## 5. How You Can Test This Right Now (Manual Verification Walkthrough)

### Option A: Fast Django Test Client Smoke Script
From `backend/`:
```powershell
.\venv\Scripts\python.exe manage.py check
```
Run the development server in Terminal 1:
```powershell
.\venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

### Option B: Live HTTP Requests & Interactive Swagger Docs
With `runserver` running:
1. **Open Interactive Swagger API Docs in your browser:**  
   Visit `http://127.0.0.1:8000/api/docs/` to explore and test every `/api/v1/` endpoint visually.
2. **Bootstrap the Ruiru Hardware Catalog (PowerShell):**
   ```powershell
   Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/v1/catalog/bootstrap/?branch=RUIRU-HQ"
   ```
   *Expected:* JSON listing `RUIRU-HQ`, 5 categories, and 12 products with `quantity_on_hand` (`SKU-CEM-001: 48`, `SKU-ELC-001: 3`).
3. **Send an Offline Sale to the Outbox Sync Endpoint & Test Idempotent Replay (PowerShell):**
   ```powershell
   $body = @{
     branch_code = "RUIRU-HQ"
     terminal_code = "POS-RUIRU-01"
     transactions = @(
       @{
         client_tx_id = "019a7e99-manual-test-0001"
         provisional_receipt_no = "PROV-MANUAL-001"
         payment_method = "CASH"
         sync_origin = "OFFLINE_OUTBOX_SYNC"
         items = @(
           @{ sku = "SKU-CEM-001"; quantity = 4; expected_local_stock_before = 48 },
           @{ sku = "SKU-PNT-001"; quantity = 1; expected_local_stock_before = 22 }
         )
       }
     )
   } | ConvertTo-Json -Depth 5

   # First send -> commits sale (KSh 4,500.00) & signs eTIMS
   Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/api/v1/sync/outbox/" -ContentType "application/json" -Body $body

   # Second send with identical payload -> skips duplicate idempotently!
   Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/api/v1/sync/outbox/" -ContentType "application/json" -Body $body
   ```
   *Expected:* First response shows `newly_committed_count: 1`, `grand_total_ksh: 4500.0`, and `etims_status: "ETIMS_SIGNED"`. Second response shows `newly_committed_count: 0` and `idempotent_skipped_count: 1`.
4. **Trigger a Simulated Dual-Terminal Stock Conflict & Reset Demo:**
   ```powershell
   Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/api/v1/demo/simulate-conflict/"
   Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/api/v1/demo/reset/"
   ```
   *Expected:* First call creates `CNF-RUIRU-0002` on `SKU-ELC-001`; second call cleanly restores the Ruiru Hardware baseline.
