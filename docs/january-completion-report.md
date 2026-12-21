# January update completion and release report

Reviewed December 20, 2026 · Branch: `feat/january-broadcast`

The planned gameplay, interface, performance and repository-upkeep changes are
implemented locally. **The release is not live.** Hosted rollout, verified game
links, actual email delivery and the dependency audit still have release gates.

## Delivered

- Brock Budget and Brock Select, with shared ownership across teams and unique
  athletes within each roster
- Weekly roster locks, editable next-week carryover, bounded worker catch-up,
  eligibility-based pricing and corrections applied to every shared owner
- Select core/FLEX validation, current-week captain comparisons, automatic
  replacement and the 10% bonus
- A broadcast league workspace, compact rosters and matchups, rankings, guided
  multi-player trades and pickups, standings and consolation brackets
- Private league-member messaging, unread markers, mute/report controls and
  administrator MFA protection for reviewing reported messages
- Weekly athlete logs, the requested admin statistic order, signup participation
  controls and per-category email frequencies
- Deferred workspace reads, one metadata request per workspace load, bulk player
  metrics, transfer-size budgets, dependency graph checks and weekly cleanup PR automation

The page-by-page PDF implementation map, detailed rules, migration order, rollback
procedure and original client timeline are in [the implementation guide](january-update.md).

## Verified

| Check                                     | Result                                                                                                                                                            |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local PostgreSQL suite                    | 1,362 assertions passed across 35 files                                                                                                                           |
| Database function lint                    | No error-level findings                                                                                                                                           |
| Domain suite                              | 62 tests passed; 95.48% line coverage                                                                                                                             |
| Import, service-email and helper suite    | 128 tests passed                                                                                                                                                  |
| Local HTTP integration                    | Real local Auth validation, API authorization, shared selections, revision conflicts, idempotency, private messages, preferences and commissioner deletion passed |
| January browser suite                     | Chromium, Firefox and WebKit passed eight theme/viewport combinations each, including complete Select saves, multi-player trades, pickups and signup controls     |
| Athlete availability browser suite        | Ten theme/viewport combinations passed                                                                                                                            |
| Automated accessibility                   | No violations in 24 January standings scans and twenty availability scans                                                                                         |
| Desktop density                           | All ten lineup controls and both ten-player matchup rosters fit at 1440 × 1000 in the tested fixtures                                                             |
| Web export                                | Standard and browser-fixture exports passed                                                                                                                       |
| Mobile compilation                        | Android and iOS exports passed; these are compilation checks, not physical-device tests                                                                           |
| Browser/server environment boundary       | Server references and supplied server values absent from browser output                                                                                           |
| Bundle regression limit                   | Approximately 668 KiB gzip across 53 JavaScript chunks, within the reviewed 750 KiB total budget                                                                  |
| Formatting, lint, types and cleanup graph | Passed                                                                                                                                                            |

Browser fixtures are synthetic. The local HTTP suite separately exercises the real
local API and database. These results do not establish signed-in hosted acceptance,
production Core Web Vitals, external email delivery.

Local evidence is written to `test-results/january-browser/`,
`test-results/athlete-availability/` and `test-results/performance/bundle.json`.

Representative captures: [desktop matchup](evidence/january/desktop-matchup.png)
and [mobile Budget roster](evidence/january/mobile-budget.png).

## Remaining work and its dependency

