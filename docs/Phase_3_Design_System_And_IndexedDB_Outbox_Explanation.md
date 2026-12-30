# Phase 3 Explanation: Next.js 15 Industrial Design System, Dual-Mode Theme Engine & IndexedDB Offline Outbox Core

> **Phase:** Phase 3 of 7  
> **Scope:** Scaffolding the `web/` Next.js 15 + Tailwind CSS v4 frontend, implementing the Neo-Brutalist Industrial Utilitarian Light & Dark theme with OS auto-detection, building the browser IndexedDB offline database + UUIDv7 generator, and wiring the Hardware Command Header.

---

## Table of Contents

- [1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)](#1-chronological-build-walkthrough-step-by-step-beginner-guide)
  - [Step 1: Scaffolding the Next.js 15 & Tailwind CSS v4 Workspace](#step-1-scaffolding-the-nextjs-15--tailwind-css-v4-workspace)
  - [Step 2: Defining Locked Light & Dark Design Tokens (globals.css)](#step-2-defining-locked-light--dark-design-tokens-globalscss)
  - [Step 3: Preventing White Flash & Loading Industrial Fonts (layout.tsx)](#step-3-preventing-white-flash--loading-industrial-fonts-layouttsx)
  - [Step 4: Building Live OS System Theme Detection (ThemeProvider.tsx)](#step-4-building-live-os-system-theme-detection-themeprovidertsx)
  - [Step 5: Mirroring Django Contracts in TypeScript (types.ts)](#step-5-mirroring-django-contracts-in-typescript-typests)
  - [Step 6: Engineering Browser Offline Storage & UUIDv7 Keys (offline-db.ts)](#step-6-engineering-browser-offline-storage--uuidv7-keys-offline-dbts)
  - [Step 7: Building the Offline-Aware API Client & Shell State (api.ts & DukaSyncShellProvider.tsx)](#step-7-building-the-offline-aware-api-client--shell-state-apits--dukasyncshellprovidertsx)
  - [Step 8: Creating the Hardware Command Header (CommandHeader.tsx)](#step-8-creating-the-hardware-command-header-commandheadertsx)
- [2. File-by-File Architecture Map](#2-file-by-file-architecture-map)
- [3. Deep-Dive on Advanced Code Patterns](#3-deep-dive-on-advanced-code-patterns)
  - [3.1 Zero-Flash SSR Theme Script + Live matchMedia Listener](#31-zero-flash-ssr-theme-script--live-matchmedia-listener)
  - [3.2 How generateUuidV7() Encodes Millisecond Time Into UUIDs](#32-how-generateuuidv7-encodes-millisecond-time-into-uuids)
  - [3.3 Automatic Online-to-IndexedDB Fallback in fetchCatalogBootstrap()](#33-automatic-online-to-indexeddb-fallback-in-fetchcatalogbootstrap)
- [4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)](#4-interview-defense-cheat-sheet-kenyan-cto-questions)
- [5. How You Can Test This Right Now (Manual Verification Walkthrough)](#5-how-you-can-test-this-right-now-manual-verification-walkthrough)

---

## 1. Chronological Build Walkthrough (Step-by-Step Beginner Guide)

Think of a browser web app like a physical electronic cash register on a hardware counter. Before we attach the product buttons and receipt printer (which happens in Phase 4), we have to wire the **power supply, screen color calibration, internal memory chip, and top control switches**. That is exactly what Phase 3 builds.

### Step 1: Scaffolding the Next.js 15 & Tailwind CSS v4 Workspace

**Files created:** `web/package.json`, `web/tsconfig.json`, `web/next.config.ts`, `web/postcss.config.mjs`, `web/.env.local.example`

* **What is Next.js 15?**
  Next.js is a framework built on top of React that handles page routing (`/`, `/inventory`, `/conflicts`, `/etims`), fast TypeScript compilation, font optimization, and production bundling so our UI can run efficiently behind Nginx on port `3003`.
* **What is `package.json`?**
  Just like `requirements.txt` in Python, `package.json` lists our JavaScript libraries: `next`, `react`, `react-dom`, `lucide-react` (sharp vector icons), `tailwindcss` v4, and `typescript`.
* **Why `.env.local.example` points to `http://127.0.0.1:8000/api/v1`:**
  During local development, Django runs on port `8000` and Next.js runs on port `3000`. Using an environment variable (`NEXT_PUBLIC_API_URL`) means we never hardcode `127.0.0.1:8000` inside components—when we deploy to the Oracle Cloud VM in Phase 7, we simply swap that variable to `https://dukasync.briankuria.co.ke/api/v1`.

### Step 2: Defining Locked Light & Dark Design Tokens (globals.css)

**File created:** `web/src/app/globals.css`

* **What are Design Tokens & Tailwind v4 `@theme`?**
  Instead of scattering random hex codes like `#F59E0B` across 40 components, we define semantic names once inside CSS variables (`--token-canvas`, `--token-surface`, `--token-brand-primary`, `--token-border-strong`) and map them inside Tailwind v4's `@theme { ... }` block.
* **Two Purpose-Built Palettes:**
  1. **Light Mode (`:root` — *Daylight Counter*):** Warm Industrial Putty (`#EBEAE4`) canvas with pure white (`#FFFFFF`) tiles, crisp `1.5px solid #18181B` carbon borders, and solid `2px 2px 0px #18181B` keycap shadows—engineered for bright outdoor sunlight at hardware yards.
  2. **Dark Mode (`.dark` — *Night Shift Deck*):** Anodized Graphite (`#101012`) canvas with gunmetal (`#18181B`) keycaps, `#52525B` milled borders, subtle top-edge inner highlights, and luminous Hazard Amber (`#FBBF24`) CTAs for night stocktakes.
* **Signature Mechanical Classes:**
  * `.keycap-btn`: Gives buttons physical key travel—on click (`:active`), it shifts `1px` down and right (`translate(1px, 1px)`) in `80ms` while shrinking its hard shadow from `2px` to `1px`.
  * `.font-mono-tabular`: Turns on `tabular-nums` so every digit (`0` through `9`) has the exact same width, preventing `KSh` prices and countdown numbers from jittering horizontally.
  * `.receipt-zigzag-top` & `.receipt-zigzag-bottom`: Pure CSS gradients drawing crisp serrated thermal receipt paper teeth with zero image files.

### Step 3: Preventing White Flash & Loading Industrial Fonts (layout.tsx)

**File created:** `web/src/app/layout.tsx`

* **Loading Fonts (`next/font/google`):**
  We load `Space Grotesk` (bold uppercase mechanical headers), `IBM Plex Sans` (clean readable controls), and `IBM Plex Mono` (tabular numbers, barcodes, SKUs, VAT splits). Next.js downloads and self-hosts these fonts automatically during build so they even work offline!
* **The Zero-Flash Inline `<head>` Script:**
  If a user's Windows/macOS computer is in Dark Mode and React waits until JavaScript loads to check `matchMedia`, the screen flashes bright white for 200 milliseconds before turning dark. By placing a tiny synchronous `<script>` directly in `<head>`, the browser reads `localStorage` and OS `prefers-color-scheme` **before painting a single pixel**, adding `.dark` immediately.

### Step 4: Building Live OS System Theme Detection (ThemeProvider.tsx)

**File created:** `web/src/components/layout/ThemeProvider.tsx`

* **How `ThemeProvider` works for beginners:**
  It creates a React Context holding two values: `themeMode` (what the user selected: `'system'`, `'light'`, or `'dark'`) and `resolvedTheme` (what is actually on screen right now: `'light'` or `'dark'`).
* **Real-Time OS Detection:**
  It attaches an event listener to `window.matchMedia('(prefers-color-scheme: dark)')`. If `themeMode` is `'system'` and you switch Windows or macOS between Dark and Light mode in OS settings, the DukaSync interface switches instantaneously without refreshing the page.

### Step 5: Mirroring Django Contracts in TypeScript (types.ts)

**File created:** `web/src/lib/types.ts`

* **Why create `types.ts`?**
  TypeScript acts as a spellchecker for data shapes. By defining exact interfaces (`ProductWithStock`, `QueuedSaleTransaction`, `SaleTransactionRecord`, `StockConflictIncident`, `StockMovement`, `GoodsReceivedNote`) that match our Phase 2 Django serializers field-for-field, the TypeScript compiler catches typos (like writing `product.price` instead of `product.retail_price_ksh`) *before* the code ever runs in a browser.

### Step 6: Engineering Browser Offline Storage & UUIDv7 Keys (offline-db.ts)

**File created:** `web/src/lib/offline-db.ts`

* **What is IndexedDB (and why not `localStorage`)?**
  `localStorage` is a tiny synchronous 5 MB text bucket that freezes the screen if you save large JSON lists. **IndexedDB** is a full asynchronous NoSQL database built right inside every modern web browser!
* **Our 3 IndexedDB Object Stores (`dukasync_local_pos_v1`):**
  1. `catalog_skus`: Stores the branch's product catalog and stock quantities so the POS register still works if the internet dies or the page is refreshed offline.
  2. `outbox_queue`: Stores completed offline sales waiting to be uploaded to Django (`POST /api/v1/sync/outbox/`).
  3. `local_receipts`: Caches issued provisional and synced thermal receipts for instant viewing.
* **Helper Functions Built:**
  `generateUuidV7()`, `cacheCatalogLocally()`, `getLocalCatalog()`, `decrementLocalSkuStock()`, `enqueueOfflineSale()`, `getPendingOutboxQueue()`, `removeSyncedFromOutbox()`, `saveLocalReceipt()`, `getLocalReceipts()`, and `getOutboxTelemetry()` (which calculates exact queue count and payload size in bytes).

### Step 7: Building the Offline-Aware API Client & Shell State (api.ts & DukaSyncShellProvider.tsx)

**Files created:** `web/src/lib/api.ts`, `web/src/components/layout/DukaSyncShellProvider.tsx`

* **`api.ts`:** Wraps every Django endpoint (`/system/overview/`, `/catalog/bootstrap/`, `/sync/outbox/`, `/sync/conflicts/`, `/procurement/grns/`, `/mpesa/stk-push/`, `/demo/*`). Notice `fetchCatalogBootstrap()`: if `forceOffline` is active or `fetch()` throws a network error, it seamlessly reads from IndexedDB (`fromCache: true`) instead of crashing!
* **`DukaSyncShellProvider.tsx`:** Holds global workspace state across all pages: selected branch (`RUIRU-HQ` or `VAN-KBZ419T`), simulated **Network Kill-Switch** state, real browser `online`/`offline` listeners, live outbox count & byte size, and `triggerOutboxFlush()` which drains the IndexedDB queue to Django once online.

### Step 8: Creating the Hardware Command Header (CommandHeader.tsx)

**File created:** `web/src/components/layout/CommandHeader.tsx`

* Styled like a Teenage Engineering anodized aluminum hardware deck (`#121214` / `#09090B`), featuring:
  1. Branch/Van switcher (`RUIRU-HQ` vs. `VAN-KBZ419T`)
  2. Navigation tabs (`POS REGISTER`, `STOCK & GRN`, `CONFLICTS`, `KRA eTIMS`)
  3. `Alt+K` keyboard-shortcut barcode/SKU search box
  4. Tactile **Network Kill-Switch** (`ONLINE • FIBER UP` vs. `OFFLINE BLACKOUT`) with an unmistakable orange warning banner when offline
  5. **Outbox Counter Pill** (`OUTBOX: X (Y KB)`) + **SYNC** drain button
  6. **KRA eTIMS OSCU Heartbeat LED** (`OSCU READY` / `OSCU QUEUED`)
  7. **3-Way Theme Rocker (`SYS | LGT | DRK`)**

---

## 2. File-by-File Architecture Map

| File | Responsibility | Connections / Data Flow |
| :--- | :--- | :--- |
| `web/package.json` & `next.config.ts` | Next.js 15, React 19 & Tailwind v4 configuration | Compiles `src/` into SSR + static client bundles |
| `web/src/app/globals.css` | Dual-mode `@theme` CSS tokens & `.keycap-btn` / zigzag CSS | Imported globally by `layout.tsx` |
| `web/src/app/layout.tsx` | Google Fonts + Zero-Flash theme `<script>` + Root providers | Wraps every route in `ThemeProvider` & `DukaSyncShellProvider` |
| `web/src/components/layout/ThemeProvider.tsx` | `SYS / LIGHT / DARK` context & live OS `matchMedia` listener | Driven by `CommandHeader` rocker switch |
| `web/src/components/layout/DukaSyncShellProvider.tsx` | Global branch, Kill-Switch, search & outbox flush state | Shared across `/`, `/inventory`, `/conflicts`, `/etims` |
| `web/src/components/layout/CommandHeader.tsx` | Top hardware instrument deck & `Alt+K` search | Reads/updates `ThemeProvider` & `DukaSyncShellProvider` |
| `web/src/lib/types.ts` | Strict TypeScript contracts | Mirrors Phase 2 Django REST serializers |
| `web/src/lib/offline-db.ts` | IndexedDB stores (`catalog_skus`, `outbox_queue`, `local_receipts`) & UUIDv7 | Read/written offline by `api.ts` & POS register |
| `web/src/lib/api.ts` | Typed HTTP client with automatic IndexedDB fallback | Talks to Django `http://127.0.0.1:8000/api/v1` |
| `web/src/app/page.tsx` | Phase 3 verification shell (replaced by full POS Register in Phase 4) | Displays live hydration, outbox telemetry & theme state |

---

## 3. Deep-Dive on Advanced Code Patterns

### 3.1 Zero-Flash SSR Theme Script + Live `matchMedia` Listener
In Next.js App Router, HTML is rendered on the server before reaching the browser. Because the server cannot see `localStorage` or the user's Windows/macOS dark-mode preference, rendering purely on React state causes a light-to-dark flash on refresh.
1. `ZERO_FLASH_THEME_SCRIPT` inside `<head>` executes synchronously *before* the browser paints `<body>`, adding `.dark` if `mode === 'dark'` or `mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches`.
2. `suppressHydrationWarning` on `<html>` tells React not to complain if the script added `.dark` before React hydrated.
3. Once React mounts, `ThemeProvider` attaches `mediaQuery.addEventListener('change', handleOsChange)` so changing OS dark mode live-updates the app when `themeMode === 'system'`.

### 3.2 How `generateUuidV7()` Encodes Millisecond Time Into UUIDs
Standard `UUIDv4` is completely random, meaning new rows jump all over PostgreSQL B-tree index pages and require a separate `client_created_at` column to guess insertion order.
In `offline-db.ts`:
- Bytes `0..5` store the exact 48-bit Unix millisecond timestamp (`Date.now()`).
- Byte `6` sets the version nibble to `0111` (`7`), and byte `8` sets the RFC variant bits (`10xx`).
- Bytes `7..15` carry cryptographically random bits via `crypto.getRandomValues()`.
Result: Every offline receipt gets a globally unique key that also sorts chronologically in exact creation order!

### 3.3 Automatic Online-to-IndexedDB Fallback in `fetchCatalogBootstrap()`
Inside `web/src/lib/api.ts`:
- When online (`!forceOffline && navigator.onLine`), `fetchCatalogBootstrap()` fetches fresh stock from Django and immediately snapshots it into IndexedDB via `cacheCatalogLocally()`.
- When the **Network Kill-Switch** is flipped `OFFLINE` (or if the Django server is unreachable), it skips or catches the network error and seamlessly hydrates the UI from `getLocalCatalog(branchCode)` with `fromCache: true`.

---

## 4. Interview Defense Cheat-Sheet (Kenyan CTO Questions)

1. **Q: Why use browser IndexedDB instead of `localStorage` for an offline Web POS?**
   > **Answer:** `localStorage` is synchronous (blocking the main UI thread on large writes), string-only, and capped around 5 MB. A wholesale hardware depot can have 5,000+ SKUs plus hundreds of queued offline receipts. IndexedDB is asynchronous, supports structured JSON objects and indexed lookups, and safely scales to hundreds of megabytes.
2. **Q: Why choose UUIDv7 over UUIDv4 for offline-generated `client_tx_id` keys?**
   > **Answer:** UUIDv4 keys are purely random, causing random B-tree page splits and cache misses in PostgreSQL at scale. UUIDv7 embeds a 48-bit millisecond timestamp in the most significant bits, giving us distributed client-side uniqueness *plus* sequential B-tree insert locality and natural chronological ordering across offline devices.
3. **Q: How do you guarantee zero dark-mode flicker in Next.js App Router while still supporting `System` auto-detection?**
   > **Answer:** We pair a tiny blocking inline `<script>` inside `<head>` (which resolves `localStorage` + `window.matchMedia('(prefers-color-scheme: dark)')` before first paint) with a `ThemeProvider` `matchMedia` change listener for live OS switching and CSS custom properties under Tailwind v4 `@theme`.

---

## 5. How You Can Test This Right Now (Manual Verification Walkthrough)

1. **Ensure Django Backend is Running (Terminal 1):**
   ```powershell
   cd backend
   .\venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
   ```
2. **Start Next.js 15 Dev Server (Terminal 2):**
   ```powershell
   cd web
   npm run dev
   ```
3. **Verify Live UI, Dual-Mode OS Auto-Detection & Network Kill-Switch:**
   - Open `http://localhost:3000`.
   - Confirm the page shows `12 SKUs (LIVE DJANGO API)` and a generated `019...` UUIDv7 key.
   - Click the **`SYS | LGT | DRK`** rocker in the top-right header to inspect both *Daylight Counter* (Putty `#EBEAE4`) and *Night Shift Deck* (Anodized Carbon `#101012`). Leave it on **`SYS`**, toggle your Windows Dark/Light mode in Settings, and watch DukaSync follow automatically!
   - Click **`ONLINE • FIBER UP`** to flip the **Network Kill-Switch** to **`OFFLINE BLACKOUT`**. Notice the orange warning strip appears and the catalog gracefully switches to `12 SKUs (INDEXEDDB CACHE)`.
