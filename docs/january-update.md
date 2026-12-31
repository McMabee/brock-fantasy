# January competition and broadcast UI update

Current implementation branch: `beta`

Owner revisions agreed December 29–30, 2026 supersede the original PDF where noted below. The latest follow-up removes the season-projection ranking restriction on Select FLEX selections while retaining the current-week captain rule.

This change implements the supplied **January leagues types.pdf** and the later
product decisions. The PDF is a requirements source; operational instructions in
documents do not grant deployment or messaging permission.

## Product contract

- Classic leagues retain their existing draft, exclusive ownership and scoring
- January uses one official shared Budget competition and one official shared Select competition per season, without drafts, chat, trades or waivers
- Enter from separate Budget and Select dashboard tabs below Join/Create, with one entry per account per format and no private January creation
- Registration closes January 8, 2027 at 00:00 America/Toronto with no late entrants
- Existing leagues and their saved rosters, calendar and scoring remain separate
- Each roster contains unique athletes, including core and FLEX selections
- Both formats run January 8 through February 20, 2027, with fantasy weeks 1–6 mapped to varsity weeks 5–10: January 8–14, January 15–22, January 23–28, January 29–February 5, February 6–12 and February 13–20
- Dates are inclusive in Toronto time; weekly locks occur at midnight on January 8, January 15, January 23, January 29, February 6 and February 13
- The scoring end is exclusive February 21 at 00:00 America/Toronto
- Current rosters lock for the whole week; the next week can be prepared in advance
- Unchanged rosters carry forward, including catch-up after missed worker ticks
- Prices equal eligibility year × 100, with a 2,000-coin Budget limit and at most eight athletes
- Select requires six core athletes, two men's FLEX athletes and two women's FLEX athletes
- FLEX accepts any eligible athletes, without a season-projection ranking restriction
- Captain eligibility uses **the current week's projection**, requiring a strictly higher
  rostered comparator in the same position group
- Captain fallback retains an eligible choice, then selects the highest projected eligible
  FLEX athlete; no eligible choice means base points and a notice
- Select scores all ten athletes, with a single 15% captain bonus for the new competition; legacy version 1 retains its 10% bonus
- Varsity participants cannot acquire athletes from their own program

## December 30 Select FLEX simplification

The owner removed the requirement that the four FLEX athletes have the lowest season projections on the roster
Select still requires ten unique athletes, six core positions, two men's FLEX positions and two women's FLEX positions
The captain remains an eligible FLEX athlete with a strictly lower current-week projection than another rostered athlete in the same position group

The migration `20261231020613_relax_select_flex_projections.sql` replaces only the private roster validator
It preserves the captain resolver, scoring functions, saved rosters and existing permissions
Domain, database, HTTP and browser regressions exercise a higher-projected FLEX selection and keep the captain and remaining roster checks covered

Validation passed with 67 domain tests, 134 supporting tests, 1,423 database assertions, eight UI suites and ten January browser cases across Chromium, Firefox and WebKit
The HTTP suite also passed real local Auth, complete Select saves and 50 concurrent joins and saves
Typechecking, lint, formatting, SQL checks, security checks and web/native exports passed

The reviewed migration was applied to the approved beta backend after an encrypted backup and export-restore hash verification
A read-only live probe reproduced the previous rejection, then accepted a higher-projected FLEX athlete after the change
Saved roster and scoring data fingerprints, the captain resolver and scoring function remained unchanged
Hosted signed-in roster acceptance is reserved for the owner's personal beta testing
The [release evidence](evidence/january/select-flex-release.json) records these checks

Rules links first match the exported overview, then select the requested topic after hydration
This avoids a static/client text mismatch when opening the January rules directly
Browser regressions cover direct January and Scoring links, topic switching and unknown-topic fallback

## December 29 owner revision map

All 13 files in [owner-note-pictures](../dev/owner-note-pictures/) were reviewed as references while retaining Brock colors and typography.

