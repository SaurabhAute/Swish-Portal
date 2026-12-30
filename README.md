# Swish — Campus Social Platform

Swish is a private social sharing platform built for campus communities.

## Final evaluation

Students and faculty can publish campus photos, manage profiles, follow members, discuss posts and report problems. Administrators review reports and manage safety. The public landing page remains at /. Signed-in navigation uses /dashboard, /create, /profile, /profile/:id, /explore, /search?q=library, /hashtags/:tag and /posts/:postId. Administrators use /admin.

The final version adds private Saved posts, individual post pages, Copy link, unified search, hashtags, caption editing, interactive reply alerts, motion-aware skeletons and improved Explore. It retains the Newsprint interface. The signed-in API checks visibility independently of link possession. Only new protected uploads have the private media guarantee.

Start with Node 22 and npm ci in backend and frontend separately. Use the local environment section below, then npm run dev in each directory. Do not commit local .env files. Run npm test in backend and npm run lint plus npm run build in frontend. Browser setup and migration guidance are in [HANDOFF](HANDOFF.md). Historical slice notes below describe earlier stages. Consult these current references first.

- [SRS coverage](docs/final/SRS-TRACEABILITY.md), [acceptance](docs/final/ACCEPTANCE-TESTS.md) and [demo](docs/final/DEMO-GUIDE.md)
- [Architecture](docs/final/ARCHITECTURE.md), [API](docs/final/API-DOCUMENTATION.md) and [database](docs/final/DATABASE-SCHEMA.md)
- [Testing](docs/final/TESTING-REPORT.md), [performance](docs/final/PERFORMANCE-REPORT.md), [limitations](docs/final/KNOWN-LIMITATIONS.md) and [screenshots](docs/final/screenshots/)

---

## Architecture & Conventions

- **Monorepo**:
  - `backend/` — Express + Mongoose (MongoDB Atlas), JWT authentication, Cloudinary + Multer for media uploads.
  - `frontend/` — React 19 + Vite, React Router 7, Axios API service layer, Newsprint CSS.
- **Authentication**: JWT Bearer token attached via Axios request interceptor (`swish_token` key in `localStorage`). Verified on backend with `verifyToken` middleware, attaching populated user document (`req.user`).
- **Role Guards**: `requireRole('admin')` middleware for administrative actions.

---

## Authentication & Campus Verification

### 1. Data Models

#### User Model (`backend/models/User.js`)
```javascript
{
  _id: ObjectId,
  email: String,              // Required, unique, lowercase, trimmed
  passwordHash: String,       // Required, bcrypt (12 salt rounds), stripped in toJSON()
  role: String,               // 'user' | 'student' | 'faculty' | 'admin' | 'moderator', default: 'user'
  isDisabled: Boolean,        // Admin moderation flag, default: false
  verificationMethod: String, // 'domain' | 'invite_code' | 'seed', default: 'domain'
  profile: {
    firstName: String,
    lastName: String,
    avatar: String,
    bio: String,
    phone: String
  },
  resetPasswordToken: String, // SHA-256 hash of reset token (stripped in toJSON())
  resetPasswordExpire: Date,  // 15-minute expiry (stripped in toJSON())
  createdAt: Date,
  updatedAt: Date
}
```

#### CampusSettings Model (`backend/models/CampusSettings.js`)
Singleton document (`key: 'default'`) managed by admins to configure allowed campus email domains:
```javascript
{
  _id: ObjectId,
  key: 'default',             // Unique immutable singleton key
  allowedDomains: [String],   // Normalized lowercase domains, e.g. ['campus.edu']
  updatedBy: ObjectId,        // Ref: 'User'
  createdAt: Date,
  updatedAt: Date
}
```

#### InviteCode Model (`backend/models/InviteCode.js`)
Admin-issued invite codes for users registering without an allowed campus email domain:
```javascript
{
  _id: ObjectId,
  code: String,               // Required, unique, uppercase, trimmed
  allowedEmail: String|null,  // Optional normalized recipient email binding
  note: String,               // Optional admin note (max 200 chars)
  maxUses: Number,            // 1-100, default: 1
  usedCount: Number,          // Atomically incremented on registration, default: 0
  isActive: Boolean,          // Set false when revoked, default: true
  expiresAt: Date | null,     // Defaults to 48 hours from creation
  createdBy: ObjectId,        // Ref: 'User'
  createdAt: Date,
  updatedAt: Date
}
```

