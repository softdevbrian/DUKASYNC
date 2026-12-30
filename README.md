# DukaSync — Offline-First Multi-Tenant Retail POS, Van-Sales & KRA eTIMS Platform

> **Built for high-throughput hardware depots, wholesale distributors, and rural delivery vans where connectivity drops mid-shift—never losing a cash sale, M-Pesa till payment, or stock audit entry.**

- **Live Demo:** https://dukasync.briankuria.co.ke
- **Android Companion APK (`DukaSync POS`):** https://dukasync.briankuria.co.ke/downloads/DukaSync-POS.apk *(or via the landing-page download button)*
- **Interactive OpenAPI Docs (Swagger UI):** https://dukasync.briankuria.co.ke/api/docs/
- **OpenAPI Schema JSON:** https://dukasync.briankuria.co.ke/api/schema/

DukaSync spans **Django 5 + DRF**, **Next.js 15 + Tailwind CSS v4**, and **Flutter 3 + SQLite** with full multi-tenant isolation, role-based branch locking, simulated Kenyan KRA eTIMS fiscal compliance, and zero-revenue-loss offline conflict reconciliation.

---

## Table of Contents

- [1. The Problem & Engineering Solution](#1-the-problem--engineering-solution)
- [2. Architecture Overview](#2-architecture-overview)
- [3. Key Engineering Highlights](#3-key-engineering-highlights)
- [4. Tech Stack](#4-tech-stack)
- [5. Repository Structure](#5-repository-structure)
- [6. Multi-Tenant RBAC & Demo Sandbox](#6-multi-tenant-rbac--demo-sandbox)
- [7. Local Quick Start](#7-local-quick-start)
- [8. Environment Variables](#8-environment-variables)
- [9. API Surface](#9-api-surface)
- [10. Automated Tests & Verification](#10-automated-tests--verification)
- [11. MLH / Technical Code Review Guide](#11-mlh--technical-code-review-guide)

---

## 1. The Problem & Engineering Solution

In retail hardware yards and rural distribution corridors, cellular or fiber links drop frequently while customers pay at the counter or unload trucks on delivery routes.

- **Cloud-only POS apps** freeze during outages, forcing paper notebooks that cause shrinkage and VAT mismatches.
- **Naive offline apps** overwrite balances or double-deduct stock when flaky networks retry the same request twice.

**How DukaSync solves both:**
1. **Local-First Checkout:** Both Next.js (`IndexedDB`) and Flutter (`sqflite`) commit sales locally first using time-ordered **RFC 9562 UUIDv7** keys and immediately issue provisional thermal receipts.
2. **Idempotent Batch Sync & Deadlock-Free Locking:** When connectivity returns, Django ingests outbox batches inside `transaction.atomic()`, sorting SKUs deterministically before acquiring `select_for_update()` row locks on `BranchInventory`. Replaying an already-committed `client_tx_id` safely skips it with zero double deductions.
3. **Zero-Lost-Sale Conflict Resolution:** If two disconnected terminals oversell the same remaining stock, **both paid financial sales commit** and Django logs a `StockConflictIncident` for Store Managers to reconcile via physical recount (`CONFLICT_RECONCILE`), backorder, or credit note.

---

## 2. Architecture Overview

```mermaid
flowchart LR
    subgraph Clients["Offline-First POS Clients"]
        WEB["Next.js 15 Web POS\n(IndexedDB + UUIDv7)"]
        MOB["Flutter 3 Mobile / Van App\n(sqflite + UUIDv7)"]
    end

    subgraph API["Django 5 + DRF Backend"]
        AUTH["Accounts, JWT & Multi-Branch RBAC\n(ENABLE_DEMO_LOGIN Toggle)"]
        SYNC["Outbox Batch Engine\n(select_for_update + Idempotency)"]
        ETIMS["Simulated KRA eTIMS OSCU\n(4-Tier VAT + HMAC-SHA256)"]
        LEDGER["Append-Only StockMovement,\nGRNs & Double-Entry Transfers"]
    end

    subgraph Infra["Persistence & Email"]
        DB[("SQLite (Dev) /\nPostgreSQL 16 (Prod)")]
        SMTP["SMTP Relay / Console Mode\n(OTP, Invites, Reset)"]
    end

    WEB -- "JWT Bearer + Outbox Batch" --> SYNC
    MOB -- "JWT Bearer + Outbox Batch" --> SYNC
    WEB & MOB -- "Auth / Bootstrap / Sales" --> AUTH
    AUTH --> SMTP
    SYNC --> ETIMS
    SYNC --> LEDGER
    AUTH & SYNC & LEDGER --> DB
```

---

## 3. Key Engineering Highlights

- **Multi-Tenant Isolation:** Every business entity (`Branch`, `PosTerminal`, `Category`, `Product`, `BranchInventory`, `StockMovement`, `SaleTransaction`, `StockConflictIncident`, `Supplier`, `GoodsReceivedNote`) is scoped to an `Organization`. Client caches are partitioned per tenant in both Browser `IndexedDB` (`dukasync_local_pos_<orgId>_v1`) and Flutter `sqflite` (`dukasync_mobile_pos_v2.db`).
- **5-Role RBAC with Multi-Branch Assignment (`assigned_branches`):** Managers can assign staff to `All Branches` (empty), lock them to a single depot or van (e.g., `CASHIER` → `MAIN-01`, `VAN_SALES` → `VAN-KBZ419T`), or assign 2+ specific branches—enforced in both UIs and Django (`403` on unassigned branches).
- **Double-Entry Branch-to-Van Stock Transfers:** Atomic transfers across sorted `(branch_id, product_id)` `select_for_update()` locks emit paired `VAN_TRANSFER_OUT` (`-qty`) and `VAN_TRANSFER_IN` (`+qty`) audit entries sharing a single `TRF-*` reference code.
- **Server-Side Audit Ledger Pagination & Sorting:** `GET /api/v1/catalog/movements/` supports `sort=newest|oldest` (deterministic tie-break on `id`), full-text `q` filtering (including notes and `UUIDv7`), and capped pagination (`10`, `15`, `20`, `25`).
- **Simulated KRA eTIMS OSCU & 4-Tier Kenyan VAT:** Supports Rate A (`16%`), Rate E (`8%`), Rate Z (`0%` solar/zero-rated), and Rate X (`Exempt`). Extracts net/VAT from tax-inclusive pricing, freezes line-item tax snapshots, and signs receipts with HMAC-SHA256 + deterministic 21×21 QR payloads.
- **Staff Lifecycle & Audited Product Corrections:** Pending invite link copy, resend/auto-renew (`+72h`), and revoke; soft-offboarding preserves historical sales/GRN/conflict audit counts; product edits log immutable `DAMAGE_ADJUST` entries when stock changes.
- **Adaptive Neo-Brutalist UI (Light + Dark Auto-Detect):** High-contrast steel surfaces, Hazard Amber keycaps, `IBM Plex Mono` tabular numbers, and `SYS | LGT | DRK` theme sync across Web and Flutter.

---

## 4. Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend API** | Python 3.11+, Django `5.1`, Django REST Framework, `djangorestframework-simplejwt`, `drf-spectacular` (OpenAPI 3.0), `django-cors-headers`, `dj-database-url`, `python-dotenv` |
| **Web Client** | Next.js `15` (App Router), React `19`, TypeScript `5.8`, Tailwind CSS `v4`, `lucide-react`, native Browser `IndexedDB` |
| **Mobile / Van App** | Flutter `3` / Dart `3`, `sqflite`, `shared_preferences`, `http`, `google_fonts`, `CustomPainter` thermal receipts & QR matrix |
| **Database & Mail** | SQLite (local dev) / PostgreSQL 16 (production), SMTP relay with `USE_CONSOLE_EMAIL=True` local terminal mode |
| **Dev Orchestrator** | Unified launcher [`dukasync.py`](dukasync.py) with IPv4/IPv6 port-collision guard & clean `Ctrl+C` shutdown |

---

## 5. Repository Structure

```text
DUKASYNC/
├── dukasync.py                     # Unified full-stack dev launcher (port guard + emulator URL printout)
├── backend/
│   ├── config/                     # Django settings, JWT, SMTP, OpenAPI & root URLs
│   ├── apps/
│   │   ├── accounts/               # Multi-tenant Org, User, assigned_branches M2M, RBAC, invites & tests
│   │   ├── core/                   # Branch, PosTerminal, SystemOverviewView & seed_dukasync command
│   │   ├── catalog/                # Category, Product, BranchInventory & paginated StockMovement ledger
│   │   ├── pos_sync/               # Outbox batch sync, eTIMS HMAC-SHA256 signer, conflicts & tests
│   │   └── procurement/            # Suppliers, Inbound GRNs & double-entry Branch-to-Van transfers
│   ├── .env.example
│   └── requirements.txt
├── web/
│   ├── src/app/                    # Landing (/), Auth flows, /pos, /inventory, /conflicts, /etims, /team
│   ├── src/components/             # AuthGuard, CommandHeader, GrnSplitBuilder, BranchTransferBuilder, Receipts
│   ├── src/lib/                    # api.ts (JWT + refresh), offline-db.ts (IndexedDB + UUIDv7), vat.ts
│   └── .env.local.example
├── mobile/
│   ├── android/                    # Android runner (usesCleartextTraffic restricted to debug manifest)
│   ├── lib/core/                   # Auth models, sqflite store, OutboxSyncController & theme tokens
│   ├── lib/features/               # Login (4 demo roles), Signup OTP, Register, Van Route, Outbox, Receipts
│   └── test/widget_test.dart
└── docs/                           # Phase-by-phase engineering walkthroughs & architecture notes
```

---

## 6. Multi-Tenant RBAC & Demo Sandbox

When `ENABLE_DEMO_LOGIN=True`, reviewers can click **Get Started** on `/` → `/login` and enter the isolated **`Kiambu Builders Hardware & Field Van KBZ 419T`** demo workspace with zero signup (using RFC 2606 `.example` dummy accounts only). Setting `ENABLE_DEMO_LOGIN=False` hides all demo cards and returns `403 Forbidden` on `/api/v1/auth/demo-login/` and `/api/v1/demo/*`.

| Role | Branch Scope | Web Access | Flutter Mobile Access |
| :--- | :--- | :--- | :--- |
| **`OWNER`** | All branches | `/pos`, `/inventory`, `/conflicts`, `/etims`, `/team` | 4 tabs (`REGISTER`, `VAN ROUTE`, `OUTBOX`, `RECEIPTS`) |
| **`STORE_MANAGER`** | All branches | `/pos`, `/inventory` (GRN + Transfers), `/conflicts`, `/etims`, `/team` *(cannot edit/deactivate `OWNER`)* | 4 tabs |
| **`CASHIER`** | Locked (`MAIN-01`) | `/pos` only | 3 tabs (`REGISTER`, `OUTBOX`, `RECEIPTS` — no `VAN ROUTE`) |
| **`VAN_SALES`** | Locked (`VAN-KBZ419T`) | `/pos` fallback (locked) | 4 tabs (`REGISTER` + `RING UP` from `VAN ROUTE`, `OUTBOX`, `RECEIPTS`) |
| **`ACCOUNTANT`** | All branches *(read-only)* | `/etims` (default) & `/inventory` (read-only audit) | Web-only notice (no mobile POS) |

*(Demo login buttons expose all **5 roles** on Web `/login` and **4 roles** on Flutter—excluding Accountant.)*

---

## 7. Local Quick Start

### Unified Backend + Web Launcher
```powershell
python dukasync.py
```
`dukasync.py` checks occupied/reserved ports automatically, binds Django on `0.0.0.0:<port>` (so Android Emulators can connect via `10.0.2.2`), prints all Web/Swagger/Admin URLs, and prints the exact Flutter `--dart-define` launch command.

*(Optional: `python dukasync.py --check-only` inspects port allocation without starting servers.)*

### Flutter Mobile App (`mobile/`)
```powershell
cd mobile
flutter pub get
# Local Android Emulator (match port printed by dukasync.py):
flutter run -d emulator-5554 --dart-define=API_BASE_URL=http://10.0.2.2:8000/api/v1
# Release APK targeting live HTTPS API:
flutter build apk --release --dart-define=API_BASE_URL=https://dukasync.briankuria.co.ke/api/v1
```

---

## 8. Environment Variables

Copy [`backend/.env.example`](backend/.env.example) to `backend/.env` and [`web/.env.local.example`](web/.env.local.example) to `web/.env.local`.

| Variable | Description |
| :--- | :--- |
| `SECRET_KEY` / `DEBUG` / `ALLOWED_HOSTS` | Standard Django security settings (always set `DEBUG=False` and a unique `SECRET_KEY` in production). |
| `DATABASE_URL` | Optional PostgreSQL 16 connection string; leave unset locally for SQLite (`backend/db.sqlite3`). |
| `CORS_ALLOW_ALL_ORIGINS` / `CORS_ALLOWED_ORIGINS` | CORS configuration for the Next.js frontend. |
| `FRONTEND_BASE_URL` | Origin used inside email verification, password reset, and staff invite links. |
| `ENABLE_DEMO_LOGIN` | `True` enables the Demo Sandbox cards and `/api/v1/demo/*`; `False` locks them (`403`). |
| `USE_CONSOLE_EMAIL` | `True` prints bordered OTP codes, invite URLs, and reset links directly to the Django terminal. |
| `BREVO_SMTP_LOGIN` / `BREVO_SMTP_KEY` / `DEFAULT_FROM_EMAIL` | SMTP relay credentials (falls back to console backend if key is unset). |
| `ETIMS_SIM_HMAC_SECRET` | Secret used to compute deterministic HMAC-SHA256 demo signatures on fiscalized receipts. |
| `NEXT_PUBLIC_API_URL` | Web client API base URL (`http://127.0.0.1:8000/api/v1` locally). |
| `API_BASE_URL` *(Flutter `--dart-define`)* | Compile-time API base URL (`http://10.0.2.2:8000/api/v1` on emulator, HTTPS URL in release). |

---

## 9. API Surface

- **Auth & Demo:** `/api/v1/auth/config/`, `/register/`, `/verify-email/`, `/resend-verification/`, `/login/`, `/demo-login/`, `/token/refresh/`, `/me/`, `/password-reset/`, `/password-reset-confirm/`, `/accept-invite/`
- **Tenant & Catalog Management:** `/api/v1/org/staff/`, `/org/staff/invite/`, `/org/staff/invitations/<id>/resend/`, `/org/staff/invitations/<id>/`, `/org/staff/<id>/`, `/org/staff/<id>/status/`, `/org/branches/`, `/org/products/`, `/org/products/<id>/`
- **POS, Sync, Conflicts & eTIMS:** `/api/v1/system/overview/`, `/catalog/bootstrap/`, `/catalog/movements/`, `/sales/`, `/sync/outbox/`, `/sync/conflicts/`, `/sync/conflicts/<id>/resolve/`, `/mpesa/stk-push/`
- **Procurement & Transfers:** `/api/v1/procurement/suppliers/`, `/procurement/grns/`, `/procurement/transfers/`
- **Demo Sandbox (locked when `ENABLE_DEMO_LOGIN=False`):** `/api/v1/demo/simulate-conflict/`, `/demo/reset/`

---

## 10. Automated Tests & Verification

```powershell
# Backend (run from backend/ so test discovery finds all apps)
cd backend
.\venv\Scripts\python.exe manage.py check
.\venv\Scripts\python.exe manage.py test

# Web TypeScript check
cd ..\web
npx tsc --noEmit

# Flutter static analysis & widget tests
cd ..\mobile
flutter analyze
flutter test
```

---

## 11. MLH / Technical Code Review Guide

- **Deadlock-free batch sync & idempotency:** [`backend/apps/pos_sync/services.py`](backend/apps/pos_sync/services.py) (`process_outbox_batch`, `compute_vat_split`, `resolve_stock_conflict`)
- **Simulated KRA eTIMS HMAC-SHA256 signer:** [`backend/apps/pos_sync/etims_oscu.py`](backend/apps/pos_sync/etims_oscu.py) (`sign_sale_with_etims_oscu`)
- **Atomic double-entry Branch-to-Van transfers:** [`backend/apps/procurement/views.py`](backend/apps/procurement/views.py) (`StockTransferListCreateView`)
- **Web tenant-partitioned `IndexedDB` + RFC 9562 UUIDv7:** [`web/src/lib/offline-db.ts`](web/src/lib/offline-db.ts)
- **Flutter `sqflite` offline store & receipt sync:** [`mobile/lib/core/database/local_pos_store.dart`](mobile/lib/core/database/local_pos_store.dart), [`mobile/lib/core/sync/outbox_sync_controller.dart`](mobile/lib/core/sync/outbox_sync_controller.dart)
- **Automated backend & mobile tests:** [`backend/apps/accounts/tests.py`](backend/apps/accounts/tests.py), [`backend/apps/pos_sync/tests.py`](backend/apps/pos_sync/tests.py), [`mobile/test/widget_test.dart`](mobile/test/widget_test.dart)

---

## Notes & Disclaimer

- KRA eTIMS OSCU signing and M-Pesa Daraja 3.0 STK Push are **deterministic portfolio simulations**—never live fiscal hardware or live money movement.
- Additional beginner-friendly architecture walkthroughs live under [`docs/`](docs/).
