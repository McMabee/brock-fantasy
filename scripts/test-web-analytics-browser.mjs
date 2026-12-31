import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import handler from '../api/index.js';

const origin = 'https://beta.brockfantasy.ca';
const root = path.resolve('apps/client/dist/client');
const scriptResponse = await fetch(origin + '/_vercel/insights/script.js');
assert.equal(scriptResponse.status, 200);
const analyticsScript = await scriptResponse.text();
// - Exercise the real SDK against synthetic pages and intercept every analytics intake request
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://local');
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    const mime = {
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.png': 'image/png',
      '.woff2': 'font/woff2',
      '.ttf': 'font/ttf',
      '.html': 'text/html',
    }[path.extname(file)];
    if (file.startsWith(root + path.sep) && mime) {
      response.setHeader('content-type', mime);
      response.end(await readFile(file));
    } else await handler(request, response);
  } catch {
    response.writeHead(500).end('Fixture unavailable');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const local = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const context = await browser.newContext({
  userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version()} Safari/537.36`,
});
// - Simulate a visitor only inside the fully intercepted fixture because Vercel excludes automated browsers
await context.addInitScript(() =>
  Object.defineProperty(navigator, 'webdriver', { get: () => false }),
);
const views = [];
const unexpected = [];
const errors = [];
await context.route('**/*', async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin !== origin) {
    unexpected.push(url.origin);
    return route.abort();
  }
  if (url.pathname === '/_vercel/insights/script.js')
    return route.fulfill({ contentType: 'text/javascript', body: analyticsScript });
  if (url.pathname.startsWith('/_vercel/insights/')) {
    if (url.pathname.endsWith('/view')) views.push(request.postDataJSON());
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  }
  if (url.pathname === '/api/auth/session')
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ user: null }) });
  if (url.pathname.startsWith('/api/') && url.pathname !== '/api/auth/entry') {
    unexpected.push(url.pathname);
    return route.fulfill({ status: 403, contentType: 'application/json', body: '{}' });
  }
  const response = await fetch(local + url.pathname + url.search, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
  const headers = Object.fromEntries(response.headers);
  delete headers['content-encoding'];
  delete headers['content-length'];
  return route.fulfill({
    status: response.status,
    headers,
    body: Buffer.from(await response.arrayBuffer()),
  });
});
try {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin + '/auth?token=fixture-secret&next=/league/private-id');
  await expect.poll(() => views.length).toBe(1);
  assert.equal(views[0].o, origin + '/auth');
  const authCookies = (await context.cookies()).map((cookie) => cookie.name);
  assert.ok(authCookies.every((name) => ['bf_csrf'].includes(name)));
  await page.goto(origin + '/cookies?token=fixture-secret#fixture-private');
  await page.getByText('Cookie-free traffic statistics', { exact: true }).waitFor();
  await expect.poll(() => views.length).toBe(2);
  assert.equal(views[1].o, origin + '/cookies');
  const necessary = page.getByRole('button', { name: 'Necessary only', exact: true });
  if (await necessary.count()) await necessary.first().click();
  await page.locator('a[href="/privacy"]').first().click();
  await expect(page).toHaveURL(origin + '/privacy');
  await expect.poll(() => views.length).toBe(3);
  assert.equal(views[2].o, origin + '/privacy');
  await page.goBack();
  await expect.poll(() => views.length).toBe(4);
  assert.equal(views[3].o, origin + '/cookies');
  await page.goto(origin + '/policies/privacy-notice.html?token=fixture-secret');
  await expect.poll(() => views.length).toBe(5);
  assert.equal(views[4].o, origin + '/policies/privacy-notice.html');
  assert.doesNotMatch(JSON.stringify(views), /fixture-secret|fixture-private|private-id/u);
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  assert.ok(
    (await context.cookies()).every((cookie) => ['bf_csrf', 'bf_consent'].includes(cookie.name)),
  );
  assert.equal(await page.locator('script[src="/_vercel/insights/script.js"]').count(), 1);
  await mkdir('test-results/analytics', { recursive: true });
  await writeFile(
    'test-results/analytics/browser.json',
    JSON.stringify({ views, errors, unexpected, analyticsCookies: false }, null, 2) + '\n',
  );
  console.log(
    'Analytics browser checks passed: standalone Auth, React pages, SPA navigation/back, policy pages, redaction, single views and no analytics cookies',
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
