# Final application handoff

Use the [current evaluation documents](README.md#final-evaluation) before the historical notes below. Identity and hosting remain with the assigned teammate. The final branch adds no required environment variables. Use npm ci, then follow the [verification commands](docs/final/TESTING-REPORT.md). Browser tooling installation is recorded in the Run 2 section.

## Changes and compatibility

The Post model adds revision, editedAt and normalized tags. Older posts read as revision zero. SavedPost has unique user/post and user/descending-ID indexes. New post indexes support tags, author order and timestamp ties. DeletedMember stores only previously removed IDs for visibility. Notification adds reply. Existing alerts still render. Account restrictions override links, saves and restoration. Muting allows deliberate profile, saved and single-post reads while suppressing normal discovery and alerts. See the [schema](docs/final/DATABASE-SCHEMA.md) and [request flow](docs/final/ARCHITECTURE.md).

## Legacy runbook

1. Obtain data-owner approval before writes. Use a backed-up, isolated copy first. Connect Mongoose to the intended database with automatic schema creation and indexing disabled for inspection. Import backend/scripts/legacy.js. It does not connect or execute by itself.
2. Call inventory(), migrate() and backfill() with default arguments to count legacy references and missing tags without writes. Never follow an arbitrary stored URL. Securely export authorized originals separately.
3. Rehearse with node tests/final.test.js from backend. For approved migration provide migrate({ apply: true, source, journal, provider }). Source takes a post ID and returns bytes and mime from the verified offline export. Journal must durably record each original and replacement in access-controlled storage before updating MongoDB. Provider implements store and download, defaulting to the existing image service.
4. Processing rejects oversized or undecodable inputs, checks replacement bytes, then compares original fields before updating. Inspect failed IDs privately. Correct missing exports or provider transformations and repeat. Already protected rows are skipped. Backfill(true) updates only missing tags on unchanged captions. Validate counts, sample searches and authorized and denied reads.
5. For rollback compare each journaled replacement with the current row. Restore only imageUrl and imagePublicId from the matching original under that condition. Escalate mismatches. Restoring a public URL restores its previous exposure. Recover tag fields from the backup only if captions have not changed.
6. Treat cleanup separately. Reconcile provider inventory against current post references, interrupted writes and journal records. Retain originals through the rollback window. Require separate approval before removing assets or invalidating public URLs. No live migration, tag backfill or cleanup occurred in this run.

---

## Historical Handoff Documentation — Posts & Feed (Person 2)

Welcome to the Swish codebase! This handoff document summarizes the state of the project at the completion of the **Posts & Feed** slice (Person 2), detailing what was built, how to run and test it, known notes, and extension points for **Person 3 (Engagement: likes, comments, follow)** and **Person 4 (Explore & Admin Moderation)**.

---

## 1. Current Folder Structure

```
Swish/
├── README.md                           # Main architecture, endpoints, and setup guide
├── HANDOFF.md                          # This handoff document
├── backend/
│   ├── .env.example                    # Template with MONGO_URI, JWT_*, and CLOUDINARY_*
│   ├── package.json                    # Backend dependencies (express, mongoose, multer, cloudinary, etc.)
│   ├── server.js                       # Main server entry; routes registered at /api/auth, /api/users, /api/posts
│   ├── config/
│   │   ├── db.js                       # Mongoose connection logic
│   │   └── cloudinary.js               # Cloudinary v2 SDK configuration
│   ├── controllers/
│   │   ├── authController.js           # Auth: register, login, password resets (Person 1)
│   │   ├── userController.js           # Profiles: get profile, update profile, public profile (FR-02)
│   │   └── postController.js           # Posts: createPost, getFeed, getUserPosts, deletePost (Person 2)
│   ├── middleware/
│   │   ├── verifyToken.js              # Validates JWT & sets req.user (without passwordHash)
│   │   ├── requireRole.js              # RBAC guard (user, moderator, admin)
│   │   ├── stubUser.js                 # Dev utility for mock auth
│   │   └── uploadImage.js              # Multer + Cloudinary middleware with clean 400 error handling
│   ├── models/
│   │   ├── User.js                     # User schema (email, passwordHash, role, profile)
│   │   └── Post.js                     # Post schema (authorId, imageUrl, caption, likes, commentCount, isRemoved)
│   ├── routes/
│   │   ├── authRoutes.js               # Auth endpoints (/api/auth)
│   │   ├── userRoutes.js               # User endpoints (/api/users)
│   │   └── postRoutes.js               # Post endpoints (/api/posts)
│   └── tests/
│       ├── week2_person1.test.js       # Auth & Profile integration test (Person 1)
│       └── week2_person2.test.js       # Posts & Feed test suite (Person 2 — 11 test suites)
└── frontend/
    ├── package.json                    # React 19, Vite, React Router 7, Axios, Lucide
    ├── vite.config.js
    ├── eslint.config.js                # Configured for Vite + React 19 (0 errors)
    ├── src/
    │   ├── main.jsx
    │   ├── App.jsx                     # Route definitions (/dashboard, /create, /profile, /profile/:id)
    │   ├── index.css                   # Unified dark theme vanilla CSS design system
    │   ├── context/
    │   │   └── AuthContext.jsx         # Auth state provider (user, login, register, logout, etc.)
    │   ├── routes/
    │   │   └── ProtectedRoute.jsx      # Route guard using React Router Outlet
    │   ├── services/
    │   │   └── api.js                  # Axios instance with JWT interceptor, authService, userService, postService
    │   ├── components/
    │   │   ├── PostCard.jsx            # Feed post card with extension slots for likes & comments
    │   │   ├── AuthButton.jsx
    │   │   ├── AuthInput.jsx
    │   │   ├── PasswordInput.jsx
    │   │   └── SwishLogo.jsx
    │   └── pages/
    │       ├── Feed.jsx                # Campus feed with pagination, empty/loading/error states, CTA
    │       ├── PostUpload.jsx          # Create post page (/create) with image preview & character count
    │       ├── Profile.jsx             # Dual-mode profile (/profile for own editable, /profile/:id for public view)
    │       ├── Dashboard.jsx           # Re-exports Feed for backward compatibility
    │       ├── Login.jsx
    │       ├── Register.jsx
    │       ├── ForgotPassword.jsx
    │       └── ResetPassword.jsx
```

---

## 2. Environment Variables Required

### `backend/.env`
```env
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/<dbname>?retryWrites=true&w=majority
JWT_SECRET=your_jwt_secret_here
JWT_EXPIRES_IN=7d
PORT=5000

# Cloudinary credentials (Person 2)
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
```

### `frontend/.env`
```env
VITE_API_URL=http://localhost:5000/api
```

---

## 3. How to Run Both Apps

### Backend
```bash
cd backend
npm install
npm run dev        # Starts server on http://localhost:5000 with nodemon
npm run test:posts # Runs Person 2 test suite (11/11 tests passing)
```

### Frontend
```bash
cd frontend
npm install
npm run dev        # Starts Vite dev server on http://localhost:5173
npm run lint       # Runs ESLint (0 errors)
npm run build      # Builds production bundle
```

---

## 4. API Endpoints

All endpoints require `Authorization: Bearer <token>` unless marked Public.

### Auth (`/api/auth`) — Person 1
- `POST /api/auth/register` (Public): Register a user.
- `POST /api/auth/login` (Public): Login and receive JWT.
- `GET /api/auth/me`: Get authenticated user.
- `POST /api/auth/forgot-password` (Public): Generate password reset token.
- `POST /api/auth/reset-password/:token` (Public): Reset password with token.
- `PUT /api/auth/change-password`: Change password for authenticated user.

### Users & Profiles (`/api/users`) — FR-02 (Person 1 & 2)
- `GET /api/users/profile` & `GET /api/users/me`: Get current user's profile.
- `PUT /api/users/profile` & `PUT /api/users/me`: Update own profile (name, bio, avatar, phone). Validates bio <= 500 chars and avatar format/size.
- `DELETE /api/users/profile`: Delete own account.
- `GET /api/users/:id`: Public profile view for other users. Safely suppresses email and phone unless requester is the owner.
- `GET /api/users`: Search and paginate users (for discovery/admin).

### Posts & Feed (`/api/posts`) — Person 2
- `POST /api/posts`: Multipart form upload (`image` + optional `caption`). Max 5MB, JPEG/PNG/WebP only. Creates post and returns populated author summary.
- `GET /api/posts`: Campus feed, newest first, excluding `isRemoved: true`. Cursor-based pagination (`limit`, `cursor`).
- `GET /api/posts/user/:userId`: Posts by a specific user, newest first.
- `DELETE /api/posts/:id`: Author-only deletion. Returns 403 if requested by another user. Cleans up asset from Cloudinary and deletes MongoDB document.

---

## 5. Post Schema (`Post.js`)

```javascript
{
  _id: mongoose.Schema.Types.ObjectId,
  authorId: { type: ObjectId, ref: 'User', required: true, index: true },
  imageUrl: { type: String, required: true },
  imagePublicId: { type: String, required: true },
  caption: { type: String, trim: true, maxlength: 500, default: '' },
  likes: [{ type: ObjectId, ref: 'User', default: [] }],
  commentCount: { type: Number, default: 0 },
  isRemoved: { type: Boolean, default: false },
  createdAt: { type: Date }
}
```

**Indexes**:
- `{ createdAt: -1 }`
- `{ isRemoved: 1, createdAt: -1 }`

---

## 6. Extension Points for Person 3 (Engagement: Likes, Comments, Follow)

### A. Likes (`post.likes`)
- The `Post` model already has `likes: [ObjectId]` (array of user ObjectIds) defaulting to `[]`.
- In `frontend/src/components/PostCard.jsx`, see the commented slot:
  ```jsx
  {/* ── LIKE_BUTTON_SLOT ───────────────────── */}
  {/*
   * Person 3 (Engagement): Drop your LikeButton component here.
   * Available data: post._id, post.likes (array of user ObjectIds)
   * Example: <LikeButton postId={post._id} likes={post.likes} />
   */}
  ```
- Recommended backend endpoints for Person 3:
  - `POST /api/posts/:id/like` (toggle or like)
  - `DELETE /api/posts/:id/like` (unlike)

### B. Comments (`post.commentCount`)
- The `Post` model has a `commentCount: Number` counter cache defaulting to `0`.
- In `frontend/src/components/PostCard.jsx`, see the commented slot:
  ```jsx
  {/* ── COMMENT_SECTION_SLOT ───────────────── */}
  {/*
   * Person 3 (Engagement): Drop your CommentSection component here.
   * Available data: post._id, post.commentCount
   * Example: <CommentSection postId={post._id} />
   */}
  ```
- Recommended backend endpoints for Person 3:
  - `GET /api/posts/:id/comments`
  - `POST /api/posts/:id/comments`

### C. Follow
- The public profile at `/profile/:id` renders public user info and posts.
- Person 3 can drop a `<FollowButton targetUserId={id} />` in the `profile-hero-card` of `frontend/src/pages/Profile.jsx`.

---

## 7. Notes for Person 4 (Explore & Admin Moderation)

- **Feed Filtering**: `getFeed` and `getUserPosts` query `{ isRemoved: { $ne: true } }`. When a post is flagged and removed by a moderator or admin, set `post.isRemoved = true`. The feed will immediately stop displaying it.
- **Admin Delete vs User Delete**: `DELETE /api/posts/:id` is strictly author-only. Admin post removal should be handled via a dedicated moderation endpoint (e.g. `PATCH /api/admin/posts/:id/remove` or `DELETE /api/admin/posts/:id` using `requireRole('admin', 'moderator')`).

---

## 8. Known Notes & Testing Observations

- Cloudinary credentials must be added to `backend/.env` for image uploads to Cloudinary in live environments.
- Automated tests (`npm run test:posts`) use mock-compatible and in-process validation that tests all guards, schemas, and pagination logic without requiring external secrets.


---

## 9. Engagement Slice Completion (Person 3)

This section documents the completed Engagement slice covering likes (FR-05, AC-03), comments (FR-06, AC-04), and the follow system (FR-07, AC-05).

### 9.1 New Files Added / Modified

#### Backend:
- `backend/models/Comment.js` — Comment schema with indexed `postId`, `authorId`, `text` (1-300 chars), `isRemoved` (default: false), `createdAt`.
- `backend/models/Follow.js` — Follow schema with `followerId`, `followingId`, `createdAt`, and a unique compound index on `(followerId, followingId)`.
- `backend/controllers/commentController.js` — `addComment` (atomic `$inc` on `commentCount`), `getComments` (paginated, oldest first), `deleteComment` (author-only 403 guard, atomic decrement).
- `backend/controllers/followController.js` — `followUser` (idempotent), `unfollowUser` (idempotent), `getFollowers`, `getFollowing` (paginated summaries).
- `backend/routes/commentRoutes.js` — Registered at `/api/comments` (`DELETE /:id`).
- `backend/routes/postRoutes.js` — Added `POST /:id/like`, `POST /:postId/comments`, `GET /:postId/comments`.
- `backend/routes/userRoutes.js` — Added `POST /:id/follow`, `DELETE /:id/follow`, `GET /:id/followers`, `GET /:id/following`.
- `backend/server.js` — Registered `/api/comments` route.
- `backend/controllers/postController.js` — Added `toggleLike` (`$addToSet`/`$pull`), enhanced `formatPost` to compute `likeCount` and `likedByMe`, and omitted raw liker IDs.
- `backend/controllers/userController.js` — Enriched `getUserProfile` and `getUserById` with `followersCount`, `followingCount`, and `isFollowing`.
- `backend/tests/engagement.test.js` — 23 unit & integration tests covering all engagement acceptance criteria and edge cases.
- `backend/tests/e2e_walkthrough.test.js` — End-to-end multi-user walkthrough simulating two users interacting with likes, comments, and following.

#### Frontend:
- `frontend/src/components/CommentSection.jsx` — Expandable comment thread component with paginated loading, 300-char counter, live add, author delete with confirm, and error retry.
- `frontend/src/components/PostCard.jsx` — Integrated interactive like button (optimistic update, error rollback, in-flight guard) and comment toggle.
- `frontend/src/pages/Profile.jsx` — Integrated follow/unfollowing button on `/profile/:id`, clickable follower/following counts opening user lists on both own and other profiles, and synchronized counts.
- `frontend/src/services/api.js` — Exported standalone helper functions: `toggleLike`, `getComments`, `addComment`, `deleteComment`, `followUser`, `unfollowUser`, `getFollowers`, `getFollowing`.
- `frontend/src/index.css` — Styling for like button, comment thread, character counters, modals, and follow buttons matching dark glass-card design.

### 9.2 Exact Field Names Added to Responses

#### Post Responses (`getFeed`, `getUserPosts`, `createPost`):
- `likeCount` (`Number`): Total count of likes on the post.
- `likedByMe` (`Boolean`): Whether the requesting user has liked the post.
- `commentCount` (`Number`): Maintained counter cache of active comments.
*(Note: Raw `likes` array containing user IDs is omitted from client responses to protect privacy).*

#### Profile Responses (`getUserProfile`, `getUserById`):
- `followersCount` (`Number`): Total number of followers.
- `followingCount` (`Number`): Total number of users followed.
- `isFollowing` (`Boolean`): Set when viewing another user's public profile (`/api/users/:id`), indicating if the current authenticated user follows them.

### 9.3 Schemas

#### Comment Schema (`Comment.js`)
```javascript
{
  postId: { type: ObjectId, ref: 'Post', required: true, index: true },
  authorId: { type: ObjectId, ref: 'User', required: true, index: true },
  text: { type: String, required: true, trim: true, minlength: 1, maxlength: 300 },
  isRemoved: { type: Boolean, default: false },
  createdAt: { type: Date }
}
```
**Indexes**:
- `{ postId: 1, createdAt: 1 }`
- `{ postId: 1, isRemoved: 1, createdAt: 1 }`

#### Follow Schema (`Follow.js`)
```javascript
{
  followerId: { type: ObjectId, ref: 'User', required: true, index: true },
  followingId: { type: ObjectId, ref: 'User', required: true, index: true },
  createdAt: { type: Date }
}
```
**Indexes**:
- `{ followerId: 1, followingId: 1 }` (**UNIQUE** compound index preventing duplicates)
- `{ followingId: 1, createdAt: -1 }`
- `{ followerId: 1, createdAt: -1 }`

### 9.4 Moderation & Flagging (`isRemoved`)
- `isRemoved` on comments defaults to `false`.
- Active comment retrieval queries `{ postId, isRemoved: { $ne: true } }`. When marked `true` by moderation, comments are hidden from normal view while preserving the thread audit trail.

### 9.5 Suggested Next Steps for Person 4 (Explore & Admin)
- **Trending & Explore**: Trending algorithms can rank posts using `likeCount` and `commentCount` along with post age (e.g., standard time-decay score: `(likeCount * 2 + commentCount * 3) / (ageInHours + 2)^1.5`).
- **Admin Moderation**:
  - Add admin route `PATCH /api/admin/comments/:id/remove` or toggle `isRemoved: true` using `requireRole('admin', 'moderator')`.
  - When removing comments via admin moderation, optionally decrement post `commentCount` or treat moderation separately.
- **Notification Hooks**:
  - Comments left in `postController.js` (`toggleLike`), `commentController.js` (`addComment`), and `followController.js` (`followUser`) indicate exact integration points for Person 5 (Notifications/Infra).

### 9.6 Known Notes & Shortcuts
- Standalone test suite (`npm run test:engagement`) uses in-memory Mongoose mocking so it runs completely offline without requiring network access to MongoDB Atlas.
- Concurrency for likes and comments uses atomic MongoDB operations (`$addToSet`, `$pull`, `$inc`) ensuring strict data consistency under concurrent requests.

## Run 1 handoff

- `backend/utils/publicUser.js` selects public fields and maps them to id, name, avatar and bio. Keep contact fields out of other-user responses. `backend/utils/activeUsers.js` excludes disabled accounts from discovery. Admin user management retains the disabled flag.
- `backend/server.js` exports the Express app. Direct startup loads the environment and connects to MongoDB. Helmet runs globally. JSON and form limits are 100 KB, with 4 MB for both profile PUT aliases.
- `POST /api/reports` accepts postId, reason (spam, harassment, inappropriate or other) and optional details up to 300 characters. Duplicate submissions return 409. `GET /api/admin/reports` accepts reason and status. Old labels and descriptions are normalized on read, with missing reasons grouped under other.
- Admin PATCH routes under `/api/admin/posts/:id` use `/remove` with optional removalReason and `/restore` with optional note. Removal records removedAt and removedBy. Restoration clears removal metadata. The private restoreNote is excluded from normal queries and cleared on the next removal. Both text inputs allow 300 characters. `GET /api/admin/posts/removed?page=1` returns 20 posts per page and hasMore.
- New removals hide comments via the parent post. Previously hidden comments stay hidden because older data cannot distinguish bulk removal from individual moderation.
- Frontend additions are `src/context/useAuth.js` and `src/styles/moderation.css`. API calls stay in `src/services/api.js`.
- After installing dependencies, run `npm test` in backend and `npm run lint` then `npm run build` in frontend. New backend suites in `tests/` share `integration.js`. Run them individually with `npm run test:privacy`, `test:hardening`, `test:reports`, `test:restore` or `test:admin` using the same npm command prefix. The legacy flow now verifies the emailed code through a mock. Temporary MongoDB may download its binary on first use.

## Run 2 — Newsprint

The public homepage at `/` uses local walkthrough state. Session refresh starts when the visitor leaves home. The protected feed remains at `/dashboard`. Direct links require the host to serve the SPA entry for non-API routes. The walkthrough moves sideways as you scroll on wide, hover-capable screens when the cards fit. Narrow screens, touch devices and reduced motion keep normal document flow. The opening counter, wordmark split and ticker respect reduced motion. Use the pause button to stop the ticker.

Shared color, spacing and type tokens live at the top of `frontend/src/index.css`. The locally served Latin variable fonts in `frontend/public/fonts` come from Fontsource (Archivo and Inter, with OFL licenses). Admin styles use the same tokens in `styles/moderation.css`. No runtime dependencies or backend settings changed. The PR trigger includes the Run 1 branch so the stacked PR runs both CI jobs.

### Browser checks

From the repository root, after `npm ci` in both projects, install the optional browser tools separately. Playwright drives the actual UI and axe-core checks accessibility in Chromium.

```sh
npm install --prefix tests --no-save --package-lock=false playwright@1.66.1 axe-core@4.14.1
npm exec --prefix tests -- playwright install chromium firefox webkit
node tests/newsprint.cjs all chromium
node tests/newsprint.cjs all firefox
node tests/newsprint.cjs all webkit
```

The test builds the SPA, serves it with Express on loopback and uses the existing temporary MongoDB integration fixture. Mail and Cloudinary are simulated, external browser requests are blocked and the admin session uses a fixture token. A rejected login, duplicate report and simulated upload failure are intentional. The suite checks reflow at 320, 390, 640, 768, 1024 and 1440 CSS pixels. Chromium screenshots go to `frontend/node_modules/.ui-screens`. For manual checks, use Tab and Shift+Tab through the home links, open both profile dialogs and the notification panel, dismiss with Escape and verify focus returns. Repeat at 200% zoom and with reduced motion. Check live providers separately with configured test accounts.

[Desktop home](docs/newsprint/home1440.png) · [Tablet home](docs/newsprint/home768.png) · [Phone home](docs/newsprint/home390.png) · [Feed](docs/newsprint/dashboard390.png) · [Explore](docs/newsprint/explore768.png) · [Admin](docs/newsprint/admin1440.png)

## Run 3 handoff

Base is main after PR #10. The globe is a separate commit on the Run 3 branch. The new endpoint table and configuration are in README.md under Run 3.

- FR-01 / AC-01 / NFR-03 — Production ignores wildcards from both database and environment. Set the real approved domains explicitly, review existing accounts admitted under past settings, and only invite eligible members. Do not infer faculty from email. PUT /api/admin/users/:id/role assigns student or faculty. Legacy user remains a generic member. SMTP, Google, Turnstile and invite/OTP cases use test doubles or temporary records.
- FR-09 / section 3 — The JWT identifies the caller. Database state decides access and authority. PUT /api/admin/users/:id/suspension stores reason, acting admin and UTC end. DELETE lifts it. Expiry is evaluated on every request and does not write to the disable flag. Profile → Security lists the caller's preferences. PUT/DELETE /api/users/preferences/:kind/:id is idempotent. Unblocking does not re-follow. Admin moderation can still inspect removed posts.
- FR-06 / FR-10 — GET and POST /api/posts/:postId/comments accept parentId. Deleted parents leave child records unavailable. Compute visible totals from the current discussion, including one level of replies. Do not use the stored commentCount for display. Replies do not alert. Mute and block suppress notifications.
- GET /api/announcements serves verified members. POST /api/admin/announcements and PATCH/DELETE /api/admin/announcements/:id support publication, versioned edits and removal. Text is rendered literally. There are no drafts or campus groups.
- FR-11 / NFR-03 — New post uploads use authenticated Cloudinary storage and GET /api/media/posts/:id. Validate server-side Cloudinary configuration and authenticated delivery on a staging account. Confirm unsigned direct URLs fail and a blocked or signed-out viewer cannot read bytes. Existing data avatars stay behind authenticated API responses. Newly supplied external avatar links are rejected.
- Legacy media migration is outstanding. Inventory existing public post URLs, old inline avatars, Google profile links and other external avatars separately. Back up references. Copy eligible originals to authenticated storage in staging, verify decoding and authorized rendering, then switch references in reviewed batches. Retire public originals and invalidate cached copies only with separate approval. Previous links may remain public until verified. No live media or settings were changed.
- NFR-04 through NFR-07 — From backend run npm ci and npm test. From frontend run npm ci, npm run lint and npm run build. At root run node tests/newsprint.cjs all chromium and node tests/newsprint.cjs safety chromium with the Playwright setup above. The journeys use temporary MongoDB, dummy accounts and simulated external services. They exercise keyboard navigation, responsive overflow, axe scans, offline submissions and account changes. Verify live email, OAuth, Turnstile, provider delivery, physical devices and load before release. Load-test the exclusion lists and batched discussion counts on representative campus data.

## Auth & Campus Verification Handoff (Person 1)

- **Strict Campus Admission:** Wildcard `*` is rejected in all environments (`backend/utils/campusVerification.js`). Database `CampusSettings` (`key: 'default'`) always overrides `ALLOWED_EMAIL_DOMAINS`, even when `allowedDomains` is `[]` (invite-only mode). When no domains are configured, only valid admin-issued invite codes can register.
- **Admin Campus Management UI:** Added `frontend/src/components/CampusManagement.jsx` to `AdminDashboard.jsx` to view the effective allowlist + source, update domains with confirmation on restrictive changes, generate temporary invitations (default 1 use, 48-hour expiry, optional `allowedEmail` binding), view masked `codePreview` rows, and revoke active invites.
- **Invite Redemption & Atomic Rollback:** `consumeInviteCode` enforces `allowedEmail` (when set), expiry, active status, and `usedCount < maxUses` atomically; `releaseInviteCode` rolls back `usedCount` if account persistence or OTP email delivery fails. `googleLogin` also checks campus eligibility before activating existing unverified accounts.
- **Tests:** `cd backend && npm test` includes `tests/campus_admission.test.js` (`npm run test:campus`) covering allowlist precedence, suffix/wildcard rejection, invite concurrency, recipient binding, masking, rollback, and role guards. Browser suite `tests/campus_ui.cjs` requires the optional Playwright setup above.
