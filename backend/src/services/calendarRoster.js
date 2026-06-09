/**
 * Resolve Meet host + participants from Google Calendar API.
 */
const {
  listUpcomingMeetings,
  getCalendarEvent,
  extractMeetCodeFromLink,
  listConnectedUsers,
  getValidAccessToken,
} = require('./googleOAuth');

const MEET_CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i;

function isMeetCode(id) {
  return !!id && MEET_CODE_RE.test(String(id));
}

async function getConnectedCalendarEmails(preferredEmail) {
  const emails = [];
  if (preferredEmail) emails.push(preferredEmail);
  try {
    const users = await listConnectedUsers();
    for (const u of users) {
      const e = typeof u === 'string' ? u : u.email;
      if (e) emails.push(e);
    }
  } catch {
    /* optional */
  }
  if (process.env.DEFAULT_CALENDAR_EMAIL) emails.push(process.env.DEFAULT_CALENDAR_EMAIL);
  return [...new Set(emails.filter(Boolean))];
}

async function findCalendarEventByMeetCode(calendarEmail, meetCode, { pastDays = 30, futureDays = 7 } = {}) {
  if (!calendarEmail || !meetCode) return null;
  const now = new Date();
  const events = await listUpcomingMeetings(calendarEmail, {
    maxResults: 100,
    timeMin: new Date(now.getTime() - pastDays * 86400000).toISOString(),
    timeMax: new Date(now.getTime() + futureDays * 86400000).toISOString(),
  });
  if (!events?.length) return null;
  const code = String(meetCode).toLowerCase();
  return events.find((e) => e.meet_link && e.meet_link.toLowerCase().includes(code)) || null;
}

async function findCalendarEventByTitle(calendarEmail, title) {
  if (!calendarEmail || !title) return null;
  const events = await listUpcomingMeetings(calendarEmail, {
    maxResults: 100,
    timeMin: new Date(Date.now() - 30 * 86400000).toISOString(),
    timeMax: new Date(Date.now() + 7 * 86400000).toISOString(),
  });
  if (!events?.length) return null;
  const needle = String(title).trim().toLowerCase();
  return events.find((e) => e.summary && e.summary.trim().toLowerCase() === needle) || null;
}

/** Try every connected calendar account; prefer google_calendar roster. */
async function lookupCalendarRoster({
  calendarEmails,
  eventId,
  meetLink,
  meetCode,
  title,
}) {
  const emails = [...new Set((calendarEmails || []).filter(Boolean))];
  const code = meetCode || extractMeetCodeFromLink(meetLink) || (isMeetCode(eventId) ? eventId : null);
  const calEventId = eventId && !isMeetCode(eventId) ? eventId : null;

  for (const calendarEmail of emails) {
    if (calEventId) {
      const event = await getCalendarEvent(calendarEmail, calEventId);
      if (event) return buildRosterFromEvent(event);
    }
    if (code) {
      const event = await findCalendarEventByMeetCode(calendarEmail, code);
      if (event) return buildRosterFromEvent(event);
    }
    if (title) {
      const event = await findCalendarEventByTitle(calendarEmail, title);
      if (event) return buildRosterFromEvent(event);
    }
  }
  return null;
}

function normalizeProvidedParticipants(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((p) => {
      if (typeof p === 'string') {
        return { email: p, name: p.split('@')[0], role: 'participant', response: null };
      }
      if (p?.email) {
        return {
          email: p.email,
          name: p.name || p.displayName || p.email.split('@')[0],
          role: p.role || 'participant',
          response: p.response || null,
        };
      }
      return null;
    })
    .filter(Boolean);
}

function buildRosterFromEvent(event) {
  if (!event) return null;
  const host = event.host || (event.organizer
    ? { email: event.organizer, name: event.organizer_name || event.organizer.split('@')[0], role: 'host' }
    : null);
  const participants = event.participants?.length
    ? event.participants
    : (event.attendees || []).map((email) => ({
        email,
        name: email.split('@')[0],
        role: email === host?.email ? 'host' : 'participant',
        response: null,
      }));

  return {
    source: 'google_calendar',
    event_id: event.event_id || null,
    meeting_id: event.meeting_id || extractMeetCodeFromLink(event.meet_link) || null,
    title: event.summary || null,
    description: event.description || null,
    location: event.location || null,
    start: event.start || null,
    end: event.end || null,
    duration_minutes: event.duration_minutes ?? null,
    duration_seconds: event.duration_seconds ?? null,
    duration_label: event.duration_label || null,
    host_email: event.host_email || host?.email || event.organizer || null,
    host,
    participants,
    participant_emails: participants.map((p) => p.email),
    meet_link: event.meet_link || null,
    html_link: event.html_link || null,
  };
}

