// JWT authentication middleware.
// Usage:  router.get('/secret', authRequired, requireRole('admin'), handler)
const jwt = require('jsonwebtoken');
const ApiError = require('../utils/ApiError'); // class export — no destructuring
const config = require('../config');

function authRequired(req, _res, next) {
  // tokens arrive as the Authorization header (every API call) or as a query
  // parameter for direct browser navigation like file downloads (`?token=…`)
  const header = req.headers.authorization || '';
  const token =
    header.startsWith('Bearer ') ? header.slice(7) : (typeof req.query.token === 'string' ? req.query.token : null);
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
