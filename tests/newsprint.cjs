const test = require('node:test');
const { person, post, call, mail } = require('../backend/tests/integration');
const pw = require('playwright');
const assert = require('node:assert/strict');
const [slice = 'all', engine = 'chromium'] = process.argv.slice(2);
assert.ok(['chromium', 'webkit', 'firefox'].includes(engine));
assert.ok(['all', 'A', 'B', 'C', 'D', 'final', 'safety'].includes(slice));
test('Newsprint ' + slice + ' ' + engine, async (t) => {
  const violations = [];
  process.env.VITE_API_URL = '/api';
  const vite = await import(
    require('node:url').pathToFileURL(
      require.resolve('vite', { paths: [require('node:path').resolve('frontend')] }),
    ).href
  );
  process.env.VITE_TURNSTILE_SITE_KEY = '';
  const dist = require('path').resolve('frontend/node_modules/.ui-build-' + engine + '-' + slice);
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
  await call(author, 'users/' + admin.id + '/follow', 'post').expect(404);
  await require('../backend/models/Notification').create({ recipient: admin.id, sender: author.id, type: 'follow' });
  const browser = await pw[engine].launch(process.env.SWISH_CHANNEL ? { channel: process.env.SWISH_CHANNEL } : {});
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
    for (const width of [320, 375, 390, 430, 640, 768, 1024, 1280, 1920, 1440]) {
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
    if (slice === 'final' && engine === 'chromium' && !process.env.SWISH_CHANNEL) {
      await p.screenshot({ path: 'docs/final/screenshots/'+name+'.png' });
    }
    console.log(engine, name, 'checked');
  };
  if (slice === 'final') {
    const member = await person({profile:{firstName:'June', lastName:'Park'}});
    const signIn = async user => {
      // Use a same-origin static document so no in-flight session refresh can
      // overwrite the synthetic identity during account switching.
      await p.goto(base + '/sunset.svg');
      await p.evaluate(token => {
        localStorage.clear();
        localStorage.setItem('swish_token', token);
      },user.token);
      await go('/dashboard');
      await loc('.post-card').waitFor();
    };
    const button = name => p.getByRole('button',{name,exact:true}).first();
    await signIn(author);
    await button('Edit post').click();
    await p.fill('.paper-edit textarea','Library roof at golden hour. #CampusLife');
    await button('Save changes').click();
    await p.getByText('Caption updated.').waitFor();
    await signIn(member);
    await button('Save').click();
    await p.getByText('Saved to your profile.').waitFor();
    await button('Copy link').click();
    await p.getByText(/Link copied|Copy the selected/).waitFor();
    await go('/profile');
    await click('.tab-btn:last-child');
    await loc('.post-card').waitFor();
    await scan('saved');
    await click('.post-tools a');
    await p.waitForURL('**/posts/'+item.id);
    await p.reload();
    await loc('.post-caption a').waitFor();
    await scan('post');
    await click('.post-caption a');
    await p.waitForURL('**/hashtags/campuslife');
    await loc('.post-card').waitFor();
    await scan('hashtag');
    await go('/search');
    await p.fill('#campus-search','library');
    await loc('.post-card').waitFor();
    await scan('search');
    await loc('.post-tools a').focus();
    await p.keyboard.press('Enter');
    await p.waitForURL('**/posts/'+item.id);
    await click('.btn-comment-toggle');
    await p.fill('.comment-textarea','Meet at the library');
    await p.reload();
    await p.route('**/api/posts/*/comments*', route => route.abort(), {times:1});
    await click('.btn-comment-toggle');
    await loc('.comments-error').waitFor();
    assert.equal(await loc('.comment-textarea').inputValue(),'Meet at the library');
    await p.context().setOffline(true);
    await click('.btn-submit-comment');
    await loc('.comment-feedback-banner[role=alert]').waitFor();
    await p.context().setOffline(false);
    const lost = p.waitForEvent('requestfailed', req =>
      req.method() === 'POST' && req.url().endsWith('/comments'));
    await p.route('**/api/posts/*/comments',async route => {
      const response = await route.fetch();
      assert.equal(response.status(),201);
      await route.abort();
    }, {times:1});
    await click('.btn-submit-comment');
    await lost;
    await loc('.comment-feedback-banner[role=alert]').waitFor();
    await click('.btn-submit-comment');
    await loc('.comment-item').waitFor();
    const comments = (await call(member,'posts/'+item.id+'/comments')).body.comments;
    assert.equal(comments.length,1);
    await call(author,'posts/'+item.id+'/comments','post').send({
      parentId:comments[0]._id,text:'See you there'
    }).expect(201);
    await click('.notif-bell-btn');
    await click('.notif-item-main');
    await loc('[data-highlight=true]').waitFor();
    await scan('reply');
    await go('/create');
    await p.fill('#post-caption','Open day');
    await p.reload();
    assert.equal(await loc('#post-caption').inputValue(),'Open day');
    await signIn(author);
    await go('/create');
    assert.equal(await loc('#post-caption').inputValue(),'');
    await signIn(member);
    await go('/create');
    const images = require('../backend/utils/images');
    images.store = async () => 'fixture';
    images.download = async () => require('../backend/node_modules/sharp')('frontend/src/assets/hero.png').webp().toBuffer();
    await p.setInputFiles('#post-image-input','frontend/src/assets/hero.png');
    await p.context().setOffline(true);
    await click('form button[type=submit]');
    await loc('.notif-error').waitFor();
    await p.context().setOffline(false);
    await click('form button[type=submit]');
    await loc('.post-card').waitFor();
    await p.reload();
    await p.getByText('Open day',{exact:false}).first().waitFor();
    return assert.deepEqual(violations,[]);
  }
  if (slice === 'safety') {
    const viewer = await person({ profile: { firstName: 'June' } });
    const signIn = async account => {
      // Use a same-origin static document so no in-flight session refresh can
      // overwrite the synthetic identity during account switching.
      await p.goto(base + '/sunset.svg');
      await p.evaluate(token => {
        localStorage.clear();
        localStorage.setItem('swish_token', token);
      }, account.token);
      await go('/dashboard');
    };
    const press = name => p.getByRole('button', { name, exact: true }).first().click();
    p.on('dialog', dialog => dialog.accept());
    await signIn(viewer);
    await loc('.post-card').waitFor();
    assert.equal(await p.locator('a[href*="' + admin.id + '"]').count(), 0);
    await go('/profile/' + author.id);
    assert.equal(await p.locator('.role-badge').count(), 0);
    await press('Mute');
    await press('Unmute');
    await press('Block');
    await p.waitForURL('**/dashboard');
    await go('/profile');
    await p.locator('.tab-btn').nth(2).click();
    await press('Unblock');
    await p.getByText('No blocked or muted members.').waitFor();
    await signIn(admin);
    await go('/admin');
    const card = p.locator('.admin-users > div').filter({ hasText: 'Alice' }).first();
    await card.locator('summary').click();
    await scan('member-controls');
    await card.locator('select').selectOption('faculty');
    await card.getByText('Save role').click();
    await card.getByText('Role: faculty').waitFor();
    if (!await card.locator('[name=reason]').isVisible()) await card.locator('summary').click();
    await card.locator('[name=reason]').fill('Temporary restriction');
    await card.locator('[name=until]').fill('2099-01-01T12:00');
    await card.getByText('Suspend', {exact:true}).click();
    await card.getByText('Status: Suspended').waitFor();
    if (!await card.getByText('Lift suspension').isVisible()) await card.locator('summary').click();
    await card.getByText('Lift suspension').click();
    await card.getByText('Status: Active').waitFor();
    await card.getByText('Disable Account').click();
    await card.getByText('Reactivate').waitFor();
    await signIn(viewer);
    assert.equal(await p.locator('.post-card').count(), 0);
    await call(admin,'admin/posts/'+item.id+'/remove','patch').expect(200);
    await signIn(admin);
    await go('/admin');
    await card.getByText('Reactivate').click();
    await card.getByText('Disable Account').waitFor();
    await signIn(viewer);
    assert.equal(await p.locator('.post-card').count(), 0);
    await call(admin,'admin/posts/'+item.id+'/restore','patch').expect(200);
    await go('/dashboard');
    await loc('.post-card').waitFor();
    return assert.deepEqual(violations, []);
  }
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
    await p.getByRole('button', {name: 'Reply (0)'}).first().click();
    const response = p.getByLabel('Write a reply');
    await scan('reply');
    await response.fill('Back after reconnecting');
    await p.context().setOffline(true);
    await p.getByLabel('Submit reply').click();
    await loc('.comment-feedback-banner[role=alert]').waitFor();
    assert.equal(await response.inputValue(), 'Back after reconnecting');
    await p.context().setOffline(false);
    await p.getByLabel('Submit reply').click();
    await p.getByText('Back after reconnecting').waitFor();
    await p.getByRole('button', {name: 'Cancel', exact: true}).first().click();
    console.log('reply draft survived offline submission and retry');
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
    require('../backend/utils/images').download = async () =>
      require('../backend/node_modules/sharp')('frontend/src/assets/hero.png').webp().toBuffer();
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
    const notices = p.locator('.campus-notices');
    await notices.getByText('No announcements yet.').waitFor();
    await notices.getByLabel('Title').fill('Campus gathering');
    await notices.getByLabel('Message').fill('<b>Library</b>');
    await p.context().setOffline(true);
    await notices.getByText('Publish announcement').click();
    await notices.getByRole('alert').waitFor();
    await p.context().setOffline(false);
    assert.equal(await notices.getByLabel('Title').inputValue(), 'Campus gathering');
    await notices.getByText('Publish announcement').click();
    await notices.getByText('Announcement published.').waitFor();
    await notices.getByText('Edit announcement').click();
    await notices.getByLabel('Title').fill('New venue');
    await notices.getByText('Save announcement').click();
    await notices.getByText('Announcement updated.').waitFor();
    await notices.getByText('New venue', { exact: true }).waitFor();
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await p.route('**/api/announcements', async route => { await pending; await route.continue(); });
    await go('/dashboard');
    await notices.getByText('Loading announcements…').waitFor();
    release();
    await notices.getByText('<b>Library</b>').waitFor();
    await notices.getByText('New venue').waitFor();
    await go('/admin');
    p.once('dialog', d => d.accept());
    await notices.getByText('Remove announcement').click();
    await notices.getByText('Announcement removed.').waitFor();
    console.log('announcement empty, offline, publish, edit, read and remove checked');
    await loc('.admin select:has(option[value=spam])').selectOption('spam');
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