| Reference             | Implemented behavior                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------- |
| IMG_0905              | Six independent varsity program checkboxes, including nonadjacent selections                                |
| IMG_0906 and IMG_0908 | Actual matchup scores, projected totals, available win estimates, record and ordinal standing               |
| IMG_0911              | Separate Budget and Select dashboard tabs beneath Join/Create                                               |
| IMG_0912              | Consolidated January Leaderboard and removal of January Chat                                                |
| IMG_0913              | Complete Select saves, individual eligibility validation, draft preservation and revision-conflict recovery |
| IMG_0914              | Pre-January athlete records labeled 1st Half, with post-competition games kept separate                     |
| IMG_0915              | Personal schedule by default, with other teams selectable                                                   |
| IMG_0916              | Player acquisitions and multi-athlete trades in a panel with persistent confirmation actions                |
| IMG_0917 and IMG_0918 | Explicit Playoff % column and supported estimates                                                           |
| IMG_0920              | January total points, personal position, Top 5 and a paginated leaderboard                                  |
| IMG_0921              | Championship and consolation pairings, with provisional seeds clearly identified                            |

The January Players tab shares row presentation and player metrics with head-to-head Players, while its actions edit shared weekly selections. January saves coordinate by team and week, not by the entire competition. The legacy varsity membership trigger skips January draft templates, avoiding a concurrency deadlock discovered by the 50-user HTTP test.

Official competitions have a nullable member cap, a unique season/format key, incremental weekly/season totals, 50-row leaderboard pages and compact workspace metadata. Direct roster reads retain privacy between official entrants. Rollover caches projections per period and resumes across bounded batches. Existing private January fixtures verify compatibility without enabling new private January creation.

## Original PDF implementation map

| Source                   | Implementation                                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages 1–2: Budget        | Domain validation, immutable price catalog, independent weekly roster snapshots, shared scoring, cumulative leaderboard                                        |
| Pages 3–5: Select        | Ten unique athletes, core/FLEX validation, weekly captain validation, fallback, bonus, correction history                                                      |
| Page 6: signup           | Exact varsity checkbox, conditional role/program controls, retained age eligibility check and policy links                                                     |
| Page 6: dashboard        | Linked matchup scoreboards, Roster/League actions, Scores and official game links                                                                              |
| Pages 6–7: rankings      | Player Rankings navigation, season or weeks 1–10, dense published ranking rows, no availability filter in rankings                                             |
| Page 7: creation         | Visual format choices and even-number manager slider for 4/6/8/10                                                                                              |
| Page 7: league workspace | Roster, Matchup, Players, Standings, Chat, League; January uses Roster, Leaderboard, Players and League, with Scores/Standings links redirected to Leaderboard |
| Page 7: roster           | Inline position editing, week navigation, actual points, next opponent, game/week projections, compact desktop starter/bench columns                           |
| Page 8: matchups         | Two dense rosters, right-aligned points, projections, weekly score strip, estimated win chance when supported by data                                          |
| Pages 8–9: players       | Ownership and position filters, name/stats/projections/ADP sorts, season/week selection, claims/trades, guided multi-athlete proposals and pickups             |
| Page 9: standings        | Playoff probabilities and championship/consolation bracket, including Week 9 placement games                                                                   |
| Page 9: chat             | Member dropdown, direct conversations, unread markers, mute/report and an MFA-protected reported-message review screen                                         |
| Page 10: League          | Season schedule/results, activity window defaulting to seven days, manager settings, classic draft results, rules and commissioner controls                    |
| Page 10: athlete bios    | Expandable weeks and games, weekly score/projection, titles above statistics, per-game breakdown, combined volleyball errors, history above logs               |
| Page 11: admin           | Requested volleyball order, legacy setting-error correction behind an explicit control, basketball steals before blocks, five-foul January foul-out rule       |
| Page 11: emails          | Per-category immediate/daily/weekly/off preferences, durable digests, privacy-safe message notices, suppression rechecks                                       |

Official OUA game URLs must be supplied or reviewed by an administrator in the game
editor. The application shows a pending state when no verified game URL exists. No
game URL was fabricated or bulk-published by this change.

Projected totals remain available independently of probability history. Probabilities are deterministic 10,000-outcome simulations using current supplied
projections and verified historical game samples. They display an unavailable state
when a starter lacks five verified samples or a valid projection. They are estimates,
not a guarantee. Historical standings and earned points remain authoritative.