### 2. Password Policy, Rate Limiting & Security
- **Password Strength**: All registration, password reset, password change, and admin seed flows require 8–128 characters with at least one uppercase letter, one lowercase letter, and one digit.
- **Rate Limiting**:
  - `POST /api/auth/login`: max 10 requests per 15 minutes per IP (`429` on excess).
  - `POST /api/auth/register`: max 10 requests per 15 minutes per IP (`429` on excess).
  - `POST /api/auth/forgot-password` & `POST /api/auth/reset-password/:token`: max 5 requests per 15 minutes per IP (`429` on excess).
- **Startup & CORS**: Server requires `JWT_SECRET` at startup (exits with code 1 if missing) and restricts CORS origins to `FRONTEND_URL` (defaults to `http://localhost:5173`).

### 3. Auth & Campus Verification Endpoints

| Method | Endpoint | Auth | Request Body | Description |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public (rate-limited) | `{ email, password, firstName?, lastName?, inviteCode? }` | Registers a `user` (ignores any `role` in body). Requires an allowed campus domain or valid invite code (`403` otherwise). |
| `POST` | `/api/auth/login` | Public (rate-limited) | `{ email, password }` | Authenticates active user and returns `{ token, user }`. Rejects disabled accounts with `403`. |
| `POST` | `/api/auth/forgot-password` | Public (rate-limited) | `{ email }` | Generates hashed reset token if user exists. Always returns `200` with the same generic message and never exposes the token. |
| `POST` | `/api/auth/reset-password/:token` | Public (rate-limited) | `{ password }` | Verifies hashed token & expiry, updates password, and returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Required (`verifyToken`) | None | Returns the authenticated user's profile. |
| `PUT` | `/api/auth/change-password` | Required (`verifyToken`) | `{ currentPassword, newPassword }` | Changes password after verifying `currentPassword`. |
| `GET` | `/api/admin/campus-settings` | Admin (`verifyToken` + `requireRole('admin')`) | None | Returns `{ allowedDomains, source }` (`database`, `environment`, or `none`). |
| `PUT` | `/api/admin/campus-settings` | Admin (`verifyToken` + `requireRole('admin')`) | `{ allowedDomains: string[] }` | Updates allowed campus email domains (rejects `*` and malformed domains; `[]` sets invite-only). |
| `GET` | `/api/admin/invite-codes` | Admin (`verifyToken` + `requireRole('admin')`) | None | Lists invites with masked `codePreview` (never exposes raw codes). |
| `POST` | `/api/admin/invite-codes` | Admin (`verifyToken` + `requireRole('admin')`) | `{ code?, allowedEmail?, maxUses?, expiresInHours?, note? }` | Creates an invite (defaults: `maxUses: 1`, `expiresInHours: 48`). Returns raw `code` once to issuer. |
| `PATCH` | `/api/admin/invite-codes/:id/revoke` | Admin (`verifyToken` + `requireRole('admin')`) | None | Deactivates an invite code (`isActive: false`). |

### 4. Creating an Admin Account
Public sign-up always creates a standard `user` account. To create or promote an admin account:
1. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (must meet password policy), and optionally `ADMIN_FIRST_NAME` / `ADMIN_LAST_NAME` in `backend/.env`.
2. Run:
   ```bash
   cd backend
   npm run seed:admin
   ```

---

## Posts & Feed Slice (Person 2)

### 1. Data Models

#### Post Model (`backend/models/Post.js`)
```javascript
{
  _id: ObjectId,              // Auto-generated primary key
  authorId: ObjectId,         // Ref: 'User', indexed, taken strictly from req.user
  imageUrl: String,           // Protected media path or legacy URL
  imagePublicId: String,      // Cloudinary public ID for asset management & deletion
  caption: String,            // Trimmed string, max 500 characters, default: ''
  likes: [ObjectId],          // Array of User ObjectIds who liked the post, default: []
  commentCount: Number,       // Counter cache for comments, default: 0
  isRemoved: Boolean,         // Moderation removal flag, default: false
  createdAt: Date             // Creation timestamp (indexed descending)
}
```

