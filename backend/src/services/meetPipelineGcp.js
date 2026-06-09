/**
 * GCP-only Meet pipeline: connect calendar → fetch transcripts for ended calls.
 * Used by Cloud Scheduler → Cloud Run (no local frontend/backend).
 */
const { v4: uuidv4 } = require('uuid');
const { listUpcomingMeetings } = require('./googleOAuth');
const { syncCalendarJobs } = require('./meetAgent');
const { autoFetchTranscript, autoFetchWithRetry } = require('./googleAutoFetch');
const { runQuery, insertRows, DATASET } = require('./bigquery');
const { validateMeetingIngestPayload } = require('../middleware/validate');
const { processIngestIntelligence } = require('./intelligencePipeline');
const { notifyHostAfterIntelligence } = require('./sellerNotifications');

async function getLatestIngest(meetingId) {
  const rows = await runQuery(
    `SELECT ingest_id, source FROM ${DATASET}.meeting_ingest_events
     WHERE meeting_id = @meeting_id AND source != 'diagnostic-script'
     ORDER BY received_at DESC LIMIT 1`,
    { meeting_id: meetingId }
  );
  return rows[0] || null;
}

async function storeIngest(traceId, {
  meeting_id,
  transcript,
  title,
  email,
  meeting_end_at,
  source,
  raw_payload,
}) {
  const validation = validateMeetingIngestPayload({ meeting_id, transcript });
  if (!validation.valid) throw new Error(validation.error);

  const now = new Date().toISOString();
  const row = {
    ingest_id: uuidv4(),
    meeting_id,
    platform: 'google_meet',
    opportunity_id: null,
    transcript,
    title: title || null,
    organizer_email: email || null,
    meeting_end_at: meeting_end_at ? new Date(meeting_end_at).toISOString() : now,
    participants: [],
    source: source || 'gcp-auto-fetch',
    raw_payload: JSON.stringify(raw_payload || {}),
    received_at: now,
    trace_id: traceId,
  };
  await insertRows('meeting_ingest_events', [row]);
  return row;
}

/**
 * 1) Sync calendar → meeting_agent_jobs
 * 2) List ended Meet events (last N days)
 * 3) For each without ingest → auto-fetch transcript → BigQuery L0
 */
async function processEndedMeetings(
  email,
  {
    days_back = 7,
    poll = true,
    poll_attempts = 4,
    poll_delay_sec = 45,
    sync_first = true,
  } = {},
  traceId = 'gcp-scheduler'
) {
  if (sync_first) {
    await syncCalendarJobs(email, { maxResults: 50 });
  }

  const now = new Date();
  const events = await listUpcomingMeetings(email, {
    maxResults: 50,
    timeMin: new Date(now.getTime() - days_back * 86400000).toISOString(),
    timeMax: now.toISOString(),
  });

  if (events === null) {
    const err = new Error(
      `No calendar connection for ${email}. Open /api/auth/google/start on Cloud Run once.`
    );
    err.status = 404;
    throw err;
  }

  const ended = events.filter(
    (e) => e.meet_link && e.end && new Date(e.end).getTime() < now.getTime()
  );

  const outcomes = [];

  for (const ev of ended) {
    const existing = await getLatestIngest(ev.event_id);
    if (existing) {
      outcomes.push({
        meeting_id: ev.event_id,
        title: ev.summary,
        status: 'already_ingested',
        ingest_id: existing.ingest_id,
        source: existing.source,
      });
      continue;
    }

    const opts = {
      meeting_id: ev.event_id,
      meet_link: ev.meet_link,
      title: ev.summary,
      meeting_end_at: ev.end,
    };

    const result = poll
      ? await autoFetchWithRetry(email, opts, {
          attempts: Math.min(poll_attempts, 6),
          delayMs: Math.min(poll_delay_sec, 90) * 1000,
        })
      : await autoFetchTranscript(email, opts);

    if (!result.found) {
      outcomes.push({
        meeting_id: ev.event_id,
        title: ev.summary,
        status: 'no_transcript',
        steps_tried: result.steps_tried,
        reason: result.reason,
      });
      continue;
    }

    const row = await storeIngest(traceId, {
      meeting_id: ev.event_id,
      transcript: result.transcript,
      title: ev.summary,
      email,
      meeting_end_at: ev.end,
      source: result.source,
      raw_payload: {
        steps_tried: result.steps_tried,
        drive_link: result.drive_link,
        gcp_pipeline: true,
      },
    });

    let intelligence = null;
    let notify = null;
    try {
      intelligence = await processIngestIntelligence(row, traceId);
      if (intelligence && !intelligence.skipped) {
        notify = await notifyHostAfterIntelligence({
          ingest: row,
          intel: intelligence,
          traceId,
          send: true,
        });
      }
    } catch (intelErr) {
      console.error(`[${traceId}] intelligence/notify:`, intelErr.message);
    }

    outcomes.push({
      meeting_id: ev.event_id,
      title: ev.summary,
      status: 'ingested',
      ingest_id: row.ingest_id,
      source: result.source,
      transcript_chars: result.transcript.length,
      alerts: intelligence?.alerts?.length || 0,
      notifications_delivered: notify?.delivered || 0,
    });
  }

  return {
    email,
    days_back,
    ended_meetings: ended.length,
    outcomes,
    ingested: outcomes.filter((o) => o.status === 'ingested').length,
    pending: outcomes.filter((o) => o.status === 'no_transcript').length,
  };
}

/**
 * Run Gemini + gap detection + seller notifications for ingests.
 */
async function runIntelligenceAndNotify(
  email,
  { days_back = 7, send_notifications = true, limit = 20 } = {},
  traceId = 'gcp-intelligence'
) {
  const rows = await runQuery(
    `SELECT * FROM ${DATASET}.meeting_ingest_events
     WHERE organizer_email = @email
       AND source != 'diagnostic-script'
       AND received_at > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @days DAY)
     ORDER BY received_at DESC
     LIMIT @limit`,
    { email, days: days_back, limit: Math.min(limit, 50) }
  );

  const results = [];
  let notifications_sent = 0;

  for (const ingest of rows) {
    const intel = await processIngestIntelligence(ingest, traceId);
    if (intel.skipped) {
      results.push({
        ingest_id: ingest.ingest_id,
        meeting_id: ingest.meeting_id,
        skipped: true,
        alerts: intel.alerts?.length || 0,
      });
      continue;
    }

    const delivery = await notifyHostAfterIntelligence({
      ingest,
      intel,
      traceId,
      send: send_notifications,
    });

    notifications_sent += delivery.delivered;
    results.push({
      ingest_id: ingest.ingest_id,
      meeting_id: ingest.meeting_id,
      alerts: intel.alerts.length,
      sentiment: intel.signals?.sentiment,
      sentiment_score: intel.signals?.sentiment_score,
      sentiment_delta: intel.sentiment_delta,
      gap_days: intel.gap?.gap_days,
      notifications_created: delivery.created,
      notifications_delivered: delivery.delivered,
    });
  }

  return {
    email,
    processed: results.length,
    notifications_sent,
    results,
  };
}

module.exports = { processEndedMeetings, getLatestIngest, runIntelligenceAndNotify };
