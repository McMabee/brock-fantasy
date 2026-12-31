# January update completion and release report

Owner revisions released December 29, 2026, Toronto time · Branch: `beta`

## Latest client follow-up

The client clarified that the Select issue was missing save confirmation. The weekly editor now keeps Save and validation in view on web, shows progress while saving, confirms immediately from the server receipt, and retains a persisted save time after reload. A new edit clears the previous confirmation and shows "Unsaved changes". A slow follow-up read no longer delays acknowledgment, and temporary read failures retain the current authorized roster with a retry message.

The corrected schedule uses inclusive Toronto dates. Fantasy weeks are numbered independently of the varsity schedule:

| Varsity week | Fantasy week | Scoring dates               |
| ------------ | ------------ | --------------------------- |
| 5            | 1            | January 8–14, 2027          |
| 6            | 2            | January 15–22, 2027         |
| 7            | 3            | January 23–28, 2027         |
| 8            | 4            | January 29–February 5, 2027 |
| 9            | 5            | February 6–12, 2027         |
| 10           | 6            | February 13–20, 2027        |

Migration `20261230014735_align_january_varsity_calendar.sql` updates the official competitions while preserving period IDs and selected athletes. It refreshes saved weekly projections and revisions, refuses locked or scored official rosters, and leaves overlapping legacy leagues separate. New official competitions use the same corrected boundaries.

