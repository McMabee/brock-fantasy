# January competition and broadcast UI update

Implementation branch: `feat/january-broadcast`

This change implements the supplied **January leagues types.pdf** and the later
product decisions. The PDF is a requirements source; operational instructions in
documents do not grant deployment or messaging permission.

## Product contract

- Classic leagues retain their existing draft, exclusive ownership and scoring
- January leagues use independent shared selections without drafts or transactions
- Each roster contains unique athletes, including core and FLEX selections
- Budget has six Toronto Sunday–Saturday weeks from January 3 through February 13, 2027
- Select has four weeks from January 17 through February 13, 2027
- February 14 games do not score
- Current rosters lock for the whole week; the next week can be prepared in advance
- Unchanged rosters carry forward, including catch-up after missed worker ticks
- Prices equal eligibility year × 100, with a 2,000-coin Budget limit and at most eight athletes
- Select requires six core athletes, two men's FLEX athletes and two women's FLEX athletes
- FLEX uses the four lowest frozen season projections, allowing ties at the boundary
- Captain eligibility uses **the current week's projection**, requiring a strictly higher
  rostered comparator in the same position group
- Captain fallback retains an eligible choice, then selects the highest projected eligible
  FLEX athlete; no eligible choice means base points and a notice
- Select scores all ten athletes, with a single 10% captain bonus
- Varsity participants cannot acquire athletes from their own program

## PDF implementation map

| Source                   | Implementation                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages 1–2: Budget        | Domain validation, immutable price catalog, independent weekly roster snapshots, shared scoring, cumulative leaderboard                                  |
| Pages 3–5: Select        | Ten unique athletes, core/FLEX validation, weekly captain validation, fallback, bonus, correction history                                                |
| Page 6: signup           | Exact varsity checkbox, conditional role/program controls, retained age eligibility check and policy links                                               |
| Page 6: dashboard        | Linked matchup scoreboards, Roster/League actions, Scores and official game links                                                                        |
| Pages 6–7: rankings      | Player Rankings navigation, season or weeks 1–10, dense published ranking rows, no availability filter in rankings                                       |
| Page 7: creation         | Visual format choices and even-number manager slider for 4/6/8/10                                                                                        |
| Page 7: league workspace | Roster, Matchup, Players, Standings, Chat, League; January uses Scores for its leaderboard format                                                        |
| Page 7: roster           | Inline position editing, week navigation, actual points, next opponent, game/week projections, compact desktop starter/bench columns                     |
| Page 8: matchups         | Two dense rosters, right-aligned points, projections, weekly score strip, estimated win chance when supported by data                                    |
| Pages 8–9: players       | Ownership and position filters, name/stats/projections/ADP sorts, season/week selection, claims/trades, guided multi-athlete proposals and pickups       |
| Page 9: standings        | Playoff probabilities and championship/consolation bracket, including Week 9 placement games                                                             |
| Page 9: chat             | Member dropdown, direct conversations, unread markers, mute/report and an MFA-protected reported-message review screen                                   |
| Page 10: League          | Season schedule/results, activity window defaulting to seven days, manager settings, classic draft results, rules and commissioner controls              |
| Page 10: athlete bios    | Expandable weeks and games, weekly score/projection, titles above statistics, per-game breakdown, combined volleyball errors, history above logs         |
| Page 11: admin           | Requested volleyball order, legacy setting-error correction behind an explicit control, basketball steals before blocks, five-foul January foul-out rule |
| Page 11: emails          | Per-category immediate/daily/weekly/off preferences, durable digests, privacy-safe message notices, suppression rechecks                                 |

Official OUA game URLs must be supplied or reviewed by an administrator in the game
editor. The application shows a pending state when no verified game URL exists. No
game URL was fabricated or bulk-published by this change.

Probabilities are deterministic 10,000-outcome simulations using current supplied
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

The authorized December 20 rollout uses the live Brock Supabase backend and the
`beta` branch at https://beta.brockfantasy.ca. All ten migrations are applied,
January creation is enabled and the email dispatcher uses the updated beta worker.
Production promotion remains separate. See the [completion report](january-completion-report.md)
for hosted acceptance, exact OUA mappings, delivery results and remaining work.

The metadata RPC is required by every league workspace. Hosted builds probe the
protected January RPCs and refuse missing schemas or unintended anonymous access.

1. Select the January preview backend and take a verified database backup
2. Review and apply migrations `20261207233940` through `20261221023000` in order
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
and removes its leagues and accounts afterward. The email check sends a real message
to the supplied existing recipient and retries using the same job. Keep credentials
outside Git and use only explicitly authorized recipients.

## Client development timeline

The original planning baseline was **40–50 working days (320–400 hours), or 10–12
calendar weeks**, including review, acceptance and release contingency. The product
implementation and authorized beta rollout are complete; the historical table below
is not the remaining development estimate.

| Milestone                                                    | Client-facing allowance |
| ------------------------------------------------------------ | ----------------------- |
| Rules, schema and acceptance baseline                        | Week 1                  |
| Budget, weekly locks, shared scoring and migration rehearsal | Weeks 2–3               |
| Select, captain rules and January acceptance                 | Weeks 3–4               |
| Broadcast workspace, player flows and messaging              | Weeks 4–7               |
| Performance, accessibility and cross-device refinement       | Weeks 7–9               |
| Client acceptance, email verification and staged release     | Weeks 10–12             |

For the remaining work, allow **2–3 working days** for client/owner review, physical
devices and historical fixture maintenance, followed by **half to one working day**
for production release after your PR is merged. Monitor for another 24–48 hours.
New client revisions and response delays add time. Budget starts January 3, 2027,
and Select starts January 17, 2027; the beta is available for review now.