**Indexes**:
- `{ createdAt: -1 }` — Enables fast descending feed queries.
- `{ isRemoved: 1, createdAt: -1 }` — Compound index for feed queries filtering active posts.

---

### 2. API Endpoints

All endpoints below require authentication header: `Authorization: Bearer <token>`.

| Method | Endpoint | Auth | Request Body | Description |
|---|---|---|---|---|
| `POST` | `/api/posts` | Required (`verifyToken`) | `multipart/form-data`<br>• `image` (file, max 5MB, JPEG/PNG/WebP)<br>• `caption` (text, max 500 chars) | Creates a post. Uploads to Cloudinary, stores post, returns created post with author summary. |
| `GET` | `/api/posts` | Required (`verifyToken`) | Query parameters:<br>• `limit` (default: 10, max: 50)<br>• `cursor` (last post ID for pagination) | Campus feed of all active posts (`isRemoved != true`), newest first. Returns `{ posts, nextCursor, hasMore }`. |
| `GET` | `/api/posts/user/:userId` | Required (`verifyToken`) | Query parameters:<br>• `limit` (default: 10, max: 50)<br>• `cursor` (pagination cursor) | Fetch posts by a specific user. |
| `DELETE` | `/api/posts/:id` | Required (`verifyToken`) | None | Delete post. Only the author can delete their post (returns 403 otherwise). Deletes Cloudinary image. |
| `GET` | `/api/users/:id` | Required (`verifyToken`) | None | Public profile view. Hides email and phone unless requester is viewing own profile. |
| `PUT` | `/api/users/profile` | Required (`verifyToken`) | JSON: `{ firstName, lastName, bio, avatar, phone }` | Update own profile. Validates bio (max 500) and avatar format/size. |
| `PUT` | `/api/users/me` | Required (`verifyToken`) | JSON: `{ firstName, lastName, bio, avatar, phone }` | Alias for `/api/users/profile`. |

#### Example Responses

##### `POST /api/posts` (201 Created)
```json
{
  "message": "Post created successfully",
  "post": {
    "_id": "6724fa1031bc00192a54b381",
    "authorId": "6724f8d231bc00192a54b370",
    "author": {
      "id": "6724f8d231bc00192a54b370",
      "name": "Jane Doe",
      "profilePhotoUrl": "https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg"
    },
    "imageUrl": "/media/posts/6724f8d231bc00192a54b370",
    "caption": "Campus library during golden hour ✨",
    "likeCount": 0,
    "likedByMe": false,
    "commentCount": 0,
    "isRemoved": false,
    "createdAt": "2026-11-01T21:40:00.000Z"
  }
}
```

##### `GET /api/posts?limit=2` (200 OK)
```json
{
  "posts": [
    {
      "_id": "6724fa1031bc00192a54b381",
      "authorId": "6724f8d231bc00192a54b370",
      "author": {
        "id": "6724f8d231bc00192a54b370",
        "name": "Jane Doe",
        "profilePhotoUrl": "https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg"
      },
      "imageUrl": "/media/posts/6724f8d231bc00192a54b370",
      "caption": "Campus library during golden hour ✨",
      "likeCount": 0,
      "likedByMe": false,
      "commentCount": 0,
      "isRemoved": false,
      "createdAt": "2026-11-01T21:40:00.000Z"
    }
  ],
  "nextCursor": "6724fa1031bc00192a54b381",
  "hasMore": true
}
```

---

## Engagement Slice (Person 3)

The Engagement slice adds interactive likes (FR-05, AC-03), threaded comments with atomic counter management (FR-06, AC-04), and a mutual follow system with follower/following lists and profile counts (FR-07, AC-05).

### 1. Data Models

