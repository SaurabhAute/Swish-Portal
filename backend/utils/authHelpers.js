const crypto = require('crypto');

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const EXISTING_WARNING_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour
const LOGIN_APPROVAL_TTL_MS = 10 * 60 * 1000; // 10 minutes
const LOGIN_APPROVAL_MAX_PER_HOUR = 3;
const MAX_TRUSTED_DEVICES = 10;

function hashSha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function safeHashEqual(hashA, hashB) {
  if (typeof hashA !== 'string' || typeof hashB !== 'string') return false;
  if (hashA.length !== hashB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(hashA, 'utf8'), Buffer.from(hashB, 'utf8'));
}

function generateOtpCode() {
  return crypto.randomInt(100000, 1000000).toString();
}

function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'Unknown';
}

function parseDeviceLabel(userAgent = '') {
  const ua = String(userAgent);
  let browser = 'Unknown browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} on ${os}`;
}

function getDeviceInfo(req) {
  const deviceId = req.headers?.['x-device-id'];
  const userAgent = req.headers?.['user-agent'] || '';
  const acceptLang = req.headers?.['accept-language'] || '';
  const rawFingerprint =
    typeof deviceId === 'string' && deviceId.trim()
      ? `id:${deviceId.trim()}|ua:${userAgent}`
      : `ua:${userAgent}|lang:${acceptLang}`;

  return {
    deviceHash: hashSha256(rawFingerprint),
    deviceLabel: parseDeviceLabel(userAgent),
  };
}

function isTrustedDevice(user, deviceHash) {
  if (!user || !Array.isArray(user.trustedDevices)) return false;
  return user.trustedDevices.some((d) => d.deviceHash === deviceHash);
}

function addTrustedDevice(user, deviceHash, deviceLabel) {
  if (!user) return;
  if (!Array.isArray(user.trustedDevices)) {
    user.trustedDevices = [];
  }
  const existing = user.trustedDevices.find((d) => d.deviceHash === deviceHash);
  if (existing) {
    existing.lastUsedAt = new Date();
    if (deviceLabel) existing.label = deviceLabel;
    return;
  }
  user.trustedDevices.push({
    deviceHash,
    label: deviceLabel || 'Unknown device',
    lastUsedAt: new Date(),
  });
  if (user.trustedDevices.length > MAX_TRUSTED_DEVICES) {
    user.trustedDevices = user.trustedDevices.slice(-MAX_TRUSTED_DEVICES);
  }
}

function getFrontendBaseUrl() {
  const raw = process.env.FRONTEND_URL || 'http://localhost:5173';
  return raw.split(',')[0].trim().replace(/\/+$/, '');
}

module.exports = {
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  EXISTING_WARNING_COOLDOWN_MS,
  LOGIN_APPROVAL_TTL_MS,
  LOGIN_APPROVAL_MAX_PER_HOUR,
  hashSha256,
  safeHashEqual,
  generateOtpCode,
  getClientIp,
  getDeviceInfo,
  isTrustedDevice,
  addTrustedDevice,
  getFrontendBaseUrl,
};