| Item                         | Current evidence                                                                                                                  | What completes it                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| January hosted backend       | The connected account exposes the live Brock project and an unrelated inactive project; there is no Brock staging project         | Choose an isolated backend or explicitly approve the shared live backend and its new worker jobs                                     |
| Hosted migrations            | A December 20 read-only check found no applied migration versions from this update                                                | Back up the selected target, review and apply the eight migrations, verify grants/RLS/cron and test the upgrade                      |
| Vercel Preview               | The existing Brock Vercel project and production deployment were inspected; no January deployment was created                     | Configure branch-specific app/registration origins and the migrated backend, then deploy and verify a signed-in Preview              |
| Official OUA links           | URL validation and the admin editor are implemented; a reviewed corresponding-game URL mapping has not been supplied or published | Verify program, opponent and date for each URL, save the mapping and test links on hosted Scores                                     |
| January launch data          | Prices and season projections are snapshotted when a league is created                                                            | Have the operator approve eligibility, published projections, program restrictions and the January schedule before enabling creation |
| External email acceptance    | Digest, privacy, idempotency and suppression behaviour pass local tests; no external messages were sent                           | Use an approved recipient to verify the deployed worker, delivery webhook, digest timing and unsubscribe flow                        |
| Cleanup PR automation        | Workflow is implemented, but the repository currently reports `can_approve_pull_request_reviews=false`                            | Merge the workflow and have the owner enable GitHub Actions to create pull requests; the workflow never auto-merges or approves PRs  |
| Dependency audit             | `pnpm audit --audit-level high` fails with the alerts detailed below                                                              | Complete a separately authorized dependency-upgrade pass, resolve incompatible parents and rerun the release checks                  |
| Hosted and client acceptance | Browser fixtures and local integration passed                                                                                     | Verify real manager/admin/MFA flows, Safari/device behaviour, production performance, client design approval and staged promotion    |

The older broad `test:varsity:browser` suite still contains assertions for the
replaced Overview and transaction screens. It has not been certified against this
redesign. The new January browser suite covers the replacement workspace and
transaction flows; varsity authorization remains covered by the database suite.
Porting the remaining historical screen assertions is an additional test-maintenance task.

## Dependency audit evidence

The December 20 audit reports **3 critical, 18 high, 32 moderate and 9 low** alerts.
All flagged resolved copies below already existed on `origin/main` at
`8e5d4844543efca71b151d10af73446ce60e27a6`. Knip adds a patched Zod copy; it does
not replace the older copies pulled in by the existing application toolchain.

| Package copies               | Main dependency paths                                 | Audit-reported patched range                                         |
| ---------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| `cross-spawn@7.0.6`          | ESLint                                                | `>=7.1.1` covers the listed cross-spawn alerts                       |
| `vite@8.3.0`                 | Vitest                                                | `>=8.3.7` covers the listed Vite alerts                              |
| `node-forge@1.4.0`           | Expo CLI                                              | `>=1.4.1`                                                            |
| Older Zod copies             | Expo CLI, Vercel CLI configuration, domain dependency | Audit reports `>=4.6.6`; parent compatibility requires review        |
| `decode-uri-component@0.2.2` | Expo Router → query-string                            | Audit reports `>=0.5.1`; this crosses the current dependency's range |
| `ws@7.5.13` and `ws@8.22.0`  | Metro and Vercel Functions                            | `>=7.5.14` and `>=8.23.0`, respectively                              |

The exact advisory links, paths and modified lockfile digest are recorded in
[dependency-review.json](evidence/january/dependency-review.json). The reviewed
lockfile SHA-256 is
`0474d049ae08f6339d14e7ec51959f265ce932a86535fbdd1b6008046f1c016c`.
This is checkout evidence, not a deployed dependency fix or an accepted risk.

The [dependency-alert skill](/C:/Users/tbone/.codex/plugins/cache/openai-curated-remote/codex-security/0.1.34/skills/resolve-dependency-alert/SKILL.md)
requires: “Keep assessment read-only” and “Edit only when the user requests an upgrade.”
This review therefore records the existing dependency gate without forcing unrelated
parent upgrades or suppressing the audit. No security alert was dismissed.

## Recommended release order

1. Resolve the dependency-upgrade and hosted-backend decisions
2. Rehearse and apply the migrations to the chosen preview target
3. Approve January data and OUA game links, then deploy the Vercel Preview
4. Complete real account, MFA, email, timezone and client acceptance
5. Enable January creation, promote the reviewed deployment and monitor it

The original 40–50 working-day project estimate remains a planning baseline in the
implementation guide. For the remaining release work, allow roughly **5–10 working
days after the required environment and owner decisions**, plus client response time
and any incompatible dependency upgrades. December 30 Budget readiness is now a
tight target; January 3 and January 17 remain the specified competition starts.
