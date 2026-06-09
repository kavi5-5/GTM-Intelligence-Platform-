/**
 * Passive Google Meet agent — Phase 1
 *
 * Flow:
 *   1. Calendar sync (OAuth) → meeting_agent_jobs (scheduled)
 *   2. External agent joins Meet + captures transcript (Recall / manual / Workspace)
 *   3. Webhook → passive-ingest (L0 BigQuery)
 *
 * Google does not expose a simple public "bot joins Gmail Meet" API.
 * Use MEET_AGENT_PROVIDER=google_native | manual | google_workspace
 */
const { v4: uuidv4 } = require('uuid');
const { listUpcomingMeetings } = require('./googleOAuth');
const { insertRows, runQuery, DATASET } = require('./bigquery');

const TABLE = 'meeting_agent_jobs';

function getProvider() {
  return process.env.MEET_AGENT_PROVIDER || 'manual';
}

/**
 * Sync calendar Meet events into agent job queue.
 */
async function syncCalendarJobs(email, { maxResults = 30 } = {}) {
  const events = await listUpcomingMeetings(email, { maxResults });
  if (events === null) {
    throw new Error(`No calendar connection for ${email}. Run /api/auth/google/start first.`);
  }

  const withMeet = events.filter((e) => e.meet_link);
  const now = new Date().toISOString();
  const rows = withMeet.map((ev) => ({
    job_id: uuidv4(),
    meeting_id: ev.event_id,
    calendar_email: email,
    title: ev.summary || 'Untitled',
    meet_link: ev.meet_link,
    meeting_start_at: ev.start ? new Date(ev.start).toISOString() : null,
    meeting_end_at: ev.end ? new Date(ev.end).toISOString() : null,
    participants: ev.attendees || [],
    organizer_email: ev.organizer || email,
    status: 'scheduled',
    agent_provider: getProvider(),
    created_at: now,
    updated_at: now,
  }));

  if (rows.length > 0) {
    await insertRows(TABLE, rows);
  }

  return {
    email,
    provider: getProvider(),
    synced: rows.length,
    jobs: rows.map((r) => ({
      job_id: r.job_id,
      meeting_id: r.meeting_id,
      title: r.title,
      meet_link: r.meet_link,
      meeting_start_at: r.meeting_start_at,
      status: r.status,
    })),
  };
}

async function listJobs({ email, status, limit = 50 } = {}) {
  const parsedLimit = Math.min(limit, 200);
  let sql = `
    SELECT *
    FROM ${DATASET}.${TABLE}
  `;
  const conditions = [];
  const params = { limit: parsedLimit };

  if (email) {
    conditions.push('calendar_email = @email');
    params.email = email;
  }
  if (status) {
    conditions.push('status = @status');
    params.status = status;
  }

  if (conditions.length) sql += ` WHERE ${conditions.join(' AND ')}`;
  sql += ` ORDER BY meeting_start_at DESC LIMIT @limit`;

  return runQuery(sql, params);
}

async function markJobStatus(meetingId, status, extra = {}) {
  const rows = await runQuery(
    `SELECT job_id FROM ${DATASET}.${TABLE} WHERE meeting_id = @meeting_id ORDER BY created_at DESC LIMIT 1`,
    { meeting_id: meetingId }
  );
  if (!rows.length) return null;

  // BigQuery DML not used (free tier) — append status update row via new insert is messy
  // For MVP: update via re-insert with same meeting_id is duplicate-prone
  // Use latest job list only; status updates logged in meeting_ingest_events source field
  return { job_id: rows[0].job_id, status, ...extra };
}

/**
 * Build passive-ingest payload from agent webhook (Recall-style or generic).
 */
function normalizeAgentWebhook(body) {
  // Recall.ai-style
  if (body.event && body.data) {
    const d = body.data;
    return {
      meeting_id: d.meeting_id || d.calendar_event_id || d.id,
      transcript: d.transcript || d.transcript_text || '',
      metadata: {
        title: d.title || d.meeting_title,
        meet_link: d.meeting_url || d.meet_link,
        organizer_email: d.organizer_email,
        meeting_start_at: d.start_time,
        meeting_end_at: d.end_time,
        participants: d.participants || [],
        source: 'recall-agent',
      },
    };
  }

  // Generic / manual agent
  return {
    meeting_id: body.meeting_id,
    transcript: body.transcript,
    opportunity_id: body.opportunity_id,
    metadata: {
      ...(body.metadata || {}),
      source: body.metadata?.source || `${getProvider()}-agent`,
    },
  };
}

