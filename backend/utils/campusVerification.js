const crypto = require('crypto');
const CampusSettings = require('../models/CampusSettings');
const InviteCode = require('../models/InviteCode');

const DOMAIN_REGEX = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeDomain(domain) {
  if (typeof domain !== 'string') return '';
  return domain.trim().toLowerCase().replace(/^@+/, '');
}

function isValidDomain(domain) {
  if (typeof domain !== 'string' || !domain || domain === '*') return false;
  return (
    domain.length <= 253 &&
    DOMAIN_REGEX.test(domain) &&
    domain.split('.').every((part) => part.length <= 63 && !part.startsWith('-') && !part.endsWith('-'))
  );
}

function parseEnvDomains() {
  const raw = process.env.ALLOWED_EMAIL_DOMAINS || '';
  return [...new Set(raw.split(',').map(normalizeDomain).filter((d) => d && isValidDomain(d)))];
}

/**
 * Resolve effective campus email domain allowlist and its source.
 * Database CampusSettings takes precedence even when allowedDomains is empty ([]).
 *
 * @returns {Promise<{ allowedDomains: string[], source: 'database'|'environment'|'none' }>}
 */
async function getEffectiveAllowlist() {
  const settings = await CampusSettings.findOne({ key: 'default' }).lean();
  if (settings && Array.isArray(settings.allowedDomains)) {
    const allowedDomains = [
      ...new Set(settings.allowedDomains.map(normalizeDomain).filter(isValidDomain)),
    ];
    return { allowedDomains, source: 'database' };
  }

  const envDomains = parseEnvDomains();
  if (envDomains.length > 0) {
    return { allowedDomains: envDomains, source: 'environment' };
  }

  return { allowedDomains: [], source: 'none' };
}

async function getAllowedDomains() {
  const { allowedDomains } = await getEffectiveAllowlist();
  return allowedDomains;
}

function generateInviteCodeString() {
  return `SWISH-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

function maskInviteCode(code) {
  if (typeof code !== 'string' || !code) return '••••';
  if (code.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, code.length - 4))}${code.slice(-4)}`;
}

/**
 * Verify whether a registering user meets campus verification requirements
 * via either an exact approved campus email domain or a valid admin-issued invite code.
 *
 * @param {{ email: string, inviteCode?: string }} params
 * @returns {Promise<{ verified: boolean, method?: 'domain'|'invite_code', inviteId?: any }>}
 */
async function verifyCampusAccess({ email, inviteCode }) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const emailDomain = EMAIL_REGEX.test(normalizedEmail)
    ? normalizedEmail.split('@')[1]?.toLowerCase().trim()
    : '';
  const allowedDomains = await getAllowedDomains();

  if (emailDomain && allowedDomains.includes(emailDomain)) {
    return { verified: true, method: 'domain' };
  }

  if (typeof inviteCode === 'string' && inviteCode.trim()) {
    const normalizedCode = inviteCode.trim().toUpperCase();
    const now = new Date();
    const invite = await InviteCode.findOne({
      code: normalizedCode,
      isActive: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    }).lean();

    if (invite && invite.usedCount < invite.maxUses) {
      if (invite.allowedEmail && invite.allowedEmail.toLowerCase() !== normalizedEmail) {
        return { verified: false };
      }
      return { verified: true, method: 'invite_code', inviteId: invite._id };
    }
  }

  return { verified: false };
}

/**
 * Atomically consume one use of an invite code (enforcing recipient binding if set).
 * Returns the updated InviteCode doc, or null if invalid, expired, revoked, wrong recipient, or exhausted.
 */
async function consumeInviteCode(inviteId, email) {
  const now = new Date();
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return InviteCode.findOneAndUpdate(
    {
      _id: inviteId,
      isActive: true,
      $and: [
        { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
        {
          $or: [
            { allowedEmail: null },
            { allowedEmail: '' },
            { allowedEmail: { $exists: false } },
            ...(normalizedEmail ? [{ allowedEmail: normalizedEmail }] : []),
          ],
        },
      ],
      $expr: { $lt: ['$usedCount', '$maxUses'] },
    },
    { $inc: { usedCount: 1 } },
    { returnDocument: 'after' }
  );
}

/**
 * Roll back one invite code use if account creation or OTP delivery fails.
 */
async function releaseInviteCode(inviteId) {
  if (!inviteId) return null;
  return InviteCode.findOneAndUpdate(
    { _id: inviteId, usedCount: { $gt: 0 } },
    { $inc: { usedCount: -1 } },
    { returnDocument: 'after' }
  );
}

module.exports = {
  normalizeDomain,
  isValidDomain,
  getEffectiveAllowlist,
  getAllowedDomains,
  generateInviteCodeString,
  maskInviteCode,
  verifyCampusAccess,
  consumeInviteCode,
  releaseInviteCode,
};
