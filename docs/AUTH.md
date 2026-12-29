# Swish Portal — Authentication, Campus Verification & Email Security

## Overview

Authentication in Swish Portal combines strict campus admission (approved email domains or admin-issued invite codes), email OTP activation, new-device login approval ("was this you?"), password strength enforcement, Google Sign-In, Cloudflare Turnstile, and rate limiting.

---

## 1. Data Models

### `User` (`backend/models/User.js`)
- `email`: String (required, unique, lowercase, trimmed)
- `passwordHash`: String (required for `local` authProvider, bcrypt 12 rounds, stripped by `toJSON()`)
- `authProvider`: `'local' | 'google'` (default `'local'`)
- `googleId`: String (sparse)
- `role`: `'user' | 'student' | 'faculty' | 'moderator' | 'admin'` (public registration & OAuth always set `'user'`; `student`/`faculty` are assigned by an admin)
- `isDisabled`: Boolean (default `false`)
- `suspension`: `{ until, reason, by }` (stripped by `toJSON()`)
- `isEmailVerified`: Boolean (default `false`; unverified users cannot log in or access protected routes)
- `verificationMethod`: `'domain' | 'invite_code' | 'seed'`
- `emailOtpHash`, `emailOtpExpire`, `emailOtpAttempts`, `emailOtpLastSentAt`: Hashed 6-digit OTP (10-minute TTL, max 5 wrong attempts, 60-second resend cooldown; stripped by `toJSON()`)
- `existingSignupWarningSentAt`: Timestamp for rate-limiting duplicate-signup warning emails (max 1 per hour; stripped by `toJSON()`)
- `trustedDevices`: Array of `{ deviceHash, label, lastUsedAt }` (max 10; cleared on password reset; stripped by `toJSON()`)
- `loginApprovalTimestamps`: Array of Dates used to cap approval emails at 3 per hour per account (stripped by `toJSON()`)

### `CampusSettings` (`backend/models/CampusSettings.js`)
- Singleton (`key: 'default'`) storing `allowedDomains: [String]` and `updatedBy`.
- **Precedence:** If a `CampusSettings` document exists in MongoDB with an `allowedDomains` array (even if empty `[]`), it **always** takes precedence over `ALLOWED_EMAIL_DOMAINS` in `.env`.
- **Wildcard Rejection:** `*` is rejected in all environments (`isValidDomain` and `verifyCampusAccess`). Exact normalized domain matching is enforced (subdomains or similar suffixes like `evilcampus.edu` do not match `campus.edu`).
- **No Configured Domains:** If neither database settings nor `ALLOWED_EMAIL_DOMAINS` contain valid domains (`source: 'none'` or empty `[]`), domain-based sign-up is refused (`403`) and only valid admin-issued invite codes can register.

### `InviteCode` (`backend/models/InviteCode.js`)
- `code`: String (required, unique, uppercase, trimmed)
- `allowedEmail`: String | null (optional normalized recipient email; when set, only that email can redeem the invite)
- `note`: String (optional admin note, max 200 chars)
- `maxUses`: Number (1–100, default `1`)
- `usedCount`: Number (atomically incremented on claim; rolled back via `releaseInviteCode` if account creation or OTP email fails)
- `isActive`: Boolean (default `true`; `false` when revoked)
- `expiresAt`: Date | null (new invites default to **48 hours** from creation; legacy invites with `allowedEmail: null` and `expiresAt: null` are explicitly supported)

### `LoginApproval` (`backend/models/LoginApproval.js`)
- `userId`, `tokenHash`, `pollIdHash`, `deviceHash`, `deviceLabel`, `ipAddress`, `status` (`'pending' | 'approved' | 'denied' | 'consumed'`), `expiresAt` (10-minute MongoDB TTL index).

---

## 2. Endpoints

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public (10/15m, Turnstile) | Validates email format, password strength, and exact campus domain or invite code (`403` otherwise). Stores unverified user (or replaces unverified signup), sends 6-digit OTP, and always returns `202` with generic message. Existing verified accounts are never modified and receive a warning email (max 1/hour). |
| `POST` | `/api/auth/verify-email` | Public (10/15m) | Verifies 6-digit OTP (`email`, `code`), verifies campus eligibility if non-invite, marks `isEmailVerified: true`, trusts current device, returns `{ token, user }`. Wrong/expired/used/locked codes return `400`. |
| `POST` | `/api/auth/resend-code` | Public (5/15m + 60s, Turnstile) | Sends a fresh 6-digit OTP with a 60-second per-account cooldown (`429`). |
| `POST` | `/api/auth/login` | Public (10/15m, Turnstile) | Rejects disabled, suspended, or unverified (`403`) accounts. If `LOGIN_APPROVAL !== 'false'` and device is unknown, emails owner Approve/Deny links (max 3/hour) and returns `202` `{ requiresApproval: true, pollId }` with no JWT. |
| `POST` | `/api/auth/google` | Public (10/15m) | Verifies Google `accessToken` or `idToken` against `GOOGLE_CLIENT_ID`, enforces campus domain / invite code for new and existing unverified accounts, trusts device, and returns `{ token, user }`. |
| `POST` | `/api/auth/login-approval` | Public (15/15m) | Accepts `{ token, action: 'approve' \| 'deny' }`. Single-use, 10-minute TTL. Approving trusts the device; denying blocks login. |
| `POST` | `/api/auth/login-status` | Public (120/15m) | Polled by waiting login screen with `{ pollId }`. Issues JWT **once** when approved (`consumed` immediately). |
| `POST` | `/api/auth/forgot-password` | Public (5/15m, Turnstile) | Emails reset link if account exists; always returns `200` with generic message and never exposes token. |
| `POST` | `/api/auth/reset-password/:token` | Public (5/15m) | Resets password and clears `trustedDevices`. |
| `GET` | `/api/auth/me` | Protected (`verifyToken`) | Returns current verified, non-disabled, non-suspended user. |
| `PUT` | `/api/auth/change-password` | Protected (`verifyToken`) | Changes password for authenticated user. |
| `GET` | `/api/admin/campus-settings` | Admin (`verifyToken` + `requireRole('admin')`) | Returns `{ allowedDomains, source }` (`'database' \| 'environment' \| 'none'`). |
| `PUT` | `/api/admin/campus-settings` | Admin (`verifyToken` + `requireRole('admin')`) | Updates `CampusSettings.allowedDomains` (rejects `*` and malformed domains; `[]` sets invite-only mode). |
| `GET` | `/api/admin/invite-codes` | Admin (`verifyToken` + `requireRole('admin')`) | Lists invites with masked `codePreview` (never exposes raw codes in list responses). |
| `POST` | `/api/admin/invite-codes` | Admin (`verifyToken` + `requireRole('admin')`) | Creates an invite (defaults: `maxUses: 1`, `expiresInHours: 48`, optional `allowedEmail` and `note`). Returns raw `code` once to the issuing admin. |
| `PATCH` | `/api/admin/invite-codes/:id/revoke` | Admin (`verifyToken` + `requireRole('admin')`) | Deactivates an invite (`isActive: false`). |

