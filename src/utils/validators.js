// Small validation helpers shared by the service modules.
const ApiError = require('./ApiError');

function requireFields(body, fields) {
  const missing = fields.filter((f) => body?.[f] === undefined || body?.[f] === '');
  if (missing.length) throw new ApiError(400, `Missing required field(s): ${missing.join(', ')}`);
}

function requireEmail(value) {
  if (!/^\S+@\S+\.\S+$/.test(value || '')) throw new ApiError(400, 'Not a valid email address');
}

module.exports = { requireFields, requireEmail };
