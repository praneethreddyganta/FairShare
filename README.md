# FairShare

Shared-flat stock tracker. Everyone taps how many they ate; the cost is split by actual consumption, not by headcount. v1 tracks eggs, but the data model is item-based.

**Stack:** Next.js 16 (App Router, TypeScript, Tailwind) · Supabase (Google login, Postgres, Row-Level Security, Realtime) · Vercel.

## How the money works
- A purchase = quantity + total price + who paid. Price per unit = price / quantity.
- Units eaten are taken from the oldest purchase first (FIFO), so each unit costs what its own purchase cost.
- Unused units stay in stock. The payer is credited only for units actually eaten.
- Net per person = credit − cost. Nets always sum to exactly 0. "Who pays whom" is derived from them.
- Settle up archives the cycle; leftover stock carries over as a new purchase for the same payer.
- Logic: `src/lib/balances.ts` (pure, unit-tested).

## Access rules (enforced in Postgres, not the UI)
- Only **active members** of a flat can read or write its data. Everyone in a flat can add/edit/undo anything; every change lands in an audit trail.
- Joining by invite link/code only creates a **pending** request. The flat head must approve. Head can also add by Gmail (instant).
- Head can regenerate the invite link (old link dies, pending requests are cleared), remove members, hand over the head role.
- Name-only members (no account) can be added by anyone in the flat.
- Tests: `supabase/tests/rls.test.ts` runs the real schema in an in-process Postgres and checks an outsider ("Sai") sees and changes nothing.

## Stock, prices and notifications
- **Low stock** = less than one average day left. The average covers the last 14 days; until there are 3 days of entries, the limit is 10. Logic: `src/lib/stock.ts`.
- **Quick-add buttons** show each person's most-logged amounts from the last 30 days, then the flat's. Logic: `src/lib/habits.ts`.
- **Prices** compare the latest price per egg with the average of up to three purchases before it. Stock carried over by a settle-up is marked `purchases.carried` and not counted as a purchase. Logic: `src/lib/prices.ts`.
- **Push notifications** (no email): the app calls `/api/notify` after each save; the server sends to everyone else, and to the whole flat once per restock when stock is low. The daily reminder is a Vercel Schedule in `vercel.json` (9 pm India time, up to 15 minutes late) that calls `/api/cron/daily`. Each person picks what they get under ⋮ → Notifications.
- **Installed app:** the icon shows stock left on Windows, macOS and iPhone, and has shortcuts (long-press or right-click) for logging eggs, adding a purchase and prices. Chrome can't add home-screen widgets for web apps.

### Turn notifications on
1. Run `supabase/upgrade-002.sql` once in the Supabase SQL editor (not needed on a new database).
2. `npx web-push generate-vapid-keys`
3. In Vercel → Settings → Environment Variables add `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API) and `CRON_SECRET` (any long random text). Keep the last three secret. Redeploy.
4. Each person opens the app, opens ⋮ → Notifications and turns them on, once per device. On iPhone, add the app to the Home Screen first.

## Names, dialogues, leaving, earlier days
- **Edit name:** Members → Edit name (`rename_me`).
- **Tags:** a short label beside a name. You set only your own (`set_tag`, `upgrade-005.sql`).
- **Egg dialogues** (⋮ → Egg dialogues): off by default; Telugu, English or Hindi, in English letters, with swear words. Each person's own choice. Lines: `src/lib/memes.ts`.
- **Leaving:** nobody can leave or be removed while they have unsettled eggs eaten or bought (`require_settled`).
- **Duties and tickets:** the head adds duties (fixed, weekly or daily turns; `src/lib/duties.ts`). Anyone can raise a ticket; that person gets a notification. Needs `supabase/upgrade-004.sql`.
- **Earlier days:** adding eggs or a purchase has a date field.
- An existing database needs `supabase/upgrade-003.sql` run once, before deploying.

## Look
Colors and fonts are the tokens in `src/app/globals.css` (porcelain, beige, sand, taupe, espresso, plum); shared pieces are in `src/components/ui.ts`, `icons.tsx`, `RowButton.tsx` and `Sheet.tsx`. Photos are `public/photo-*.webp`. There is one look, also when the phone is in dark mode.

## Setup (one time)
1. **Supabase**: create a project → SQL Editor → paste `supabase/schema.sql` → Run.
   Already set up with an earlier schema? Run `supabase/upgrade-001.sql` and then `supabase/upgrade-002.sql` once instead, before deploying.
2. **Google login**
   - Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application).
   - Authorized redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`
   - Supabase → Authentication → Providers → Google → paste Client ID + Secret → Enable.
3. **Supabase → Authentication → URL Configuration**
   - Site URL: your deployed URL (use `http://localhost:3000` until deployed).
   - Redirect URLs: add `http://localhost:3000/**` and `https://<your-vercel-domain>/**`.
4. `cp .env.local.example .env.local` and fill the two values (Supabase → Project Settings → API).
5. `npm install && npm run dev` → http://localhost:3000

## Scripts
- `npm test` – FIFO logic + access-rule tests
- `npm run typecheck` · `npm run lint` · `npm run build`

## Deploy
Push to GitHub → vercel.com → Import → add the same two env vars → Deploy. Then add the Vercel URL to Supabase Redirect URLs (step 3).

## Roadmap
More items (milk, rice…), bills (Splitwise replacement), UPI deep-link in settle-up.