## Architecture and performance

Supabase owns membership, roster validation, locks, shared scoring, messaging,
preferences, durable notifications and worker jobs. New public RPCs are invoker
wrappers over protected private implementations. Direct mutations are denied by RLS.
Idempotency and revision checks protect roster saves and retries.

Vercel serves the Expo web export and authenticated API boundary. The forecast API
uses the caller's session to authorize league data before calculating estimates.
Responses containing account or league data remain private and uncached.

The league workspace aggregates metadata into one RPC and shares it with embedded
screens. Inactive sections defer reads and rendering. Player bios no longer download
an unnecessary 500-event ledger. Indexes, maps and bulk metric RPCs avoid repeated
per-row reads. Browser tests assert one metadata request per workspace load.

`pnpm verify:bundle` measures exported gzip artifacts, with reviewed limits of
310 KiB for the entry chunk, 250 KiB for the common chunk, 24 KiB per other chunk
and 750 KiB total. These are regression limits, not field Core Web Vitals results.
Production LCP, INP and CLS must be measured after a representative hosted release.

## Local verification

```powershell
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm lint:sql
pnpm typecheck
pnpm test:coverage
pnpm test:import
pnpm cleanup:check
pnpm exec supabase start
pnpm exec supabase db reset --local
pnpm exec supabase test db
pnpm exec supabase db lint --local --level error
pnpm build:ui-fixture
pnpm test:january:http:local
pnpm test:january:browser
pnpm test:varsity:browser
pnpm test:auth-layout:browser
pnpm verify:bundle
```

Run database mutation suites sequentially. The HTTP suite commits synthetic local
fixtures temporarily and restores its data and release controls afterward. It refuses
non-loopback providers and uses the local Docker database. Never point it at a hosted
database. The browser suite intercepts API data and verifies layouts/interactions;
the HTTP suite separately exercises real local Auth, API routes and PostgREST.

## Repository upkeep

CI runs dependency graph checks on every change. The weekly cleanup workflow proposes
reviewable removals of unused internal exports and types, validates the result and
opens or updates `chore/weekly-cleanup`. It never auto-merges. Public package entries,
Expo routes, web/native variants, migrations, source evidence and operational scripts
remain protected from automatic deletion. Known no-op exports and the unused sponsor
component were removed in this change. Synthetic enrichment fixtures replace tests'
dependency on private CSV files; publication still requires genuine source evidence.

The weekly schedule becomes active only after the workflow reaches the default branch.
GitHub must permit Actions to create pull requests. Cleanup commits use the configured
McMabee identity. The workflow reports no change when nothing safe is removable.

## Preview and production rollout

The later client follow-up is deployed from interface commit `50b2f34`. Migration
`20261230014735_align_january_varsity_calendar.sql` is applied, both official calendars
match the varsity dates above, and real desktop/mobile Select saves show persistent
confirmation. Existing identities and athlete selections were preserved. See the
[calendar and save release evidence](evidence/january/calendar-save-release.json).

The December 29 owner revisions are deployed from `beta` at https://beta.brockfantasy.ca
against the approved live Brock Supabase backend. The previous January migrations and
`20261229010000_public_january_competitions.sql` are applied. Fresh private backups preceded
the additive migration, and all existing leagues, teams and accounts were preserved.
Signed-in Budget/Select verification and desktop/mobile accessibility checks passed.
January entry remains enabled and the email dispatcher retains the existing beta worker.
Production promotion remains separate. See the [completion report](january-completion-report.md)
and [owner revision release evidence](evidence/january/owner-revision-hosted-release.json).

The metadata RPC is required by every league workspace. Hosted builds probe the
protected January RPCs and refuse missing schemas or unintended anonymous access.

1. Select the January preview backend and take a verified database backup
2. On the existing beta backend, verify the previously deployed migrations and apply `20261229010000_public_january_competitions.sql` after backup and local rehearsal; do not edit applied migrations
3. Verify RLS, grants, worker cron registrations and the updated service email worker
4. Configure Vercel branch-scoped Preview origins and its Supabase connection using
   [the preview environment guide](preview-environment.md)
