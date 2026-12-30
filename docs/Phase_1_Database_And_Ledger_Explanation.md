# Phase 1 Explanation: Monorepo Scaffold, Database Schema, Append-Only Stock Ledger & Ruiru Seed Engine

> **Phase:** Phase 1 of 7  
> **Scope:** Setting up the Python/Django backend environment, configuring PostgreSQL/SQLite database connectivity, designing our 4 domain apps (`core`, `catalog`, `pos_sync`, `procurement`), creating an immutable stock audit ledger, and seeding realistic Kenyan hardware store data.

---

## Table of Contents

- [1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)](#1-chronological-build-walkthrough-step-by-step-beginner-guide)
  - [Step 1: Creating an Isolated Python Workspace and Pinning Packages](#step-1-creating-an-isolated-python-workspace-and-pinning-packages)
  - [Step 2: Configuring Django Settings, Timezone, and Dual-Database Support](#step-2-configuring-django-settings-timezone-and-dual-database-support)
  - [Step 3: Modeling Physical Branches and POS Terminals (core app)](#step-3-modeling-physical-branches-and-pos-terminals-core-app)
  - [Step 4: Designing the Product Catalog and Two-Part Stock Ledger (catalog app)](#step-4-designing-the-product-catalog-and-two-part-stock-ledger-catalog-app)
  - [Step 5: Modeling Offline Sales, Sync Logs, and Conflict Incidents (pos_sync app)](#step-5-modeling-offline-sales-sync-logs-and-conflict-incidents-pos_sync-app)
  - [Step 6: Modeling Suppliers and Inbound Stock Receipts (procurement app)](#step-6-modeling-suppliers-and-inbound-stock-receipts-procurement-app)
  - [Step 7: Generating Database Tables with Migrations](#step-7-generating-database-tables-with-migrations)
  - [Step 8: Writing the Idempotent Ruiru Hardware Seed Script](#step-8-writing-the-idempotent-ruiru-hardware-seed-script)
- [2. File-by-File Architecture Map](#2-file-by-file-architecture-map)
- [3. Deep-Dive on Advanced Code Patterns](#3-deep-dive-on-advanced-code-patterns)
  - [3.1 Client-Generated client_tx_id (UUIDv7) vs. Auto-Increment Primary Keys](#31-client-generated-client_tx_id-uuidv7-vs-auto-increment-primary-keys)
  - [3.2 Dual-Model Inventory Architecture (BranchInventory + StockMovement)](#32-dual-model-inventory-architecture-branchinventory--stockmovement)
  - [3.3 Tax-Inclusive Kenyan Retail VAT Split (_compute_vat_split)](#33-tax-inclusive-kenyan-retail-vat-split-_compute_vat_split)
- [4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)](#4-interview-defense-cheat-sheet-kenyan-cto-questions)
- [5. How You Can Test This Right Now (Manual Verification Walkthrough)](#5-how-you-can-test-this-right-now-manual-verification-walkthrough)

---

## 1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)

Think of building a backend like constructing a hardware store building from scratch: first you clear and fence the plot (environment), then you lay the concrete foundation (database settings), then you build the storage rooms and shelves (database tables/models), and finally you stock the shelves with cement and paint (seeding data). You cannot stock shelves before the building has walls! That is why the exact order below matters.

### Step 1: Creating an Isolated Python Workspace and Pinning Packages

**Files created:** `backend/requirements.txt`, `backend/.env.example`, `backend/venv/`

* **What is a Virtual Environment (`venv`)?**
  Imagine you are a mechanic working on two different cars: one needs metric wrenches and the other needs imperial wrenches. If you throw all tools into one messy toolbox, things clash. A Python **virtual environment (`venv`)** is a private folder (`backend/venv/`) that holds the exact Python interpreter and third-party libraries strictly for **DukaSync**, completely separate from other projects on your computer or on the Oracle Cloud VM.
* **What is `requirements.txt`?**
  It is a shopping list of every Python library our backend needs and their safe version ranges:
  * `Django>=5.1,<5.2`: Our web framework—it manages database tables, admin screens, and HTTP routing.
  * `djangorestframework`: Turns Django into a JSON API server so our Next.js website and Flutter mobile app can talk to it.
  * `django-cors-headers`: Allows our Next.js frontend (running on port `3000`) to safely call our Django backend (running on port `8000`) without the browser blocking the request for security reasons.
  * `drf-spectacular`: Automatically reads our Django API code and draws an interactive Swagger/OpenAPI documentation website.
  * `psycopg2-binary`: The driver that lets Python speak to PostgreSQL databases.
  * `dj-database-url` & `python-dotenv`: Lets us read secret keys and database passwords from a `.env` file instead of hardcoding passwords into our source code.
  * `gunicorn`: The industrial-grade web server we will use later on Linux/Oracle Cloud VM instead of Django's dev server.
* **Why we did this first:** You cannot run a single Django command (`manage.py`) until Django and its libraries are installed inside `backend/venv/`.

### Step 2: Configuring Django Settings, Timezone, and Dual-Database Support

**Files created:** `backend/manage.py`, `backend/config/__init__.py`, `backend/config/settings.py`, `backend/config/urls.py`, `backend/config/wsgi.py`

* **What is `manage.py`?**
  It is the remote control for your Django project. Every time you want to check for errors, create database tables, or run the server, you run `python manage.py <command>`.
* **What happens inside `config/settings.py`?**
  `settings.py` is the central control panel of the backend. Key decisions we made here:
  1. **`INSTALLED_APPS`:** We registered Django's built-in tools, third-party tools (`rest_framework`, `corsheaders`, `drf_spectacular`), and our 4 custom domain folders (`apps.core`, `apps.catalog`, `apps.pos_sync`, `apps.procurement`).
  2. **Smart Database Switching (`DATABASE_URL` vs. SQLite):** Setting up a full PostgreSQL server locally just to verify models takes extra steps. So we wrote an `if DATABASE_URL:` check: if a PostgreSQL URL is provided (in Docker or on the Oracle Cloud VM), Django uses PostgreSQL 16. If `DATABASE_URL` is blank (like on your laptop right now), Django automatically creates a single-file `db.sqlite3` database inside `backend/`. Same Python models, zero setup friction.
  3. **Kenyan Timezone (`TIME_ZONE = 'Africa/Nairobi'`):** All timestamps are stored and evaluated with East Africa Time (`UTC+3`) awareness (`USE_TZ = True`), so end-of-day cash-up reports match Kenyan business hours instead of UTC midnight.
  4. **Exact Money Precision (`COERCE_DECIMAL_TO_STRING = False`):** Prevents DRF from unexpectedly turning numeric JSON fields in unexpected ways while keeping `Decimal` precision intact inside Python and SQL.
* **What is `config/urls.py`?**
  It is the receptionist desk that routes incoming web addresses: `/admin/` goes to Django's admin panel, `/api/schema/` outputs the OpenAPI blueprint, and `/api/docs/` renders the interactive Swagger page.

### Step 3: Modeling Physical Branches and POS Terminals (core app)

**Files created:** `backend/apps/core/apps.py`, `backend/apps/core/models.py`, `backend/apps/core/admin.py`

* **What is a Django Model?**
  A Model is a Python class that describes **one database table**. Every attribute on the class becomes a **column** in that table, and every instance of the class becomes a **row**.
* **Why `core` comes before `catalog` and `pos_sync`:**
  Every product inventory count and every receipt belongs to a *where* (a store or van) and a *which device* (a counter PC or handheld). In database terms, `Branch` and `PosTerminal` are parent tables that other tables point to using a `ForeignKey`.
* **Tables built in `core/models.py`:**
  1. **`Branch`:** Represents either a physical shop (`RETAIL_DEPOT`, like `RUIRU-HQ`) or a moving distribution truck (`MOBILE_VAN`, like `VAN-KBZ419T`). Notice we treat a van as a special kind of branch! Why? Because a van carries its own stock on the road, has its own KRA eTIMS Control Unit serial (`KRA-OSCU-VAN-02`), and its own M-Pesa Till number (`849211`).
  2. **`PosTerminal`:** Represents an actual physical device (`POS-RUIRU-01` Web Register, `POS-RUIRU-02` Yard Tablet, `VAN-POS-01` Handheld). It tracks `is_online`, `last_heartbeat_at`, and `pending_outbox_count` so a store manager can tell at a glance if Counter 2's tablet is currently offline with unsent receipts.
* **Why we use `UUIDField` as Primary Keys (`id`):**
  Instead of `1, 2, 3...`, every row gets a universally unique 128-bit ID (e.g., `a3f1c8...`). When multiple devices create records offline and sync later, UUIDs never collide across devices.

### Step 4: Designing the Product Catalog and Two-Part Stock Ledger (catalog app)

**Files created:** `backend/apps/catalog/apps.py`, `backend/apps/catalog/models.py`, `backend/apps/catalog/admin.py`

* **Tables built in `catalog/models.py`:**
  1. **`Category`:** Groups items (`CEMENT`, `PAINT`, `ELECTRICAL`, `PLUMBING`, `STEEL`) and stores an `accent_hex` color code so POS buttons are visually color-coded for fast cashier recognition.
  2. **`Product`:** Holds the master item details—`sku` (short internal code like `SKU-CEM-001`), `barcode` (scanned number), `unit_of_measure` (`BAG`, `TIN`, `ROLL`), and pricing (`cost_price_ksh`, `retail_price_ksh`, `wholesale_price_ksh`).
     * **Kenyan KRA VAT Bands (`tax_category`):** Every product is tagged with KRA's official tax category: `A` (16% Standard VAT for cement/paint/cables), `E` (8% Special), `Z` (0% Zero-Rated, e.g., our solar battery `SKU-SOL-001`), or `X` (Exempt).
  3. **`BranchInventory` (The Current Scoreboard):** Tells you *right now* how many units of a product exist at a specific branch (`RUIRU-HQ` has `48` bags of Simba Cement; `VAN-KBZ419T` has `15` bags).
     * **`UniqueConstraint(fields=['branch', 'product'])`:** A database rule guaranteeing you can never accidentally create two conflicting stock rows for the same product in the same branch.
     * **`version`:** Increments every time stock changes so we can trace concurrent edits.
  4. **`StockMovement` (The Permanent Bank Statement):** While `BranchInventory` only tells you "we have 48 bags right now", `StockMovement` records *every single event* that got you there: `+100 INBOUND_GRN`, `-4 SALE_OUT`, `-2 SALE_OUT`, `+1 CONFLICT_RECONCILE`. We **never delete or edit** rows in `StockMovement`—it is an append-only audit trail so theft, breakage, or sync issues can always be traced back to the exact receipt and cashier.

### Step 5: Modeling Offline Sales, Sync Logs, and Conflict Incidents (pos_sync app)

**Files created:** `backend/apps/pos_sync/apps.py`, `backend/apps/pos_sync/models.py`, `backend/apps/pos_sync/admin.py`

* **Why offline sales need special database fields:**
  When a cashier sells `KSh 4,500` of hardware while the internet is down, the receipt cannot wait for the cloud server to assign an invoice number or KRA signature.
* **Tables built in `pos_sync/models.py`:**
  1. **`SaleTransaction`:** Represents the receipt header.
     * `client_tx_id` (`unique=True`): Generated *on the cashier's device* while offline. If the device tries to sync the same receipt twice during bad 3G reception, the database rejects duplicates automatically.
     * `provisional_receipt_no`: Temporary offline receipt number printed immediately for the customer (`PROV-RUIRU-00482`).
     * `payment_method` & `mpesa_receipt_code`: Supports Cash, online M-Pesa STK Push, and **Offline M-Pesa Till Codes** (e.g., `SJK8912M4P` read off the customer's SMS when the store's POS internet is out).
     * `etims_status` & fiscal fields: Tracks whether the receipt is still `OFFLINE_QUEUED` or has been upgraded to `ETIMS_SIGNED` with its `etims_cu_serial`, `etims_cu_invoice_no`, `etims_signature_hash`, and `etims_qr_payload`.
  2. **`SaleLineItem`:** Represents each row printed on the receipt (e.g., `4x Simba Cement @ KSh 750`). Notice it saves `sku_snapshot`, `product_name_snapshot`, and `unit_price_ksh` directly on the row—even if prices change next month, old receipts never change.
  3. **`SyncBatchLog`:** Records telemetry whenever a device reconnects and uploads a batch of offline receipts: how many were sent, how many were new, how many duplicates were safely skipped, how many conflicts occurred, payload bytes, and processing time in milliseconds.
  4. **`StockConflictIncident`:** Suppose Ruiru HQ only has `3` rolls of electrical cable left. While offline, Counter 1 sells `2` rolls and Counter 2 sells `2` rolls (`2 + 2 = 4` sold vs `3` in stock). Instead of crashing Counter 2's sync, DukaSync logs both sales, sets stock to `-1`, and automatically creates a `StockConflictIncident` (`OPEN_CONFLICT`) telling the Store Manager which terminals clashed and how many units were oversold (`oversold_units = 1`).

### Step 6: Modeling Suppliers and Inbound Stock Receipts (procurement app)

**Files created:** `backend/apps/procurement/apps.py`, `backend/apps/procurement/models.py`, `backend/apps/procurement/admin.py`

* **Why we need `procurement`:**
  Stock doesn't appear out of thin air—trucks deliver cement from Bamburi or paint from Crown Paints.
* **Tables built in `procurement/models.py`:**
  1. **`Supplier`:** Stores vendor details (Name, KRA PIN, Phone, Lead Time).
  2. **`GoodsReceivedNote` (GRN) & `GrnLineItem`:** Represents the official delivery note signed at the warehouse gate (`GRN-RUIRU-2026-0104`). When a GRN is recorded, it adds to `BranchInventory` and writes a matching `+INBOUND_GRN` row in `StockMovement`.

### Step 7: Generating Database Tables with Migrations

**Command executed:** `python manage.py makemigrations core catalog pos_sync procurement` followed by `python manage.py migrate`

* **What are Migrations?**
  Writing Python classes in `models.py` does not create SQL tables by itself.
  1. `makemigrations` inspects your Python models and generates blueprint scripts (`0001_initial.py` inside each app's `migrations/` folder) describing the exact SQL `CREATE TABLE` instructions.
  2. `migrate` executes those blueprint scripts against the actual database (`db.sqlite3` locally, or PostgreSQL 16 in production), physically creating the tables, foreign keys, indexes, and unique constraints.
* **What `python manage.py check` does:**
  Runs Django's built-in doctor—verifying all ForeignKeys, field names, admin classes, and settings have zero conflicts or missing configurations.

### Step 8: Writing the Idempotent Ruiru Hardware Seed Script

**File created:** `backend/apps/core/management/commands/seed_dukasync.py`

* **What is a Django Management Command?**
  By placing a file at `apps/core/management/commands/seed_dukasync.py`, we extend `manage.py` with our own custom command: `python manage.py seed_dukasync`.
* **What does "Idempotent" mean here?**
  "Idempotent" means **running the command 1 time or 100 times always leaves the database in the exact same clean state** without crashing on duplicate-key errors or duplicating rows. We wrapped the entire script inside `with transaction.atomic():` (meaning either *all* seed data saves cleanly or *none* of it saves if anything fails), cleared transactional demo rows, upserted our 2 branches (`RUIRU-HQ`, `VAN-KBZ419T`), 3 terminals, 5 categories, 12 Kenyan hardware SKUs, 2 suppliers, 1 GRN, 4 eTIMS-signed sales, and 1 open conflict incident (`CNF-RUIRU-0001`).

---

## 2. File-by-File Architecture Map

| File | Responsibility | Connections / Data Flow |
| :--- | :--- | :--- |
| `backend/requirements.txt` | Python dependency manifest | Installed inside `backend/venv/` |
| `backend/.env.example` | Environment variable template | Read by `python-dotenv` in `settings.py` |
| `backend/manage.py` | Django CLI runner | Loads `config.settings` and executes admin/migration commands |
| `backend/config/settings.py` | Core Django, DRF, CORS, DB (`DATABASE_URL`/SQLite), and OpenAPI config | Loaded by `manage.py` and `wsgi.py` |
| `backend/config/urls.py` | Root URL router (`/admin/`, `/api/schema/`, `/api/docs/`) | Extended in Phase 2 with `/api/v1/` endpoints |
| `backend/config/wsgi.py` | Production WSGI app entrypoint | Used by Gunicorn on Oracle Cloud VM |
| `backend/apps/core/models.py` | `Branch` & `PosTerminal` models | Parent foreign keys for inventory, sales, and GRNs |
| `backend/apps/catalog/models.py` | `Category`, `Product`, `BranchInventory`, `StockMovement` | Source of truth for SKU pricing, VAT band, and stock audit trail |
| `backend/apps/pos_sync/models.py` | `SaleTransaction`, `SaleLineItem`, `SyncBatchLog`, `StockConflictIncident` | Stores offline-synced sales, eTIMS fiscal signatures, and oversell conflicts |
| `backend/apps/procurement/models.py` | `Supplier`, `GoodsReceivedNote`, `GrnLineItem` | Feeds inbound stock additions into `BranchInventory` and `StockMovement` |
| `backend/apps/core/management/commands/seed_dukasync.py` | Idempotent demo data seeder | Populates all 4 apps inside one atomic transaction |

---

## 3. Deep-Dive on Advanced Code Patterns

### 3.1 Client-Generated `client_tx_id` (UUIDv7) vs. Auto-Increment Primary Keys
In `apps/pos_sync/models.py`, `SaleTransaction` has two identifiers:
- `id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)` (server row identity)
- `client_tx_id = models.CharField(max_length=64, unique=True, db_index=True)` (client idempotency key)

**Why this matters:** When a cashier in Ruiru completes a `KSh 4,500` sale while offline, the client device has no connection to PostgreSQL, so it cannot ask the database for the next sequential ID. Instead, the client generates a time-ordered **UUIDv7** (`client_tx_id`) at checkout time. If the mobile connection drops halfway through an HTTP upload and the client retries 3 times, PostgreSQL's `UNIQUE` index on `client_tx_id` lets the server recognize the duplicate immediately and return the original receipt instead of double-charging or double-deducting inventory.

### 3.2 Dual-Model Inventory Architecture (`BranchInventory` + `StockMovement`)
- **`BranchInventory`** is a fast O(1) lookup table (`UniqueConstraint(fields=['branch', 'product'])`) holding `quantity_on_hand` (a *signed* `IntegerField`) and `version` (`PositiveIntegerField`).
- **`StockMovement`** is an immutable append-only ledger storing `balance_before`, `quantity_delta`, `balance_after`, `movement_type`, `reference_code`, and `client_tx_id`.
- **Why `quantity_on_hand` is signed (allows negative values):** In an offline-first multi-counter store, `POS-RUIRU-01` and `POS-RUIRU-02` can both sell the last 2 rolls of `SKU-ELC-001` cable while offline. Rejecting the second synced sale with a `400 Bad Request` would drop a real-world cash transaction that already happened! Allowing `quantity_on_hand` to dip to `-1` preserves the financial ledger while generating an explicit `StockConflictIncident` for the manager to reconcile.

### 3.3 Tax-Inclusive Kenyan Retail VAT Split (`_compute_vat_split`)
In `seed_dukasync.py`, hardware prices like `KSh 750.00` for Simba Cement are **VAT-inclusive** (standard Kenyan retail display). Using `Decimal` arithmetic (`gross / Decimal('1.16')`) quantized to `0.01` and computing `vat = gross - net` guarantees `net + vat == gross` down to the exact cent with zero IEEE-754 binary floating-point rounding drift.

---

## 4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)

1. **Q: Why store `sku_snapshot`, `product_name_snapshot`, and `unit_price_ksh` on `SaleLineItem` when `Product` already has a ForeignKey?**
   > **Answer:** Because receipts and KRA eTIMS fiscal invoices are immutable legal/financial artifacts. If management raises the price of Simba Cement from `KSh 750` to `KSh 800` next Tuesday, or renames an item, querying historical receipts must still reflect the exact price, description, and VAT category charged on the day of sale.
2. **Q: Why allow `BranchInventory.quantity_on_hand` to go negative during offline sync instead of rejecting the transaction?**
   > **Answer:** In distributed POS systems, physical reality wins over database constraints. If a customer already paid cash or M-Pesa at Yard Tablet `POS-RUIRU-02` during a fiber outage, rejecting the sync would cause silent revenue loss and break cash-up reconciliation. Instead, we commit the sale idempotently, let the stock balance reflect the mathematical oversell (`-1`), and raise a `StockConflictIncident` for human resolution (yard recount, backorder, or credit note).
3. **Q: How do you ensure KRA's 4 tax bands (`A: 16%`, `E: 8%`, `Z: 0%`, `X: Exempt`) don't suffer from floating-point rounding errors?**
   > **Answer:** Every monetary column uses `DecimalField(max_digits=12, decimal_places=2)` backed by PostgreSQL `NUMERIC`, never `float`. Tax extraction uses `decimal.Decimal` division by `1 + (rate / 100)` quantized to 2 decimal places, with VAT derived as `gross - net` so line totals always balance cleanly.

---

## 5. How You Can Test This Right Now (Manual Verification Walkthrough)

Run these commands inside `backend/`:

1. **Verify Django system checks and migrations:**
   ```powershell
   .\venv\Scripts\python.exe manage.py check
   .\venv\Scripts\python.exe manage.py showmigrations core catalog pos_sync procurement
   ```
   *Expected:* `System check identified no issues (0 silenced)` and all `[X] 0001_initial` migrations applied.

2. **Re-run the idempotent seed command:**
   ```powershell
   .\venv\Scripts\python.exe manage.py seed_dukasync
   ```
   *Expected:* `DukaSync seed complete: 2 branches, 3 terminals, 5 categories, 12 SKUs, 24 branch inventories, 4 signed sales, 1 conflict incident, 1 GRN.`

3. **Inspect seeded Ruiru Hardware stock, eTIMS signed sales, and open conflict incident via Django shell:**
   ```powershell
   .\venv\Scripts\python.exe manage.py shell -c "
   from apps.catalog.models import BranchInventory
   from apps.pos_sync.models import SaleTransaction, StockConflictIncident
   for inv in BranchInventory.objects.filter(branch__code='RUIRU-HQ').select_related('product')[:5]:
       print(inv.product.sku, inv.product.name, '-> Stock:', inv.quantity_on_hand, inv.product.unit_of_measure)
   print('--- Signed Sales ---')
   for s in SaleTransaction.objects.all():
       print(s.provisional_receipt_no, s.etims_cu_invoice_no, 'KSh', s.grand_total_ksh, s.etims_status)
   print('--- Open Conflicts ---')
   for c in StockConflictIncident.objects.all():
       print(c.incident_code, c.product.sku, 'Oversold:', c.oversold_units, c.status)
   "
   ```
   *Expected:* Displays Ruiru HQ inventory balances (including `SKU-ELC-001` at `3` rolls), 4 `ETIMS_SIGNED` sales with `CU-INV-...` numbers, and 1 `OPEN_CONFLICT` (`CNF-RUIRU-0001`).
