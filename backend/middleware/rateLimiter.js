/**
 * Lightweight in-memory fixed-window rate limiter middleware.
 * Tracks requests by client IP (and optional key prefix) without external dependencies.
 */
const activeStores = [];

function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 10, message = 'Too many requests. Please try again later.', keyPrefix = 'rl' } = {}) {
  const hits = new Map();
  activeStores.push(hits);

  const middleware = (req, res, next) => {
    const now = Date.now();
    const clientIp = req.ip || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${clientIp}`;

    // Periodic cleanup when map grows large
    if (hits.size > 5000) {
      for (const [entryKey, entry] of hits.entries()) {
        if (entry.resetAt <= now) {
          hits.delete(entryKey);
        }
      }
    }

    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);

    if (typeof res.setHeader === 'function') {
      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
    }

    if (entry.count > max) {
      if (typeof res.setHeader === 'function') {
        res.setHeader('Retry-After', String(retryAfterSeconds));
      }
      return res.status(429).json({ message });
    }

    return next();
  };

  middleware.reset = () => hits.clear();
  return middleware;
}

function resetAllRateLimiters() {
  for (const store of activeStores) {
    store.clear();
  }
}

module.exports = {
  createRateLimiter,
  resetAllRateLimiters,
};
