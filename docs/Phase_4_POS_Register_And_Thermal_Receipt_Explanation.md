# Phase 4 Explanation: Next.js POS Register, Perforated KRA eTIMS Thermal Receipt Previewer & 1-Click Recruiter Blackout Arena

> **Phase:** Phase 4 of 7  
> **Scope:** Building the complete cashier POS register on `/` (`web/src/app/page.tsx`), shared VAT-inclusive math (`vat.ts`), Teenage-Engineering-inspired quick-tap SKU grid (`SkuRegisterGrid.tsx`), signature zigzag-perforated thermal receipt previewer (`ThermalReceiptPreview.tsx`), slide-over IndexedDB outbox drawer (`OutboxSyncDrawer.tsx`), and the 1-Click Recruiter Blackout Arena (`RecruiterDemoArena.tsx`).

---

## Table of Contents

- [1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)](#1-chronological-build-walkthrough-step-by-step-beginner-guide)
  - [Step 1: Extracting Shared Tax-Inclusive Kenyan VAT Math (vat.ts)](#step-1-extracting-shared-tax-inclusive-kenyan-vat-math-vatts)
  - [Step 2: Building the 1-Click Recruiter Blackout Lab (RecruiterDemoArena.tsx)](#step-2-building-the-1-click-recruiter-blackout-lab-recruiterdemoarenatsx)
  - [Step 3: Building the Quick-Tap Mechanical SKU Grid (SkuRegisterGrid.tsx)](#step-3-building-the-quick-tap-mechanical-sku-grid-skuregistergridtsx)
  - [Step 4: Designing the Perforated KRA eTIMS Thermal Receipt & SVG QR (ThermalReceiptPreview.tsx)](#step-4-designing-the-perforated-kra-etims-thermal-receipt--svg-qr-thermalreceiptpreviewtsx)
  - [Step 5: Building the Slide-Over Outbox Queue Inspector (OutboxSyncDrawer.tsx)](#step-5-building-the-slide-over-outbox-queue-inspector-outboxsyncdrawertsx)
  - [Step 6: Wiring the Full Split-Pane POS Register & Offline Checkout Loop (page.tsx)](#step-6-wiring-the-full-split-pane-pos-register--offline-checkout-loop-pagetsx)
- [2. File-by-File Architecture Map](#2-file-by-file-architecture-map)
- [3. Deep-Dive on Advanced Code Patterns](#3-deep-dive-on-advanced-code-patterns)
  - [3.1 Reconciling Offline Provisional Receipts With Signed eTIMS Receipts](#31-reconciling-offline-provisional-receipts-with-signed-etims-receipts)
  - [3.2 Zero-Dependency Deterministic SVG QR Matrix & Serrated Paper Teeth](#32-zero-dependency-deterministic-svg-qr-matrix--serrated-paper-teeth)
  - [3.3 Preventing Double-Submit Race Conditions on F9 & Sync Buttons](#33-preventing-double-submit-race-conditions-on-f9--sync-buttons)
- [4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)](#4-interview-defense-cheat-sheet-kenyan-cto-questions)
- [5. How You Can Test This Right Now (Manual Verification Walkthrough)](#5-how-you-can-test-this-right-now-manual-verification-walkthrough)

---

## 1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)

In Phase 3 we wired the empty cash register's chassis, colors, and offline IndexedDB memory chip. In Phase 4, we attached the **product keycaps, thermal receipt printer, tender keypad, and interactive demo simulator** so a cashier (or technical recruiter) can ring up real Kenyan hardware sales online or during an internet blackout.

### Step 1: Extracting Shared Tax-Inclusive Kenyan VAT Math (vat.ts)

**File created:** `web/src/lib/vat.ts`

* **Why create `vat.ts` before building UI components?**
  In Kenya, hardware shops display **tax-inclusive prices** on the shelf (for example, `KSh 750.00` for a bag of Simba Cement already includes 16% VAT). However, KRA eTIMS receipts must print the **net price before tax** (`KSh 646.55`) plus the **16% VAT portion** (`KSh 103.45`) separately.
* **Why keep this formula in one shared helper:**
  Both the live shopping cart *and* the 1-Click `KSh 4,500` Demo button need the exact same math (`gross / (1 + rate / 100)` rounded to 2 decimal places, with `vat = gross - net`). Putting `computeCartVatBreakdown()` and `formatKsh()` in `vat.ts` guarantees zero duplicated logic and ensures the offline receipt total matches what Django calculates when synced!

### Step 2: Building the 1-Click Recruiter Blackout Lab (RecruiterDemoArena.tsx)

**File created:** `web/src/components/pos/RecruiterDemoArena.tsx`

* **What this component solves:**
  A busy engineering lead or CTO shouldn't have to guess which products to click or manually open DevTools to disable Wi-Fi just to see your offline-first architecture work.
* **What it displays:**
  1. Live counters across the top (`NET: ONLINE/OFFLINE`, `PENDING SYNC: X`, `eTIMS SIGNED: Y`, `CONFLICTS: Z`) plus a `RESET LAB` button.
  2. Four numbered scenario keycaps (`[1]` Ring `KSh 4,500` offline sale, `[2]` Simulate dual-cashier cable conflict, `[3]` Restore internet and drain outbox, `[4]` Re-send the last batch to prove idempotency).

### Step 3: Building the Quick-Tap Mechanical SKU Grid (SkuRegisterGrid.tsx)

**File created:** `web/src/components/pos/SkuRegisterGrid.tsx`

* **How a cashier uses it:**
  * Category buttons along the top (`ALL`, `CEMENT`, `PAINT`, `ELECTRICAL`, `PLUMBING`, `STEEL`) filter items in one tap, alongside the `Alt+K` barcode search bar in the header.
  * Each product is rendered as a sharp `4px` Teenage-Engineering-inspired mechanical keycap tile showing:
    * SKU code (`SKU-CEM-001`) and KRA tax band badge (`A 16%` or `Z 0%` for solar equipment).
    * Unit price in tabular `IBM Plex Mono` (`KSh 750.00`).
    * **Live Projected Stock Micro-Bar:** Even *before* you hit checkout, tapping a tile 4 times updates its visual stock counter (`48 -> 44 BAG`) and shifts the micro-bar from Green (`HEALTHY`) to Orange (`LOW_STOCK`) or Red (`OUT_OF_STOCK` / `NEGATIVE_CONFLICT`).

### Step 4: Designing the Perforated KRA eTIMS Thermal Receipt & SVG QR (ThermalReceiptPreview.tsx)

**File created:** `web/src/components/pos/ThermalReceiptPreview.tsx`

* **Why this is DukaSync's signature "Wow" component:**
  Every cashier recognizes an 80mm thermal paper strip. Instead of a boring white card, we wrapped the receipt inside `.receipt-zigzag-top` and `.receipt-zigzag-bottom` CSS gradients to draw serrated tear-off teeth.
* **Two Live Visual States:**
  1. **Before/During Offline Checkout (`OFFLINE_QUEUED`):** Displays a high-contrast orange **`OFFLINE PROVISIONAL RECEIPT`** banner stamped with the device's `UUIDv7` key.
  2. **After Online Sync (`ETIMS_SIGNED`):** Automatically transforms into a green **`KRA eTIMS OSCU VERIFIED (DEMO)`** block showing the Control Unit Serial (`KRA-OSCU-RUIRU-01`), sequential CU Invoice (`CU-INV-...`), HMAC-SHA256 signature (`XXXX-XXXX-XXXX-XXXX`), and a crisp 21×21 SVG QR matrix generated directly from the verification URL.
* **Dark Mode Convenience (`PAPER VIEW` button):** Even when working in Dark Mode (*Night Shift Deck*), a cashier can click `PAPER VIEW` to preview the receipt on realistic bright warm thermal paper (`#FAF8F2`).

### Step 5: Building the Slide-Over Outbox Queue Inspector (OutboxSyncDrawer.tsx)

**File created:** `web/src/components/pos/OutboxSyncDrawer.tsx`

* Clicking `OUTBOX: X` in the top Command Header slides open this side drawer so engineers can inspect the raw queued transactions sitting inside browser IndexedDB (`provisional_receipt_no`, `client_tx_id` UUIDv7, `grand_total_ksh`) alongside recent server `SyncBatchLog` telemetry (`processing_ms`, `newly_committed_count`, `idempotent_skipped_count`).

### Step 6: Wiring the Full Split-Pane POS Register & Offline Checkout Loop (page.tsx)

**File modified:** `web/src/app/page.tsx`

* Brings all pieces together in a responsive 62% / 38% split layout:
  * **Left Column:** `SkuRegisterGrid` + a clickable **Recent Counter Receipts** strip (tap any past receipt to load its thermal tape on the right).
  * **Right Column:** Active Cart quantity adjuster (`-` / `+` / `CLEAR`), `ThermalReceiptPreview`, and the **Tender & Checkout Keypad** supporting `CASH`, `M-PESA STK`, `OFFLINE TILL CODE` (with SMS ref input like `SJK8912M4P`), and `DUKA CREDIT TAB`, plus the **`F9`** keyboard checkout shortcut.

---

## 2. File-by-File Architecture Map

| File | Responsibility | Connections / Data Flow |
| :--- | :--- | :--- |
| `web/src/lib/vat.ts` | Shared VAT-inclusive math (`computeCartVatBreakdown`) & `formatKsh` | Used by `page.tsx`, `ThermalReceiptPreview.tsx`, `OutboxSyncDrawer.tsx` |
| `web/src/components/pos/RecruiterDemoArena.tsx` | 4-button Blackout Lab & live counters | Triggers demo callbacks defined in `page.tsx` |
| `web/src/components/pos/SkuRegisterGrid.tsx` | Category filter bar + mechanical SKU tiles + stock micro-bars | Feeds clicks into `cart` state in `page.tsx` |
| `web/src/components/pos/ThermalReceiptPreview.tsx` | Zigzag 80mm receipt tape + `DeterministicQrSvg` + eTIMS status | Renders either live `cart` preview or selected `activeReceipt` |
| `web/src/components/pos/OutboxSyncDrawer.tsx` | IndexedDB queue & `SyncBatchLog` slide-over inspector | Opened via `CommandHeader`, calls `triggerOutboxFlush()` |
| `web/src/app/page.tsx` | Main POS Register workspace, tender keypad & `F9` checkout | Coordinates IndexedDB (`offline-db.ts`) and Django API (`api.ts`) |

---

## 3. Deep-Dive on Advanced Code Patterns

### 3.1 Reconciling Offline Provisional Receipts With Signed eTIMS Receipts
When a sale completes offline in `commitSaleEntries()`:
1. IndexedDB local stock decrements immediately (`decrementLocalSkuStock`), the payload is written to `outbox_queue` (`enqueueOfflineSale`), and a provisional `SaleTransactionRecord` (`etims_status: 'OFFLINE_QUEUED'`) is saved into `local_receipts`.
2. In `loadWorkspaceData()`, we fetch `serverSales` from Django and merge them with `localRecs` using `serverTxIds = new Set(serverSales.map(s => s.client_tx_id))` so queued local receipts appear alongside synced server receipts without duplicates.
3. The moment `[3] RESTORE ONLINE & DRAIN` runs, `syncOutboxBatch()` posts the queued array to Django, overwrites `local_receipts` with the server's `ETIMS_SIGNED` records, and deletes those IDs from `outbox_queue`.

### 3.2 Zero-Dependency Deterministic SVG QR Matrix & Serrated Paper Teeth
Instead of pulling in a 60 KB third-party canvas QR library that might fail SSR or bloat bundle size, `DeterministicQrSvg` in `ThermalReceiptPreview.tsx` builds a deterministic 21×21 SVG `<rect>` matrix:
- Draws the three canonical 7×7 corner QR finder patterns (`drawFinder(0,0)`, `(0,14)`, `(14,0)`).
- Hashes the `etims_qr_payload` string using FNV-1a (`2166136261`) to populate the internal data modules crisply with `shapeRendering="crispEdges"`.
And `.receipt-zigzag-top` / `.receipt-zigzag-bottom` use two opposing `45deg`/`135deg` CSS `linear-gradient` repeats (`10px × 7px`) to render crisp thermal paper perforation teeth in pure CSS.

### 3.3 Preventing Double-Submit Race Conditions on `F9` & Sync Buttons
If an impatient cashier mashes `F9` or double-clicks `COMPLETE SALE`, `busyAction` (`'checkout' | 'demo-4500' | 'demo-drain' | ...`) immediately locks the tender button and demo strip until the `Promise` settles in `finally { setBusyAction(null); }`. Even if a network retry *did* slip through, the backend's `client_tx_id` idempotency guard guarantees zero duplicate sales.

---

## 4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)

1. **Q: How do you avoid rounding discrepancies between offline TypeScript cart totals and Django's PostgreSQL totals?**
   > **Answer:** Both sides share the exact same Kenyan VAT-inclusive extraction formula: `net = round(gross / (1 + rate/100), 2)` and `vat = round(gross - net, 2)` per line item, rather than multiplying `net * 1.16` backwards. That way `net + vat` always equals the exact shelf price displayed to the Kenyan buyer.
2. **Q: Why record an offline M-Pesa Till confirmation code (`SJK8912M4P`) instead of blocking M-Pesa sales during an ISP fiber cut?**
   > **Answer:** During a shop internet outage, the customer's mobile phone still has Safaricom cellular connectivity and can pay the merchant's Buy Goods Till via SIM Toolkit or `*334#`. Capturing the SMS `TransID` inside the offline sale lets the cashier release the goods immediately while allowing automated C2B reconciliation once the shop's fiber link returns.
3. **Q: What happens if the cashier refreshes the browser tab after ringing up 3 offline sales before internet comes back?**
   > **Answer:** Because all 3 transactions are persisted in IndexedDB (`outbox_queue` and `local_receipts`) and the catalog snapshot (`catalog_skus`) already reflects the decremented local stock, refreshing the browser tab offline reloads the exact same catalog balances, outbox count (`3`), and provisional receipts seamlessly.

---

## 5. How You Can Test This Right Now (Manual Verification Walkthrough)

1. **Ensure both servers are running:**
   - **Terminal 1 (Django):** `cd backend` -> `.\venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000`
   - **Terminal 2 (Next.js):** `cd web` -> `npm run dev`
2. **Open `http://localhost:3000` and run the 4-Step Blackout Lab:**
   - **Step 1:** Click **`[1] KSh 4,500 OFFLINE SALE`**.
     - *Verify:* The header switches to **`OFFLINE BLACKOUT`** with the orange warning banner, **`PENDING SYNC: 1`** increments, Simba Cement drops from `48` to `44 BAG`, and the right-hand thermal receipt renders **`PROV-RUIRU-...`** with an orange **`OFFLINE PROVISIONAL RECEIPT`** stamp and `UUIDv7` key.
   - **Step 2:** Click **`[3] RESTORE ONLINE & DRAIN`**.
     - *Verify:* The header switches back to **`ONLINE • FIBER UP`**, **`PENDING SYNC`** drops to `0`, and the exact same receipt upgrades in place to a green **`KRA eTIMS OSCU VERIFIED (DEMO)`** block with `CU-INV-...`, HMAC signature, and QR code!
   - **Step 3:** Click **`[4] RE-SEND LAST BATCH`**.
     - *Verify:* Telemetry log reports `newly_committed=0, idempotent_skipped=1`—proving duplicate network retries never double-deduct cement or paint.
   - **Step 4:** Click **`[2] DUAL-CASHIER CONFLICT`** to test multi-terminal oversell detection on `SKU-ELC-001` (watch `CONFLICTS` increment), then click **`RESET LAB`** anytime to restore the clean baseline.
