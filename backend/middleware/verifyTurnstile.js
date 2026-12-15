const { getClientIp } = require('../utils/authHelpers');

let customVerifier = null;

function setTurnstileVerifier(fn) {
  customVerifier = fn;
}

function resetTurnstileVerifier() {
  customVerifier = null;
}

async function verifyTurnstileToken(token, remoteIp) {
  if (customVerifier) {
    return customVerifier(token, remoteIp);
  }

  const secret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    return { success: true, skipped: true };
  }

  const body = new URLSearchParams({
    secret,
    response: token,
    ...(remoteIp && remoteIp !== 'Unknown' ? { remoteip: remoteIp } : {}),
  });

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    return { success: false };
  }

  return res.json();
}

/**
 * Express middleware that enforces Cloudflare Turnstile when TURNSTILE_SECRET_KEY is configured.
 * If TURNSTILE_SECRET_KEY is empty, it is a no-op so local dev and offline tests work without keys.
 */
async function verifyTurnstile(req, res, next) {
  try {
    const secret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
    if (!secret && !customVerifier) {
      return next();
    }

    const token = typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken.trim() : '';
    if (!token) {
      return res.status(400).json({ message: 'Please complete the human verification check.' });
    }

    const result = await verifyTurnstileToken(token, getClientIp(req));
    if (!result?.success) {
      return res.status(403).json({ message: 'Human verification failed. Please try again.' });
    }

    return next();
  } catch (error) {
    console.error('Turnstile verification error:', error.message);
    return res.status(503).json({ message: 'Verification service unavailable. Please try again.' });
  }
}

module.exports = {
  verifyTurnstile,
  verifyTurnstileToken,
  setTurnstileVerifier,
  resetTurnstileVerifier,
};
