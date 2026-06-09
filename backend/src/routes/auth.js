const express = require('express');
const router = express.Router();

const {
  buildAuthUrl,
  createState,
  exchangeCodeForTokens,
  fetchUserEmail,
  saveConnection,
  listUpcomingMeetings,
  listConnectedUsers,
  getOAuthDebugInfo,
} = require('../services/googleOAuth');

// In-memory state store (dev); use Redis/Firestore in production multi-instance
const pendingStates = new Map();
const STATE_TTL_MS = 10 * 60 * 1000;

function pruneStates() {
  const now = Date.now();
  for (const [key, val] of pendingStates) {
    if (now - val.createdAt > STATE_TTL_MS) pendingStates.delete(key);
  }
}

/**
 * GET /api/auth/google/start
 * Redirect user to Google consent screen to connect calendar.
 */
router.get('/google/start', (req, res) => {
  try {
    pruneStates();
    const state = createState();
    pendingStates.set(state, { createdAt: Date.now() });

    const authUrl = buildAuthUrl(state, {
      forceConsent: req.query.force_consent === '1',
    });
    res.redirect(authUrl);
  } catch (err) {
    res.status(500).json({
      error: err.message,
      hint: 'Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in backend/.env',
      trace_id: req.traceId,
    });
  }
});

/**
 * GET /api/auth/google/callback
 * OAuth redirect handler — saves tokens to Firestore.
 */
router.get('/google/callback', async (req, res) => {
  const traceId = req.traceId;
  const { code, state, error } = req.query;

  if (error) {
    return res.status(400).send(
      `<html><body><h2>OAuth denied</h2><p>${error}</p><p>You must allow calendar access for the passive agent.</p></body></html>`
    );
  }

  // Callback must be opened by Google after consent — not typed/curl'd directly
  if (!code && !state) {
    return res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:2rem;max-width:520px;">
        <h2>OAuth callback — wrong entry point</h2>
        <p>This URL only works after Google redirects you here during sign-in.</p>
        <p><strong>Do not</strong> open or curl <code>/callback</code> directly.</p>
        <p>Start here instead:</p>
        <p><a href="/api/auth/google/start">Connect Google Calendar</a></p>
        <p style="color:#666;font-size:0.9rem;">Use Chrome, signed in as <strong>muttikavi@google.com</strong> (Workspace + Gemini Pro)</p>
      </body></html>
    `);
  }

  if (!state || !pendingStates.has(state)) {
    return res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:2rem;max-width:520px;">
        <h2>Session expired or invalid state</h2>
        <p>OAuth state is missing or the server was restarted since you began sign-in.</p>
        <p><a href="/api/auth/google/start">Start again — Connect Google Calendar</a></p>
        <p style="color:#666;font-size:0.9rem;">trace_id: ${traceId}</p>
      </body></html>
    `);
  }
  pendingStates.delete(state);

  if (!code) {
    return res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:2rem;">
        <h2>Missing authorization code</h2>
        <p>Google did not return a code. <a href="/api/auth/google/start">Try again</a></p>
      </body></html>
    `);
  }

  try {
    const tokens = await exchangeCodeForTokens(code);
    const email = await fetchUserEmail(tokens.access_token);
    await saveConnection(email, tokens);

    const frontend =
      process.env.FRONTEND_URL || 'http://localhost:3000';
    const redirectUrl = `${frontend}/meetings?connected=1&email=${encodeURIComponent(email)}`;
    res.redirect(redirectUrl);
  } catch (err) {
    console.error(`[TRACE ${traceId}] OAuth callback error:`, err.message);
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/auth/google/debug
 * Shows redirect_uri your app sends — copy this into GCP Console if you get redirect_uri_mismatch.
 */
router.get('/google/debug', (req, res) => {
  try {
    res.json({ ...getOAuthDebugInfo(), trace_id: req.traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: req.traceId });
  }
});

/**
 * GET /api/auth/google/status
 * List users who connected calendar.
 */
router.get('/google/status', async (req, res) => {
  try {
    const users = await listConnectedUsers();
    res.json({ connected_users: users, trace_id: req.traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: req.traceId });
  }
});

/**
 * GET /api/auth/google/calendar/events?email=...
 * Upcoming events with Meet links (for passive agent polling).
 */
router.get('/google/calendar/events', async (req, res) => {
  const { email, limit, past_days } = req.query;
  if (!email) {
    return res.status(400).json({
      error: 'Query param email is required (e.g. muttikavi@google.com)',
      trace_id: req.traceId,
    });
  }

  try {
    const pastDays = past_days ? Math.min(parseInt(past_days, 10) || 7, 30) : 0;
    const listOpts = {
      maxResults: Math.min(parseInt(limit, 10) || 20, 50),
    };
    if (pastDays > 0) {
      listOpts.timeMin = new Date(Date.now() - pastDays * 86400000).toISOString();
      listOpts.timeMax = new Date(Date.now() + 14 * 86400000).toISOString();
    }
    const events = await listUpcomingMeetings(email, listOpts);

    if (events === null) {
      return res.status(404).json({
        error: `No calendar connection for ${email}. Visit /api/auth/google/start while signed in as that user.`,
        connect_url: '/api/auth/google/start',
        trace_id: req.traceId,
      });
    }

    const withMeet = events.filter((e) => e.meet_link);
    res.json({
      email,
      total: events.length,
      with_meet_link: withMeet.length,
      events: withMeet,
      trace_id: req.traceId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: req.traceId });
  }
});

module.exports = router;
