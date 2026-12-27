const test = require('node:test');
const { person, post, call, mail } = require('../backend/tests/integration');
const pw = require('playwright');
const assert = require('node:assert/strict');
const [slice = 'all', engine = 'chromium'] = process.argv.slice(2);
assert.ok(['chromium', 'webkit', 'firefox'].includes(engine));
assert.ok(['all', 'A', 'B', 'C', 'D'].includes(slice));
test('Newsprint ' + slice + ' ' + engine, async (t) => {
  const violations = [];
  process.env.VITE_API_URL = '/api';
  const vite = await import(
    require('node:url').pathToFileURL(
      require.resolve('vite', { paths: [require('node:path').resolve('frontend')] }),
    ).href
  );
  process.env.VITE_TURNSTILE_SITE_KEY = '';
  const dist = require('path').resolve('frontend/node_modules/.ui-build-' + engine);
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
  const admin = await person({ role: 'admin', profile: { firstName: 'Priya', lastName: 'Roy' } }),
    author = await person();
  const item = await post(author);
  item.caption = 'Library roof at golden hour.';
  await item.save();
  await call(author, 'users/' + admin.id + '/follow', 'post');
  const browser = await pw[engine].launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ reducedMotion: 'reduce' });
  p.setDefaultTimeout(8000);
  const loc = (s) => p.locator(s).first(),
    click = (s) => loc(s).click();
  const base = 'http://127.0.0.1:' + server.address().port;
  let requests = 0;
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/')) requests++;
    if (u.hostname === 'example.com')
      return r.fulfill({ path: 'frontend/public/sunset.svg', contentType: 'image/svg+xml' });
    return ['localhost', '127.0.0.1'].includes(u.hostname) ? r.continue() : r.abort();
  });
  p.on('pageerror', (e) => violations.push(e.message));
  p.on('response', (r) => {
    if (r.status() >= 400) console.log(engine, r.url(), r.status());
  });
  const go = async (path) => {
    await p.goto(base + path);
    await loc('main').waitFor();
    await p.waitForTimeout(220);
  };
  const scan = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    await p.setViewportSize({ width: 1280, height: 900 });
    for (const width of [320, 390, 640, 768, 1024, 1440]) {
      await p.setViewportSize({ width, height: width === 768 ? 1024 : 900 });
      await p.waitForTimeout(70);
      const extra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(extra <= 1, name + ' overflow ' + extra + ' at ' + width);
      if (
        engine === 'chromium' &&
        ['home', 'dashboard', 'login', 'explore', 'admin'].includes(name) &&
        [390, 768, 1440].includes(width)
      )
        await p.screenshot({
          path: 'frontend/node_modules/.ui-screens/' + name + width + '.png',
          fullPage: name === 'home',
        });
    }
    if (engine === 'chromium') {
      if (!(await p.evaluate(() => !!window.axe)))
        await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
      const issues = await p.evaluate(async () =>
        (await axe.run()).violations.map((v) => [
          v.id,
          v.nodes.map((n) => n.target),
          v.nodes[0].failureSummary.slice(-125),
        ]),
      );
      if (issues.length) violations.push({ name, issues });
    }
    console.log(engine, name, 'checked');
  };
  await go('/');
  if (slice === 'A' || slice === 'all') {
    await scan('home');
    assert.equal(await loc('.curtain').isVisible(), false);
    assert.equal(await loc('#how.pinned').count(), 0);
    if (engine === 'chromium') {
      await p.emulateMedia({ reducedMotion: 'no-preference' });
      await p.setViewportSize({ width: 1280, height: 720 });
      await p.reload();
      await loc('.curtain').waitFor();
      await p.waitForFunction(
        () =>
          parseInt(
            getComputedStyle(document.querySelector('.curtain b')).getPropertyValue('--count'),
          ) > 0,
      );
      await loc('.curtain').waitFor({ state: 'hidden' });
      await loc('#how.pinned').waitFor();
      await p.evaluate(() => scrollTo(0, 200));
      await p.waitForFunction(() =>
        document.querySelector('h1 span').style.transform.includes('translate3d(-'),
      );
      await click('header a[href="#how"]');
      await p.evaluate(() => scrollBy(0, 400));
      await p.waitForTimeout(100);
      const translation = await loc('.story').evaluate(
        (el) => new DOMMatrix(getComputedStyle(el).transform).m41,
      );
      assert.ok(translation < -270, 'walkthrough must move horizontally');
      await loc('.story article:nth-child(5) button').focus();
      await p.waitForFunction(() => {
        const rect = document.activeElement.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth;
      });
      await click('header a[href="#safe"]');
      await loc('.safety-card').focus();
      await p.keyboard.press('Enter');
      await loc('.safety-card[aria-expanded=true] .back').waitFor();
      await p.keyboard.press('Escape');
      assert.equal(await loc('.safety-card').getAttribute('aria-expanded'), 'false');
      await click('.ticker button');
      assert.equal(
        await loc('.ticker-strip').evaluate((el) => getComputedStyle(el).animationPlayState),
        'paused',
      );
      await p.setViewportSize({ width: 390, height: 844 });
      await loc('#how.pinned').waitFor({ state: 'detached' });
      await p.emulateMedia({ reducedMotion: 'reduce' });
      await p.setViewportSize({ width: 1440, height: 900 });
      await go('/');
    }
    if (engine === 'webkit') await loc('.skip-link').focus();
    else await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement.className), 'skip-link');
    await click('.intro .btn-primary');
    await loc('#email').waitFor();
    await scan('register');
    const email = 'campus@example.com',
      password = 'ExampleTest42!';
    for (const [id, value] of Object.entries({
      firstName: 'Asha',
      lastName: 'Rao',
      email,
      password,
      confirmPassword: password,
    }))
      await p.fill('#' + id, value);
    await click('form button[type=submit]');
    await loc('#code').waitFor();
    await p.fill('#code', String(mail.code));
    await click('form button[type=submit]');
    await loc('.post-card').waitFor();
    await click('.nav-desktop-logout');
    await go('/');
    await click('header a[href="/login"]');
    await loc('#email').waitFor();
    await scan('login');
    await p.fill('#email', email);
    await p.fill('#password', 'IncorrectPassword1');
    await click('form button[type=submit]');
    await loc('#form-error').waitFor();
    assert.equal(await loc('#email').inputValue(), email);
    await p.fill('#password', password);
    await click('form button[type=submit]');
    await loc('.post-card').waitFor();
    await p.reload();
    await loc('.post-card').waitFor();
    await click('.nav-desktop-logout');
    await loc('#email').waitFor();
    console.log('verified signup and real login recovery');
    for (const route of [
      'verify-email',
      'approve-login?token=test&action=approve',
      'forgot-password',
      'reset-password/sample',
      'unknown',
    ]) {
      await go('/' + route);
      await p.reload();
      await loc('main').waitFor();
      await scan(route);
    }
    await go('/dashboard');
    await loc('#email').waitFor();
  }
  await p.evaluate((token) => localStorage.setItem('swish_token', token), admin.token);
  await go('/');
  await p.waitForURL('**/dashboard');
  if (slice === 'A') return assert.deepEqual(violations, []);
  await click('.brand-logo-text');
  await loc('.post-card').waitFor();
  await p.setViewportSize({ width: 320, height: 700 });
  await loc('.nav-mobile-toggle').focus();
  await p.keyboard.press('Enter');
  await p.keyboard.press('Tab');
  await p.keyboard.press('Escape');
  assert.ok(await p.evaluate(() => document.activeElement.matches('.nav-mobile-toggle')));
  await p.setViewportSize({ width: 1440, height: 900 });
  if (['B', 'all'].includes(slice)) {
    await scan('dashboard');
    await click('.btn-like');
    await loc('.btn-like[aria-pressed=true]:enabled').waitFor();
    await click('.btn-comment-toggle');
    await p.fill('.comment-textarea', 'Love this light!');
    await click('.btn-submit-comment');
    await loc('.comment-item').waitFor();
    await click('.report button');
    await click('.report input');
    await scan('discussion');
    await click('.report button[type=submit]');
    await loc('.report [role=status]').waitFor();
    await go('/dashboard');
    await click('.report button');
    await click('.report button[type=submit]');
    await loc('.report [role=alert]').waitFor();
    await go('/create');
    await scan('create');
    const uploader = require('../backend/config/cloudinary').uploader;
    let fail = true;
    uploader.upload_stream = (_, cb) =>
      new (require('stream').Writable)({
        write(c, e, done) {
          done();
        },
        final(done) {
          if (fail) cb(Error('Offline fixture'));
          else cb(null, { secure_url: 'https://example.com/p', public_id: 'sample', bytes: 500 });
          done();
        },
      });
    await p.setInputFiles('#post-image-input', 'frontend/src/assets/hero.png');
    await p.fill('#post-caption', 'New post');
    await click('form button[type=submit]');
    await loc('.notif-error').waitFor();
    assert.equal(await loc('#post-caption').inputValue(), 'New post');
    fail = false;
    await click('form button[type=submit]');
    await loc('.post-card').waitFor();
    await loc('.post-caption').filter({ hasText: 'New post' }).waitFor();
    console.log('engagement, duplicate report, failed upload and retry passed');
  }
  if (['C', 'all'].includes(slice)) {
    await go('/profile');
    await scan('profile');
    await p.fill('#profile-5', 'Campus photographer');
    await click('form button[type=submit]');
    await loc('.notif-success').waitFor();
    await loc('.meta-tag-clickable').focus();
    await p.keyboard.press('Enter');
    await loc('dialog').waitFor();
    await scan('followers');
    await p.keyboard.press('Escape');
    await loc('dialog').waitFor({ state: 'hidden' });
    assert.ok(await p.evaluate(() => document.activeElement.matches('.meta-tag-clickable')));
    for (let i = 1; i < 4; i++) {
      await p.locator('.tab-btn').nth(i).click();
      await scan('tab' + i);
    }
    await click('.danger-zone-card button');
    await p.keyboard.press('Escape');
    await go('/profile/' + author.id);
    await loc('.btn-follow').waitFor();
    await scan('other');
    await click('.btn-follow');
    await loc('.btn-follow[aria-pressed=true]:enabled').waitFor();
    await go('/explore');
    await loc('.explore-follow-btn').waitFor();
    await p.fill('.explore-search-input', 'Alice');
    await p.waitForTimeout(600);
    await scan('explore');
    await click('.explore-follow-btn');
    await loc('.explore-follow-btn[aria-pressed=false]:enabled').waitFor();
  }
  if (['D', 'all'].includes(slice)) {
    if (slice === 'D')
      await call(admin, 'reports', 'post').send({ postId: item.id, reason: 'spam' }).expect(201);
    await click('.notif-bell-btn');
    await loc('.notif-read-btn').waitFor();
    await scan('notifications');
    await click('.notif-read-btn');
    await loc('.notif-item:not(.notif-item-unread)').waitFor();
    await p.keyboard.press('Escape');
    assert.ok(await p.evaluate(() => document.activeElement.matches('.notif-bell-btn')));
    await go('/admin');
    await loc('.report-card').waitFor();
    await scan('admin');
    await loc('.admin select').selectOption('spam');
    await loc('.report-card').waitFor();
    p.on('dialog', (d) => d.accept());
    const press = (name) => p.getByRole('button', { name, exact: true }).first().click();
    await press('Remove Post');
    await p.getByText('Post removed successfully.').waitFor();
    await press('Removed posts');
    await loc('.moderation article').waitFor();
    await scan('removed');
    await press('Restore');
    await p.getByText('Post restored.').waitFor();
    assert.ok((await call(admin, 'posts')).body.posts.some((x) => x._id === item.id));
    console.log('read, remove and restore passed');
  }
  assert.deepEqual(violations, []);
});
