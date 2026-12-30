# Brock Fantasy design refresh

The December 2026 checklist review identified hierarchy, consistency and accessibility work across the web app
The refresh keeps the Brock identity, existing gameplay, calendar rules, permissions and developer credit

## Changes

- Shared spacing, control sizes, surface radii and semantic status colours
- Separate application shell, presentation primitives, accessible tabs and data tables
- Consistent local SVG icons on web with labelled native navigation
- Readable notification counts in both themes and live markers tied to matchup status
- Compact league, player and operations summaries without universal card shadows
- Readable week selection with previous/next controls and safe empty-calendar handling
- Longer roster guidance behind a keyboard-operable disclosure, with dates and budgets kept visible
- Roster actions in a reserved row outside scrolling content, with native inline actions
- Semantic January leaderboards and labelled, keyboard-scrollable comparison tables
- Admin supporting statistics restored from existing reviewed snapshot inputs
- Explicit heading levels, current-page navigation and linked tab panels
- Focused authentication forms and simpler policy documents generated from the existing sources
- Existing reduced-motion, recovery, confirmation and idempotency behaviour retained

## Interfaces and compatibility

- No database migrations, RPC changes, scoring changes or dependency additions
- `ActionButton` supports compact and default sizes and explicit accessible labels
- `Card` supports panel and flat surfaces
- `AdminTable` remains a compatible alias of the shared data table
- Admin ranking tables opt into supporting statistics without changing participant rankings
- The separate association checkout is unchanged

## Verification

- `pnpm build:ui-fixture` creates a local export with explicit synthetic public configuration
- `pnpm test:ui` runs eight maintained synthetic suites covering authentication, public navigation, availability, gameplay, January competitions, drafting, scoring and administration
- The consolidated suite replaces the obsolete duplicate harness that required private roster CSVs
- `node scripts/test-policy-pages-browser.mjs --app-only` checks all app policy pages in both themes at 320px and 1440px
- Varsity dashboard checks include 320, 390, 640, 768, 1024 and 1440px widths
- The 640px case covers reflow equivalent to a 1280px viewport at 200 percent zoom
- Browser fixtures verify presentation and request contracts without signing into or modifying a hosted backend
- Typechecking, lint, formatting, domain/import tests, native exports, policy reproducibility, environment separation and the existing bundle limits remain required
- Before screenshots are retained locally under `test-results/design-refresh/before`
- Reviewed after screenshots are retained locally under `test-results/design-refresh/after`

## Local result — December 29, 2026

- Web fixture export, typechecking, lint, formatting, dependency cleanup and environment separation passed
- All 65 domain tests and 134 supporting tests passed
- All eight synthetic UI suites passed, including 14 admin theme/viewport cases
- All 56 app policy layouts passed with no browser errors or accessibility violations
- January mobile smoke checks passed in Firefox and WebKit at 390px in light mode
- Android and iOS exports passed
- Web JavaScript transfer is 679 KiB gzip across 53 chunks, within the existing limits
- [Review the local screenshot gallery](../test-results/design-refresh/index.html)

## Follow-up result — December 30, 2026

- Final review found that two missing period IDs could compare equal and incorrectly enable roster editing
- Roster editing now requires both a selected week and the next editable week
- An empty calendar displays a reload action, while an unavailable selected week can recover to the current calendar
- Both recovery states hide roster editing and save actions, retaining unsaved-change confirmation when changing weeks
- The empty-calendar regression failed against the previous export before the fix and passed after rebuilding
- All eight January Chromium theme/viewport cases passed, including recovery checks in both themes at 390px
- January mobile checks passed in Firefox and WebKit at 390px in light mode, with no recorded browser errors or accessibility violations in the successful runs
- An initial WebKit run recorded a navigation fetch error; a fresh standalone run passed without changing error handling or assertions
- Typechecking, lint, formatting, environment separation, bundle limits and Android/iOS exports passed again
- Web JavaScript transfer remains 679 KiB gzip across 53 chunks
- The earlier eight-suite UI, domain and policy results above were retained; only the affected January browser suite was rerun for this follow-up
- The local screenshot gallery includes the empty-calendar and missing-week recovery states

## Annotated screen revisions — December 30, 2026

- Removed the scoring-week tagline, shared-competition tagline and detailed week mapping from both January entry cards
- Kept the competition dates, roster descriptions and registration deadline
- Removed dashboard league totals; the crossed-out introductory sentence was already absent from the refreshed dashboard
- Separated notification preferences and filters with explicit spacing and consistent wrapping control padding
- Notification filters expose their pressed state on web and keep a stable border width when selected
- Replaced inline chat Report and Mute actions with a message menu beside each incoming message timestamp
- Web menus support keyboard navigation, Escape, focus return and outside-click dismissal, with a native modal equivalent
- Balanced composer padding and a single initial text line keep the placeholder and entered text vertically aligned
- Scoped moderation refreshes to their original conversation so a late response cannot replace a newly selected conversation
- All eight Chromium theme/viewport cases passed with the expanded chat and notification checks, plus light-mode 390px checks in Firefox and WebKit
- Coverage includes initial menu placement, keyboard navigation, dismissal, focus return, reporting, muting, message submission and all notification filters
- All 30 automated accessibility scans across the ten browser cases passed with no recorded browser errors
- Typechecking, lint, formatting, environment separation and Android/iOS exports passed
- Web JavaScript transfer is 680 KiB gzip across 53 chunks, within the existing limits
- [Review the annotated screen revisions](../test-results/design-refresh/revisions.html)

Screenshot galleries are local review artifacts and are not included in Git
