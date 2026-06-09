/**
 * In-browser Meet live agent — insert draft rows; latest draft wins for UI.
 */
const { v4: uuidv4 } = require('uuid');
const { normalizeMeetingTitle } = require('../templates/meetIntelligenceEmail');
const { runQuery, insertRows, DATASET } = require('./bigquery');

const LIVE_SOURCE = 'meet-live-agent';
const SEGMENT_SEP = '\n\n--- Call segment ---\n\n';

function parsePayload(rawPayload) {
  try {
    return typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload || {};
  } catch {
    return {};
  }
}

function parseSegments(rawPayload) {
  const p = parsePayload(rawPayload);
  return Array.isArray(p?.segments) ? p.segments : [];
}

function isDraftRow(row) {
  if (!row) return false;
  const status = parsePayload(row.raw_payload)?.session_status;
  return status === 'draft' || status === undefined;
}

async function getLatestLiveIngest(meetingId, { draftsOnly = false } = {}) {
  const rows = await runQuery(
    `SELECT ingest_id, transcript, raw_payload, received_at, title, organizer_email
     FROM ${DATASET}.meeting_ingest_events
     WHERE meeting_id = @meeting_id AND source = @source
     ORDER BY received_at DESC
     LIMIT 10`,
    { meeting_id: meetingId, source: LIVE_SOURCE }
  );
  if (!draftsOnly) return rows[0] || null;
  return rows.find((r) => isDraftRow(r)) || null;
}

async function getLatestDraftIngest(meetingId) {
  return getLatestLiveIngest(meetingId, { draftsOnly: true });
}

/** Archived view: finalized sessions only (skip in-progress drafts). */
async function getMergedTranscript(meetingId) {
  const rows = await runQuery(
    `SELECT transcript, received_at, source, raw_payload
     FROM ${DATASET}.meeting_ingest_events
     WHERE meeting_id = @meeting_id
       AND transcript IS NOT NULL
       AND LENGTH(TRIM(transcript)) > 0
     ORDER BY received_at ASC`,
    { meeting_id: meetingId }
  );

  const parts = [];
  for (const r of rows) {
    if (r.source === LIVE_SOURCE) {
      const payload = parsePayload(r.raw_payload);
      if (payload.session_status === 'draft') continue;
    }
    const t = (r.transcript || '').trim();
    if (!t) continue;
    const last = parts[parts.length - 1];
    if (last === t) continue;
    if (last && (t.startsWith(last) || last.startsWith(t))) {
      parts[parts.length - 1] = t.length >= last.length ? t : last;
      continue;
    }
    parts.push(t);
  }
  return parts.join(SEGMENT_SEP);
}

/** Active draft for Live Agent UI — not full archive. */
async function getAgentDisplayTranscript(meetingId) {
  const latest = await getLatestDraftIngest(meetingId);
  if (!latest) {
    return { transcript: '', is_draft: false, ingest_id: null };
  }
  return {
    transcript: latest.transcript || '',
    is_draft: true,
    ingest_id: latest.ingest_id,
  };
}

/**
 * Sync full transcript for a meeting (client holds accumulated text).
 * Uses INSERT (BigQuery load job) — reliable; latest row is source of truth.
 */
async function syncLiveSession({
  meeting_id,
  transcript,
  title,
  organizer_email,
  participants = [],
  calendar_roster = null,
  meeting_start_at = null,
  meeting_end_at = null,
  new_segment = false,
  new_session = false,
  segment_label,
  finalize = false,
  trace_id,
}) {
  const trimmed = (transcript || '').trim();

  if (!finalize && !trimmed && !new_session) {
    return { row: null, segments: [], previous_ingest_id: null, skipped: true };
  }

  const latest = await getLatestLiveIngest(meeting_id);
  const latestDraft = isDraftRow(latest) ? latest : null;
  const now = new Date().toISOString();

  let finalText = trimmed;
  let segments = latest && !new_session ? parseSegments(latest.raw_payload) : [];

  if (
    new_segment &&
    latest?.transcript?.trim() &&
    !new_session &&
    !isDraftRow(latest)
  ) {
    const prev = latest.transcript.trim();
    if (!trimmed.startsWith(prev)) {
      finalText = prev + SEGMENT_SEP + (segment_label ? `[${segment_label}]\n` : '') + trimmed;
    }
    segments = [
      ...segments,
      {
        at: now,
        label: segment_label || 'resumed',
        char_count: trimmed.length,
      },
    ];
  } else if (segment_label && segments.length === 0) {
    segments.push({ at: now, label: segment_label, char_count: trimmed.length });
  }

  const roster = calendar_roster || {};
  const hostEmail = roster.host?.email || organizer_email || latest?.organizer_email || null;
  const participantEmails = roster.participant_emails?.length
    ? roster.participant_emails
    : (Array.isArray(participants) && participants.length
        ? participants.map((p) => (typeof p === 'string' ? p : p.email)).filter(Boolean)
        : []);

  const session_status = finalize ? 'finalized' : 'draft';
  const row = {
    ingest_id: uuidv4(),
    meeting_id,
    platform: 'google_meet',
    opportunity_id: null,
    transcript: finalText,
    title: normalizeMeetingTitle(title || latest?.title || null),
    organizer_email: hostEmail,
    meeting_start_at: meeting_start_at || roster.start || null,
    meeting_end_at: meeting_end_at || roster.end || null,
    participants: participantEmails,
    source: LIVE_SOURCE,
    raw_payload: JSON.stringify({
      segments,
      last_sync_at: now,
      char_count: finalText.length,
      session_status,
      new_session: !!new_session,
      supersedes: new_session && latestDraft ? latestDraft.ingest_id : null,
      sync_email: roster.sync_email || organizer_email || null,
      calendar_roster: roster.host || roster.participants?.length ? roster : null,
      calendar_metadata: roster.event_id || roster.description
        ? {
            event_id: roster.event_id || null,
            meeting_id: roster.meeting_id || null,
            description: roster.description || null,
            duration_minutes: roster.duration_minutes ?? null,
            duration_label: roster.duration_label || null,
            host_email: roster.host_email || hostEmail || null,
            meet_link: roster.meet_link || null,
          }
        : null,
    }),
    received_at: now,
    trace_id: trace_id || null,
  };

  await insertRows('meeting_ingest_events', [row]);
  return {
    row,
    segments,
    previous_ingest_id: latest?.ingest_id || null,
    skipped: false,
  };
}

module.exports = {
  LIVE_SOURCE,
  SEGMENT_SEP,
  getLatestLiveIngest,
  getLatestDraftIngest,
  getMergedTranscript,
  getAgentDisplayTranscript,
  syncLiveSession,
};