/**
 * Fetch full Calendar metadata by event_id, meet code, or meet link.
 */
async function getCalendarMeetingMetadata({
  calendarEmail,
  eventId,
  meetCode,
  meetLink,
  title,
}) {
  const calendarEmails = await getConnectedCalendarEmails(calendarEmail);
  if (!calendarEmails.length) {
    return { found: false, error: 'calendarEmail is required' };
  }

  const code = meetCode || extractMeetCodeFromLink(meetLink);
  const roster = await lookupCalendarRoster({
    calendarEmails,
    eventId,
    meetLink,
    meetCode: code,
    title,
  });

  if (!roster) {
    return {
      found: false,
      calendar_email: calendarEmails[0],
      event_id: eventId || null,
      meeting_id: code || null,
    };
  }

  return {
    found: true,
    calendar_email: calendarEmails[0],
    ...roster,
    summary: roster.title,
    organizer: roster.host_email,
    organizer_name: roster.host?.name || null,
    attendees: roster.participant_emails,
  };
}

function buildClientRoster({ eventId, providedHost, normalized }) {
  const host = providedHost?.email
    ? {
        email: providedHost.email,
        name: providedHost.name || providedHost.email.split('@')[0],
        role: 'host',
        response: providedHost.response || null,
      }
    : normalized.find((p) => p.role === 'host') || null;
  const participants = normalized.length ? normalized : host ? [host] : [];
  return {
    source: 'client',
    event_id: eventId && !isMeetCode(eventId) ? eventId : null,
    meeting_id: isMeetCode(eventId) ? eventId : null,
    host,
    participants,
    participant_emails: participants.map((p) => p.email),
  };
}

async function resolveMeetingRoster({
  calendarEmail,
  eventId,
  meetLink,
  title,
  organizerEmail,
  host: providedHost,
  participants: providedParticipants,
}) {
  const calendarEmails = await getConnectedCalendarEmails(calendarEmail);
  const meetCode = isMeetCode(eventId) ? eventId : extractMeetCodeFromLink(meetLink);

  // 1) Google Calendar is source of truth for host + participants
  const fromCalendar = await lookupCalendarRoster({
    calendarEmails,
    eventId,
    meetLink,
    meetCode,
    title,
  });
  if (fromCalendar) return fromCalendar;

  const normalized = normalizeProvidedParticipants(providedParticipants);
  const hasClientRoster =
    (providedHost?.email && normalized.length > 1) ||
    normalized.filter((p) => p.role !== 'host').length > 0;

  // 2) Client sent full roster from Meetings page (host + participants)
  if (hasClientRoster) {
    return buildClientRoster({ eventId, providedHost, normalized });
  }

  // 3) Explicit calendar organizer only — never treat OAuth login email as host
  if (organizerEmail && organizerEmail !== calendarEmail) {
    const host = {
      email: organizerEmail,
      name: organizerEmail.split('@')[0],
      role: 'host',
      response: null,
    };
    const participants = normalized.length ? normalized : [host];
    return {
      source: 'organizer_only',
      event_id: eventId && !isMeetCode(eventId) ? eventId : null,
      meeting_id: meetCode || null,
      host,
      participants,
      participant_emails: participants.map((p) => p.email),
    };
  }

  if (providedHost?.email || normalized.length) {
    return buildClientRoster({ eventId, providedHost, normalized });
  }

  return {
    source: 'unknown',
    event_id: eventId && !isMeetCode(eventId) ? eventId : null,
    meeting_id: meetCode || null,
    host: null,
    participants: [],
    participant_emails: [],
  };
}

/** Fresh roster for intelligence + email — re-queries Calendar when possible. */
async function resolveRosterForIngest(ingest) {
  let payload = {};
  try {
    payload = JSON.parse(ingest.raw_payload || '{}');
  } catch {
    payload = {};
  }

  const stored = payload.calendar_roster || {};
  const calendarEmails = await getConnectedCalendarEmails(
    payload.sync_email || ingest.organizer_email || process.env.DEFAULT_CALENDAR_EMAIL
  );
  const meetLink = stored.meet_link || payload.calendar_metadata?.meet_link || null;
  const meetCode = stored.meeting_id || (isMeetCode(ingest.meeting_id) ? ingest.meeting_id : null);
  const eventId = !isMeetCode(ingest.meeting_id) ? ingest.meeting_id : stored.event_id || null;

  const fromCalendar = await lookupCalendarRoster({
    calendarEmails,
    eventId,
    meetLink: meetLink || (meetCode ? `https://meet.google.com/${meetCode}` : null),
    meetCode,
    title: ingest.title,
  });
  if (fromCalendar) return fromCalendar;

  if (stored.source === 'google_calendar' && stored.host?.email) return stored;
  if (stored.source === 'client' && stored.participants?.length > 1) return stored;

  return getMeetingContextFromIngest(ingest);
}

