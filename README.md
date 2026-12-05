# scoreboard

A private competitive statistics, leaderboard and recordkeeping application for a small house of players. Results are the single source of truth; every standing, rating, record, streak and milestone is derived from them.

- [Technology](#technology)
- [Local development](#local-development)
- [Supabase setup](#supabase-setup)
- [Initial administrator](#initial-administrator)
- [Inviting players](#inviting-players)
- [Deploying to Vercel](#deploying-to-vercel)
- [Installing on an iPhone](#installing-on-an-iphone)
- [Exports and backups](#exports-and-backups)
- [Statistical methodology](#statistical-methodology)
- [Rating methodology](#rating-methodology)
- [Championship ranking methodology](#championship-ranking-methodology)
- [Testing](#testing)
- [Known platform limitations](#known-platform-limitations)
- [Project structure](#project-structure)

## Technology

| Area | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript strict |
| Styling | Tailwind CSS 4 with semantic CSS custom properties; Geist Sans and Geist Mono |
| Motion | Motion (`motion/react`), honoring reduced-motion preferences |
| Charts | Recharts for progressions; plain HTML for bars and distributions |
| Data | Supabase: PostgreSQL, Auth, Storage, Realtime; row-level security on every table |
| Validation | Zod, shared between the entry form, server actions and imports |
| Icons | Lucide |
| Tests | Node's built-in test runner via `tsx` (domain), SQL integration tests (psql), Playwright (end-to-end) |

No paid services, analytics or AI APIs. Supabase's and Vercel's free tiers are sufficient for 5–10 users.

## Local development

Requirements: Node.js 20.9 or newer, a Supabase project (free tier) or the Supabase CLI with Docker for a local stack.

```bash
npm install
cp .env.example .env.local     # fill in the values, see below
npm run dev                    # http://localhost:3000
```

Without Supabase variables the app shows a setup page instead of pretending to be connected.

### Environment variables

| Variable | Where it comes from | Exposed to browser |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → anon / publishable key | Yes (protected by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → service_role key | **Never.** Server only; used for sending invitations |
| `NEXT_PUBLIC_SITE_URL` | Your deployed URL, e.g. `https://scoreboard.example.com` | Yes |

## Supabase setup

1. Create a project at [supabase.com](https://supabase.com). Choose a strong database password.
2. **Authentication → Sign In / Providers → Email**: keep Email enabled. **Turn off "Allow new users to sign up"** (accounts are created by invitation only).
3. **Authentication → URL Configuration**: set Site URL to your deployed URL (or `http://localhost:3000`) and add `<site>/auth/confirm` and `<site>/auth/set-password` to Redirect URLs.
4. **Optional — Authentication → Email Templates**: the default templates work unchanged. To verify links on the server instead, replace the link in *Invite user*, *Magic Link* and *Reset Password* with:
   ```
   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite      (Invite user)
   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink   (Magic Link)
   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery    (Reset Password)
   ```
5. **Apply the database migrations**, either:
   - **SQL editor**: open each file in `supabase/migrations/` in name order and run it; or
   - **Supabase CLI**: `npx supabase init` (once; keeps the existing migrations), `npx supabase link --project-ref <ref>`, `npx supabase db push`.
6. **Seed the production game definitions**: run `supabase/seed/production_games.sql` in the SQL editor. It adds Mario Kart 8 Deluxe, Mario Kart Wii, Trackmania, Sack the Boot and Wii Sports with their categories. It contains no players and no results, and is safe to run again.
7. **Realtime**: the migration adds `results`, `result_participants`, `tournaments` and `activity_events` to the `supabase_realtime` publication. Check under **Database → Publications** that they are listed.
8. **Storage**: the storage migration creates private `avatars` and `game-images` buckets with policies. If you ran migrations before Storage was enabled, re-run `20261205000400_storage.sql`.

Trackmania ships with no tracks. Add each track under **Administration → Games → Trackmania → New category** (format *Fastest time*, 3 decimals).

### Optional development data

`supabase/seed/dev_seed.sql` creates five fictional players ("Dev Avery" …) and about 300 generated results so you can see the interface populated. **Use it only on a development project.** It refuses to run unless you opt in:

```sql
set scoreboard.allow_dev_seed = 'on';
-- then paste/run supabase/seed/dev_seed.sql
```

## Initial administrator

No credentials are hard-coded. To create the first administrator:

1. Supabase → **Authentication → Users → Add user → Create new user**. Enter your email and a strong password; tick *Auto Confirm User*.
2. Supabase → **SQL editor**, run (with your email and the name you compete under):
   ```sql
   select public.bootstrap_admin('you@example.com', 'Your Name');
   ```
   This creates your player profile and grants the administrator role. The function cannot be called from the browser.
3. Sign in at `/admin/login`.

## Inviting players

**Administration → Players**:

1. Add a player profile for each roommate (or let the invitation link one you have already created).
2. Under *Invite*, enter their email, choose *Player*, link their player profile and send. They receive an email, set a password and are signed in. If `SUPABASE_SERVICE_ROLE_KEY` is not configured, the invitation is still recorded; create the user manually in Supabase Auth with the same email and it will pick up the role.

A user who signs up without an invitation (only possible if you re-enable sign-ups) receives an inactive guest profile with no access. Nobody can change their own role; role changes are written to the audit log.

Viewing is public: anyone with the link can see standings, records and statistics without signing in. Signing in is required only to record results or change anything. Turn public viewing off in **Administration → Settings** to require sign-in for viewing too. Sign-ins persist across visits (sessions refresh automatically).

## Deploying to Vercel

**Start with [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**: the step-by-step guide for deploying from GitHub (Vercel for the site, Supabase for the data, GitHub Actions for tests and database changes). The summary below is for reference.

1. Push this repository to GitHub.
2. In Vercel: **Add New → Project**, import the repository. Framework preset: Next.js.
3. Add the four environment variables (Production and Preview). Set `NEXT_PUBLIC_SITE_URL` to the Vercel URL or your domain.
4. Deploy. Then update Supabase's Site URL and Redirect URLs to the production URL.
5. Sign in at `https://<your-domain>/admin/login`.

## Installing on an iPhone

1. Open the site in **Safari** and sign in.
2. Tap **Share → Add to Home Screen → Add**.
3. Launch Scoreboard from the home screen. It opens full screen, respects the notch and home indicator, and keeps you signed in (sessions refresh automatically).

## Exports and backups

**Administration → Data**:

- `results.csv` — one row per participant in every result (including voided ones, with status).
- `player-stats.csv`, `standings.csv`, `records.csv` — derived tables.
- `full.json` — players, games, categories, every rule version, seasons, tournaments, results and settings. Keep a copy periodically; together with the migrations it fully reconstructs the application.

Supabase's free tier does not include automated point-in-time backups, so download `full.json` regularly (or use `pg_dump` with the database connection string).

**Import** historical results from CSV with columns `result, played_at, game, category, player, placement, position, score, time, team, notes` (rows sharing `result` form one result; game/category/player are slugs). The import previews every row with validation errors before writing, and each result's idempotency key is derived from its content, so importing the same file twice adds nothing.

## Statistical methodology

All statistics are computed by one tested domain layer (`src/lib/domain`) directly from official results each time a page is rendered. Pending, disputed, rejected and voided results never count.

| Term | Meaning |
|---|---|
| Contest | One original result a player took part in (head-to-head, multiplayer or team). A four-player race is **one** contest. |
| Two-sided contest | Exactly two opposing sides: head-to-head, outcome-only, two-team results. |
| Win–loss–draw, win % | From two-sided contests only. Win % = wins ÷ (wins + losses + draws). Points % counts a draw as half. |
| Placement contest | Multiplayer placement or a team result with more than two teams. Produces first places, podiums (top three) and average placement, never wins or losses. |
| Pairwise outcome | Each pair of opposing players inside a contest. A four-player race produces six. Teammates are never compared. Shown separately from direct records. |
| Attempt | One solo performance (time, high score, low score). Never produces head-to-head wins. |
| Streak | Consecutive contest outcomes per player; in placement contests a sole first place is a win, a shared first place a draw, anything else a loss. Draws end streaks. |
| Records | Rebuilt chronologically. A record is broken only by a strictly better value; equal values are tied co-holders. History keeps previous holders, dates and improvements. |
| Seasons | A result belongs to the season containing its **played-at** time. Seasons never overlap (enforced by the database). |

Unavailable values show "—", never 0. Percentages and averages are shown only with a non-zero denominator.

**Mario Kart VS.** The VS category covers any number of races scored by total points. Enter each player's total; the finishing order is worked out from the totals, and only the totals count (ties share a place). It is rated in the same Mario Kart pool as races.

**Trackmania campaigns.** Every official seasonal campaign from Winter 2026 onward is listed automatically, 25 tracks each ("Fall 2026 - 07"), grouped by campaign with the newest first. When a new campaign starts, its tracks appear on the next visit. No times are pre-filled. To record a time: Add result → Trackmania → pick the campaign → tap the track (each tile shows the current record) → enter the time → attach the photo if it is a new record.

**Hot Seat sessions.** A Hot Seat session is a set of races. Enter who finished where in each race (Add race keeps the same players) and submit once. Each race is saved to *Hot Seat races*, which has its own leaderboard, rating and player-vs-player records and is kept out of the general head-to-head. The session is saved too, ranked by race wins: whoever wins the most races gets a head-to-head win over everyone else in the session (a tie for most wins is a draw between the tied players). Category pages show a player-vs-player matrix; the Head-to-head page and player profiles show Hot Seat race records separately.

**Record photos.** Categories can require a photo for new records (on by default for Trackmania tracks). When a time or score sets or ties the house record, the entry form asks for a photo, which is downscaled on the device and stored privately; the database refuses a record without one. The photo appears on the result and is linked from the Records page, so anyone can check it, and an administrator can void a record that doesn't hold up.

**Mario Kart double counting.** A Grand Prix and its individual races are different categories. When entering a Grand Prix you can link the races it contained; a Grand Prix with linked races is not rated again, while its own records (Grand Prix wins) still count. CPU players are never participants: you record each house player's in-game position, and relative placement among house players is derived from it.

## Rating methodology

- Initial rating 1500, K-factor 32 by default (configurable per category).
- Head-to-head: expected score `E = 1 / (1 + 10^((Rb − Ra) / 400))`; new rating `R + K × (S − E)` with S = 1, ½, 0.
- Multiplayer and teams: simultaneous pairwise adaptation. Each side is compared with every other side using **pre-match** ratings and `Δi = K/(n−1) × Σj (Sij − Eij)`. With two sides this equals standard Elo; changes can never exceed K regardless of lobby size; processing order cannot matter; ties count ½. Team rating is the mean of its members; each member receives the team change.
- Ratings are separate per game, or per category where categories are not comparable (each Wii Sports sport).
- A rating is provisional until the category's minimum contests (default 5). Peak rating counts only established ratings.
- Solo categories (time trials, bowling, golf) are ranked on leaderboards instead of Elo.
- Any edit, void or late entry replays ratings in played-at order (tie-break: submitted-at, then id), so ratings are always deterministic.

## Championship ranking methodology

Raw wins, times and ratings from unrelated games are never added together.

1. Each game is split into components: its rating pools and its solo categories.
2. Rating pool component (0–100): the player's average Elo expected score against every other eligible player in the pool × 100. 50 means level with the field.
3. Solo category component (0–100): `100 × (n − rank) / (n − 1)` among players with an entry.
4. Game score: mean of the player's components in that game.
5. Championship score: weighted mean of game scores. Weights are per game (default equal), so games with many categories do not dominate.
6. A game counts for a player after the minimum contests (default 3); a player is ranked after the minimum number of eligible games (default 2). Players below the threshold are listed as not yet eligible with the reason — missing games are never counted as losses.
7. Tiebreakers: more eligible games, then more contests.

All thresholds and weights are configurable in **Administration → Rankings**; the explanation is shown beside the standings.

## Testing

```bash
npm run test       # domain, theme and import unit tests (Node test runner)
npm run test:sql   # migrations + RLS/transaction/idempotency integration tests against a scratch PostgreSQL
npm run test:e2e   # Playwright, desktop and iPhone viewports (needs a running app and test accounts)
npm run lint && npm run typecheck && npm run build
```

`test:sql` needs a local PostgreSQL 15+ superuser connection (`PGHOST`, `PGPORT`, `PGUSER`); it creates and drops `scoreboard_test` and stubs only the parts of Supabase Auth the migrations use. End-to-end tests need `E2E_BASE_URL`, `E2E_ADMIN_EMAIL/PASSWORD`, `E2E_PLAYER_A_EMAIL/PASSWORD`, `E2E_PLAYER_B_EMAIL/PASSWORD` for a disposable project with the production seed applied.

Acceptance scenarios and where they are tested:

| # | Scenario | Test |
|---|---|---|
| 1 | Admin creates a new game without code | `tests/sql/integration.sql` (cornhole), `tests/e2e/acceptance.spec.ts` |
| 2–3 | Player submits from iPhone viewport; standings update | e2e (iphone project) |
| 4 | Multiplayer pairwise comparisons | `src/lib/domain/__tests__/core.test.ts` |
| 5 | Trackmania personal/house record | `advanced.test.ts` |
| 6 | Corrected historical result rebuilds statistics | `advanced.test.ts`, SQL revision tests |
| 7 | Non-admin cannot access privileged actions | SQL RLS tests, e2e |
| 8–9 | Per-user themes persist; two users differ | SQL tests, e2e |
| 10 | Tournament advancement without double counting | `advanced.test.ts`, SQL tournament tests |
| 11 | Another device receives updates | e2e |
| 12 | No-results player shows no invalid percentages | `core.test.ts`, e2e |

## Known platform limitations

- **iOS home-screen apps** do not support background sync; a connection is required to submit results (the entry form says so and disables submission offline). Safari may clear a home-screen app's storage after several weeks without use, which signs you out.
- **Offline**: previously viewed pages are shown from cache with an "Offline · showing data from …" notice. Nothing is queued; nothing is submitted twice.
- **Realtime** on Supabase's free tier pauses with the project after a week of inactivity; the first visit wakes it.
- **Live computation**: statistics are computed per request from all results. This is fast at house scale (≈10 ms for 300 results) and should remain comfortable into the tens of thousands of results.
- Team-inspired colorways are color palettes only; no logos or team imagery, and not officially licensed.

## Project structure

```
src/
  app/                    routes (App Router)
    (app)/                signed-in application: overview, standings, games, players, …, admin
    admin/login, login, auth/…, display, offline, setup
    api/export/[file]     administrator exports
  components/
    ui/                   primitives: buttons, panels, tables, tabs, sheet, numbers
    layout/               sidebar, bottom navigation, filters, realtime
    entry/                result entry
    stats/ charts/ tournaments/ settings/ admin/ display/
  lib/
    domain/               statistics engine (pure, tested): rules, normalization, Elo, stats, records,
                          standings, seasons, tournaments, milestones, activity, formatting
    data/                 Supabase loading and row mappers
    actions/              server actions (all re-check permissions)
    theme/                presets, contrast derivation, no-flash script
    import/               CSV import
    supabase/             clients
  proxy.ts                session refresh and sign-in redirect
supabase/
  migrations/             schema, security (RLS, roles, audit), result API, storage, tournaments
  seed/                   production game definitions; development-only data
tests/sql/                migration + integration tests; engine end-to-end check
tests/e2e/                Playwright acceptance tests
```

See `STATUS.md` for implemented functionality, verification performed, known issues and remaining work.
