// minimal in-memory rate limiter (no dependency) — per IP, fixed window.
// Used on the credential endpoints so password guessing can't run wild.
const attempts = new Map(); // ip -> { count, resetAt }

function bruteGuard({ windowMs, max }) {
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = attempts.get(ip);
    if (!entry || entry.resetAt < now) {
      entry = { count: 0, resetAt: now + windowMs };
      attempts.set(ip, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const seconds = Math.ceil((entry.resetAt - now) / 1000);
      return res.status(429).json({ error: `Too many attempts — try again in ${seconds}s` });
    }
    next();
  };
}

module.exports = { bruteGuard };
