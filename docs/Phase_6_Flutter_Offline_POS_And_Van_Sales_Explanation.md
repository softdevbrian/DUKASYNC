# Phase 6 Explanation: Flutter 3 Offline-First POS & Field Van-Sales Companion

> **Phase:** Phase 6 of 7  
> **Scope:** Building the native Flutter 3 tablet/mobile POS and rural field van-sales companion (`mobile/`), backed by local SQLite Write-Ahead persistence, UUIDv7 outbox queueing, dual Light/Dark system auto-detect theming via `ThemeExtension`, and an 80mm thermal receipt sheet with `CustomPainter` serrated edges.

---

## Table of Contents

- [1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)](#1-chronological-build-walkthrough-step-by-step-beginner-guide)
  - [Step 1: Configuring Dependencies & Strict Lint Rules (`pubspec.yaml` & `analysis_options.yaml`)](#step-1-configuring-dependencies--strict-lint-rules-pubspecyaml--analysis_optionsyaml)
  - [Step 2: Designing the Dual Light/Dark Hardware Theme (`dukasync_theme.dart`)](#step-2-designing-the-dual-lightdark-hardware-theme-dukasync_themedart)
  - [Step 3: Defining Strongly Typed POS, Receipt & Van-Route Models (`pos_models.dart`)](#step-3-defining-strongly-typed-pos-receipt--van-route-models-pos_modelsdart)
  - [Step 4: Creating the Local SQLite Write-Ahead Store (`local_pos_store.dart`)](#step-4-creating-the-local-sqlite-write-ahead-store-local_pos_storedart)
  - [Step 5: Building the Reactive Outbox & Kill-Switch Controller (`outbox_sync_controller.dart`)](#step-5-building-the-reactive-outbox--kill-switch-controller-outbox_sync_controllerdart)
  - [Step 6: Crafting the Thermal Receipt (`thermal_receipt_sheet.dart`) & 3 Operational Screens](#step-6-crafting-the-thermal-receipt-thermal_receipt_sheetdart--3-operational-screens)
  - [Step 7: Wiring the App Shell, `ThemeMode.system` Default & 4-Tab Navigation (`main.dart`)](#step-7-wiring-the-app-shell-thememodesystem-default--4-tab-navigation-maindart)
- [2. File-by-File Architecture Map](#2-file-by-file-architecture-map)
- [3. Deep-Dive on Advanced Code Patterns](#3-deep-dive-on-advanced-code-patterns)
  - [3.1 Custom `ThemeExtension<DukaSyncTokens>` & OS-Level `ThemeMode.system` Persistence](#31-custom-themeextensiondukasynctokens--os-level-thememodesystem-persistence)
  - [3.2 Drawing Serrated Thermal Paper & Deterministic QR Codes with `CustomPainter`](#32-drawing-serrated-thermal-paper--deterministic-qr-codes-with-custompainter)
  - [3.3 UUIDv7 Idempotency Keys & SQLite In-Memory Fallback for Headless Testing](#33-uuidv7-idempotency-keys--sqlite-in-memory-fallback-for-headless-testing)
- [4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)](#4-interview-defense-cheat-sheet-kenyan-cto-questions)
- [5. How You Can Test This Right Now (Manual Verification Walkthrough)](#5-how-you-can-test-this-right-now-manual-verification-walkthrough)

---

## 1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)

Think about what happens inside a busy hardware yard in Ruiru or aboard a delivery truck (`VAN-KBZ419T`) heading down to Gatundu South when Safaricom 4G drops out completely:

* A customer standing with a wheelbarrow of Bamburi Cement **will not wait** for a spinning loading circle.
* If your mobile POS is just a thin wrapper around REST API calls, **zero sales can happen offline**, queues back up, and cashiers write numbers in exercise books that never match inventory.
* In Phase 6, we built a **self-contained offline-first Flutter application** (`mobile/`) that stores products and receipts inside an **on-device SQLite database**, rings up cash/M-Pesa/credit tickets in milliseconds even in Airplane Mode, renders authentic **80mm serrated thermal tickets**, and replays queued transactions to Django when connectivity returns.

---

### Step 1: Configuring Dependencies & Strict Lint Rules (`pubspec.yaml` & `analysis_options.yaml`)

**Files created:** `mobile/pubspec.yaml`, `mobile/analysis_options.yaml`

* **What we installed and why each package exists:**
  * `sqflite` + `path`: Lets the tablet/phone maintain a real embedded SQLite file (`dukasync_mobile_pos.db`) right on flash storage so queued sales survive battery drain or forced app restarts.
  * `http`: Sends lightweight JSON batches to Django (`/api/v1/catalog/bootstrap/` and `/api/v1/sync/outbox/`) whenever online.
  * `shared_preferences`: Saves the cashier's appearance choice (`system`, `light`, or `dark`) across launches without locking up boot time.
  * `google_fonts`: Pairs **Space Grotesk**, **IBM Plex Sans**, and **IBM Plex Mono** with `FontFeature.tabularFigures()` so every Kenya Shilling column aligns vertically to the cent.
  * `flutter_lints`: Enforces `prefer_const_constructors` and `avoid_print` cleanly across every widget file.

---

### Step 2: Designing the Dual Light/Dark Hardware Theme (`dukasync_theme.dart`)

**File created:** `mobile/lib/core/theme/dukasync_theme.dart`

* **Why standard Material colors aren't enough:**
  Material Design gives you generic `primary`, `secondary`, and `surface`, whereas our Neo-Brutalist Industrial Utilitarian system needs specific domain slots: **thermal receipt paper (`surfaceReceipt`)**, **recessed steel chassis (`surfaceChassis`)**, **solid 0-blur hard borders/shadows (`shadowHard`)**, and **distinct KRA eTIMS Signed emerald badges vs. Offline Queued amber badges**.
* **What we built:**
  `DukaSyncTokens extends ThemeExtension<DukaSyncTokens>` carries 24 calibrated tokens for both Light Mode (`#F4F5F7` cool steel canvas, `#F59E0B` Hazard Amber accent) and Dark Mode (`#0F172A` anodized slate, `#1E293B` elevated steel panels, warm `#1C1B18` thermal slate receipts). Any widget grabs colors cleanly via `context.dukaTokens`.

---

### Step 3: Defining Strongly Typed POS, Receipt & Van-Route Models (`pos_models.dart`)

**File created:** `mobile/lib/core/models/pos_models.dart`

* **What models live here:**
  1. `PosProduct`: Mirrors Django's catalog payload (`sku`, `barcode`, `categoryCode`, `categoryAccentHex`, `taxCategory`, `taxRatePercent`, `retailPriceKsh`, `quantityOnHand`, `inventoryVersion`).
  2. `CartLine`: Wraps a tapped `PosProduct` + `quantity`, exposing getters `lineTotalKsh`, `lineNetKsh`, and `lineVatKsh` using exact VAT-inclusive math (`lineTotal / (1 + taxRate / 100)`).
  3. `OfflineSaleLine` & `OfflineSaleRecord`: Represent a committed receipt—including `clientTxId` (UUIDv7), `provisionalReceiptNo`, payment tender, optional M-Pesa ref, `etimsStatus` (`OFFLINE_QUEUED` vs `ETIMS_SIGNED`), CU serial, signature hash, QR payload, and `toOutboxPayload()` serializer matching Django's `POST /api/v1/sync/outbox/` contract.
  4. `VanRouteStop`: Models rural delivery stops along the `VAN-KBZ419T` corridor (`PENDING`, `DELIVERED_OFFLINE`, `RETURN_LOGGED`).
  5. `formatKsh(double amount)`: Formats `12500.0` into `KSh 12,500.00` consistently without needing external locale bloat.

---

### Step 4: Creating the Local SQLite Write-Ahead Store (`local_pos_store.dart`)

**File created:** `mobile/lib/core/database/local_pos_store.dart`

* **Two SQLite tables kept in `dukasync_mobile_pos.db`:**
  * `catalog_skus (branch_code, sku, payload_json)` — stores the branch's latest hydrated catalog so search and checkout work offline instantly.
  * `offline_sales (client_tx_id, branch_code, is_synced, client_created_at, payload_json)` — stores every completed receipt in write-ahead fashion **before** any HTTP request is attempted.
* **Automatic test fallback:** If `sqflite` is invoked inside a headless Flutter VM test (where native Android/iOS SQLite channels aren't mounted), `_openDb()` catches the `MissingPluginException` and seamlessly falls back to `_memoryCatalog` and `_memorySales`, keeping unit/widget tests 100% deterministic.

---

### Step 5: Building the Reactive Outbox & Kill-Switch Controller (`outbox_sync_controller.dart`)

**File created:** `mobile/lib/core/sync/outbox_sync_controller.dart`

* **What this `ChangeNotifier` coordinates:**
  * **OS Theme Detection & Override:** Initializes `_themeMode = ThemeMode.system` by default, loads any saved preference from `SharedPreferences`, and lets cashiers toggle `SYS | LGT | DRK` cleanly.
  * **Branch / Van Switching:** Switches between `RUIRU-HQ`, `GIKOMBA-02`, and `VAN-KBZ419T`, refreshing the active SKU stock levels (using Django `/api/v1/catalog/bootstrap/?branch=...` when online, or cached SQLite / realistic offline seed data if Django isn't reachable).
  * **Network Kill-Switch (`toggleNetworkKillSwitch`):** Lets supervisors or recruiters simulate total mobile signal loss in one tap, locking HTTP calls off while sales continue writing to SQLite.
  * **UUIDv7 Generation (`generateUuidV7`) & Sale Completion (`completeSale`):** Generates a 48-bit millisecond-ordered UUIDv7 `client_tx_id`, decrements local SQLite inventory, persists the receipt locally first, clears the cart, and immediately attempts an outbox flush *if* currently online (leaving it queued if offline).
  * **Idempotent Batch Replay (`flushOutboxToServer`):** Bundles all unsynced receipts (`!r.isSynced`) into a single `POST /api/v1/sync/outbox/` payload, calculates real UTF-8 byte count (`outboxPayloadBytes`), and updates each synced local record in SQLite with its server-issued `ETIMS_SIGNED` CU invoice number, CU serial, signature hash, and QR payload.

---

### Step 6: Crafting the Thermal Receipt (`thermal_receipt_sheet.dart`) & 3 Operational Screens

1. **80mm Thermal Receipt Sheet (`mobile/lib/features/receipt/thermal_receipt_sheet.dart`)**
   * Draws authentic **6px serrated jagged paper teeth** on both top and bottom via `ZigzagReceiptEdgePainter` (`CustomPainter`).
   * Renders a crisp **21x21 QR verification matrix** via `DeterministicQrPainter` (`CustomPainter` with three standard finder squares + FNV-hashed data cells from the eTIMS QR payload or offline tx ID).
   * Displays itemized VAT breakdown (`TAXABLE NET (VAT 16% / A)`, `EXEMPT / ZERO-RATED NET`, `TOTAL VAT (16%)`), tender ref, and toggles badge style automatically between **`PROVISIONAL OFFLINE`** and **`KRA eTIMS SIGNED`**.

2. **Responsive POS Register (`mobile/lib/features/register/pos_register_screen.dart`)**
   * **Wide screens (`>= 820px` tablet landscape):** Dual split-pane — `7:4` SKU tactile grid on the left, live ticket + tender buttons + totals chassis on the right.
   * **Phone screens (`< 820px`):** Full-screen scrollable SKU tile grid with a docked bottom cart bar that opens a modal ticket drawer.
   * Features barcode/SKU search, 6 category pills (`ALL`, `CEMENT`, `PAINT`, `ELECTRICAL`, `PLUMBING`, `STEEL`), 4px top category stripe keycap tiles with stock micro-bars, tender chips (`CASH`, `MPESA_STK`, `MPESA_OFFLINE_TILL`, `DUKA_CREDIT_TAB`), and Hazard Amber `COMPLETE SALE` trigger.

3. **Field Van-Sales Route (`mobile/lib/features/van_sales/van_route_screen.dart`)**
   * Displays the **`VAN-KBZ419T` Kiambu Hardware Depot -> Ruaka -> Banana -> Gatundu South** manifest, live delivered KSh collection total, remaining stop count, and 1-tap `CONFIRM DROP` (`DELIVERED_OFFLINE`) or `LOG RETURN` (`RETURN_LOGGED`) actions for each rural duka.

4. **SQLite Outbox Queue Inspector (`mobile/lib/features/outbox/sync_queue_screen.dart`)**
   * Lists every local receipt waiting to sync alongside its UUIDv7 key, item count, total KSh, exact JSON payload size in bytes, and a 1-tap **`FLUSH OUTBOX TO DJANGO SERVER`** button.

---

### Step 7: Wiring the App Shell, `ThemeMode.system` Default & 4-Tab Navigation (`main.dart`)

**File created:** `mobile/lib/main.dart`

* **Top Hardware Status Bar:** Houses the **`DUKASYNC POS`** badge, Branch/Van selector dropdown (`RUIRU-HQ`, `GIKOMBA-02`, `VAN-KBZ419T`), live Network Kill-Switch pill (`ONLINE` / `OFFLINE`), `SYS | LGT | DRK` theme rocker, and live status strip.
* **4-Tab Navigation Bar:** Switches cleanly across `REGISTER`, `VAN ROUTE`, `OUTBOX` (with live pending-count badge), and `RECEIPTS` (horizontal receipt switcher + rendered `ThermalReceiptSheet`) using `IndexedStack` so switching tabs never drops an active cart.

---

## 2. File-by-File Architecture Map

| File | Responsibility |
| :--- | :--- |
| `mobile/pubspec.yaml` | Declares `sqflite`, `http`, `shared_preferences`, `google_fonts`, `path`, and `flutter_lints`. |
| `mobile/analysis_options.yaml` | Enables `flutter_lints` + strict `prefer_const_constructors` and `avoid_print` checks. |
| `mobile/lib/core/theme/dukasync_theme.dart` | Defines `DukaSyncTokens` `ThemeExtension`, Light/Dark palettes, tabular monospace styles, and hard-edge box decorations. |
| `mobile/lib/core/models/pos_models.dart` | Defines `PosProduct`, `CartLine`, `OfflineSaleLine`, `OfflineSaleRecord`, `VanRouteStop`, and `formatKsh()`. |
| `mobile/lib/core/database/local_pos_store.dart` | SQLite (`catalog_skus`, `offline_sales`) repository with automatic headless test fallback. |
| `mobile/lib/core/sync/outbox_sync_controller.dart` | `ChangeNotifier` managing theme mode, branch switching, kill-switch, cart math, UUIDv7 sales commits, van drops, and batch sync. |
| `mobile/lib/features/receipt/thermal_receipt_sheet.dart` | 80mm thermal ticket widget with `ZigzagReceiptEdgePainter` & `DeterministicQrPainter`. |
| `mobile/lib/features/register/pos_register_screen.dart` | Tablet split-screen / phone compact POS register UI with category pills and payment tender chips. |
| `mobile/lib/features/van_sales/van_route_screen.dart` | `VAN-KBZ419T` rural delivery stop manifest and drop/return logging screen. |
| `mobile/lib/features/outbox/sync_queue_screen.dart` | Pending SQLite outbox queue viewer with byte-size telemetry and manual replay trigger. |
| `mobile/lib/main.dart` | Root `DukaSyncMobileApp` with `ThemeMode.system` default, header controls, and 4-tab `NavigationBar`. |
| `mobile/test/widget_test.dart` | Headless widget smoke test verifying offline sale queueing, dark-mode toggle, and provisional thermal receipt output. |

---

## 3. Deep-Dive on Advanced Code Patterns

### 3.1 Custom `ThemeExtension<DukaSyncTokens>` & OS-Level `ThemeMode.system` Persistence

Flutter's default `ColorScheme` only models general Material slots (`primary`, `surface`, `error`). Rather than sprinkling ternary checks (`Theme.of(context).brightness == Brightness.dark ? Color(...) : Color(...)`) across every card, we register `DukaSyncTokens` directly on `ThemeData.extensions` for both `Brightness.light` and `Brightness.dark`, and supply `themeMode: _controller.themeMode` (defaulting to `ThemeMode.system`) on `MaterialApp`. Changing the OS setting automatically swaps every token across `canvas`, `surfaceReceipt`, `shadowHard`, and status badges with zero conditional spaghetti inside widgets.

### 3.2 Drawing Serrated Thermal Paper & Deterministic QR Codes with `CustomPainter`

Rather than bundling brittle bitmap PNG assets for thermal jagged edges—which blur at high DPI or break in Dark Mode—`ZigzagReceiptEdgePainter` computes exact triangle-wave teeth across the measured `Size.width` and fills/strokes them dynamically using `tokens.surfaceReceipt` and `tokens.borderStrong`. Similarly, `DeterministicQrPainter` renders crisp vector squares with 3 corner finder patterns seeded deterministically from the eTIMS payload hash (`FF-hash`), making every provisional vs. signed QR visually distinct without heavy native camera/QR plugins.

### 3.3 UUIDv7 Idempotency Keys & SQLite In-Memory Fallback for Headless Testing

Mobile networks in rural Kenyan counties frequently drop mid-HTTP response: a device might upload 5 receipts, lose signal before receiving `200 OK`, and retry the exact same batch 30 seconds later. Because `generateUuidV7()` stamps a time-ordered 48-bit millisecond prefix + random bits onto every receipt at creation time and saves it in SQLite `offline_sales` keyed by `client_tx_id`, Django rejects duplicate stock deductions cleanly while still returning the signed eTIMS metadata for SQLite reconciliation. Meanwhile, `LocalPosStore._openDb()` catches missing platform channels gracefully so `flutter test` exercises full UI state transitions in pure Dart VM memory.

---

## 4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)

1. **"A cashier in Gikomba rings up 12 sales offline, then the Android tablet battery dies mid-shift. Do those receipts vanish?"**  
   *Answer:* No. Unlike `SharedPreferences` or Redux memory stores, `completeSale()` calls `LocalPosStore.instance.upsertSale()` backed by SQLite **before** clearing the cart or touching HTTP. SQLite flushes journaled writes to flash storage immediately, so booting the tablet back up reloads all 12 unsynced `OFFLINE_QUEUED` tickets intact with their exact `client_tx_id` UUIDv7 keys.

2. **"How would you connect this Flutter thermal receipt screen to a real KES 6,500 Bluetooth ESC/POS printer (like an Xprinter XP-P300)?"**  
   *Answer:* Notice our presentation layer (`ThermalReceiptSheet`) consumes the immutable `OfflineSaleRecord` model directly—which already holds pre-computed net/VAT splits, KU PIN, `provisionalReceiptNo`, `etimsCuSerial`, `etimsSignatureHash`, and `etimsQrPayload`. Printing physically is a clean adapter service (`EscPosBluetoothPrinter.print(OfflineSaleRecord)`) that serializes those exact fields into ESC/POS `GS ( k` QR commands and `0x1B 0x61` alignment bytes over SPP Bluetooth without touching any business logic.

3. **"Why keep exact snake_case JSON keys like `expected_local_stock_before` and `client_tx_id` inside Dart models?"**  
   *Answer:* Because both our Next.js terminal (`web/`) and Flutter companion (`mobile/`) target one canonical OpenAPI 3.0 contract generated by Django `drf-spectacular` (`/api/schema/`). Keeping wire serialization keys identical across Django, Next.js IndexedDB, and Flutter SQLite means any batch captured on an Android van tablet can be inspected, debugged, or replayed identically against the backend outbox processor without translation bugs.

---

## 5. How You Can Test This Right Now (Manual Verification Walkthrough)

1. **Run static analysis & headless widget smoke test locally (Windows/macOS/Linux):**
   ```powershell
   cd mobile
   flutter analyze
   flutter test
   ```
   *(Confirmed zero analyzer issues and green offline checkout + dark mode + thermal receipt smoke test.)*

2. **Run interactively against your local Django server (Android Emulator or Windows/Edge Desktop):**
   * First start the Django backend (`python manage.py runserver 0.0.0.0:8000` inside `backend/`).
   * Launch Flutter inside `mobile/`:
     ```powershell
     flutter run
     ```
     *(On Android Emulator, `OutboxSyncController` defaults to `http://10.0.2.2:8000/api/v1` which maps directly to host `127.0.0.1:8000`.)*

3. **Test Offline Queueing & Replay End-to-End:**
   * Switch branches via the top dropdown (`RUIRU-HQ` <-> `VAN-KBZ419T`).
   * Toggle **`ONLINE -> OFFLINE`** on the top Kill-Switch pill.
   * Tap **Simba Cement** & **Crown 4L** on the `REGISTER` tab and tap **`COMPLETE OFFLINE SALE (SQLITE WAL)`** — watch the `OUTBOX` tab badge increment to `1` and inspect the `PROVISIONAL OFFLINE` serrated thermal receipt.
   * Tap **`SYS | LGT | DRK`** in the header to verify both Light and Dark industrial palettes + live receipt paper inversion.
   * Open `VAN ROUTE` and tap **`CONFIRM DROP`** on `STOP-02 (Gatundu Timber & Hardware)`.
   * Flip the Kill-Switch back to **`ONLINE`**, go to `OUTBOX`, and tap **`FLUSH OUTBOX TO DJANGO SERVER`** to watch Django issue an `ETIMS_SIGNED` CU invoice and clear the outbox badge.
