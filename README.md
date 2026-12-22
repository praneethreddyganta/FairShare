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

## Setup (one time)
1. **Supabase**: create a project → SQL Editor → paste `supabase/schema.sql` → Run.
   Already set up with an earlier schema? Run `supabase/upgrade-001.sql` once instead, before deploying.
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
More items (milk, rice…), bills (Splitwise replacement), UPI deep-link in settle-up, push reminders.