#### Comment Model (`backend/models/Comment.js`)
```javascript
{
  _id: ObjectId,              // Auto-generated primary key
  postId: ObjectId,           // Ref: 'Post', required, indexed
  authorId: ObjectId,         // Ref: 'User', indexed, taken strictly from req.user
  text: String,               // Trimmed string, minlength 1, maxlength 300 characters, required
  isRemoved: Boolean,         // Moderation removal flag, default: false
  createdAt: Date             // Creation timestamp (indexed ascending for chrono comment threads)
}
```

**Indexes**:
- `{ postId: 1, createdAt: 1 }` — Enables fast chronological retrieval of comments for a post.
- `{ postId: 1, isRemoved: 1, createdAt: 1 }` — Filter active (non-removed) comments in chronological order.

#### Follow Model (`backend/models/Follow.js`)
```javascript
{
  _id: ObjectId,              // Auto-generated primary key
  followerId: ObjectId,       // Ref: 'User', required, indexed
  followingId: ObjectId,      // Ref: 'User', required, indexed
  createdAt: Date             // Timestamp when the follow relationship was established
}
```

**Indexes**:
- `{ followerId: 1, followingId: 1 }` — **UNIQUE** compound index. Enforces relationship uniqueness at database level; prevents duplicate follows and eliminates two-sided count desyncs.
- `{ followingId: 1, createdAt: -1 }` — Fast query for user's followers list.
- `{ followerId: 1, createdAt: -1 }` — Fast query for user's following list.

#### Extended Post Response Shape
Post objects returned by `getFeed`, `getUserPosts`, and `createPost` are additively enriched:
- `likeCount` (`Number`) — Total likes on the post.
- `likedByMe` (`Boolean`) — Whether the requesting authenticated user has liked this post.
- `commentCount` (`Number`) — Visible top-level comments and replies.
- Raw liker IDs array (`likes`) is strictly suppressed from client payloads.

#### Extended Profile Response Shape
Profile endpoints (`GET /api/users/profile`, `GET /api/users/me`, and `GET /api/users/:id`) are additively enriched:
- `followersCount` (`Number`) — Total users following this user.
- `followingCount` (`Number`) — Total users this user is following.
- `isFollowing` (`Boolean`) — Whether the requesting authenticated user currently follows this user (computed when viewing `/api/users/:id` of another user).

---

### 2. API Endpoints

All endpoints require authentication header: `Authorization: Bearer <token>`. Errors are returned in standard format `{ "message": "error description" }`.

| Method | Endpoint | Auth | Request Body | Description |
|---|---|---|---|---|
| `POST` | `/api/posts/:id/like` | Required (`verifyToken`) | None | Toggles like for current user using atomic `$addToSet` / `$pull`. Returns `{ liked, likeCount }`. |
| `POST` | `/api/posts/:postId/comments` | Required (`verifyToken`) | JSON: `{ "text": "..." }` | Creates a comment (1-300 trimmed chars) and atomically increments `post.commentCount`. |
| `GET` | `/api/posts/:postId/comments` | Required (`verifyToken`) | Query parameters:<br>• `limit` (default: 10, max: 50)<br>• `cursor` (pagination cursor) | Paginated comments for a post (oldest first, excludes `isRemoved: true`). Returns `{ comments, nextCursor, hasMore }`. |
| `DELETE` | `/api/comments/:id` | Required (`verifyToken`) | None | Deletes comment. Only author can delete (403 otherwise). Atomically decrements `post.commentCount`. |
| `POST` | `/api/users/:id/follow` | Required (`verifyToken`) | None | Idempotent follow of target user. Prevents self-follow (400). Returns updated counts and `isFollowing: true`. |
| `DELETE` | `/api/users/:id/follow` | Required (`verifyToken`) | None | Idempotent unfollow of target user. Returns updated counts and `isFollowing: false`. |
| `GET` | `/api/users/:id/followers` | Required (`verifyToken`) | Query parameters:<br>• `limit` (default: 20, max: 50)<br>• `page` (default: 1) | Paginated list of user summaries following target user (sanitized, no emails/passwords). |
| `GET` | `/api/users/:id/following` | Required (`verifyToken`) | Query parameters:<br>• `limit` (default: 20, max: 50)<br>• `page` (default: 1) | Paginated list of user summaries target user is following (sanitized, no emails/passwords). |

---

### 3. Example Responses

