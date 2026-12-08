# TripSplit — Collaborative Group Trip Planner & Smart Expense Settlement

[![CI](https://github.com/Jal3bi/tripsplit-vvv/actions/workflows/ci.yml/badge.svg)](https://github.com/Jal3bi/tripsplit-vvv/actions/workflows/ci.yml)

**TripSplit** is a real-time, multi-user web application for planning multi-stop group trips, tracking shared expenses with mid-trip joiner/leaver rules, and automatically generating a fair, near-minimal end-of-trip settlement plan (at most $N - 1$ transfers).

> Built for **GDG IIT Patna × Hack2Skill — TripSplit**.

---

## Live Demo & Pre-Filled Sample Scenario

- **Demo Trip Join Code:** `RAJ101` (**Rajasthan Trip**)
- Click **"Explore Rajasthan Demo (RAJ101)"** on the home screen to jump directly into the pre-filled Rajasthan itinerary (`Delhi → Jaipur → Ajmer → Pushkar → Udaipur`), complete with:
  - **Aman** (Trip Admin), **Riya** (Member), **Karan** (Member), and **Neha** (Late Joiner on Day 4)
  - Pre-booked **Jaipur Hotel (₹9,000 fixed advance)** & **Day 2 Dinner (₹2,400)** split only among Aman, Riya, and Karan
  - Mid-route stop **Ajmer** inserted between Jaipur and Pushkar
  - **Day 4 Scooter Rental (₹1,200)** split among all four members including Neha

---

## Core Features

### 1. Multi-User Trip & Group Management

- Create trips with name, origin, destination, start/end dates, and base currency (`INR`, `USD`, `EUR`, `GBP`, `JPY`, `AUD`, `SGD`).
- Shareable **invite link** (`/trip/[id]?join=CODE`) and **6-character join code**.
- **Two Roles**:
  - **Trip Admin**: Manages members, role promotions, join/leave timestamps, expense eligibility overrides, and closing/reopening the trip.
  - **Member**: Collaborates on routes, logs expenses, views balances, and exports settlements.
- **Mid-Trip Join & Early Exit**: Every member records a `joined_at` timestamp and optional `left_at` timestamp when marked inactive/left.
- **Real-Time Collaboration**: Powered by **Supabase Realtime** (`postgres_changes` across trips, members, stops, expenses, splits, and settlements), plus an automatic multi-tab `BroadcastChannel` local mode if Supabase keys are not yet configured.

### 2. Multi-Stop Route Planner

- Supports origin, destination, and unlimited intermediate stops.
- **Insert Anywhere**: Add stops at the start, end, or **directly between two existing stops** (e.g., inserting Ajmer between Jaipur and Pushkar) using fractional indexing (`order_index`) so concurrent edits never collide.
- **Per-Leg Travel Modes**: Choose `Car / Cab`, `Bus`, `Train`, `Flight`, `Bike / Two-Wheeler`, or `Walking` between every consecutive pair of stops.
- **Stop Details**: Planned arrival/departure date & time, auto-calculated or custom stay duration, and collaborative notes.
- Reorder stops up/down, edit details with optimistic version concurrency checks, or remove intermediate stops.

### 3. Smart Expense Tracking & Deterministic Splitting

- Categories: `Stay`, `Food`, `Transport`, `Activities`, `Shopping`, `Other`.
- **Fixed / Advance Costs**: Flag upfront bookings (hotels, cabs, rentals, tickets) with explicit payer & participant lists.
- **Split Modes**:
  - **Equal Split** with deterministic integer-cent/paisa rounding (`sum(splits) === amount_cents` guaranteed even for indivisible totals like `₹100 / 3`).
  - **Exact Amounts** with live validation ensuring entered shares sum exactly to the expense total.
  - **Percentages (`%`)** and **Shares (`×`)** using largest-remainder integer-cent distribution.
- **Receipt Photo Attachments**: Upload and client-side compress receipt images with inline thumbnails and lightbox preview.
- **Self-Pay Awareness**: When the payer is included in the split, their own share is automatically deducted from what others owe them (`net = paid - consumed`).

### 4. Live Balances & End-of-Trip Analytics

- Live running net balance per member (`Paid`, `Consumed Share`, `Net Balance`).
- When the Admin closes the trip:
  - **Total Trip Cost** & **Per-Person Average Spend**
  - **Category-Wise Breakdown** (Donut ring chart + category legend with amounts & percentages)
  - **Day-Wise Spending Trend** (Daily spend bars + smooth trend curve across every trip day)
  - **Paid vs. Consumed by Member** (Grouped vertical bar chart + net balance audit table)
  - **Minimised Settlement Plan** (exact who-pays-whom transfers)

---

## Extra Features Implemented

1. **Interactive Color-Coded Route Map (Leaflet + OpenStreetMap)**: Plots numbered stop pins, color-coded travel-mode polylines (`Train`, `Car/Cab`, `Bus`, `Flight`, `Bike`, `Walking`) with live redraw on mid-route stop edits, click-to-inspect popups, and Haversine estimated distances & travel durations per leg.
2. **Live Budget Burn-Rate Meter & Cost-Per-Stop Bar Chart**: Admin can set an optional group budget target (e.g. `₹40,000`) to track daily burn-rate and projected depletion day alongside a city-by-city **Cost per Stop** spending breakdown.
3. **Trip Carbon Footprint & Distance Tracker**: Estimates total distance (km), per-person & group CO₂ emissions (kg) from each leg's travel mode, and displays CO₂ saved compared to flying.
4. **Stop-Level "Skip / Join" Toggles**: Members can mark themselves as skipping a specific stop (e.g., Pushkar), and stop-tagged expenses automatically exclude stop skippers.
5. **Quick-Type Expense Bar (Deterministic Regex)**: Type `"Dinner 2400 Riya"` or `"Scooter 1200 Karan Pushkar"` to auto-parse title, amount, payer, category, and stop in 1 tap (zero AI touching money math).
6. **Before vs. After Debt-Simplification Visualizer**: Side-by-side comparison of raw IOUs vs. simplified transfers with percentage reduction in UPI pings.
7. **Auto-Calculated Trip Awards & Copy for WhatsApp**: Superlatives (_The Bank_, _Most Expensive Day_, _Fashionably Late VIP_, _Top Category_) plus one-click WhatsApp trip receipt & settlement summary.
8. **Smart Destination Guide**: Curated _Places to Visit_, _Local Food Picks_, and _Suggested Stay Duration_ for each stop (with OpenStreetMap Nominatim coordinate lookup and graceful offline fallback).
9. **Real-Time Sync + PIN-Protected Seats + Edit/Delete Audit Log**: Live Supabase Realtime sync across collaborators, 4-digit member PIN protection, and a persistent **Live Activity & Audit Log** tracking adds, edits, deletions, joins, and exits.
10. **Dark Mode / Light Mode Toggle**: Persistent theme switcher in the navbar across all pages, modals, and SVG charts.
11. **Offline PWA Support**: Installable Web App Manifest + Service Worker + local trip cache so travelers can still view trip routes, expenses, and balances with poor signal.
12. **Settlement Export Suite & UPI Deep Links**:
    - **Mark as Paid** persisted settlement tracking
    - **One-Tap UPI Payment Links** (`upi://pay?...`) for INR settlements
    - **Share via WhatsApp** (`wa.me`) & **Copy for WhatsApp**
    - **Export CSV** (full expense + split + settlement ledger)
    - **Print / Save PDF Report** (`@media print` layout)

---

## How Late-Joiner, Rounding & Debt Simplification Logic Works

All financial calculations are **100% deterministic TypeScript code** in [`src/lib/tripsplit-engine.ts`](src/lib/tripsplit-engine.ts) (never LLM-computed) operating in integer minor units (`amount_cents` / paise):

1. **Late-Joiner & Early-Leaver Rule (`checkMemberEligibility`)**:
   - By default, eligibility compares **UTC calendar days (`YYYY-MM-DD`)**:
     `joinDay <= expenseDay` AND (`leaveDay == null` OR `expenseDay <= leaveDay`), and skips stop-specific expenses if the member toggled **Skip Stop**.
   - Comparing by calendar day prevents false same-day exclusions when an expense is logged at midnight on the day someone joins or leaves.
   - A **Trip Admin** can explicitly toggle **Admin Override** (`is_explicit_override = true`) to include a member in an earlier/later expense if agreed by the group.

2. **Exact Integer Rounding (`computeEqualSplitCents`)**:
   - For `totalCents` split equally across `N` members:
     `base = Math.floor(totalCents / N)` and `remainder = totalCents % N`.
   - The `remainder` pennies are distributed deterministically (`+1` cent to the first `remainder` sorted members, non-payers first), guaranteeing `sum(splits) === totalCents` with zero drift.

3. **Debt Simplification (`simplifyDebts`)**:
   - Computes each member's net balance: `net = totalPaid - totalConsumed`.
   - Circular debts (`A → B → C → A`) cancel out mathematically in `net` balances (yielding 0 transfers if balanced).
   - **Pass 1 (Exact Pair Cancellation)**: Matches any creditor `+X` and debtor `-X` of equal magnitude first.
   - **Pass 2 (Zero-Sum Subgroup Cancellation)**: Detects 3-member zero-sum subgroups (1 creditor + 2 debtors or 2 creditors + 1 debtor summing to 0) to eliminate unnecessary cross-group transfers.
   - **Pass 3 (Greedy Net Matching)**: Matches the largest remaining creditor with the largest remaining debtor, guaranteeing **at most `N - 1` total transfers** (near-minimal).

4. **Concurrent Edit Safety**:
   - Stops and expenses carry a `version` column for optimistic concurrency checks (`expectedVersion`) on edits.
   - Route stops use **fractional `order_index`** (`(prev + next) / 2`) so inserting stops simultaneously never overwrites or corrupts ordering.

---

## Edge Cases Handled

| Scenario                   | Behavior                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| Person joins mid-trip      | Excluded from earlier expenses by default; Admin can explicitly override                  |
| Person leaves early        | Excluded from expenses dated after their `left_at` timestamp                              |
| Partial split              | Only selected members are charged in `expense_splits`                                     |
| Payer is in the split      | `net = paid - consumed` ensures payer's own share is never owed to themselves             |
| Indivisible amounts        | Integer cent math distributes remainder pennies deterministically so totals match exactly |
| Circular debts (`A→B→C→A`) | Net balances collapse cycles automatically into at most $N - 1$ transfers                 |
| Concurrent edits           | Optimistic `version` checks + fractional stop `order_index` + live sync                   |
| Mid-route stop insertion   | Inserts between any two stops and updates order & legs for all members                    |
| Travel mode changed        | Saved per leg and reflected immediately in timeline, distance estimate, and map           |

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript)
- **Styling:** Tailwind CSS
- **Database & Realtime:** Supabase (PostgreSQL + Supabase Realtime) with automatic local `localStorage` + `BroadcastChannel` fallback when env vars are unset
- **Maps & Geocoding:** Leaflet + OpenStreetMap + built-in place gazetteer + Nominatim fallback
- **Testing & CI:** Vitest (unit tests, 200-trial property-based fuzz tests, and repository integration tests) + GitHub Actions CI (`typecheck`, `test`, `build`)
- **Deployment:** Vercel

---

## Setup & Deployment

### 1. Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase credentials:

```bash
cp .env.example .env.local
```

Variables in `.env.example`:

- `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase Project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Your Supabase Project Anon Key
- `NEXT_PUBLIC_APP_URL` — Optional public app URL for invite links

### 2. Database Setup (Supabase)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard and run [`supabase/schema.sql`](supabase/schema.sql).
   This creates `trips`, `members`, `stops`, `expenses`, `expense_splits`, `settlement_payments`, `audit_logs`, indexes, RLS policies, realtime publication, and the `get_trip_members_safe` / `verify_member_pin` RPC functions.
   _(If upgrading an existing schema from an earlier version, run [`supabase/migration_v2.sql`](supabase/migration_v2.sql) instead.)_

### 3. Run Locally

```bash
npm install
npm run typecheck
npm test
npm run build
npm run dev
```

Open `http://localhost:3000`.

### 4. Deploy to Vercel

1. Push repository to GitHub (`.env.local` is gitignored; never commit secrets).
2. Import the repo in [vercel.com](https://vercel.com).
3. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel Project Settings → Environment Variables (for both Production and Preview).
4. Deploy!

---

## Architecture & Folder Structure

TripSplit separates deterministic financial math, adapter-backed persistence, and modular React presentation layers:

```text
src/
├── app/
│   ├── page.tsx                  # Landing page composing SampleLedgerCard + CreateTripModal
│   └── trip/[id]/page.tsx        # Collaborative workspace shell (tabs, auth gate, toast)
├── hooks/
│   ├── useTripBundle.ts          # Real-time Supabase + BroadcastChannel bundle subscription
│   └── useTripActions.ts         # Optimistic workspace mutation callbacks & audit logging
├── components/
│   ├── ui/                       # Accessible Modal, Button, Input, Badge, Card, EmptyState, Toast
│   ├── home/                     # Landing ledger preview & trip creation modal
│   ├── trip/                     # TripHeader, AuthSeatModal, InviteAndAddMemberPanel
│   ├── route/                    # StopTimelineCard, StopFormModal, CarbonTrackerCard, SmartStopGuideCard
│   ├── expenses/                 # QuickAddBar, ExpenseRow, ExpenseFormModal, SplitEditor, useExpenseForm
│   └── settlement/               # ExportActions, BudgetBurnCard, SettlementPlanCard, Charts, Awards
└── lib/
    ├── trip-repository.ts        # Validation + audit facade over active storage adapter
    ├── repo/                     # Supabase queries, Supabase adapter, Local adapter, mappers, builders
    ├── engine/                   # Integer-cent splits, N-1 settlement, awards, carbon/burn analytics
    ├── errors.ts                 # RepoError categories & safe error helpers
    ├── format.ts                 # Centralized Intl currency & UTC date formatters
    └── validation.ts             # Shared Zod schemas for trips, members, stops & expenses
```

---

## Known Limitations & Design Tradeoffs

- **RLS & Passwordless Access Tradeoff**: Direct `SELECT` on `public.members.passcode` is revoked for `anon`/`authenticated` roles (`schema.sql` / `migration_v2.sql`), member reads use `get_trip_members_safe`, `hashMemberPin` requires Web Crypto SHA-256 (`crypto.subtle` — no non-cryptographic fallback), seat sign-ins verify hashes server-side via `verify_member_pin` RPC, and the UI enforces a 15-second cooldown after 5 failed PIN attempts. However, because this MVP uses link/join-code access without Supabase Auth sessions, table RLS policies permit `anon` writes across trips and server-side rate limiting on RPC calls is absent. Production multi-tenant deployments should pair Supabase Anonymous/OTP Auth with `auth.uid()` membership RLS policies.
- **Single Base Currency**: Each trip chooses one base currency (`INR`, `USD`, `EUR`, etc.) stored in integer minor units (`amount_cents`). Mixed-currency expenses with live exchange rates are not yet supported.
- **Near-Minimal Settlement**: Exact global minimization of settlement edges across arbitrary bipartite graphs is NP-hard (subset-sum). `simplifyDebts` guarantees at most $N - 1$ transfers via exact pair matching, 3-member zero-sum subgroup matching, and greedy pairing.
- **Receipt Image Storage**: Uploaded receipt photos are resized and JPEG-compressed client-side into data URLs stored in `expenses.receipt_url` for zero-bucket setup simplicity rather than uploaded to object storage (Supabase Storage).
- **Offline PWA Mode**: The service worker caches immutable static assets and the app shell (`/`) while recently opened trip bundles are cached in `localStorage` for offline viewing. Background mutation queuing when offline is not yet implemented—reconnect to sync edits.
- **Accessibility**: Modals use focus trapping, Escape handling, and focus restoration (`ModalDialog`); workspace tabs implement `role="tablist"` arrow-key navigation; SVG charts provide `role="img"` data summaries; live notices use `aria-live="polite"`; and `globals.css` enforces `:focus-visible` outlines and `prefers-reduced-motion`.
