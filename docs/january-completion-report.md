# January update completion and release report

Reviewed December 20, 2026, Toronto time · Branch: `beta`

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

| Item                             | What remains and why                                                                                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client and owner acceptance      | Review the design with client accounts and complete an owner/admin MFA walkthrough; hosted automation exercised disposable manager accounts                             |
| Physical devices                 | Check touch, keyboard, zoom and Safari on actual devices; browser engines and mobile exports do not establish device acceptance                                         |
| One source projection            | Ava Cruikshank's supplied projection has zero games and zero points; her weekly forecast remains unavailable and is not replaced with an invented captain value         |
| OUA destination availability     | Recheck 69 provider-limited pages through ordinary browsing or an approved OUA API once the rate limit clears; no missing URL mapping remains                           |
| Historical browser fixtures      | `test:varsity:browser` still targets replaced Overview and transaction controls; its remaining unique assertions need porting and it is not certified for this redesign |
| Cleanup schedule activation      | Your PR must put the workflow on the default branch, and GitHub Actions must be allowed to create PRs; it never auto-merges or approves them                            |
| Production and field performance | Your PR/merge and final promotion remain outstanding by instruction; measure real LCP, INP and CLS after representative traffic exists                                  |

## Client-facing remaining timeline

Allow **2–3 working days for client/owner review, physical-device acceptance and
historical fixture maintenance**, plus **half to one working day for production
release after your PR is merged**. Monitor the release for another 24–48 hours.
This excludes new revisions and client response delays. Budget starts January 3,
2027; Select starts January 17, 2027. The original 40–50 working-day estimate is a
historical baseline, not the remaining development estimate.