##### `POST /api/posts/:id/like` (200 OK)
```json
{
  "liked": true,
  "likeCount": 5
}
```

##### `POST /api/posts/:postId/comments` (201 Created)
```json
{
  "message": "Comment added successfully",
  "comment": {
    "_id": "6724fbad31bc00192a54b395",
    "postId": "6724fa1031bc00192a54b381",
    "authorId": "6724f8d231bc00192a54b370",
    "author": {
      "id": "6724f8d231bc00192a54b370",
      "name": "Jane Doe",
      "profilePhotoUrl": "https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg"
    },
    "text": "Stunning lighting! 🌇",
    "isRemoved": false,
    "createdAt": "2026-11-01T21:45:10.000Z"
  }
}
```

##### `GET /api/posts/:postId/comments?limit=10` (200 OK)
```json
{
  "comments": [
    {
      "_id": "6724fbad31bc00192a54b395",
      "postId": "6724fa1031bc00192a54b381",
      "authorId": "6724f8d231bc00192a54b370",
      "author": {
        "id": "6724f8d231bc00192a54b370",
        "name": "Jane Doe",
        "profilePhotoUrl": "https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg"
      },
      "text": "Stunning lighting! 🌇",
      "isRemoved": false,
      "createdAt": "2026-11-01T21:45:10.000Z"
    }
  ],
  "nextCursor": "6724fbad31bc00192a54b395",
  "hasMore": false
}
```

##### `DELETE /api/comments/:id` (200 OK)
```json
{
  "message": "Comment deleted successfully"
}
```

##### `POST /api/users/:id/follow` (200 OK)
```json
{
  "success": true,
  "message": "User followed successfully",
  "isFollowing": true,
  "followersCount": 12,
  "followingCount": 8
}
```

##### `DELETE /api/users/:id/follow` (200 OK)
```json
{
  "success": true,
  "message": "User unfollowed successfully",
  "isFollowing": false,
  "followersCount": 11,
  "followingCount": 8
}
```

##### `GET /api/users/:id/followers?limit=10&page=1` (200 OK)
```json
{
  "users": [
    {
      "id": "6724f8d231bc00192a54b370",
      "name": "Jane Doe",
      "profilePhotoUrl": "https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg"
    }
  ],
  "total": 1,
  "page": 1,
  "pages": 1,
  "hasMore": false
}
```

---