5. Keep the January creation flag disabled until prices, projections and schedules pass review
6. Deploy the branch as a Vercel Preview and complete signed-in manager/admin/MFA acceptance
7. Verify an actual email digest, opt-out, delivery webhook, OUA links and timezone rollover
8. Enable January creation by setting `beta_private.january_release.enabled=true`
9. Promote the reviewed immutable Vercel deployment, then monitor errors and performance

New cron registrations include weekly rollover, roster reminders and playoff progression.
Classic playoff pairing creation waits for finalized regular-season results and freezes
the seeds. Tied semifinals advance the higher seed. Subsequent scoring corrections do
not silently rewrite already published pairings; administrators must review them.

For an application rollback, restore the previous Vercel deployment and disable January
creation. Pause new cron jobs if necessary. Preserve all roster, message and scoring
records; do not drop the additive schema as a rollback shortcut. Restoring a database
backup requires an incident decision and reconciliation of writes made afterward.

The user explicitly authorized the shared live backend, migrations, beta deployment
and email tests. The additional rollout migrations permit the exact beta email
worker destination and normalize official ordinal eligibility years for prices.
One published zero-game projection remains unavailable as a weekly forecast.

Read-only OUA review and explicit hosted acceptance commands are available:

```powershell
pnpm review:oua-links --games <reviewed-games.json> --output <mapping.json> --csv <mapping.csv>
pnpm verify:january:hosted --allow-live --keys-file <private-api-keys.json>
pnpm verify:email:hosted --allow-live --recipient <authorized-existing-user> --test-id <stable-test-reference>
```

The hosted manager check creates disposable accounts with activity email disabled
and removes their entries, memberships and accounts afterward while preserving the shared
competitions. The email check sends a real message
to the supplied existing recipient and retries using the same job. Keep credentials
outside Git and use only explicitly authorized recipients.

## Client development timeline

The original planning baseline was **40–50 working days (320–400 hours), or 10–12
calendar weeks**, including review, acceptance and release contingency. The original product
implementation and December 20 beta rollout were completed; December 29 owner revisions require a new release; the historical table below
is not the remaining development estimate.

| Milestone                                                    | Client-facing allowance |
| ------------------------------------------------------------ | ----------------------- |
| Rules, schema and acceptance baseline                        | Week 1                  |
| Budget, weekly locks, shared scoring and migration rehearsal | Weeks 2–3               |
| Select, captain rules and January acceptance                 | Weeks 3–4               |
| Broadcast workspace, player flows and messaging              | Weeks 4–7               |
| Performance, accessibility and cross-device refinement       | Weeks 7–9               |
| Client acceptance, email verification and staged release     | Weeks 10–12             |

For the remaining work, allow **2–3 working days** for client/owner review and physical
devices, followed by **half to one working day**
for production release after your PR is merged. Monitor for another 24–48 hours.
New client revisions and response delays add time. Both official competitions start January 8, 2027; the beta is available for review now.

## Owner revision release boundary

The December 29 migration is applied, the reviewed interface commit `782e7e5` is pushed to `beta`, and Vercel reached READY with the beta hostname assigned. Real hosted checks verified signed-in Budget/Select entry before January 8, roster persistence, leaderboard privacy and desktop/mobile rendering. All disposable accounts and entries were removed while the two shared competitions and every pre-existing league were preserved. No email delivery test was run for this revision. The hosted verification script requires explicit live-test flags and private credentials.

Keep the previous release's historical evidence, the new local checks and the [new hosted verification](evidence/january/owner-revision-hosted-release.json) separate. Production promotion and the PR remain with Ty. Physical-device acceptance, owner/admin MFA, the missing source projection, provider-limited OUA destination reads, default-branch cleanup activation and field performance remain release gates.

The final local revision checks passed 1,420 SQL assertions, 64 domain tests, 134 helper tests, all 24 January browser cases, the modernized varsity suite and eight signup layouts. Web/native exports and the 677 KiB gzip bundle check passed. See [sanitized owner revision evidence](evidence/january/owner-revision-verification.json).
