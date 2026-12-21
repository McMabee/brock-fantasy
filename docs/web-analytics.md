# Vercel Web Analytics

The fantasy web app uses `@vercel/analytics` with the React adapter because it runs
on Expo Router. Web Analytics is already enabled for the existing Brock Fantasy
Vercel project. No analytics credentials or database migration are required.

## Collection

- The shared web layout mounts Analytics once and uses Expo Router navigation state
- League tabs are separate screen paths, such as `/league/[id]/standings`
- Record IDs, query strings and fragments are removed before collection
- Known page routes are counted; unknown routes, API callbacks and custom events are dropped
- Standalone sign-in, recovery and policy documents load the same URL filter before the analytics script
- Collection runs on `beta.brockfantasy.ca` and `play.brockfantasy.ca`, with no local-development or native-app tracker
- Appearance cookie choices remain separate from cookie-free traffic counts

Vercel processes request metadata for aggregate visitor, referrer, coarse geography,
browser and device reports. See [Vercel's privacy documentation](https://vercel.com/docs/analytics/privacy-policy)
and the updated public privacy and cookie notices. This integration does not add
user-identification or custom business events.

The separate association deployment is not instrumented by this change. App policy
commands now operate on this checkout by default; the shared policy exporter still
supports both checkouts when called without `--app-only`.

## Verification

```powershell
pnpm test:import
pnpm policies:check
pnpm build:ui-fixture
pnpm test:analytics:browser
pnpm test:auth-layout:browser
pnpm test:policies:browser
pnpm build:web
pnpm verify:bundle
pnpm verify:web-env-boundary
pnpm smoke:mobile
```

The analytics browser check uses Vercel's real script, synthetic pages and an
intercepted collector. Vercel excludes automated browsers, so only that isolated
fixture simulates a visitor. Its counts establish serialization, redaction and
single page views across React navigation, browser Back and standalone documents;
they are not live dashboard counts. No fixture analytics requests reach Vercel.

After deployment, visit the beta in a normal browser and open the
[project Analytics dashboard](https://vercel.com/ty-mabees-projects/brock-fantasy/analytics).
Select the Preview environment when reviewing beta traffic. Production traffic uses
the production application deployment after the user's normal merge and release.
