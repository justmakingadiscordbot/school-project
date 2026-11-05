// JWT authentication middleware.
// Usage:  router.get('/secret', authRequired, requireRole('admin'), handler)
const jwt = require('jsonwebtoken');
const ApiError = require('../utils/ApiError'); // class export — no destructuring
const config = require('../config');

function authRequired(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new ApiError(401, 'Authentication required'));
  try {
    req.user = jwt.verify(token, config.jwtSecret); // { id, role, name }
    next();
  } catch {
    next(new ApiError(401, 'Invalid or expired session — log in again'));
  }
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user?.role)) {
      return next(new ApiError(403, `Only ${roles.join(' / ')} accounts can do this`));
    }
    next();
  };
}

module.exports = { authRequired, requireRole };
