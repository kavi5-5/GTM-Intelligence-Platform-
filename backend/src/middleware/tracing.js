/**
 * Trace ID Middleware
 * Generates a unique trace_id at L0 (entry point) and attaches it
 * to every request. All downstream layers read req.traceId so every
 * log entry, BigQuery row, and error can be correlated back to one
 * original request.
 *
 * Format: TRC-<timestamp-ms>-<random-6-hex>
 * Example: TRC-1715680000000-a3f9c2
 */
const { v4: uuidv4 } = require('uuid');

function tracingMiddleware(req, res, next) {
  // Accept incoming trace ID from upstream (e.g. Cloud Workflows)
  // or generate a new one at this entry point
  req.traceId = req.headers['x-trace-id'] || generateTraceId();

  // Expose trace ID in response headers for client debugging
  res.setHeader('x-trace-id', req.traceId);

  // Log every request with its trace ID
  console.info(`[TRACE ${req.traceId}] ${req.method} ${req.path}`);

  next();
}

function generateTraceId() {
  const ts  = Date.now();
  const rnd = uuidv4().replace(/-/g, '').slice(0, 6);
  return `TRC-${ts}-${rnd}`;
}

module.exports = { tracingMiddleware, generateTraceId };
