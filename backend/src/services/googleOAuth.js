/**
 * Google OAuth 2.0 for Calendar read access (passive Meet agent — Phase 1).
 * Tokens stored in Firestore collection `calendar_connections`.
 */
const crypto = require('crypto');
const tokenStore = require('./tokenStore');

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
  // Google-only transcript fetch (Drive Meet notes / Meet API) — re-run /api/auth/google/start after adding
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/meetings.space.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'openid',
  'email',
  'profile',
].join(' ');

function getOAuthConfig() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_OAUTH_REDIRECT_URI ||
    `http://localhost:${process.env.PORT || 5000}/api/auth/google/callback`;

  if (!clientId || !clientSecret) {
    throw new Error(
      'Missing GOOGLE_OAUTH_CLIENT_ID or GOOGLE_OAUTH_CLIENT_SECRET in .env'
    );
  }

  return { clientId, clientSecret, redirectUri };
}

/** Dev helper: exact values that must match Google Cloud Console */
function getOAuthDebugInfo() {
  const { clientId, redirectUri } = getOAuthConfig();
  return {
    client_id: clientId,
    redirect_uri: redirectUri,
    redirect_uri_console_hint:
      'Clients → your Web client → Authorized redirect URIs — must match redirect_uri exactly',
  };
}

function buildAuthUrl(state, { forceConsent = false } = {}) {
  const { clientId, redirectUri } = getOAuthConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    state,
  });
  // Only force consent when adding scopes; otherwise Google reuses existing grant
  if (forceConsent) params.set('prompt', 'consent');
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

function createState() {
  return crypto.randomBytes(24).toString('hex');
}

async function exchangeCodeForTokens(code) {
  const { clientId, clientSecret, redirectUri } = getOAuthConfig();

  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.error || 'Token exchange failed');
  }
  return data;
}

async function refreshAccessToken(refreshToken) {
  const { clientId, clientSecret } = getOAuthConfig();

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.error || 'Token refresh failed');
  }
  return data;
}

async function fetchUserEmail(accessToken) {
  const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch user info');
  return data.email;
}

async function saveConnection(email, tokens) {
  const expiryMs = tokens.expires_in
    ? Date.now() + tokens.expires_in * 1000
    : null;

  const doc = {
    email,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token || null,
    expiry_date: expiryMs,
    scope: tokens.scope || SCOPES,
    updated_at: new Date().toISOString(),
  };

  await tokenStore.saveConnection(doc);
  return doc;
}

async function getConnection(email) {
  return tokenStore.getConnection(email);
}

async function getValidAccessToken(email) {
  const conn = await getConnection(email);
  if (!conn) return null;

  const bufferMs = 60_000;
  if (conn.expiry_date && conn.expiry_date > Date.now() + bufferMs) {
    return conn.access_token;
  }

  if (!conn.refresh_token) {
    throw new Error(`Calendar token expired for ${email}. Re-connect via /api/auth/google/start`);
  }

  const refreshed = await refreshAccessToken(conn.refresh_token);
  await saveConnection(email, {
    ...refreshed,
    refresh_token: refreshed.refresh_token || conn.refresh_token,
  });
  return refreshed.access_token;
}

function extractMeetCodeFromLink(meetLink) {
  if (!meetLink) return null;
  const m = String(meetLink).match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  return m ? m[1].toLowerCase() : null;
}

function computeEventDuration(startIso, endIso) {
  const startMs = startIso ? new Date(startIso).getTime() : NaN;
  const endMs = endIso ? new Date(endIso).getTime() : NaN;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { duration_minutes: null, duration_seconds: null, duration_label: null };
  }
  const durationSeconds = Math.round((endMs - startMs) / 1000);
  const durationMinutes = Math.round(durationSeconds / 60);
  const hours = Math.floor(durationMinutes / 60);
  const mins = durationMinutes % 60;
  const duration_label = hours > 0
    ? (mins > 0 ? `${hours}h ${mins}m` : `${hours}h`)
    : `${durationMinutes} min`;
  return { duration_minutes: durationMinutes, duration_seconds: durationSeconds, duration_label };
}

/**
 * List upcoming calendar events with Google Meet links.
 */
function mapAttendee(a, organizerEmail) {
  if (!a?.email) return null;
  if (String(a.email).endsWith('@resource.calendar.google.com')) return null;
  const isOrganizer = a.organizer || a.email === organizerEmail;
  return {
    email: a.email,
    name: a.displayName || a.email.split('@')[0],
    role: isOrganizer ? 'host' : 'participant',
    response: a.responseStatus || null,
  };
}

function mapCalendarEvent(ev) {
  const organizerEmail = ev.organizer?.email || null;
  const organizerName = ev.organizer?.displayName || organizerEmail?.split('@')[0] || 'Host';
  const participants = (ev.attendees || [])
    .map((a) => mapAttendee(a, organizerEmail))
    .filter(Boolean);

  let host = participants.find((p) => p.role === 'host');
  if (!host && organizerEmail) {
    host = { email: organizerEmail, name: organizerName, role: 'host', response: null };
    if (!participants.some((p) => p.email === organizerEmail)) {
      participants.unshift(host);
    }
  }

  const start = ev.start?.dateTime || ev.start?.date || null;
  const end = ev.end?.dateTime || ev.end?.date || null;
  const meet_link =
    ev.hangoutLink ||
    ev.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri ||
    null;
  const duration = computeEventDuration(start, end);

  return {
    event_id: ev.id,
    meeting_id: extractMeetCodeFromLink(meet_link),
    summary: ev.summary || null,
    description: ev.description || null,
    location: ev.location || null,
    status: ev.status || null,
    start,
    end,
    ...duration,
    organizer: organizerEmail,
    organizer_name: organizerName,
    host_email: host?.email || organizerEmail || null,
    host: host || null,
    attendees: participants.map((p) => p.email),
    participants,
    meet_link,
    html_link: ev.htmlLink || null,
    created: ev.created || null,
    updated: ev.updated || null,
  };
}

async function getCalendarEvent(calendarEmail, eventId) {
  if (!calendarEmail || !eventId) return null;
  const accessToken = await getValidAccessToken(calendarEmail);
  if (!accessToken) return null;

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = await res.json();
  if (!res.ok) return null;
  return mapCalendarEvent(data);
}

async function listUpcomingMeetings(email, { maxResults = 20, timeMin, timeMax } = {}) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) return null;

  const params = new URLSearchParams({
    maxResults: String(maxResults),
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: timeMin || new Date().toISOString(),
  });
  if (timeMax) params.set('timeMax', timeMax);

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || 'Calendar API request failed');
  }

  return (data.items || []).map(mapCalendarEvent);
}

async function listConnectedUsers() {
  return tokenStore.listConnectedUsers();
}

module.exports = {
  buildAuthUrl,
  createState,
  exchangeCodeForTokens,
  fetchUserEmail,
  saveConnection,
  getConnection,
  getValidAccessToken,
  listUpcomingMeetings,
  getCalendarEvent,
  listConnectedUsers,
  getOAuthDebugInfo,
  SCOPES,
  mapCalendarEvent,
  extractMeetCodeFromLink,
  computeEventDuration,
};
