# Verification record

## Reproduction

Use Node 22 as in CI or the tested local Node 24.13.1. Run npm ci in each app. In backend run npm test and npm run lint --if-present (no backend lint script). In frontend run npm run lint -- --max-warnings=0 and npm run build. From the repository root install the optional Playwright and axe packages as documented in HANDOFF.md, then run

```sh
node tests/campus_ui.cjs
node tests/newsprint.cjs all chromium
node tests/newsprint.cjs safety chromium
node tests/newsprint.cjs final chromium
node tests/newsprint.cjs all firefox
node tests/newsprint.cjs final firefox
node tests/newsprint.cjs all webkit
node tests/newsprint.cjs final webkit
```

For installed desktop Chrome and Edge set SWISH_CHANNEL to chrome or msedge for the final chromium command. Tests use disposable MongoDB and synthetic JWT identities. They exercise local React builds and real Express routes. Mail, Google, Turnstile and Cloudinary are mocked or bypassed in these fixtures. The only live data check was a read-only legacy URL count.

## Results

|Check|Baseline b5949a8|Final branch|
|---|---|---|
|Lockfile installs|Both passed|Both passed, npm reported no known vulnerabilities after refresh|
|Backend npm test|16 scripts, 80 named cases plus walkthrough|17 scripts, 86 named cases plus walkthrough, all passed|
|ESLint and Vite|Passed|Zero warnings and successful production build|
|Newsprint all and safety|Chromium passed including axe|Chromium passed, campus admin smoke passed|
|New journey|Absent|Passed in Chromium, Firefox, WebKit, installed Chrome and Edge|
|Other engines|No baseline claim|Full all journey passed in Firefox and WebKit|
|Load|Feed and Explore|[Six workloads](PERFORMANCE-REPORT.md)|

Counts combine 14 auth, 11 posts, 23 engagement, 9 notifications and 23 Node test cases before adding six final cases. The separate end-to-end walkthrough exercises AC-03 to AC-05. See [acceptance](ACCEPTANCE-TESTS.md). Checks are cumulative across the run. The last backend-only deletion change received the full backend and Chromium regression gate.

## Failure and recovery evidence

- Earlier tab placement displaced the security and account tabs. Restoring their positions fixed both existing journeys without removing assertions.
- ESLint identified a stale request guard in a follow action. Removed the unrelated guard and reran lint, build and profile/Explore smoke.
- The initial final WebKit run timed out switching fixture users. The harness now sets the synthetic identity on a static same-origin page without an in-flight session refresh. WebKit repeated successfully.
- One repeated Chromium run exposed a load failure that could leave a successfully retried comment hidden behind an earlier discussion error. The composer now waits for the initial list and refetches after a successful retry if the list failed. The final journey deliberately interrupts the list, goes offline, confirms the server returned 201 before dropping that response, then verifies a single record on retry.
- Browser offline mode exercised post, comment and reply retry. Playwright also let a comment reach Express, discarded the response, retried and checked one stored comment. The browser restored a comment and caption after refresh, verified another account could not see the caption, reselected a file and confirmed the published post after reload. Announcement submission failure, edit, display and removal are covered in all.
- The new journey visits Saved, refreshes a direct route, follows a tag, searches, uses Enter, edits a caption, checks clipboard feedback and follows a reply alert. Backend tests check private reads, invalid IDs, stale edits, Unicode tags, duplicates, moderation, blocks, mutes, suspension, deletion and legacy processing.

## Accessibility and browser evidence

The responsive scan checks document overflow at 320, 375, 390, 430, 640, 768, 1024, 1280, 1920 and 1440 CSS pixels. Chromium runs axe after the viewport sweep. No reported violations in the passing scans. Keyboard checks include focus return, Escape, Enter and modal navigation. Reduced motion is enabled for most steps, with motion tested on the landing page. These are headless desktop tests, not real touch hardware, screen-reader testing or native Safari. See [captured screens](screenshots/) and [limitations](KNOWN-LIMITATIONS.md).
