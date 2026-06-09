require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const morgan  = require('morgan');

const { tracingMiddleware }       = require('./middleware/tracing');
const { getCircuitBreakerStatus, getGeminiConfig } = require('./services/gemini');
const { getDlpConfig } = require('./services/dlp');
const { startWorkspaceEventsPullListener } = require('./services/workspaceEvents');

const analystRoutes       = require('./routes/analyst');
const signalsRoutes       = require('./routes/signals');
const opportunitiesRoutes = require('./routes/opportunities');
const notificationsRoutes = require('./routes/notifications');
const dashboardRoutes     = require('./routes/dashboard');
const meetingsRoutes      = require('./routes/meetings');
const authRoutes          = require('./routes/auth');

const app  = express();
const PORT = process.env.PORT || 5000;

// Allow frontend, Chrome extension (Meet Live Agent), and server-to-server (no Origin)
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:3000',
].filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (origin.startsWith('chrome-extension://')) return true;
  return allowedOrigins.some((o) => origin.startsWith(o));
}

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors({
  origin: (origin, cb) => {
    if (isAllowedOrigin(origin)) return cb(null, true);
    cb(new Error(`CORS: origin ${origin} not allowed`));
  },
}));
app.use(express.json({ limit: '1mb' }));   // reject payloads over 1MB
app.use(morgan('dev'));
app.use(tracingMiddleware);                // attach trace_id to every request

// ── Health check (includes circuit breaker status) ───────────────────────────
app.get('/health', (req, res) => {
  const cb = getCircuitBreakerStatus();
  res.json({
    status:          'ok',
    timestamp:       new Date().toISOString(),
    trace_id:        req.traceId,
    circuit_breaker: cb,
    gemini: getGeminiConfig(),
    dlp: getDlpConfig(),
  });
});

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/analyst',       analystRoutes);
app.use('/api/signals',       signalsRoutes);
app.use('/api/opportunities', opportunitiesRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/dashboard',     dashboardRoutes);
app.use('/api/meetings',      meetingsRoutes);
app.use('/api/auth',          authRoutes);

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(`[TRACE ${req.traceId}]`, err.stack);
  res.status(err.status || 500).json({
    error:    err.message || 'Internal Server Error',
    trace_id: req.traceId,
  });
});

app.listen(PORT, () => {
  const g = getGeminiConfig();
  console.log(`API running on http://localhost:${PORT}`);
  if (g.project_id) {
    console.log(`Gemini project: ${g.project_id} (model: ${g.primary_model})`);
  } else if (g.api_key_set) {
    console.log(`Gemini model: ${g.primary_model}`);
  } else {
    console.warn('GEMINI_API_KEY not set — AI features disabled');
  }

  if (process.env.WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION) {
    startWorkspaceEventsPullListener();
  }
});