## Environment Variables

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and set:
```env
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/<dbname>?retryWrites=true&w=majority
JWT_SECRET=your_jwt_secret_here
JWT_EXPIRES_IN=7d
PORT=5000
FRONTEND_URL=http://localhost:5173
ALLOWED_EMAIL_DOMAINS=campus.example

# Cloudinary credentials (required for image uploads)
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

### Frontend (`frontend/.env`)
```env
VITE_API_URL=http://localhost:5000/api
```

---

## How to Run & Test

### Backend
```bash
cd backend
npm install
npm run dev             # Starts backend on http://localhost:5000
npm run seed:admin      # Creates or promotes an admin account from env vars
npm run test:auth       # Runs Auth & Campus Verification tests (B1-B5, AC-01)
npm run test:posts      # Runs Person 2 test suite (11 test suites)
npm run test:engagement # Runs Person 3 test suite & e2e walkthrough (23 tests + walkthrough)
```

### Frontend
```bash
cd frontend
npm install
npm run dev        # Starts Vite dev server on http://localhost:5173
npm run lint       # Runs ESLint (0 errors)
npm run build      # Production build check
```

## Run 1 security and moderation

Public users expose `id`, `name`, `avatar` and `bio`. Profile and Explore responses can add follow counts and state. Author and sender summaries keep `profilePhotoUrl` for compatibility. Your own profile retains contact fields. Discovery searches literal first and last names, caps pages at 50 users and excludes disabled accounts.

Helmet sets response headers. JSON and form bodies have a 100 KB limit. Profile updates via PUT on `/api/users/profile` and `/api/users/me` accept up to 4 MB, including base64 avatars subject to existing image validation.

Report a post once with `spam`, `harassment`, `inappropriate` or `other` and up to 300 optional detail characters. Admins can filter reports by reason and status. Use **Removed posts** on the admin dashboard to restore a post.

### Local checks

Run `npm ci` in each app directory. In `backend`, run `npm test` for every suite. In `frontend`, run `npm run lint` and `npm run build`. Integration tests use Supertest and temporary MongoDB with dummy credentials and mocked external services. No .env or Atlas connection is required. The first run may download a MongoDB binary.

## Run 3 • Member safety and campus notices

The public landing page remains at `/`. Signed-in visitors and the navigation logo go to `/dashboard`. The login, registration and forgot-password pages share an optional animated globe. Its dot grid is sampled from Natural Earth 1:110m land via world-atlas. No map service is required.

### Member access

Set `NODE_ENV=production` and configure `ALLOWED_EMAIL_DOMAINS=campus.example` with the institution's approved domains substituted. The default CampusSettings document takes precedence, including an empty list. Check `GET /api/admin/campus-settings` before deployment. Production ignores wildcard entries and rejects wildcard updates. Restrict admin-issued, limited-use invites to authorized campus members. Both local admission paths still require email verification. Google requires a verified identity and campus admission for new accounts.

Registration and Google create generic `user` members. Existing members keep that role until an administrator confirms Student or Faculty status. Both have identical member access. Only `admin` grants access to administrative endpoints. Profile edits and sign-up inputs cannot grant roles. Public summaries omit roles. Self-authentication still supplies the role for navigation.

Protected requests check the current account every time. Disabling or suspending an account hides its profile, posts, comments, replies, engagement and notifications. Admin accounts and their contributions are hidden from regular members. Moderation tools retain access. A suspension expires at its UTC end instant or when lifted. Neither action clears an independent disable, block or moderation decision.

### API additions

All paths below use the `/api` prefix and a verified member's bearer token. Administrative writes require an admin.

| Method and path | Behavior |
| --- | --- |
| GET /users/preferences | Private list under Profile → Security |
| PUT or DELETE /users/preferences/:kind/:id | Set or clear `block` or `mute`. Blocking removes both follows permanently. Muting suppresses feed content, discussion and alerts in one direction while retaining profile access. |
| PUT /admin/users/:id/role | Assign `student` or `faculty` in the role field |
| PUT or DELETE /admin/users/:id/suspension | Set with reason and future ISO timestamp `until` including timezone, or lift early. The admin directory shows local time. PATCH /admin/users/:id/status remains the indefinite switch. |
| POST or GET /posts/:postId/comments | Optional `parentId` in body or query selects one reply level. Omit for roots. Use limit and cursor. The visible count includes replies. Hidden or removed roots hide their replies. |
| GET /announcements | Read published campus notices under official attribution |
| POST /admin/announcements | Publish plain text with title up to 100 characters and body up to 2,000 |
| PATCH or DELETE /admin/announcements/:id | Edit or remove. Send the current `__v` as `version` to detect a stale edit. |
| GET /media/posts/:id | Retrieve protected WebP with a bearer token. Responses use private, no-store caching. |

Clients reuse the same optional `requestId` for a retried post, comment, reply or announcement creation. Generate a fresh UUID for a new submission. Top-level comments keep the existing post alert. Replies have no additional alert because existing notifications cannot link to an individual thread.

### Image delivery and deployment

Install backend dependencies including Sharp's platform binaries. Keep Cloudinary credentials server-side and enable authenticated image delivery. Multer accepts post JPEG, PNG and WebP up to 5 MiB. Avatars accept these formats and still GIF up to 2 MiB. The decoder checks format, complete bytes and a 20 megapixel ceiling, then strips metadata by re-encoding. New avatars are WebP data in protected profile responses. New post files use Cloudinary authenticated storage. The backend fetches a signed resource and returns bytes to authorized clients. Keep the frontend API base pointed at the backend including `/api`.

Existing public URLs retain their prior exposure. See HANDOFF.md for migration and verification. Run `npm ci` in each app, then `npm test` in backend and `npm run lint` and `npm run build` in frontend. Run `node tests/newsprint.cjs all chromium` and `node tests/newsprint.cjs safety chromium` at the repository root after the browser setup in HANDOFF.md.
