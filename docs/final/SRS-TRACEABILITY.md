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