function getSetupInstructions() {
  const provider = getProvider();
  const base = {
    project: process.env.GCP_PROJECT_ID,
    provider,
    calendar_email: 'muttikavi9968@gmail.com',
    endpoints: {
      sync_calendar: 'POST /api/meetings/agent/sync',
      list_jobs: 'GET /api/meetings/agent/jobs?email=muttikavi9968@gmail.com',
      agent_webhook: 'POST /api/meetings/agent/webhook',
      passive_ingest: 'POST /api/meetings/passive-ingest',
      calendar_events: 'GET /api/auth/google/calendar/events?email=muttikavi9968@gmail.com',
    },
  };

  if (provider === 'google_native' || provider === 'google_workspace') {
    return {
      ...base,
      agent_joins_meet: false,
      how_it_works: 'No external bot. Google saves transcript to Drive (Workspace) or you use Speech-to-Text on your recording.',
      how_to_add_agent: [
        '1. Re-connect OAuth (new Drive + Meet scopes): /api/auth/google/start',
        '2. In Meet call: Host → Activities → Transcript → ON (Workspace)',
        '3. After call ends, wait 2–10 min for transcript Google Doc in Drive',
        '4. After call: POST /api/meetings/agent/auto-ingest (polls Google Drive/Gmail/Calendar — no copy)',
        '5. Or use poll:true to retry every 60s for up to 6 min while Gemini saves notes',
      ],
      endpoints: {
        ...base.endpoints,
        fetch_transcript: 'POST /api/meetings/agent/fetch-transcript',
        auto_ingest: 'POST /api/meetings/agent/auto-ingest',
        meet_records: 'GET /api/meetings/agent/meet-records?email=...',
      },
      env: ['MEET_AGENT_PROVIDER=google_native'],
      gmail_note:
        'Personal @gmail.com often has NO auto Drive transcript. Options: Workspace account, manual webhook, or record + Cloud Speech-to-Text.',
      if_meet_says_no_access: {
        reason: 'Meet Transcribe requires Google Workspace (paid) for many users — cannot be enabled from GCP code',
        workaround: 'POST /api/meetings/agent/transcribe-audio with a recording file (Cloud Speech-to-Text)',
        or: 'Copy live captions → POST /api/meetings/agent/webhook',
      },
    };
  }

  if (provider === 'google_workspace') {
    return {
      ...base,
      how_to_add_agent: [
        '1. Requires Google Workspace (not consumer Gmail) with Meet transcript enabled',
        '2. Enable Meet API: gcloud services enable meet.googleapis.com',
        '3. After meeting, fetch conferenceRecords/transcripts via Meet API',
        '4. POST result to /api/meetings/agent/webhook (Phase 2 automation)',
      ],
      note: 'Alias of google_native — use fetch-transcript after Workspace Meet ends',
    };
  }

  return {
    ...base,
    how_to_add_agent: [
      '1. POST /api/meetings/agent/sync — loads Meet events from calendar into job queue',
      '2. Join Meet manually (or use Meet built-in transcript)',
      '3. After call, POST transcript to /api/meetings/agent/webhook',
      '4. Or POST directly to /api/meetings/passive-ingest',
    ],
    example_webhook: {
      meeting_id: '0uct7qngerd803our4ctmpv1in',
      transcript: 'Full meeting transcript text here (min 50 chars)...',
      metadata: {
        title: 'contract call',
        meet_link: 'https://meet.google.com/vbp-yndp-ytv',
        organizer_email: 'muttikavi9968@gmail.com',
        participants: ['muttikavi9968@gmail.com', 'muttikavi@gmail.com'],
        source: 'manual-agent',
      },
    },
  };
}

module.exports = {
  syncCalendarJobs,
  listJobs,
  normalizeAgentWebhook,
  getSetupInstructions,
  getProvider,
  TABLE,
};
