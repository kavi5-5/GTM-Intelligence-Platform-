/**
 * Workspace Events → Pub/Sub → fetch transcript (Drive / Meet API) → BigQuery → Gemini → email.
 */
const { v4: uuidv4 } = require('uuid');
const { getValidAccessToken } = require('./googleOAuth');
const {
  autoFetchWithRetryForMeeting,
  fetchTranscriptByResourceName,
  fetchConferenceRecord,
} = require('./googleAutoFetch');
const {
  resolveMeetingRoster,
  findCalendarEventAcrossAccounts,
  resolveHostDriveFetchPlan,
} = require('./calendarRoster');
const { validateMeetingIngestPayload } = require('../middleware/validate');
const { processIngestIntelligence } = require('./intelligencePipeline');
const { isAllowedForMeeting } = require('./meetingPermissions');
const { notifyHostAfterIntelligence } = require('./sellerNotifications');
const { runQuery, insertRows, DATASET } = require('./bigquery');

const DRIVE_FETCH_DELAY_MS = Number(process.env.WORKSPACE_DRIVE_FETCH_DELAY_MS) || 180000;

async function getLatestIngest(meetingId) {
  const rows = await runQuery(
    `SELECT ingest_id, source, received_at FROM ${DATASET}.meeting_ingest_events
     WHERE meeting_id = @meeting_id AND source != 'diagnostic-script'
     ORDER BY received_at DESC LIMIT 1`,
    { meeting_id: meetingId }
  );
  return rows[0] || null;
}

async function findCalendarEventForMeetCode(preferredEmail, meetCode) {
  const hit = await findCalendarEventAcrossAccounts(meetCode, preferredEmail);
  return hit?.event || null;
}

async function resolveFetchContext(preferredEmail, { meetCode, calEvent }) {
  const event = calEvent || (meetCode ? await findCalendarEventForMeetCode(preferredEmail, meetCode) : null);
  const plan = await resolveHostDriveFetchPlan({
    calendarEmail: preferredEmail,
    eventId: event?.event_id,
    meetLink: event?.meet_link || (meetCode ? `https://meet.google.com/${meetCode}` : null),
    title: event?.summary,
  });
  const driveEmail = plan.hostEmail && plan.tryOrder.includes(plan.hostEmail)
    ? plan.hostEmail
    : plan.tryOrder[0] || preferredEmail;
  return { event, plan, driveEmail };
}

async function storeWorkspaceIngest({
  meeting_id,
  transcript,
  title,
  email,
  meeting_end_at,
  source,
  meet_link,
  raw_payload,
  traceId,
}) {
  const validation = validateMeetingIngestPayload({ meeting_id, transcript });
  if (!validation.valid) {
    return { ok: false, reason: validation.error };
  }

  const existing = await getLatestIngest(meeting_id);
  if (existing && existing.received_at) {
    const ageMs = Date.now() - new Date(existing.received_at).getTime();
    if (ageMs < 3600000 && existing.source?.includes('workspace')) {
      return { ok: false, reason: 'already_ingested_recently', ingest_id: existing.ingest_id };
    }
  }

  const roster = await resolveMeetingRoster({
    calendarEmail: email,
    eventId: meeting_id,
    meetLink: meet_link,
    organizerEmail: email,
  });

  const now = new Date().toISOString();
  const row = {
    ingest_id: uuidv4(),
    meeting_id,
    platform: 'google_meet',
    opportunity_id: null,
    transcript,
    title: title || roster.title || null,
    organizer_email: roster.host?.email || email || null,
    meeting_end_at: meeting_end_at || now,
    participants: roster.participant_emails || [],
    source: source || 'workspace-events-drive',
    raw_payload: JSON.stringify({
      ...(raw_payload || {}),
      calendar_roster: roster,
      workspace_event: true,
    }),
    received_at: now,
    trace_id: traceId,
  };

  await insertRows('meeting_ingest_events', [row]);
  return { ok: true, row };
}

async function runIntelligenceAndNotify(ingest, traceId) {
  const intel = await processIngestIntelligence(ingest, traceId);
  let notify = { delivered: 0 };
  if (!intel.skipped && intel.alerts?.length) {
    notify = await notifyHostAfterIntelligence({ ingest, intel, traceId, send: true });
  }
  return { intel, notify };
}

/**
 * After conference ended — wait briefly, then pull Gemini doc from Drive / Meet API.
 */
