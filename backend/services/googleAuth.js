let customVerifier = null;

function setGoogleTokenVerifier(fn) {
  customVerifier = fn;
}

function resetGoogleTokenVerifier() {
  customVerifier = null;
}

/**
 * Verify a Google OAuth accessToken or idToken against Google's OAuth2 endpoints
 * and ensure the token was issued for this application's GOOGLE_CLIENT_ID.
 *
 * @param {{ idToken?: string, accessToken?: string }} params
 * @returns {Promise<{ googleId: string, email: string, firstName: string, lastName: string, avatar: string }>}
 */
async function verifyGoogleToken({ idToken, accessToken }) {
  if (customVerifier) {
    return customVerifier({ idToken, accessToken });
  }

  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  if (!clientId) {
    const err = new Error('Google Sign-In is not configured on the server.');
    err.statusCode = 503;
    throw err;
  }

  if (typeof idToken === 'string' && idToken.trim()) {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken.trim())}`
    );
    if (!res.ok) {
      const err = new Error('Invalid Google ID token');
      err.statusCode = 401;
      throw err;
    }
    const payload = await res.json();
    const isAudienceValid = payload.aud === clientId || payload.azp === clientId;
    const isVerified = payload.email_verified === true || payload.email_verified === 'true';

    if (!isAudienceValid || !isVerified || !payload.email) {
      const err = new Error('Google token verification failed');
      err.statusCode = 401;
      throw err;
    }

    return {
      googleId: payload.sub,
      email: payload.email.trim().toLowerCase(),
      firstName: payload.given_name || '',
      lastName: payload.family_name || '',
      avatar: payload.picture || '',
    };
  }

  if (typeof accessToken === 'string' && accessToken.trim()) {
    const tokenInfoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken.trim())}`
    );
    if (!tokenInfoRes.ok) {
      const err = new Error('Invalid Google access token');
      err.statusCode = 401;
      throw err;
    }
    const tokenInfo = await tokenInfoRes.json();
    const isAudienceValid = tokenInfo.aud === clientId || tokenInfo.azp === clientId;
    if (!isAudienceValid) {
      const err = new Error('Google token audience mismatch');
      err.statusCode = 401;
      throw err;
    }

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken.trim()}` },
    });
    if (!userInfoRes.ok) {
      const err = new Error('Failed to fetch Google user profile');
      err.statusCode = 401;
      throw err;
    }
    const profile = await userInfoRes.json();
    const isVerified = profile.email_verified === true || profile.email_verified === 'true';
    if (!isVerified || !profile.email) {
      const err = new Error('Google account email is not verified');
      err.statusCode = 401;
      throw err;
    }

    return {
      googleId: profile.sub,
      email: profile.email.trim().toLowerCase(),
      firstName: profile.given_name || '',
      lastName: profile.family_name || '',
      avatar: profile.picture || '',
    };
  }

  const err = new Error('Google token is required');
  err.statusCode = 400;
  throw err;
}

module.exports = {
  verifyGoogleToken,
  setGoogleTokenVerifier,
  resetGoogleTokenVerifier,
};
