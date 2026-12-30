# Evaluation walkthrough

## Prepare

Use a verified student, a faculty member and an administrator in separate browser profiles. Use approved test identities and two original, non-sensitive campus photographs. Confirm provider availability with the teammate. Never project credentials, inbox codes or invitation secrets.

|Order|On screen|Speaking point and expected transition|
|---|---|---|
|1|Public root and sign-in|A private campus network lets students and faculty share highlights with moderation. The identity teammate explains verification and shows an outsider denied. A verified user reaches the feed.|
|2|Profile and member directory|Update a photo and biography, refresh, find a faculty member, follow and compare both lists. Contact data stays private.|
|3|Create and dashboard|Publish a library photo with “Study circle #CampusLife #Library”. The React form calls Express, Sharp prepares the upload and MongoDB stores the reference. Refresh the feed.|
|4|Faculty window|Like, comment, bookmark and copy the post link. Show Saved on this account and the protected post page.|
|5|Student window|Open the bell, reply, edit the caption and add #StudyGroup. Open the updated hashtag and search across categories. Point out the unchanged interactions and original post date.|
|6|Explore and notifications|Show ranking and suggested people. Open the faculty reply alert. Change to tablet width and navigate by keyboard. Demonstrate draft restoration and pending feedback.|
|7|Safety|Mute an author and compare feed with the deliberate profile. Unmute. Demonstrate a block with spare fixtures because it removes follows.|
|8|Report and administrator|Flag the post. Show the report queue, remove it and refresh the member feed, search, saved tab and direct link. Restore from removed posts. Show timed restriction controls and publish a campus announcement.|
|9|Close|Summarize role guards, private media, one-level replies, local test results and external checks still required.|

## Backup and questions

If live services fail, use the isolated browser journeys with a local MongoDB binary already cached, then show [screenshots](screenshots/) and the test reports. Identify simulated providers explicitly.

- **Why a cursor?** Creation time plus ID disambiguates simultaneous posts. Bookmarks order by save ID.
- **Does copying a link grant access?** The destination checks membership and visibility again on every read.
- **What stops duplicate submissions?** Stable request IDs and unique compound indexes support retries. Caption revisions reject stale edits.
- **Why can a muted author still be viewed?** A mute suppresses discovery. A block enforces two-way access restrictions.
- **What still needs infrastructure testing?** Live identity and media providers, realistic load, production configuration and physical-device verification.
