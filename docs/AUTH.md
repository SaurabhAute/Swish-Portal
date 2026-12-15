# Swish Portal — Authentication, Email OTP & New-Device Approval

## Overview

Authentication in Swish Portal combines campus verification, email OTP activation, new-device login approval ("was this you?"), password strength enforcement, and rate limiting.

---

## 1. Data Models

### `User` (`backend/models/User.js`)
- `email`: String (required, unique, lowercase, trimmed)
- `passwordHash`: String (required, bcrypt 12 rounds, stripped by `toJSON()`)
- `role`: `'user' | 'admin' | 'moderator'` (public registration always sets `'user'`)
- `isDisabled`: Boolean (default `false`)
- `isEmailVerified`: Boolean (default `false`; unverified users cannot log in or access protected routes)
- `verificationMethod`: `'domain' | 'invite_code' | 'seed'`
- `emailOtpHash`, `emailOtpExpire`, `emailOtpAttempts`, `emailOtpLastSentAt`: Hashed 6-digit OTP (10-minute TTL, max 5 wrong attempts, 60-second resend cooldown; stripped by `toJSON()`)
- `existingSignupWarningSentAt`: Timestamp for rate-limiting duplicate-signup warning emails (max 1 per hour; stripped by `toJSON()`)
- `trustedDevices`: Array of `{ deviceHash, label, lastUsedAt }` (max 10; cleared on password reset; stripped by `toJSON()`)
- `loginApprovalTimestamps`: Array of Dates used to cap approval emails at 3 per hour per account (stripped by `toJSON()`)

### `LoginApproval` (`backend/models/LoginApproval.js`)
- `userId`: ObjectId ref `'User'`
- `tokenHash`: SHA-256 hash of single-use email approval/deny token
- `pollIdHash`: SHA-256 hash of browser polling ID
- `deviceHash`, `deviceLabel`, `ipAddress`: Request metadata shown to the owner
- `status`: `'pending' | 'approved' | 'denied' | 'consumed'`
- `expiresAt`: Date (10-minute TTL with MongoDB TTL index)

### `CampusSettings` & `InviteCode`
- `CampusSettings` (`backend/models/CampusSettings.js`): singleton (`key: 'default'`) storing `allowedDomains`.
- `InviteCode` (`backend/models/InviteCode.js`): admin-issued invite codes (`code`, `maxUses`, `usedCount`, `isActive`, `expiresAt`).

---

## 2. Endpoints

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public (10/15m) | Validates campus domain/invite code, stores unverified user (or replaces unverified signup), sends 6-digit OTP. Always returns `202` with generic message. Existing verified accounts are never modified and receive a warning email (max 1/hour). |
| `POST` | `/api/auth/verify-email` | Public (10/15m) | Verifies 6-digit OTP (`email`, `code`), marks `isEmailVerified: true`, trusts current device, returns `{ token, user }`. Wrong/expired/used/locked codes return the same `400` error. |
| `POST` | `/api/auth/resend-code` | Public (5/15m + 60s) | Sends a fresh 6-digit OTP with a 60-second per-account cooldown (`429`). |
| `POST` | `/api/auth/login` | Public (10/15m) | Rejects unverified (`403`) or disabled (`403`) accounts. If `LOGIN_APPROVAL !== 'false'` and device is unknown, emails owner Approve/Deny links (max 3/hour) and returns `202` `{ requiresApproval: true, pollId }` with no JWT. |
| `POST` | `/api/auth/google` | Public (10/15m) | Verifies Google `accessToken` or `idToken` against `GOOGLE_CLIENT_ID`, enforces campus domain / invite code for new users, trusts device, and returns `{ token, user }`. |
| `POST` | `/api/auth/login-approval` | Public (15/15m) | Accepts `{ token, action: 'approve' \| 'deny' }`. Single-use, 10-minute TTL. Approving trusts the device; denying blocks login. |
| `POST` | `/api/auth/login-status` | Public (120/15m) | Polled by waiting login screen with `{ pollId }`. Issues JWT **once** when approved (`consumed` immediately). |
| `POST` | `/api/auth/forgot-password` | Public (5/15m) | Emails reset link if account exists; always returns `200` with generic message and never exposes token. |
| `POST` | `/api/auth/reset-password/:token` | Public (5/15m) | Resets password and clears `trustedDevices`. |
| `GET` | `/api/auth/me` | Protected (`verifyToken`) | Returns current verified user. |
| `PUT` | `/api/auth/change-password` | Protected (`verifyToken`) | Changes password for authenticated user. |

---

## 3. Environment Variables (`backend/.env.example`)

- `JWT_SECRET` (required at startup)
- `FRONTEND_URL` (CORS allowlist & email link base URL)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`
- `MAIL_DEV_LOG` (`true` logs non-sensitive delivery notice locally in non-production; never logs codes or tokens)
- `LOGIN_APPROVAL` (`true` by default; set `false` for local testing only)
- `GOOGLE_CLIENT_ID` (backend) and `VITE_GOOGLE_CLIENT_ID` (frontend) for "Continue with Google"
- `TURNSTILE_SECRET_KEY` (backend) and `VITE_TURNSTILE_SITE_KEY` (frontend) for Cloudflare Turnstile bot protection on Register, Login, Resend Code, and Forgot Password (optional; skipped when unset)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME` (for `npm run seed:admin`)

---

## 4. Known Security Limit

- **Compromised mailbox:** If an attacker also controls the account owner's email inbox, email OTP codes and email-based login approval links do not protect the account. Only **Sign in with Google** (OAuth) or an **authenticator app (TOTP)** protects against a compromised mailbox.

---

## 5. What Was Not Tested

- **Real SMTP email delivery** (Gmail App Password / Resend) — all tests used a mocked `nodemailer` transport.
- **Real MongoDB Atlas database** — `backend/tests/auth.test.js` runs offline against mocked Mongoose models (`week2_person1.test.js` requires a live `MONGO_URI` and was not run).
- **End-to-end browser UI flow** for `/register` -> `/verify-email`, `/login` polling, and `/approve-login` — verified via `eslint` and `vite build`, not live browser clicks.
- **Sign in with Google live OAuth popup** — backend `POST /api/auth/google` was tested offline with a mocked token verifier; live Google OAuth requires `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`.
- **Cloudflare Turnstile live widget & Cloudflare Proxy / WAF** — Turnstile middleware (`verifyTurnstile`) was tested offline with a mocked verifier; live challenge & WAF require Cloudflare Dashboard setup (`TURNSTILE_SECRET_KEY`, `VITE_TURNSTILE_SITE_KEY`, and proxied custom domain).
- **Authenticator app (TOTP)** — not implemented.
