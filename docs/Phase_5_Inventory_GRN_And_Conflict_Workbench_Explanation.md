# Phase 5 Explanation: Next.js Inventory Ledger, GRN Split-Pane Builder, Conflict Resolution Workbench & eTIMS Tax Console

> **Phase:** Phase 5 of 7  
> **Scope:** Building the three Store Manager & Inventory Controller workspaces (`/inventory`, `/conflicts`, and `/etims`) so managers can audit immutable `StockMovement` logs, receive inbound supplier stock via GRNs, resolve multi-device offline oversell conflicts, and inspect KRA eTIMS VAT 16% tax schedules.

---

## Table of Contents

- [1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)](#1-chronological-build-walkthrough-step-by-step-beginner-guide)
  - [Step 1: Building the Append-Only Stock Movement Table (StockMovementTable.tsx)](#step-1-building-the-append-only-stock-movement-table-stockmovementtabletsx)
  - [Step 2: Building the Split-Pane Goods Received Note Builder (GrnSplitBuilder.tsx)](#step-2-building-the-split-pane-goods-received-note-builder-grnsplitbuildertsx)
  - [Step 3: Assembling the Inventory Control Page (/inventory)](#step-3-assembling-the-inventory-control-page-inventory)
  - [Step 4: Designing the Conflict Resolution Card & Workbench (/conflicts)](#step-4-designing-the-conflict-resolution-card--workbench-conflicts)
  - [Step 5: Building the KRA eTIMS OSCU & VAT 16% Tax Console (/etims)](#step-5-building-the-kra-etims-oscu--vat-16-tax-console-etims)
- [2. File-by-File Architecture Map](#2-file-by-file-architecture-map)
- [3. Deep-Dive on Advanced Code Patterns](#3-deep-dive-on-advanced-code-patterns)
  - [3.1 Compensating Entries vs. Mutating History During Conflict Resolution](#31-compensating-entries-vs-mutating-history-during-conflict-resolution)
  - [3.2 Cross-Route Reactive Synchronization via syncRevision](#32-cross-route-reactive-synchronization-via-syncrevision)
- [4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)](#4-interview-defense-cheat-sheet-kenyan-cto-questions)
- [5. How You Can Test This Right Now (Manual Verification Walkthrough)](#5-how-you-can-test-this-right-now-manual-verification-walkthrough)

---

## 1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)

Up through Phase 4, DukaSync was built from the **cashier's perspective** (ringing up hardware items and printing thermal receipts). In Phase 5, we switch hats to the **Store Manager and Accountant's perspective**: restocking shelves when trucks arrive from Bamburi or Crown Paints, investigating what happened when two offline tablets oversold the same electrical cable, and verifying monthly VAT figures for KRA.

### Step 1: Building the Append-Only Stock Movement Table (StockMovementTable.tsx)

**File created:** `web/src/components/inventory/StockMovementTable.tsx`

* **Why a current stock number isn't enough:**
  If Simba Cement says `48 BAGS` today when you expected `60`, simply staring at the number `48` tells you nothing. You need to see the chronological story: *"At 08:10 AM we received +100 bags via GRN; at 09:42 AM POS-01 sold -6 bags; at 10:15 AM POS-02 synced -4 bags."*
* **What this component displays:**
  A crisp, high-density tabular ledger rendered in `IBM Plex Mono` (`tabular-nums`) showing `TIMESTAMP`, `MOVEMENT TYPE` (`SALE_OUT`, `INBOUND_GRN`, `CONFLICT_RECONCILE`), `SKU / PRODUCT`, `TERMINAL`, `BEFORE`, `DELTA (+/-)`, `AFTER`, and `REFERENCE / CLIENT TX`. Managers can filter by movement type or type into the header `Alt+K` search bar to trace any single receipt or SKU.

### Step 2: Building the Split-Pane Goods Received Note Builder (GrnSplitBuilder.tsx)

**File created:** `web/src/components/inventory/GrnSplitBuilder.tsx`

* **What is a GRN in plain English?**
  When a supplier truck backs into the Ruiru loading bay with 50 bags of cement and an invoice, the store manager counts the bags and signs a **Goods Received Note (GRN)**.
* **How the Split-Pane UI works:**
  * **Left Pane:** Select the supplier (`Bamburi Cement PLC` or `Crown Paints Kenya PLC`), enter the supplier's delivery invoice number, add one or more SKU lines with `quantity_received` and `unit_cost_ksh`, and add gate inspection notes.
  * **Right Pane:** Automatically calculates total inbound value in `KSh` live as you type, lists recent committed GRNs, and provides a Hazard Amber **`COMMIT INBOUND GRN TO STOCK LEDGER`** button calling `POST /api/v1/procurement/grns/`.

### Step 3: Assembling the Inventory Control Page (/inventory)

**File created:** `web/src/app/inventory/page.tsx`

* Combines three layers on one cohesive page:
  1. **Live Branch SKU Snapshot Strip:** Shows every SKU's `quantity_on_hand`, optimistic `version` counter (`v1`, `v2`, etc.), and color-coded status (Green healthy, Orange low-stock alert when `<= reorder_threshold`, Red negative conflict).
  2. **`GrnSplitBuilder`** for restocking.
  3. **`StockMovementTable`** below so the moment you commit a `+50 Bags` GRN, you immediately watch the new `+INBOUND_GRN` row appear at the top of the ledger!

### Step 4: Designing the Conflict Resolution Card & Workbench (/conflicts)

**Files created:** `web/src/components/inventory/ConflictResolutionCard.tsx`, `web/src/app/conflicts/page.tsx`

* **How the Conflict Workbench makes distributed bugs visible and solvable:**
  Each `StockConflictIncident` card (`CNF-RUIRU-0001`, etc.) lays out a 5-box forensic diff side by side:
  1. `TRIGGERING TERMINAL` (e.g., `POS-RUIRU-02`, expected `>= 2` rolls)
  2. `COMPETING TERMINAL` (e.g., `POS-RUIRU-01`, committed earlier offline)
  3. `SERVER STOCK BEFORE` (`1 ROLL`)
  4. `RESULTING STOCK` (`-1 ROLL`)
  5. `OVERSOLD DELTA` (`-1 ROLL`)
* **Three Mechanical Resolution Actions:**
  * **`[A] YARD COUNT (+COMPENSATING STOCK)`** (`RESOLVED_YARD_ADJUST`): Used when a physical yard check finds unlogged stock (e.g. an extra roll on Rack B) and restores the database balance via an explicit `+CONFLICT_RECONCILE` entry.
  * **`[B] ALLOCATE SUPPLIER BACKORDER`** (`RESOLVED_BACKORDER`): Marks the oversell as fulfilled via incoming supplier delivery.
  * **`[C] ISSUE CREDIT NOTE / REFUND`** (`RESOLVED_CREDIT_NOTE`): Documents customer refund/credit.

### Step 5: Building the KRA eTIMS OSCU & VAT 16% Tax Console (/etims)

**File created:** `web/src/app/etims/page.tsx`

* Aggregates all receipts for the active branch (`RUIRU-HQ` or `VAN-KBZ419T`) into 4 KPI summary cards (`TOTAL GROSS SALES`, `OUTPUT VAT 16% (RATE A)` + `ZERO-RATED (Z/X)`, `eTIMS OSCU SIGNED INVOICES`, and `OFFLINE PROVISIONAL QUEUED`).
* Clicking any row in the **Fiscal Invoice Register** loads that exact receipt inside the signature **Perforated Thermal Receipt Previewer** on the right so auditors can inspect its CU serial, CU invoice number, HMAC signature, and QR code.

---

## 2. File-by-File Architecture Map

| File | Responsibility | Connections / Data Flow |
| :--- | :--- | :--- |
| `web/src/components/inventory/StockMovementTable.tsx` | Filterable append-only `StockMovement` audit table | Reads `movements` from `/api/v1/catalog/movements/` |
| `web/src/components/inventory/GrnSplitBuilder.tsx` | Split-pane supplier delivery receiving form | Posts to `/api/v1/procurement/grns/`, bumps `syncRevision` |
| `web/src/app/inventory/page.tsx` | `/inventory` route combining SKU balances, GRNs & movements | Shares `CommandHeader` & `OutboxSyncDrawer` |
| `web/src/components/inventory/ConflictResolutionCard.tsx` | Forensic diff card + `[A]/[B]/[C]` resolution controls | Calls `/api/v1/sync/conflicts/<id>/resolve/` |
| `web/src/app/conflicts/page.tsx` | `/conflicts` workbench + 1-click conflict simulator | Lists `StockConflictIncident` items for active branch |
| `web/src/app/etims/page.tsx` | `/etims` VAT 16% tax console + live thermal receipt inspector | Merges local provisional receipts + server signed sales |

---

## 3. Deep-Dive on Advanced Code Patterns

### 3.1 Compensating Entries vs. Mutating History During Conflict Resolution
In naive CRUD apps, fixing a negative stock count (`-1`) means running `UPDATE inventory SET qty = 0`. In financial and inventory accounting, **silently overwriting numbers destroys the audit trail**.
When a manager clicks **`[A] YARD COUNT (+COMPENSATING STOCK)`** in `ConflictResolutionCard.tsx`, Django's `resolve_stock_conflict()` keeps the original `-2 SALE_OUT` movement untouched, updates `BranchInventory`, and appends a brand-new `+CONFLICT_RECONCILE` movement row linked to `CNF-RUIRU-...`. Every unit change from day one sums cleanly to `quantity_on_hand`.

### 3.2 Cross-Route Reactive Synchronization via `syncRevision`
Across `/`, `/inventory`, `/conflicts`, and `/etims`, `DukaSyncShellProvider` exposes a monotonic counter `syncRevision` and `bumpSyncRevision()`. Whenever a GRN is committed, a conflict is resolved, or an outbox batch drains, calling `bumpSyncRevision()` triggers `useEffect` reloads across mounted data panels so KPIs, stock version counters (`v1 -> v2`), and movement tables refresh automatically without manual browser reloads.

---

## 4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)

1. **Q: Why should an ERP/POS system never allow `UPDATE` or `DELETE` on `StockMovement` rows?**
   > **Answer:** Because `StockMovement` is a forensic double-check ledger, just like a bank statement. If someone deletes or edits an old movement to hide shrinkage, you lose reconciliation integrity. Corrections must always be posted as compensating adjustment entries (`INBOUND_GRN`, `DAMAGE_ADJUST`, `CONFLICT_RECONCILE`) with a timestamp, user name, and reason.
2. **Q: What is the difference between perpetual inventory (what DukaSync uses) and periodic inventory?**
   > **Answer:** Periodic inventory only knows stock levels after a physical end-of-month count. Perpetual inventory updates `BranchInventory` and appends to `StockMovement` on every single sale, return, transfer, and GRN in real time—giving Kenyan hardware managers immediate low-stock alerts and shrinkage detection.
3. **Q: Why separate `Rate A (16%)` from `Rate Z (0%)` on the eTIMS VAT Schedule?**
   > **Answer:** Under Kenyan tax law, standard construction materials (cement, paint, cables) attract 16% VAT while eligible solar equipment (`SKU-SOL-001`) is zero-rated (`0%`). Reporting them separately ensures accurate monthly KRA iTax / eTIMS VAT3 return preparation without over-declaring output tax on zero-rated goods.

---

## 5. How You Can Test This Right Now (Manual Verification Walkthrough)

Ensure Django (`127.0.0.1:8000`) and Next.js (`localhost:3000`) are running:

1. **Test Inbound GRN & Append-Only Stock Ledger (`/inventory`):**
   - Click **`STOCK & GRN`** in the top Command Header (`http://localhost:3000/inventory`).
   - Confirm `SKU-CEM-001` currently shows `48 BAG`.
   - In the **GRN Builder**, submit `+50` units of `SKU-CEM-001` from `Bamburi Cement PLC`.
   - *Expected:* `SKU-CEM-001` jumps to `98 BAG`, its version counter increments (`v1 -> v2`), and a green `+50 INBOUND_GRN` row appears at the top of the **Stock Movement Audit Ledger**.
2. **Test Multi-Device Conflict Resolution (`/conflicts`):**
   - Click **`CONFLICTS`** in the header (`http://localhost:3000/conflicts`).
   - Inspect `CNF-RUIRU-0001` (or click **`TRIGGER SIMULATED MULTI-TERMINAL CONFLICT`** to generate `CNF-RUIRU-0002`).
   - Enter a note and click **`[A] YARD COUNT (+COMPENSATING STOCK)`**.
   - *Expected:* The incident badge flips to `RESOLVED_YARD_ADJUST` and a `+CONFLICT_RECONCILE` entry is written to the ledger.
3. **Test KRA eTIMS OSCU Tax Console (`/etims`):**
   - Click **`KRA eTIMS`** in the header (`http://localhost:3000/etims`).
   - Verify the **Output VAT 16% (Rate A)** vs. **Zero-Rated (Z/X)** cards and click different rows in the **Fiscal Invoice Register** to preview each receipt's CU serial, HMAC signature, and QR code.
