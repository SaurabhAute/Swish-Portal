const crypto = require('crypto');
const CampusSettings = require('../models/CampusSettings');
const InviteCode = require('../models/InviteCode');

const DOMAIN_REGEX = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

function normalizeDomain(domain) {
  if (typeof domain !== 'string') return '';
  return domain.trim().toLowerCase().replace(/^@+/, '');
}

function isValidDomain(domain) {
  return (domain === '*' && process.env.NODE_ENV !== 'production') ||
    (domain.length <= 253 && DOMAIN_REGEX.test(domain) && domain.split('.').every(part => part.length <= 63 && !part.startsWith('-') && !part.endsWith('-')));
}

function parseEnvDomains() {
  const raw = process.env.ALLOWED_EMAIL_DOMAINS || '';
  return raw
    .split(',')
    .map(normalizeDomain)
    .filter((d) => d && isValidDomain(d));
}

async function getAllowedDomains() {
  const settings = await CampusSettings.findOne({ key: 'default' }).lean();
  if (settings && Array.isArray(settings.allowedDomains)) {
    return settings.allowedDomains.map(normalizeDomain).filter(isValidDomain);
  }
  return parseEnvDomains();
}

function generateInviteCodeString() {
  return `SWISH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

/**
 * Verify whether a registering user meets campus verification requirements
 * via either an allowed campus email domain or a valid admin-issued invite code.
 *
 * @param {{ email: string, inviteCode?: string }} params
 * @returns {Promise<{ verified: boolean, method?: 'domain'|'invite_code', inviteId?: any }>}
 */
async function verifyCampusAccess({ email, inviteCode }) {
  const emailDomain = typeof email === 'string' && /^[^@\s]+@[^@\s]+$/.test(email) ? email.split('@')[1]?.toLowerCase().trim() : '';
  const allowedDomains = await getAllowedDomains();

  if (allowedDomains.includes('*') || (emailDomain && allowedDomains.includes(emailDomain))) {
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
      return { verified: true, method: 'invite_code', inviteId: invite._id };
    }
  }

  return { verified: false };
}

/**
 * Atomically consume one use of an invite code.
 * Returns the updated InviteCode doc, or null if no uses remain.
 */
async function consumeInviteCode(inviteId) {
  const now = new Date();
  return InviteCode.findOneAndUpdate(
    {
      _id: inviteId,
      isActive: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      $expr: { $lt: ['$usedCount', '$maxUses'] },
    },
    { $inc: { usedCount: 1 } },
    { returnDocument: 'after' }
  );
}

module.exports = {
  normalizeDomain,
  isValidDomain,
  getAllowedDomains,
  generateInviteCodeString,
  verifyCampusAccess,
  consumeInviteCode,
};
