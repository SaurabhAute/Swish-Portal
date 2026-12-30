# Local performance measurements

Windows, Node 24.13.1, Supertest against Express, ephemeral MongoDB, synthetic members and no network provider calls. Run `node tests/performance.js` in backend. The base run used b5949a8 with the same default workload. For extended data set EXTENDED_FIXTURE=1 in the test shell and pass these four quoted arguments to the same script.

```
"posts/discover" "posts/discover?kind=posts&q=photo" "posts/discover?kind=tag&q=campus" "notifications"
```

100 users including one disabled, 1,000 posts with one like and comment each. Extended adds 1,000 saves, 1,000 alerts and 50 preferences. One warm request then 100 requests per endpoint and concurrency setting. Each cell gives median ms / p95 ms / requests per second. All 1,800 final requests returned 200. No baseline errors.

|Workload|10 concurrent|25 concurrent|50 concurrent|
|---|---|---|---|
|Baseline feed|122 / 150 / 78|259 / 276 / 94|540 / 590 / 87|
|Final feed|62 / 114 / 138|132 / 156 / 180|266 / 273 / 182|
|Baseline Explore|114 / 143 / 81|282 / 292 / 87|527 / 587 / 88|
|Final Explore|57 / 87 / 157|146 / 152 / 167|263 / 281 / 180|
|Saved|66 / 82 / 144|131 / 142 / 170|267 / 282 / 180|
|Caption search|56 / 104 / 161|130 / 138 / 187|252 / 268 / 190|
|Tag|46 / 65 / 200|110 / 129 / 208|244 / 259 / 196|
|Alerts|52 / 87 / 175|107 / 152 / 210|206 / 223 / 221|

The baseline ran during other setup work. These single runs cannot isolate effects of machine load, indexes, driver updates or caches. No formal latency threshold is specified. This exercise excludes external media, mobile networks, large avatars, sustained production traffic and hosting costs.

Compound creation-time/ID and author indexes support ordered retrieval. Tag and unique save indexes support topic and private lists. Bookmark lookup runs alongside parent selection. The admin route loads separately. Baseline initial JS 441.79 kB (133.90 gzip). Final build measured 443.43 kB (137.63 gzip) with 15.58 kB (4.56 gzip) admin JS deferred. CSS split between shell and admin. Index creation ran through model initialization in temporary MongoDB. No production indexes were changed by the tests.

Remaining growth risks include literal substring scans, rebuilding visibility exclusions on each request, large historical deletion lists, grouping tags, joining destinations for unread counts, and full image delivery. Keep policy checks fresh. Measure with production-like distributions before considering a search index, replacing exclusions with indexed eligibility joins or denormalizing alerts.