---

## 3. Environment Variables (`backend/.env.example`)

- `JWT_SECRET` (required at startup)
- `FRONTEND_URL` (CORS allowlist & email link base URL)
- `ALLOWED_EMAIL_DOMAINS` (comma-separated campus domains; optional fallback when DB `CampusSettings` has not been set; never use `*`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`
- `MAIL_DEV_LOG` (`true` logs non-sensitive delivery notice locally in non-production; never logs codes or tokens)
- `LOGIN_APPROVAL` (`true` by default / recommended in production; set `false` only for local/CI testing)
- `GOOGLE_CLIENT_ID` (backend) and `VITE_GOOGLE_CLIENT_ID` (frontend)
- `TURNSTILE_SECRET_KEY` (backend) and `VITE_TURNSTILE_SITE_KEY` (frontend)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME` (for `npm run seed:admin`)

---

## 3.5 Administrator Access & Teammate Invitation Guide

1. **Create the Initial Administrator Safely (No Default Credentials):**
   - Set `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` (8+ characters with uppercase, lowercase, and a number) in `backend/.env`.
   - Run `cd backend && npm run seed:admin` — this creates or promotes that specific account with `role: 'admin'` and `isEmailVerified: true`. Public registration and OAuth never grant admin privileges.
2. **Sign In & Open Campus Management:**
   - An existing admin signs in at `/login` (with new-device approval if `LOGIN_APPROVAL=true`), then opens **Admin** in the top navigation bar (`/admin`) and scrolls to **Campus Management**.
3. **Generate & Revoke Invitations:**
   - Under **Generate Temporary Invitation**, enter the teammate's **Recipient Email** (recommended), keep `Max Uses = 1` and `Expires In = 48` hours (default), and click **Generate Invitation**.
   - Copy the one-time secret code shown in the green box and share it privately with the teammate. The **Invitations** list masks all codes (`••••XXXX`).
   - To cancel an unused/active invite, click **Revoke** next to it in the **Invitations** list.
4. **How Teammates From Different Colleges Register:**
   - **Email + OTP:** Open `/register`, enter their email, password, and the **Invite Code**, submit, then enter the 6-digit verification code sent to their email on `/verify-email`.
   - **Google Sign-In:** On `/login`, click **"External email? Enter an invite code for Google sign-in"**, enter the invite code, and click **Continue with Google**.

---

## 4. Existing Account Audit (Read-Only)

Aggregate read-only check performed on the configured development database (no personal data accessed or modified):
- **Total users:** 7 (`5` verified, `2` unverified/legacy, `0` disabled)
- **By verificationMethod:** `domain`: 5, `seed`: 1, `null` (legacy): 1
- **By role:** `admin`: 1, `user`: 6
- **By authProvider:** `local`: 4, `google`: 2, `null` (legacy): 1
- **CampusSettings in DB:** not set (`hasDbCampusSettings: false`); **InviteCodes:** 0

**Recommended Review Process:**
1. Set the official campus domain(s) in **Admin Dashboard → Campus Management** (or `PUT /api/admin/campus-settings`) before opening registration.
2. Run a read-only aggregation by email domain (`$split` on `@`) to count any non-campus accounts admitted under past settings.
3. For ineligible/unverified accounts, an admin should review and disable or remove them via Admin User Management, and issue temporary 48-hour recipient-bound invite codes for approved external teammates.

---

## 5. Known Security Limit

- **Compromised mailbox:** If an attacker also controls the account owner's email inbox, email OTP codes and email-based login approval links do not protect the account. Only **Sign in with Google** (OAuth) or an **authenticator app (TOTP)** protects against a compromised mailbox.

---

## 6. Verification & What Was Not Tested

- **Automated Backend Suites (`cd backend && npm test`):** All 16 suites run offline with Supertest and temporary `mongodb-memory-server` (SMTP, Google OAuth, Turnstile, and Cloudinary mocked).
- **Playwright Browser Suites (Chromium):** `node tests/newsprint.cjs all chromium`, `node tests/newsprint.cjs safety chromium`, and `node tests/campus_ui.cjs` run against the local Express + `mongodb-memory-server` build with mocked external providers.
- **Live External Providers:** Real Gmail SMTP, live Google OAuth popup, live Cloudflare Turnstile challenge, and physical mobile device checks require configured production/staging credentials.
