// Structured request logger — small custom module (no extra dependency).
const METHOD_COLORS = { GET: '\x1b[36m', POST: '\x1b[32m', PATCH: '\x1b[33m', DELETE: '\x1b[31m' };

function logger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const color = METHOD_COLORS[req.method] || '\x1b[0m';
    console.log(`${color}${req.method}\x1b[0m ${req.originalUrl} → ${res.statusCode} ${ms.toFixed(1)}ms`);
  });
  next();
}

module.exports = { logger };
