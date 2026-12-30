# Swish REST reference

All paths below are relative to /api. GET takes query parameters. Other methods use JSON unless noted. Send Authorization with the Bearer token for every member and admin operation. IDs are 24-digit hexadecimal MongoDB IDs. JSON errors contain a message. Expect 400 for malformed input, 401 for absent or invalid sessions, 403 for insufficient privileges or restricted accounts, 404 for unavailable content, 409 for conflicting edits or duplicate reports, 413 for oversized JSON, 429 for rate limiting and 5xx for server or provider failures. Upload validation returns 400. GET health is public and returns status and timestamp.

## Identity

[Authentication reference](../AUTH.md#2-endpoints) covers every authentication and campus management operation, rate limits, response fields and ownership. Public POST auth/register accepts email, password, optional firstName, lastName and inviteCode. POST auth/login takes email and password. Include Turnstile proof where configured. POST auth/verify-email takes email and code. POST auth/resend-code and auth/forgot-password take email. POST auth/reset-password/:token takes password. POST auth/google takes accessToken or idToken with optional inviteCode. POST auth/login-approval takes token and action, POST auth/login-status takes pollId. Member GET auth/me returns the session user. PUT auth/change-password or users/change-password accepts currentPassword and newPassword. Successful identity checks can return a user and token, or a pending approval challenge.

## Member routes

|Method and path|Parameters or body|Result and rules|
|---|---|---|
|GET users/me or users/profile|none|Own user with relationship counts|
|PUT users/me or users/profile|firstName, lastName, bio, phone, avatar|Own updated user. Avatar is a still data URI up to 2 MB or empty to remove|
|DELETE users/profile|no body, confirmation in Profile|Account deletion|
|GET users or users/:id|search, limit for list|Public summaries or one profile|
|GET users/preferences|none|Private safety lists|
|PUT or DELETE users/preferences/:kind/:id|block or mute|Set or remove preference|
|POST or DELETE users/:id/follow|none|Follow or unfollow, updated counts|
|GET users/:id/followers or users/:id/following|page, limit up to 50|users, total, hasMore|
|POST posts|multipart image up to 5 MB, caption up to 500, optional requestId|201 post, 200 replay|
|GET posts or posts/user/:id|cursor, limit up to 50|posts, nextCursor, hasMore by descending creation time and ID|
|GET posts/:id|none|Single visible post in posts array|
|PATCH posts/:id|caption, integer revision|Author only. Returns updated posts array|
|DELETE posts/:id|none|Author only|
|PUT or DELETE posts/:id/save|none|Idempotent private saved boolean|
|GET posts/discover|kind saved, posts, tag, people or tags. q up to 80, cursor, limit 1–20|Own bookmarks by default. Posts, people or tag counts. Non-tag-summary lists use descending ID cursor. Tag summaries capped at 20|
|POST posts/:id/like|none|liked and visible likeCount|
|GET posts/:id/comments|parentId, cursor, limit up to 50, optional target to start at a specific visible comment|comments oldest first and nextCursor|
|POST posts/:id/comments|text up to 300, optional parentId and requestId|201 comment or 200 replay. One reply level|
|DELETE comments/:id|none|Author only, removedCount|
|GET media/posts/:id|none|Authenticated WebP bytes, private no-store. Moderators can review hidden media|
|GET explore/trending or explore/users|limit, search for users|posts or suggested users|
|POST reports|postId, reason, details up to 300|Report for moderation|
|GET notifications|page and limit up to 50|notifications, unreadCount, total, hasMore|
|PATCH notifications/:id/read or notifications/read-all|none|Recipient only, read state or modifiedCount|
|GET announcements|cursor|Five notices and nextCursor|

Example GET posts/discover?kind=saved with no results returns `{"posts":[],"nextCursor":null}`. PUT posts/:id/save returns `{"saved":true}`. PATCH posts/:id with `{"caption":"Library #Campus","revision":0}` returns revision 1 on first edit. Pass the returned revision on subsequent writes. For create retries reuse the original requestId, an 8–64 character alphanumeric or hyphen string. Do not retry a toggle blindly.

Regular members cannot discover administrators, blocked, unverified, disabled or actively suspended authors. Feed, discovery, tags and alerts suppress muted accounts. Deliberate profile visits, direct links and saved lists allow muted authors. Removed content stays hidden until restored and independently permitted.

## Admin routes

Prefix with /admin. Every route requires the existing admin role.

|Method and path|Input|Effect|
|---|---|---|
|GET stats|none|Dashboard totals|
|GET reports|status, reason|Moderation queue|
|PATCH reports/:id/status|status reviewed, resolved or dismissed|Updated report|
|PATCH posts/:id/remove or posts/:id/restore|optional reason or note|Change moderation state|
|GET posts/removed|page|Removed posts|
|GET users|page, limit, search|Moderation list|
|PATCH users/:id/status|isDisabled boolean|Set indefinite restriction|
|PUT users/:id/role|role student or faculty|Change member role|
|PUT or DELETE users/:id/suspension|until with time zone and reason for PUT|Schedule or lift suspension|
|POST announcements|title up to 100, body up to 2000, requestId|201 with id or replay|
|PATCH or DELETE announcements/:id|version from __v, title and body for PATCH|Update or remove, conflict on stale version|
|GET or PUT campus-settings|allowedDomains for PUT|Campus policy|
|GET or POST invite-codes|maxUses, expiresInHours or expiresAt, allowedEmail, note for POST|Masked list or newly issued code|
|PATCH invite-codes/:id/revoke|none|Deactivate code|
