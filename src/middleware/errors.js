// Central error handling — services throw ApiError, this formats the response.
const ApiError = require('../utils/ApiError');

function errorHandler(err, _req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message });
  }
  // body-parser rejections must read like a portal message, not a stack trace
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That upload is too large — remove a photo or take smaller ones' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The upload was cut off or damaged — try again' });
  }
  console.error('[error]', err);
  res.status(500).json({ error: 'Something went wrong on the server' });
}

function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

module.exports = { errorHandler, notFound };
