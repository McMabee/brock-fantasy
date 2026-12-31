/* global document, window */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// - Exercise exported public routes without hosted accounts, private CSVs or email sends
process.env.EXPO_PUBLIC_APP_ENV = 'local';
delete process.env.VERCEL;
const { default: handler } = await import('../api/index.js');
const staticRoot = path.resolve('apps/client/dist/client');

const mime = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://local').pathname;
    const file = path.resolve(staticRoot, '.' + decodeURIComponent(pathname));
    const type = mime[path.extname(file)];
    if (file.startsWith(staticRoot + path.sep) && type) {
      const content = await readFile(file);
      response.writeHead(200, { 'content-type': type });
      response.end(content);
      return;
    }
    await handler(request, response);
  } catch {
    response.writeHead(500);
    response.end('Local verification failed');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
process.env.EXPO_PUBLIC_APP_ORIGIN = origin;
const output = 'test-results/launch';
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const results = [];
const errors = [];
try {
  for (const [width, theme] of [
    [390, 'dark'],
    [1440, 'light'],
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.addCookies([
      { name: 'bf_theme', value: theme, url: origin },
      { name: 'bf_consent', value: 'v1.preferences', url: origin },
    ]);
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${page.url()}: ${error.message}`));
    await page.goto(origin);
    const help = page.getByRole('button', { name: 'Help and support', exact: true });
    const helpOptions = page.getByRole('navigation', { name: 'Help and support options' });
    for (const viewportWidth of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width: viewportWidth, height: 900 });
      await help.click();
      await helpOptions.waitFor();
      await expect(help).toHaveAttribute('aria-expanded', 'true');
      assert.deepEqual(await helpOptions.getByRole('link').allTextContents(), [
        'Report a bug',
        'Leave a suggestion',
        'Rules / info',
      ]);
      const triggerBox = await help.boundingBox();
      const panelBox = await helpOptions.boundingBox();
      assert.equal(Math.round(triggerBox.width), 44);
      assert.equal(Math.round(triggerBox.height), 44);
      assert.ok(panelBox.x >= 16 && panelBox.x + panelBox.width <= viewportWidth - 15);
      assert.ok(panelBox.y >= 0 && panelBox.y + panelBox.height <= 900);
      for (const link of await helpOptions.getByRole('link').all()) {
        assert.ok((await link.boundingBox()).height >= 44);
      }
      const accessibility = await new AxeBuilder({ page })
        .include('[data-bf-help]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      assert.deepEqual(
        accessibility.violations,
        [],
        `Help menu accessibility at ${viewportWidth}px`,
      );
      await page.screenshot({
        path: `${output}/help-${theme}-${viewportWidth}.png`,
        animations: 'disabled',
      });
      await page.keyboard.press('Escape');
      assert.equal(await helpOptions.isVisible(), false);
      assert.equal(await help.evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press('Enter');
      await helpOptions.waitFor();
      await page.mouse.click(8, 300);
      assert.equal(await helpOptions.isVisible(), false);
    }
    await page.setViewportSize({ width, height: 900 });
    await help.click();
    await helpOptions.getByRole('link', { name: 'Leave a suggestion', exact: true }).click();
    await page.waitForURL('**/feedback?kind=suggestion');
    await page.getByRole('radio', { name: 'Suggestion', exact: true }).waitFor();
    await expect(page.getByRole('radio', { name: 'Suggestion', exact: true })).toBeChecked();
    await help.click();
    await helpOptions.getByRole('link', { name: 'Rules / info', exact: true }).click();
    await page.waitForURL('**/rules?section=overview');
    await page.getByRole('heading', { name: 'Your first season', exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole('tab', { name: 'Getting started', exact: true })
        .getAttribute('aria-selected'),
      'true',
    );
    await page.goto(origin);
    await page.getByRole('link', { name: 'Create an account', exact: true }).click();
    await page.waitForURL('**/auth?mode=sign-up');
    assert.equal(
      await page.locator('.auth-tabs [aria-current="page"]').innerText(),
      'Create an account',
    );
    assert.equal(await page.locator('form').getAttribute('action'), '/api/auth/sign-up');
    assert.equal(await page.getByLabel('Full name', { exact: true }).count(), 1);
    const varsity = page.getByRole('checkbox', {
      name: 'I am a Brock varsity athlete or coach',
      exact: true,
    });
    const programs = page.getByLabel('Your Brock varsity programs', { exact: true });
    await varsity.check();
    await expect(programs).toBeVisible();
    assert.equal(await page.locator('select[name="varsityRole"] option').count(), 4);
    await page.locator('select[name="varsityRole"]').selectOption('athlete');
    const volleyball = page.locator('input[name="varsityPrograms"][value="womens_volleyball"]');
    await volleyball.check();
    await expect(volleyball).toBeChecked();
    await varsity.uncheck();
    await expect(programs).toBeHidden();
    await expect(volleyball).not.toBeChecked();
    assert.ok(!/\bbeta\b/iu.test(await page.locator('body').innerText()));
    await page.screenshot({
      path: `${output}/signup-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    await page.getByRole('link', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/auth?mode=sign-in');
    assert.equal(await page.locator('.auth-tabs [aria-current="page"]').innerText(), 'Sign in');
    assert.equal(await page.locator('form').getAttribute('action'), '/api/auth/sign-in');
    assert.equal(await page.getByLabel('Full name', { exact: true }).count(), 0);
    await page.screenshot({
      path: `${output}/signin-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    await page.goto(origin + '/signup');
    assert.equal(
      await page.locator('.auth-tabs [aria-current="page"]').innerText(),
      'Create an account',
    );
    await help.click();
    await helpOptions.getByRole('link', { name: 'Report a bug', exact: true }).click();
    await page.waitForURL('**/feedback?kind=bug');
    await page.getByRole('heading', { name: 'Report a bug', exact: true }).waitFor();
    assert.equal(await page.locator('.feedback-form').getAttribute('method'), 'POST');
    for (const kind of ['Bug', 'Suggestion']) {
      if (kind === 'Suggestion') await page.goto(origin + '/feedback');
      assert.equal(await page.locator('.feedback-form').getAttribute('action'), '/api/contact');
      await page.getByRole('radio', { name: kind, exact: true }).check();
      await page.getByLabel('Title', { exact: false }).fill('Fixture feedback title');
      await page
        .getByLabel(kind === 'Bug' ? 'What went wrong?' : 'What would you like us to improve?', {
          exact: false,
        })
        .fill('Disposable browser verification, never sent to an email provider');
      await page.getByLabel('Your email', { exact: false }).fill('fixture@example.test');
      if (kind === 'Bug')
        await page
          .getByLabel('Steps to reproduce', { exact: false })
          .fill('Open the fixture and select a control');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      assert.equal(overflow, false);
      const accessibility = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      assert.deepEqual(accessibility.violations, [], `${kind} form accessibility at ${width}px`);
      await page
        .getByRole('heading', {
          name: kind === 'Bug' ? 'Report a bug' : 'Leave a suggestion',
          exact: true,
        })
        .scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${output}/${kind.toLowerCase()}-${width}.png`,
        fullPage: true,
        animations: 'disabled',
      });
      let captured = false;
      await page.route('**/api/contact', async (route) => {
        assert.equal(route.request().method(), 'POST');
        const payload = JSON.parse(route.request().postData());
        assert.equal(payload.kind, kind.toLowerCase());
        assert.equal(payload.title, 'Fixture feedback title');
        assert.equal(payload.replyEmail, 'fixture@example.test');
        assert.ok(payload.message.includes('Disposable browser verification'));
        assert.match(payload.requestId, /^[0-9a-f-]{36}$/u);
        captured = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ requestId: payload.requestId, status: 'accepted' }),
        });
      });
      await page.getByRole('button', { name: `Send ${kind.toLowerCase()}`, exact: true }).click();
      await page.getByRole('heading', { name: 'Request accepted', exact: true }).waitFor();
      assert.equal(captured, true);
      await page.unroute('**/api/contact');
    }
    results.push({
      width,
      theme,
      authModesSelected: true,
      signupAlias: true,
      bugAndSuggestionPostsCaptured: true,
      feedbackAccessibilityViolations: 0,
      realEmailsSent: false,
      helpMenuNavigationAndDismissal: true,
      helpMenuWidths: [320, 390, 768, 1440],
    });
    await context.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    `${output}/results.json`,
    JSON.stringify({ results, browserErrors: errors }, null, 2),
  );
  console.log(JSON.stringify({ results, browserErrors: errors }));
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