async function handleConferenceEnded(email, conferenceRecordName, traceId) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) {
    return { ok: false, reason: 'oauth_not_connected', email };
  }

  const record = await fetchConferenceRecord(accessToken, conferenceRecordName);
  const meetCode = record.meet_code;
  const { event: calEvent, plan, driveEmail } = await resolveFetchContext(email, { meetCode });

  const meeting_id = calEvent?.event_id || meetCode || conferenceRecordName;
  const meet_link = calEvent?.meet_link || (meetCode ? `https://meet.google.com/${meetCode}` : null);
  const title = calEvent?.summary || null;
  const meeting_end_at = record.end_time || new Date().toISOString();

  if (DRIVE_FETCH_DELAY_MS > 0) {
    await new Promise((r) => setTimeout(r, Math.min(DRIVE_FETCH_DELAY_MS, 300000)));
  }

  if (!isAllowedForMeeting({ meeting_id, meet_link })) {
    return {
      ok: false,
      reason: 'host_consent_required',
      meeting_id,
      meet_link,
      hint: 'Host must Allow transcript in the Meet Live Agent for this call.',
    };
  }

  const result = await autoFetchWithRetryForMeeting(
    driveEmail,
    { meeting_id, meet_link, title, meeting_end_at, meeting_only: true },
    {
      attempts: Number(process.env.WORKSPACE_FETCH_ATTEMPTS) || 8,
      delayMs: Number(process.env.WORKSPACE_FETCH_DELAY_SEC) * 1000 || 60000,
    }
  );

  if (!result.found) {
    return {
      ok: false,
      reason: result.reason || 'transcript_not_ready',
      meeting_id,
      meet_link,
      steps_tried: result.steps_tried,
    };
  }

  const stored = await storeWorkspaceIngest({
    meeting_id,
    transcript: result.transcript,
    title: title || result.drive_file_name,
    email,
    meeting_end_at,
    source: `workspace-events-${result.source || 'drive'}`,
    meet_link,
    raw_payload: {
      conference_record: conferenceRecordName,
      drive_link: result.drive_link,
      drive_account: result.drive_account,
      host_email: plan.hostEmail || result.host_email,
      event_type: 'google.workspace.meet.conference.v2.ended',
      steps_tried: result.steps_tried,
    },
    traceId,
  });

  if (!stored.ok) return stored;

  const pipeline = await runIntelligenceAndNotify(stored.row, traceId);
  return {
    ok: true,
    ingest_id: stored.row.ingest_id,
    source: result.source,
    drive_link: result.drive_link,
    meeting_id,
    ...pipeline,
  };
}

/**
 * Transcript file generated — fetch directly from Meet API, fallback to Drive.
 */
async function handleTranscriptFileGenerated(email, transcriptResourceName, traceId) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) {
    return { ok: false, reason: 'oauth_not_connected', email };
  }

  let transcriptText = null;
  let source = 'workspace-events-meet-api';
  let driveAccount = null;
  const direct = await fetchTranscriptByResourceName(accessToken, transcriptResourceName);
  if (direct.found) {
    transcriptText = direct.transcript;
    source = direct.source || source;
  }

  const conferenceRecordName = transcriptResourceName.split('/transcripts/')[0];
  const record = await fetchConferenceRecord(accessToken, conferenceRecordName);
  const meetCode = record.meet_code;
  const { event: calEvent, plan, driveEmail } = await resolveFetchContext(email, { meetCode });
  const meeting_id = calEvent?.event_id || meetCode || conferenceRecordName;
  const meet_link = calEvent?.meet_link || (meetCode ? `https://meet.google.com/${meetCode}` : null);
  const title = calEvent?.summary || null;

  if (!transcriptText) {
    if (!isAllowedForMeeting({ meeting_id, meet_link })) {
      return {
        ok: false,
        reason: 'host_consent_required',
        meeting_id,
        meet_link,
      };
    }
    const fallback = await autoFetchWithRetryForMeeting(driveEmail, {
      meeting_id,
      meet_link,
      title,
      meeting_end_at: record.end_time,
      meeting_only: true,
    });
    if (!fallback.found) {
      return { ok: false, reason: 'transcript_resource_empty_and_drive_miss', transcriptResourceName };
    }
    transcriptText = fallback.transcript;
    source = `workspace-events-${fallback.source}`;
    driveAccount = fallback.drive_account;
  }

  const stored = await storeWorkspaceIngest({
    meeting_id,
    transcript: transcriptText,
    title,
    email: driveEmail || email,
    meeting_end_at: record.end_time,
    source,
    meet_link,
    raw_payload: {
      conference_record: conferenceRecordName,
      transcript_resource: transcriptResourceName,
      drive_account: driveAccount,
      host_email: plan.hostEmail,
      event_type: 'google.workspace.meet.transcript.v2.fileGenerated',
    },
    traceId,
  });

  if (!stored.ok) return stored;

  const pipeline = await runIntelligenceAndNotify(stored.row, traceId);
  return {
    ok: true,
    ingest_id: stored.row.ingest_id,
    meeting_id,
    meet_code: meetCode,
    ...pipeline,
  };
}

module.exports = {
  handleConferenceEnded,
  handleTranscriptFileGenerated,
  findCalendarEventForMeetCode,
  storeWorkspaceIngest,
};