function formatRosterForPrompt(context = {}) {
  const lines = [];
  if (context.title) lines.push(`Meeting title: ${context.title}`);

  if (context.pii_safe) {
    if (context.host?.label) {
      lines.push(`Host / organizer: ${context.host.label} (${context.host.role || 'host'})`);
    }
    const others = (context.participants || []).filter((p) => p.role !== 'host');
    if (others.length) {
      lines.push(
        'Participants:',
        ...others.map((p) => `- ${p.label || p.role} (${p.role || 'participant'})`)
      );
    }
    return lines.length ? lines.join('\n') : '';
  }

  if (context.host?.name || context.host?.email) {
    lines.push(`Host / organizer: ${context.host.name || context.host.email} (${context.host.email || 'unknown'})`);
  } else if (context.organizer_email) {
    lines.push(`Host / organizer: ${context.organizer_email}`);
  }
  const others = (context.participants || []).filter(
    (p) => p.email && p.email !== context.host?.email && p.role !== 'host'
  );
  if (others.length) {
    lines.push(
      'Participants:',
      ...others.map((p) => `- ${p.name || p.email} (${p.email})`)
    );
  }
  return lines.length ? lines.join('\n') : '';
}

function getMeetingContextFromIngest(ingest) {
  let payload = {};
  try {
    payload = JSON.parse(ingest.raw_payload || '{}');
  } catch {
    payload = {};
  }

  const roster = payload.calendar_roster || {};
  const host = roster.host || (ingest.organizer_email
    ? { email: ingest.organizer_email, name: ingest.organizer_email.split('@')[0], role: 'host' }
    : null);

  let participants = roster.participants || [];
  if (!participants.length && Array.isArray(ingest.participants)) {
    participants = ingest.participants.map((email) => ({
      email,
      name: String(email).split('@')[0],
      role: email === host?.email ? 'host' : 'participant',
    }));
  }

  return {
    title: ingest.title,
    organizer_email: ingest.organizer_email,
    host,
    participants,
    roster_source: roster.source || payload.roster_source || null,
  };
}

function parseAlertsJson(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) return { alerts: parsed, speaker_analysis: [], roster: null };
    return {
      alerts: parsed.alerts || [],
      speaker_analysis: parsed.speaker_analysis || [],
      roster: parsed.roster || null,
    };
  } catch {
    return { alerts: [], speaker_analysis: [], roster: null };
  }
}

/** Find calendar event by meet code across all connected OAuth accounts. */
async function findCalendarEventAcrossAccounts(meetCode, preferredEmail) {
  if (!meetCode) return null;
  const emails = await getConnectedCalendarEmails(preferredEmail);
  for (const calendarEmail of emails) {
    const event = await findCalendarEventByMeetCode(calendarEmail, meetCode);
    if (event) return { event, calendarEmail };
  }
  return null;
}

/**
 * Gemini notes / transcripts are saved to the meeting host's Drive.
 * Resolve host from Calendar, then build OAuth account order (host first).
 */
async function resolveHostDriveFetchPlan({
  calendarEmail,
  eventId,
  meetLink,
  title,
} = {}) {
  const calendarEmails = await getConnectedCalendarEmails(calendarEmail);
  const meetCode = isMeetCode(eventId) ? eventId : extractMeetCodeFromLink(meetLink);
  const roster = await lookupCalendarRoster({
    calendarEmails,
    eventId,
    meetLink,
    meetCode,
    title,
  });
  const hostEmail = roster?.host_email || roster?.host?.email || null;
  const tryOrder = [];

  if (hostEmail && (await getValidAccessToken(hostEmail))) {
    tryOrder.push(hostEmail);
  }
  for (const e of calendarEmails) {
    if (!tryOrder.includes(e) && (await getValidAccessToken(e))) {
      tryOrder.push(e);
    }
  }

  return { hostEmail, roster, tryOrder, meetCode, calendarEmails };
}

module.exports = {
  isMeetCode,
  findCalendarEventByMeetCode,
  findCalendarEventAcrossAccounts,
  getCalendarMeetingMetadata,
  getConnectedCalendarEmails,
  lookupCalendarRoster,
  resolveMeetingRoster,
  resolveHostDriveFetchPlan,
  resolveRosterForIngest,
  formatRosterForPrompt,
  getMeetingContextFromIngest,
  parseAlertsJson,
  buildRosterFromEvent,
};
