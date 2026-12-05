# Project status

Last updated: 2026-12-05.

## Verification performed

| Check | Result |
|---|---|
| Domain, theme and import unit tests (`npm run test`) | **47 passing** |
| SQL migrations applied to PostgreSQL 16 with a Supabase Auth stub | Clean |
| SQL integration tests (`npm run test:sql`): roles, RLS, invitations, idempotent and transactional submission, corrections with revision history, void/restore, opponent confirmation, guest access, dynamic game creation, rule versioning, season overlap, per-user appearance, Grand Prix linking, tournaments | **Passing** |
| Engine run on real database rows (dev seed, 304 results) | Correct, deterministic, ~10 ms |
| Strict TypeScript on the domain layer | Clean |
| Strict TypeScript across the whole app against stubbed framework types | No errors in project code |
| `npm install`, `next build`, ESLint, Playwright | **Not run.** The build environment had no network access to install dependencies. Run `npm install && npm run check` before the first deployment and fix anything it reports. |
| Deployment, Supabase project, iPhone install | **Not configured.** No hosted service has been set up or verified; follow the README. |

## Implemented

- Design system: monochrome tokens, Geist, tabular numerals, one accent, light/dark/system, reduced motion, no-flash theme bootstrap.
- Per-user appearance: 26 accents, 6 team colorways, custom HEX with validation, role swap, live preview, WCAG AA contrast derivation (tested for every preset), stored per user in the database.
- Authentication: email/password and magic link, invitation-only accounts, `/admin/login`, persistent sessions via the proxy, secure first-admin bootstrap, guest/player/admin roles enforced server-side and by RLS, self-escalation blocked.
- Data model: versioned category rules, results with separate played/submitted times, attribution, revisions, voiding, idempotency keys, integer-millisecond times, seasons with non-overlap constraint, tournaments, audit log, activity events, derived cache tables.
- Dynamic games and categories with seven scoring formats, configurable ranges, units, decimals, draws, team sizes, in-game positions, record/rating participation, rating scope, K-factor and provisional periods. Production seed for all specified games.
- Result entry: global Add result (button, mobile floating button, `N` key), game → category → players → scores flow adapting to the format, recent games, favorite categories, remembered groups and opponents, steppers and numeric keyboards, drag-and-arrow reordering, live outcome preview with the server's own validation, rematch / add another / undo, historical dates, notes, Grand Prix race linking, offline guard, duplicate protection.
- Statistics engine: win–loss–draw, placements, pairwise outcomes, streaks, form, margins, head-to-head and matrix, Elo (head-to-head, multiplayer, teams), records with full chronological history and ties, personal bests, championship index, seasons, milestones, activity templates.
- Pages: Overview, Standings, Games (overview + per-category leaderboards), Players, player profiles with charts, Head-to-head with matrix, Records, Ratings with methodology, Tournaments with brackets (single, double with reset, round robin; manual/rating/random seeding; byes; best-of series), Milestones, Activity, Season recap (printable), Result detail with correction requests, Settings, Display mode, PWA manifest/icons/service worker.
- Administration: players and accounts, invitations, roles, games (reorder, archive, remove unused), categories with versioned rules, results (search, filter, edit with reason, void, restore, approve/reject, correction requests), seasons (create, close with champion, reopen), championship weights and eligibility, application settings, CSV/JSON export, validated CSV import with preview and duplicate prevention, integrity checks, recalculation, audit log.
- Realtime refresh on committed changes, reconnection handling and offline/stale indicator.

## Known issues and limitations

- The application has not been compiled with Next.js yet (see verification). Expect a short round of fixes on first `npm run build`, most likely around exact library typings (Recharts formatter signatures, Motion `Reorder` props).
- The administrator result editor edits existing participants' values and players; it does not add or remove participants. Void and re-enter for that case.
- Tournament matches are entered from the bracket. Correcting a result that changes an earlier winner flags later matches whose linked results no longer fit; an administrator voids or re-links those.
- Rating-based tournament seeding and tournament rating pools read the category's current rules; categories with no results fall back to the game pool.
- Statistics are computed per request. At very large scale (tens of thousands of results) add caching.
- End-to-end tests are written but unrun; they need a disposable Supabase project and test accounts.
- No offline submission queue: by design, a connection is required to submit (clearly indicated).

## Remaining work

1. `npm install && npm run check`; fix build and lint findings.
2. Create the Supabase project, apply migrations and seed, bootstrap the administrator (README).
3. Deploy to Vercel; verify invitations, realtime, and home-screen install on an iPhone.
4. Run the Playwright suite against a test project; review layouts at 1280/1440/1920 and on iPhone.
5. Add Trackmania tracks as categories.
6. Optional: batch-entry grid for long sessions, shareable recap image, avatar cropping.
