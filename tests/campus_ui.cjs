const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const pw = require('playwright');
const { person, mail } = require('../backend/tests/integration');

test('Campus admin management and auth flow across mobile, tablet, and desktop', async (t) => {
  process.env.VITE_API_URL = '/api';
  process.env.VITE_TURNSTILE_SITE_KEY = '';

  const vite = await import(
    require('node:url').pathToFileURL(
      require.resolve('vite', { paths: [path.resolve('frontend')] }),
    ).href
  );

  const dist = path.resolve('frontend/node_modules/.ui-build-campus-check');
  await vite.build({ root: 'frontend', build: { outDir: dist }, logLevel: 'error' });

  const express = require('../backend/node_modules/express');
  const app = express();
  app.use((req, res, next) =>
    req.url.startsWith('/api/') ? require('../backend/server')(req, res) : next(),
  );
  app.use(express.static(dist));
  app.use((req, res) => res.sendFile('index.html', { root: dist }));

  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());

  const admin = await person({ role: 'admin', profile: { firstName: 'Campus', lastName: 'Admin' } });
  const browser = await pw.chromium.launch();
  t.after(() => browser.close());

  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(10000);
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(u.hostname) ? route.continue() : route.abort();
  });

  const base = `http://127.0.0.1:${server.address().port}`;

  // 1. Seed admin session and verify /admin Campus Management UI
  await page.goto(base);
  await page.evaluate((token) => localStorage.setItem('swish_token', token), admin.token);
  await page.goto(`${base}/admin`);
  await page.locator('#campus-management-heading').waitFor();

  // Check mobile (390px), tablet (768px), and desktop (1440px) horizontal overflow
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(80);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `Admin overflow ${overflow} at ${width}px`);
  }

  // Update approved domains via keyboard/form (removing 'example.com' triggers confirmation)
  await page.locator('#campus-domains-input').fill('campus.edu');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Save Approved Domains' }).click();
  await page.getByText('Approved domains updated (campus.edu).').waitFor();

  // Generate recipient-bound invite code for teammate
  await page.locator('#invite-recipient-email').fill('teammate@othercollege.edu');
  await page.locator('#invite-note').fill('Teammate demo');
  await page.getByRole('button', { name: 'Generate Invitation' }).click();
  await page.locator('.campus-secret-box code').waitFor();
  const inviteCode = (await page.locator('.campus-secret-box code').textContent()).trim();
  assert.ok(inviteCode.length >= 4);

  // Verify code is masked in the list
  const listText = await page.locator('.campus-invites-list').textContent();
  assert.ok(!listText.includes(inviteCode), 'Raw invite code should not appear in list');
  assert.ok(listText.includes('teammate@othercollege.edu'));

  // 2. Log out and test /register with invite -> /verify-email -> /dashboard
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${base}/register`);
  await page.locator('#firstName').fill('Teammate');
  await page.locator('#lastName').fill('Demo');
  await page.locator('#email').fill('teammate@othercollege.edu');
  await page.locator('#password').fill('CampusPass1!');
  await page.locator('#confirmPassword').fill('CampusPass1!');
  await page.locator('#inviteCode').fill(inviteCode);
  await page.getByRole('button', { name: 'Create Account' }).click();

  await page.waitForURL('**/verify-email');
  assert.ok(mail.code && /^\d{6}$/.test(mail.code));
  await page.locator('#code').fill(mail.code);
  await page.getByRole('button', { name: 'Verify Email' }).click();

  await page.waitForURL('**/dashboard');
  await page.locator('main').waitFor();

  assert.deepEqual(pageErrors, []);
});