The follow-up is deployed from interface commit `50b2f34` at [the beta](https://beta.brockfantasy.ca). Fresh private backups preceded migration. Identity and selection hashes matched before and after, preserving 20 leagues, 44 teams, 81 accounts, three saved rosters and 26 athlete selections. Hosted function lint reported zero errors.

All 1,421 database assertions, eight migration-rehearsal assertions, 65 domain tests and 24 January browser cases passed. The browser check deliberately held the follow-up read and still observed immediate confirmation. Real hosted desktop and mobile Select saves passed, and the persisted save time survived reload. Runtime errors and accessibility violations were zero, and all disposable accounts and entries were removed. See [release evidence](evidence/january/calendar-save-release.json) and [the saved Select screen](evidence/january/calendar-select-saved-desktop.png).

## December 29 owner revisions

Tarik's revisions are committed as `782e7e5` and deployed to [the beta](https://beta.brockfantasy.ca). Vercel deployment `dpl_81sfanvQfX8K6oqNkkRTe1N1vgAi` reached READY and received the beta hostname. Migration `20261229010000_public_january_competitions.sql` is applied to the approved shared backend. The December 20 deployment and evidence below describe the previous release.

Fresh schema and data backups were verified outside Git before migration. Readback preserved all 19 existing leagues, 41 teams and 81 accounts. Exactly two additional official competitions now exist, one per format, with six periods from January 8 through February 20 and no member cap. Existing overlapping leagues remain separate.

Real hosted verification passed shared entry, Budget persistence, complete ten-player Select saves, idempotency, stale revision conflicts, duplicate-athlete rejection, outsider denial and January chat restrictions. Desktop Select and mobile Budget had zero runtime errors, accessibility violations or horizontal overflow. All three disposable accounts and their entries were removed; no activity emails were sent. Anonymous sign-in, signup and participation assets returned HTTP 200, and signup served six program checkboxes. Hosted function lint reported zero errors. See [sanitized release evidence](evidence/january/owner-revision-hosted-release.json), [Select desktop](evidence/january/owner-revision-select-desktop.png) and [Budget mobile](evidence/january/owner-revision-budget-mobile.png).

- One uncapped official competition per season and format, entered from separate Budget/Select dashboard tabs, with no private January creation or late entry
- Both formats score January 8–February 20; the later client follow-up maps fantasy weeks 1–6 to varsity weeks 5–10 using January 8–14, January 15–22, January 23–28, January 29–February 5, February 6–12 and February 13–20
- Individual varsity program checkboxes; January Roster/Leaderboard/Players/League tabs; cumulative points, personal position and Top 5 dashboard summaries
- Fifteen-percent Select captain bonus under version 2, retained legacy scoring, complete roster saves and explicit conflict recovery
- Shared player list presentation, persistent acquisition/trade controls, matchup projections/probabilities, records/standings, personal schedules, activity-kind filters and championship/consolation displays
- Incremental score totals, paginated leaderboards, compact membership reads, private entrant rosters and team/week save locks

Local verification includes two thousand entrants per format, rollover across all six periods, fifty concurrent HTTP joins and saves, legacy preservation, correction replay, registration closure and privacy checks. Sanitized results are recorded in [owner revision verification](evidence/january/owner-revision-verification.json).

## Owner revision verification — local

| Check                            | Result                                                                                                                                                                                                                 |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                         | 1,420 assertions in 38 files passed; zero error-level function lint findings                                                                                                                                           |
| Domain and helpers               | 64 domain tests, 95.39% line coverage, and 134 helper/import tests passed                                                                                                                                              |
| Real local HTTP                  | Complete Budget/Select saves, safe retries, stale revisions, 50 concurrent joins and saves, bounded leaderboard, membership privacy and chat denial passed                                                             |
| Scale                            | 2,000 entrants per format; 12,000 locked Budget snapshots across six periods; 50-row leaderboard pages                                                                                                                 |
| January browsers                 | All 24 theme/viewport cases passed across Chromium, Firefox and WebKit; no runtime errors or Axe violations                                                                                                            |
| Historical varsity browser suite | Ported to current workspace and transaction controls; 20 checks across both themes passed, including lineup recovery, participation, invitations, rankings, historical scoring, responsive schedules and accessibility |
| Signup                           | Eight theme/viewport combinations passed, including three independently selected nonadjacent programs                                                                                                                  |
| Exports and bundle               | Web, Android and iOS exports passed; web bundle 677 KiB gzip across 53 chunks                                                                                                                                          |
| Repository                       | Formatting, lint, types, SQL syntax, cleanup graph, browser/server boundary and Git whitespace passed                                                                                                                  |

Browser fixtures validate interface behavior; HTTP and SQL suites independently validate real local authorization, persistence, scoring and concurrency. These results do not establish hosted acceptance or physical-device acceptance. WebKit also verified that editing starts after roster initialization and that canceled navigation reads do not surface as unhandled fetch failures.

## Previous hosted release — December 20, 2026

The January update is deployed at **https://beta.brockfantasy.ca** using the
authorized live Supabase backend. January creation is enabled. Production at
`play.brockfantasy.ca` retains its previous application deployment. No pull request
was opened and no production promotion was performed.

## Completed

- Budget and Select support shared athlete ownership across managers, with each
  athlete appearing only once within an individual roster
- Weekly locks, editable carryover, eligibility prices, shared scoring corrections,
  Select core/FLEX validation and current-week captain comparisons are implemented
- The broadcast workspace, compact rosters and matchups, player transactions,
  standings, brackets, messaging, signup controls and email preferences are implemented
- Deferred reads, shared metadata, bulk metrics and bounded polling improve loading;
  the current JavaScript export is approximately 670 KiB gzip in 53 chunks
- Cleanup checks and the weekly reviewable cleanup workflow are implemented
- All ten migrations were applied to live project `fdovowiihxowzatewxgv`
- All 129 live games have official OUA links, including all 66 January-window games
- Both authorized email tests were delivered and the dependency audit is clear

The [implementation guide](january-update.md) maps the PDF requirements and user
corrections. [Hosted evidence](evidence/january/hosted-release.json) records sanitized
verification results.

## Live rollout and data

Vercel was verified as `tbonemabee-5105`, in the Brock Fantasy team. The existing
`beta` branch was advanced without force-pushing. Branch-specific configuration uses
the approved live backend and beta hostname. A Vercel protection exception applies
specifically to the beta hostname; app sessions, membership checks and admin MFA
remain enforced. Other preview hostnames retain deployment protection.

Schema and data backups were captured before migration and copied outside Git to
`C:\Users\tbone\.codex\backups\brock-fantasy\2026-12-20\`.

| File         | SHA-256                                                            |
| ------------ | ------------------------------------------------------------------ |
| `schema.sql` | `992db260b9e7737f6c99607cbd019b610024b4c788750d2b0c33a364594d05d2` |
| `data.sql`   | `e499c2f95c60a7a1a86ae54030949e30bc891e16645ba95417059b02908e8c23` |

These are completed logical dumps, not evidence of a hosted restore exercise. They
contain private account data and must remain outside Git.

Readback confirmed the original **82 accounts, 17 leagues, 120 athlete records and
129 games**. All disposable test accounts and leagues were removed. The January
catalog contains **119 eligible, visible athletes**, all with valid prices; the
existing withdrawn/hidden athlete remains excluded.

Live checks caught a pricing issue: official biographies retain ordinal eligibility
such as `2nd`. An additional tested migration now accepts valid numeric and ordinal
years without changing the source biographies or guessing unknown years.

January rollover, reminders, playoff progression and email cron jobs report successful
runs. The private email dispatcher targets the beta worker, with HTTP 200 readbacks.
Outbound email was paused for the handoff and then restored.

## Exact OUA links

**No OUA links need to be supplied by the client.** The exact game ID, program,
Toronto date/time, both teams and URL are in [january-oua-links.csv](january-oua-links.csv).
Despite its filename, the CSV covers all 129 existing season games. The
[source mapping](evidence/january/oua-links.json) also retains official schedule URLs
and event labels.

| January program    | Games linked |
| ------------------ | -----------: |
| Men's basketball   |           12 |
| Women's basketball |           12 |
| Men's hockey       |           12 |
| Women's hockey     |           10 |
| Men's volleyball   |           10 |
| Women's volleyball |           10 |

Every mapping matched program, date, start time and both teams. Sixty destinations
returned HTTP 200. OUA rate-limited 69 automated destination reads with HTTP 459;
their exact links were published on the verified official schedules. Those limits
were not bypassed or recorded as successful page reads. Future schedule changes
still require routine reconciliation.

## Real email tests

| Recipient                | Test route                                                              | Result                                          |
| ------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------- |
| `tbonemabee@hotmail.com` | Live activity outbox → beta worker → Resend → existing delivery webhook | Delivered; one attempt; retry claimed zero jobs |
| `tm21lu@brocku.ca`       | Direct Resend transactional test from the verified Brock domain         | Delivered                                       |

The Brock address has no existing app account, so its test verifies provider
delivery rather than account-bound digest eligibility. No account was created for
that address. Neither recipient's preferences were changed. The worker test targeted
one job rather than manually draining unrelated queued messages.

## Verification

| Check                          | Result                                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Local database                 | 1,376 assertions in 37 files passed; no error-level function lint findings                                                                    |
| Domain                         | 62 tests passed; 95.48% line coverage                                                                                                         |
| Import, email and helper tests | 131 passed                                                                                                                                    |
| Local HTTP integration         | Auth, API guards, shared selections, conflict, idempotency, messages, preferences and protected deletion passed                               |
| Updated January browser suite  | 24 cases passed across Chromium, Firefox and WebKit                                                                                           |
| Hosted manager flows           | Real sign-in, Budget and complete Select saves, shared ownership, duplicate rejection, revision conflicts, member privacy and messages passed |
| Hosted interface               | Desktop Select and mobile Budget had no runtime errors or overflow; both Axe scans found zero violations                                      |
| Builds                         | Web, Android and iOS exports passed; browser/server environment boundary passed                                                               |
| Repository                     | Formatting, lint, types, SQL syntax, cleanup graph and Git whitespace checks passed                                                           |
| Dependency audit               | Previously 3 critical, 18 high, 32 moderate and 9 low; now **zero vulnerabilities**                                                           |

Dependency remediation includes patched transitive packages, Expo SDK 57 patch
updates, compatible peers and pnpm 10.34.10. A small retained query-string export
patch preserves Expo Router namespace imports. Browser and native checks were rerun
after that correction. Node is pinned to version 24. No advisory was ignored or dismissed.

The reviewed lockfile SHA-256 is
`2a6ec728e465e3a316c6e81283c53767a347f0f68f8b62769ba6a1264fe39561`.
The earlier [dependency review](evidence/january/dependency-review.json) is historical
baseline evidence, not the current upgraded dependency graph.

Hosted captures: [Select desktop](evidence/january/hosted-select-desktop.png) and
[Budget mobile](evidence/january/hosted-budget-mobile.png). Fixture tests and disposable
hosted accounts remain distinct from actual client acceptance.

## Remaining work

| Item                             | What remains and why                                                                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client and owner acceptance      | Review the design with client accounts and complete an owner/admin MFA walkthrough; hosted automation exercised disposable manager accounts                     |
| Physical devices                 | Check touch, keyboard, zoom and Safari on actual devices; browser engines and mobile exports do not establish device acceptance                                 |
| One source projection            | Ava Cruikshank's supplied projection has zero games and zero points; her weekly forecast remains unavailable and is not replaced with an invented captain value |
| OUA destination availability     | Recheck 69 provider-limited pages through ordinary browsing or an approved OUA API once the rate limit clears; no missing URL mapping remains                   |
| Cleanup schedule activation      | Your PR must put the workflow on the default branch, and GitHub Actions must be allowed to create PRs; it never auto-merges or approves them                    |
| Production and field performance | Your PR/merge and final promotion remain outstanding by instruction; measure real LCP, INP and CLS after representative traffic exists                          |

## Client-facing remaining timeline

Allow **2–3 working days for client/owner review and physical-device acceptance**, plus **half to one working day for production
release after your PR is merged**. Monitor the release for another 24–48 hours.
This excludes new revisions and client response delays. The revised official competitions start January 8, 2027 and finish February 20, 2027. The original 40–50 working-day estimate is a
historical baseline, not the remaining development estimate.
