# Swish v1.2 · SOC-WEB-2026-094
Baseline b5949a8. All rows belong to application engineering except campus identity and hosting. Backend references are controllers and frontend references are pages or components. Test names resolve under backend/tests or tests. Acceptance results are cross-referenced in ACCEPTANCE-TESTS.md.

|Requirement and priority|Existing backend / frontend|Evidence to reproduce|Gap or verification task|
|---|---|---|---|
|FR-01 Must / AC-01 campus only|auth / Login, Register|auth, campus_admission|Identity teammate, live provider check|
|FR-02 Must profiles|user / Profile|privacy, newsprint|Retest avatar and persistence|
|FR-03 Must / AC-02 publish|post / PostUpload|media, safety|Recover caption across reload|
|FR-04 Must feed|post / Feed|week2_person2|Check timestamp ties and large fixtures|
|FR-05 Must / AC-03 likes|post / PostCard|engagement|Check counts across views|
|FR-06 Must / AC-04 comments|comment / CommentSection|replies|Recover drafts, target replies|
|FR-07 Must / AC-05 follow|follow / Profile|engagement, safety|Verify relationship visibility|
|FR-08 Should discovery|explore / Explore|privacy|Tags and bounded ranking|
|FR-09 Should / AC-06 moderation|admin, report / AdminDashboard|reports, restore|Test removal across discovery, page notices|
|FR-10 Could alerts|notification / NotificationBell|notifications|Filter destinations, support replies|
|FR-11 Must media|post, utils/images / PostImage|media|Inventory legacy, rehearse migration|
|FR-12 Must responsive|React shell, Navbar|newsprint|Extend widths and routes|
|NFR-01 performance|post / Feed|load fixture needed|Measure latency and assets|
|NFR-02 scale|models, visibility / lists|load fixture needed|Bound lists and review indexes|
|NFR-03 privacy|verifyToken, activeUsers / protected routes|safety, media|Retest every new endpoint|
|NFR-04 recovery|requestId / composers|safety|Disconnected browser and retry|
|NFR-05 feedback|API errors / forms|newsprint|Pending, retry, empty states|
|NFR-06 compatibility|responsive CSS|newsprint|Engine matrix, real devices pending|
|NFR-07 keyboard|controls / dialogs|axe, newsprint|New navigation and focus|
|NFR-08 maintainability|MERN modules / services/api|lint, build|Update API, setup and model docs|
|§3 scope|MERN, JWT, roles, Multer, Cloudinary|media, safety|Check protected integrations|
|§8 deliverables|REST and React prototype|acceptance|Schema, API, architecture and demo|
|§9 outcomes|campus network|user and admin journeys|Deployment teammate owns hosting|
|§10 approach|models before interactions|browser, performance, security|Rehearse both roles|

The nine enhancements are product scope, separate from the SRS priorities.

## Final verification against the baseline gaps

|Requirement|Final result and evidence|Residual or owner|
|---|---|---|
|FR-01 / AC-01|Identity integration passed campus_admission, auth and campus_ui|Identity teammate, live checks pending|
|FR-02|Profile PUT, avatar WebP, removal, biography, public filtering, follow totals and account deletion passed media, final and browser all|Historic orphans need inventory|
|FR-03 / AC-02|Image publishing, retry and refresh passed media and final browser|Real provider pending|
|FR-04|Feed, stable ties, paging, hidden authors and restoration passed safety and final|Refresh after remote moderation|
|FR-05 / AC-03|Like, unlike, refetch and preserved reactions passed final and engagement|Local|
|FR-06 / AC-04|One-level replies, invalid parents, retry and counters passed replies and final|Local|
|FR-07 / AC-05|Both relationship lists, counts, block behavior passed walkthrough, safety and final|Local|
|FR-08|Explore, follow toggle, discovery and tags passed browser all and final|Bounded recommendation set|
|FR-09 / AC-06|Reports, account controls, moderation, restoration and announcements passed admin, restore, safety, final and browser all|Local admin|
|FR-10|Engagement alerts, reply targeting and hidden parent suppression passed notifications and final|Polling, no push|
|FR-11|Upload validation, protected media and migration rehearsal passed media and final|Five legacy URLs and live provider pending|
|FR-12|Responsive layouts passed overflow sweeps|Physical screens pending|
|NFR-01, NFR-02|Local load completed without errors, see PERFORMANCE-REPORT.md|Production conditions unmeasured|
|NFR-03|Role, ownership and privacy cases passed. Zero npm findings after refresh|Live assets and secrets management external|
|NFR-04|Browser offline, reload, lost response and account isolation passed|Per-tab text only|
|NFR-05|Form and navigation feedback exercised in browser suites|Formal user evaluation pending|
|NFR-06|Three engines plus installed Chrome and Edge passed new journey|Native Safari and physical devices pending|
|NFR-07|Chromium axe and targeted keyboard checks passed|Assistive technology review pending|
|NFR-08|Clean installs, lint, build and tests passed. Setup and architecture linked from README|Ongoing maintenance|
|§3, §8|MERN, JWT roles, protected uploads, API, React, schema and diagrams delivered|Live demonstration pending|
|§9, §10|Tested prototype, local performance and two-role guide delivered|Human learning outcomes, demonstration and deployment outside automated verification|

### Product additions beyond mandatory acceptance

SavedPost and discoveryController back the Saved profile tab and protected /posts/:postId. PostTools supplies clipboard fallback, owner revisions and bookmarks. Discovery supplies /search and /hashtags/:tag. NotificationBell and CommentSection link replies. Skeleton handles reduced motion. Explore adds ranked topics and member discovery. See final.test.js and the final browser journey for behavior checks.
