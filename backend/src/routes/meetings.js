const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const { runQuery, insertRows, DATASET } = require('../services/bigquery');
const {
  meetingIngestValidationMiddleware,
  validateMeetingIngestPayload,
} = require('../middleware/validate');
const {
  syncCalendarJobs,
  listJobs,
  normalizeAgentWebhook,
  getSetupInstructions,
} = require('../services/meetAgent');
const {
  fetchTranscriptFromDrive,
  listMeetConferenceRecords,
} = require('../services/googleNativeMeet');
const { transcribeAudio } = require('../services/googleSpeechToText');
const { autoFetchTranscript, autoFetchWithRetry, autoFetchTranscriptForMeeting, autoFetchWithRetryForMeeting, probeGeminiArtifacts } = require('../services/googleAutoFetch');
const {
  resolveMeetingRoster,
  parseAlertsJson,
  getMeetingContextFromIngest,
  getCalendarMeetingMetadata,
  resolveRosterForIngest,
  resolveHostDriveFetchPlan,
} = require('../services/calendarRoster');
const { processIngestIntelligence } = require('../services/intelligencePipeline');
const { notifyHostAfterIntelligence, notifyHostForIngestIfMissing } = require('../services/sellerNotifications');
const {
  getLatestLiveIngest,
  getMergedTranscript,
  getAgentDisplayTranscript,
  syncLiveSession,
} = require('../services/meetSessionAgent');
const { processEndedMeetings } = require('../services/meetPipelineGcp');
const {
  grantPermission,
  denyPermission,
  getPermissionStatus,
  assertTranscriptAllowed,
  isConsentRequired,
  isAllowedForMeeting,
} = require('../services/meetingPermissions');
const {
  createMeetUserSubscription,
  listWorkspaceSubscriptions,
  handlePubSubPush,
  getSetupInstructions: getWorkspaceEventsSetup,
  SUBSCRIBED_EVENT_TYPES,
} = require('../services/workspaceEvents');
const { listUpcomingMeetings } = require('../services/googleOAuth');
const { getLiveTranscripts, getMeetingPipelineStatus } = require('../services/realtimeMetrics');
const {
  setListening,
  updateListening,
  setIdle,
  beginFinalize,
  applyPipelineStep,
  getState,
  listActive,
  hydrateFromPersistedStatus,
} = require('../services/liveSessionState');

const router = express.Router();

/** Background: Gemini extract + seller notifications (avoids blocking HTTP on rate limits). */
function applyPipelineStepFromNotify(meetingId, notifications, fallbackReason) {
  if (notifications.delivered > 0) {
    const recipients = notifications.recipient_emails
      || [...new Set((notifications.rows || []).map((r) => r.recipient_email).filter(Boolean))];
    applyPipelineStep(meetingId, 'notifications', 'done', {
      created: notifications.created,
      delivered: notifications.delivered,
      email: recipients.join(', ') || notifications.rows?.[0]?.recipient_email,
      recipients,
    });
    return;
  }
  if (notifications.reason === 'already_notified') {
    applyPipelineStep(meetingId, 'notifications', 'done', {
      reason: 'Email already sent',
      delivered: 0,
    });
    return;
  }
  if (notifications.reason === 'no_host_email') {
    applyPipelineStep(meetingId, 'notifications', 'skipped', { reason: 'no host email' });
    return;
  }
  if (notifications.reason === 'no_intelligence' || notifications.reason === 'no_alerts') {
    applyPipelineStep(meetingId, 'notifications', 'skipped', {
      reason: fallbackReason || notifications.reason,
    });
    return;
  }
  applyPipelineStep(meetingId, 'notifications', 'error', {
    reason: notifications.reason || 'email failed',
  });
}

async function runPostFinalizeIntelligence({ row, meeting_id, email, traceId }) {
  try {
    applyPipelineStep(meeting_id, 'gemini_extraction', 'active');
    const intel = await processIngestIntelligence(row, traceId);

        applyPipelineStep(
          meeting_id,
          'gemini_extraction',
          intel.skipped ? 'skipped' : 'done',
          {
            alerts: intel.alerts?.length || 0,
            source: intel.signals?.extraction_source,
            reason: intel.skipped ? intel.reason : undefined,
          }
        );

    if (intel.skipped) {
      console.info(
        `[runPostFinalizeIntelligence] ${meeting_id} skipped: ${intel.reason || 'unknown'}`
      );
    } else {
      console.info(
        `[runPostFinalizeIntelligence] ${meeting_id} OK source=${intel.signals?.extraction_source || 'unknown'} alerts=${intel.alerts?.length || 0}`
      );
    }

    applyPipelineStep(meeting_id, 'notifications', 'active');

    const notifications = !intel.skipped
      ? await notifyHostAfterIntelligence({
          ingest: row,
          intel,
          traceId,
          send: true,
        })
      : await notifyHostForIngestIfMissing({
          ingest: row,
          traceId,
          send: true,
        });

    applyPipelineStepFromNotify(meeting_id, notifications, intel.reason);

    applyPipelineStep(meeting_id, 'complete', 'done');
  } catch (err) {
    console.error('[runPostFinalizeIntelligence]', err.message);
    applyPipelineStep(meeting_id, 'gemini_extraction', 'error', { reason: err.message });
    applyPipelineStep(meeting_id, 'notifications', 'skipped', { reason: 'extraction failed' });
    applyPipelineStep(meeting_id, 'complete', 'done');
  }
}

function isValidDate(value) {
  return value && !Number.isNaN(Date.parse(value));
}

async function storeIngestFromTranscript(req, {
  meeting_id,
  transcript,
  opportunity_id,
  title,
  email,
  meeting_end_at,
  source,
  raw_payload,
  meet_link,
}) {
  const validation = validateMeetingIngestPayload({ meeting_id, transcript });
  if (!validation.valid) {
    const err = new Error(validation.error);
    err.status = 400;
    throw err;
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
    opportunity_id: opportunity_id || null,
    transcript,
    title: title || roster.title || null,
    organizer_email: roster.host?.email || email || null,
    meeting_end_at: isValidDate(meeting_end_at)
      ? new Date(meeting_end_at).toISOString()
      : now,
    participants: roster.participant_emails || [],
    source: source || 'google-auto-fetch',
    raw_payload: JSON.stringify({
      ...(raw_payload || {}),
      calendar_roster: roster,
    }),
    received_at: now,
    trace_id: req.traceId,
  };

  await insertRows('meeting_ingest_events', [row]);
  return row;
}

async function runIntelligenceAfterIngest(row, traceId, { extract_signals = true, force = false, send = true } = {}) {
  if (!extract_signals) return { intel: null, notify: null };
  const intel = await processIngestIntelligence(row, traceId, { force });
  let notify = null;
  if (intel && !intel.skipped && send) {
    notify = await notifyHostAfterIntelligence({ ingest: row, intel, traceId, send: true });
  }
  return { intel, notify };
}

function buildConsentedFetchOpts({ meeting_id, meet_link, title, meeting_end_at }) {
  assertTranscriptAllowed({ meeting_id, meet_link });
  return {
    meeting_id,
    meet_link,
    title,
    meeting_end_at,
    meeting_only: isConsentRequired(),
  };
}

function consentErrorResponse(err, traceId) {
  if (err.code === 'HOST_CONSENT_REQUIRED' || err.status === 403) {
    return {
      status: 403,
      body: {
        error: err.message,
        code: 'HOST_CONSENT_REQUIRED',
        hint: 'Open the movable Live Agent in Google Meet and click Allow GDrive transcript for this meeting.',
        trace_id: traceId,
      },
    };
  }
  return null;
}

function requirePassiveIngestKey(req, res, next) {
  const configuredKey = process.env.GMEET_INGEST_API_KEY;
  if (!configuredKey) return next();

  const providedKey = req.get('x-passive-agent-key') || '';
  const expected = Buffer.from(configuredKey, 'utf8');
  const provided = Buffer.from(providedKey, 'utf8');

  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    return res.status(401).json({
      error: 'Unauthorized passive ingest request.',
      trace_id: req.traceId,
    });
  }

  next();
}

/**
 * POST /api/meetings/passive-ingest
 * Phase 1 (L0): receive transcript + metadata from passive Google Meet agent
 */
router.post(
  '/passive-ingest',
  requirePassiveIngestKey,
  meetingIngestValidationMiddleware,
  async (req, res) => {
    const traceId = req.traceId;
    try {
      const {
        meeting_id,
        transcript,
        opportunity_id = null,
        metadata = {},
      } = req.body;

      const now = new Date().toISOString();
      const row = {
        ingest_id: uuidv4(),
        meeting_id,
        platform: 'google_meet',
        opportunity_id,
        transcript,
        title: metadata.title || null,
        organizer_email: metadata.organizer_email || null,
        meeting_start_at: isValidDate(metadata.meeting_start_at)
          ? new Date(metadata.meeting_start_at).toISOString()
          : null,
        meeting_end_at: isValidDate(metadata.meeting_end_at)
          ? new Date(metadata.meeting_end_at).toISOString()
          : null,
        participants: Array.isArray(metadata.participants) ? metadata.participants : [],
        source: metadata.source || 'passive-agent',
        raw_payload: JSON.stringify(req.body),
        received_at: now,
        trace_id: traceId,
      };

      await insertRows('meeting_ingest_events', [row]);

      res.status(202).json({
        status: 'accepted',
        message: 'Meeting transcript and metadata captured for Phase 1 (L0).',
        ingest_id: row.ingest_id,
        meeting_id,
        trace_id: traceId,
      });
    } catch (err) {
      console.error(`[TRACE ${traceId}] Passive ingest error:`, err.message);
      res.status(500).json({ error: err.message, trace_id: traceId });
    }
  }
);

/**
 * GET /api/meetings/transcripts/live
 * Finalized meeting transcripts + intelligence (live pipeline).
 */
router.get('/transcripts/live', async (req, res) => {
  const traceId = req.traceId;
  try {
    const rows = await getLiveTranscripts(req.query.limit || 50);
    res.json({ count: rows.length, transcripts: rows, data_source: 'live_pipeline', trace_id: traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings
 * View latest passive-ingested meeting events.
 */
router.get('/', async (req, res) => {
  const traceId = req.traceId;
  try {
    const { limit = 50, meeting_id } = req.query;
    const parsedLimit = Math.min(parseInt(limit, 10) || 50, 200);
    const params = [parsedLimit];

    let sql = `
      SELECT
        ingest_id,
        meeting_id,
        platform,
        opportunity_id,
        title,
        organizer_email,
        meeting_start_at,
        meeting_end_at,
        participants,
        source,
        received_at,
        trace_id
      FROM ${DATASET}.meeting_ingest_events
    `;

    if (meeting_id) {
      sql += ` WHERE meeting_id = @meeting_id`;
      params.push(meeting_id);
    }

    sql += ` ORDER BY received_at DESC LIMIT @limit`;

    const queryParams = meeting_id
      ? { limit: parsedLimit, meeting_id }
      : { limit: parsedLimit };
    const rows = await runQuery(sql, queryParams);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/agent/gemini-artifacts?email=...&meet_link=...&title=...&meeting_id=...
 * Probe Drive / Meet API / Gmail — detect Gemini notes without ingesting.
 */
router.get('/agent/gemini-artifacts', async (req, res) => {
  const traceId = req.traceId;
  const { email, meet_link, title, meeting_id, meeting_end_at } = req.query;
  if (!email) {
    return res.status(400).json({ error: 'email is required', trace_id: traceId });
  }
  try {
    const plan = await resolveHostDriveFetchPlan({
      calendarEmail: String(email),
      eventId: meeting_id ? String(meeting_id) : undefined,
      meetLink: meet_link ? String(meet_link) : undefined,
      title: title ? String(title) : undefined,
    });
    const probeEmail = plan.hostEmail || String(email);
    const report = await probeGeminiArtifacts(probeEmail, {
      meeting_id: meeting_id ? String(meeting_id) : undefined,
      meet_link: meet_link ? String(meet_link) : undefined,
      title: title ? String(title) : undefined,
      meeting_end_at: meeting_end_at ? String(meeting_end_at) : undefined,
    });
    res.json({
      ...report,
      host_email: plan.hostEmail,
      drive_probe_account: probeEmail,
      trace_id: traceId,
    });
  } catch (err) {
    if (String(err.message).includes('insufficient') || String(err.message).includes('scope')) {
      return res.status(403).json({
        error: err.message,
        fix: 'Re-connect OAuth (Drive + Gmail): http://localhost:5000/api/auth/google/start',
        trace_id: traceId,
      });
    }
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/agent/auto-ingest
 * Auto-pull from Calendar / Drive (Gemini notes) / Meet API / Gmail → store BigQuery.
 * Body: { email, meeting_id, meet_link, title, meeting_end_at, poll: true, poll_attempts, poll_delay_sec }
 */
router.post('/agent/auto-ingest', async (req, res) => {
  const traceId = req.traceId;
  const {
    email,
    meeting_id,
    meet_link,
    title,
    meeting_end_at,
    opportunity_id,
    poll = false,
    poll_attempts = 6,
    poll_delay_sec = 60,
    extract_signals = true,
    force = false,
  } = req.body;

  if (!email || !meeting_id) {
    return res.status(400).json({
      error: 'email and meeting_id are required',
      trace_id: traceId,
    });
  }

  try {
    const opts = buildConsentedFetchOpts({ meeting_id, meet_link, title, meeting_end_at });
    const result = poll
      ? await autoFetchWithRetryForMeeting(email, opts, {
          attempts: Math.min(poll_attempts, 12),
          delayMs: Math.min(poll_delay_sec, 120) * 1000,
        })
      : await autoFetchTranscriptForMeeting(email, opts);

    if (!result.found) {
      return res.status(200).json({
        status: 'pending',
        found: false,
        ...result,
        hint: 'Start Gemini notes in Meet, end call, wait 5 min, retry with poll:true',
        trace_id: traceId,
      });
    }

    const row = await storeIngestFromTranscript(req, {
      meeting_id,
      transcript: result.transcript,
      opportunity_id,
      title: title || result.drive_file_name,
      email,
      meeting_end_at,
      meet_link,
      source: result.source,
      raw_payload: {
        drive_link: result.drive_link,
        steps_tried: result.steps_tried,
        attempt: result.attempt,
      },
    });

    const { intel, notify } = await runIntelligenceAfterIngest(row, traceId, {
      extract_signals,
      force,
    });

    res.json({
      status: 'ok',
      message: extract_signals
        ? 'Auto-fetched, DLP + Gemini processed, notifications queued.'
        : 'Auto-fetched from Google and stored (L0) — no manual copy.',
      ingest_id: row.ingest_id,
      source: result.source,
      drive_link: result.drive_link,
      steps_tried: result.steps_tried,
      transcript_preview: result.transcript.slice(0, 300) + '...',
      signals: intel?.signals || null,
      intelligence: intel,
      email_delivered: notify?.delivered || 0,
      trace_id: traceId,
    });
  } catch (err) {
    const consent = consentErrorResponse(err, traceId);
    if (consent) return res.status(consent.status).json(consent.body);
    const status = err.status || 500;
    if (String(err.message).includes('insufficient') || String(err.message).includes('scope')) {
      return res.status(403).json({
        error: err.message,
        fix: 'Re-connect OAuth (Drive + Gmail): http://localhost:5000/api/auth/google/start',
        trace_id: traceId,
      });
    }
    res.status(status).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/agent/fetch-transcript
 * Google-only: pull Meet transcript from Drive (no external bot).
 */
router.post('/agent/fetch-transcript', async (req, res) => {
  const traceId = req.traceId;
  const {
    email,
    meeting_id,
    meet_link,
    title,
    meeting_end_at,
    opportunity_id = null,
    extract_signals = true,
    force = false,
  } = req.body;

  if (!email || !meeting_id) {
    return res.status(400).json({
      error: 'email and meeting_id are required',
      example: {
        email: 'muttikavi9968@gmail.com',
        meeting_id: '0uct7qngerd803our4ctmpv1in',
        meet_link: 'https://meet.google.com/vbp-yndp-ytv',
        title: 'contract call',
      },
      trace_id: traceId,
    });
  }

  try {
    const fetchOpts = buildConsentedFetchOpts({ meeting_id, meet_link, title, meeting_end_at });
    const result = await autoFetchTranscript(email, fetchOpts);

    if (!result.found) {
      return res.status(404).json({ ...result, trace_id: traceId });
    }

    const row = await storeIngestFromTranscript(req, {
      meeting_id,
      transcript: result.transcript,
      opportunity_id,
      title: title || result.drive_file_name,
      email,
      meeting_end_at,
      meet_link,
      source: result.source,
      raw_payload: { meet_link, steps: result.steps_tried },
    });

    const { intel, notify } = await runIntelligenceAfterIngest(row, traceId, {
      extract_signals,
      force,
    });

    res.json({
      status: 'ok',
      message: extract_signals
        ? 'Transcript fetched, DLP + Gemini processed.'
        : 'Transcript auto-fetched from Google and stored (L0).',
      ingest_id: row.ingest_id,
      drive_file_name: result.drive_file_name,
      drive_link: result.drive_link,
      source: result.source,
      steps_tried: result.steps_tried,
      transcript_preview: result.transcript.slice(0, 200) + '...',
      signals: intel?.signals || null,
      intelligence: intel,
      email_delivered: notify?.delivered || 0,
      trace_id: traceId,
    });
  } catch (err) {
    if (String(err.message).includes('insufficient') || String(err.message).includes('scope')) {
      return res.status(403).json({
        error: err.message,
        fix: 'Re-connect with Drive scope: http://localhost:5000/api/auth/google/start',
        trace_id: traceId,
      });
    }
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/agent/meet-records?email=...
 * Google Meet API conference records (Workspace).
 */
router.get('/agent/meet-records', async (req, res) => {
  const traceId = req.traceId;
  const { email } = req.query;
  if (!email) {
    return res.status(400).json({ error: 'email query param required', trace_id: traceId });
  }
  try {
    const data = await listMeetConferenceRecords(email);
    res.json({ ...data, trace_id: traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/agent/transcribe-audio
 * Google-only when Meet Transcribe says "you don't have access".
 * multipart/form-data: audio file + meeting_id + optional title, email
 */
router.post(
  '/agent/transcribe-audio',
  requirePassiveIngestKey,
  upload.single('audio'),
  async (req, res) => {
    const traceId = req.traceId;
    try {
      if (!req.file?.buffer?.length) {
        return res.status(400).json({
          error: 'Upload audio file as form field "audio" (webm, wav, mp3, m4a)',
          trace_id: traceId,
        });
      }

      const meeting_id = req.body.meeting_id;
      if (!meeting_id) {
        return res.status(400).json({ error: 'meeting_id is required', trace_id: traceId });
      }

      const { transcript, gcs_uri, source } = await transcribeAudio(req.file.buffer, {
        meetingId: meeting_id,
        mimeType: req.file.mimetype,
      });

      const validation = validateMeetingIngestPayload({ meeting_id, transcript });
      if (!validation.valid) {
        return res.status(400).json({ error: validation.error, trace_id: traceId });
      }

      const now = new Date().toISOString();
      const row = {
        ingest_id: uuidv4(),
        meeting_id,
        platform: 'google_meet',
        opportunity_id: req.body.opportunity_id || null,
        transcript,
        title: req.body.title || null,
        organizer_email: req.body.email || null,
        meeting_end_at: now,
        participants: [],
        source,
        raw_payload: JSON.stringify({ gcs_uri, mimetype: req.file.mimetype }),
        received_at: now,
        trace_id: traceId,
      };

      await insertRows('meeting_ingest_events', [row]);

      res.json({
        status: 'ok',
        message: 'Audio transcribed with Cloud Speech-to-Text and stored (L0).',
        ingest_id: row.ingest_id,
        gcs_uri,
        transcript_preview: transcript.slice(0, 300) + (transcript.length > 300 ? '...' : ''),
        trace_id: traceId,
      });
    } catch (err) {
      res.status(500).json({ error: err.message, trace_id: traceId });
    }
  }
);

/**
 * GET /api/meetings/agent/setup
 * How to attach a passive Meet agent (Google-native / manual).
 */
router.get('/agent/setup', (req, res) => {
  res.json({ ...getSetupInstructions(), trace_id: req.traceId });
});

/**
 * POST /api/meetings/agent/sync
 * Body: { "email": "muttikavi9968@gmail.com" }
 * Reads calendar → creates meeting_agent_jobs for each Meet link.
 */
router.post('/agent/sync', async (req, res) => {
  const traceId = req.traceId;
  const email = req.body?.email || req.query?.email;
  if (!email) {
    return res.status(400).json({
      error: 'email is required (calendar owner who completed OAuth)',
      example: { email: 'muttikavi9968@gmail.com' },
      trace_id: traceId,
    });
  }

  try {
    const result = await syncCalendarJobs(email);
    res.json({ ...result, trace_id: traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/agent/process-ended
 * GCP-only: sync calendar + fetch transcripts for all ended Meet calls (Cloud Scheduler target).
 * Body: { "email": "muttikavi9968@gmail.com", "poll": true, "days_back": 7 }
 */
router.post('/agent/process-ended', async (req, res) => {
  const traceId = req.traceId;
  const email = req.body?.email || req.query?.email;
  if (!email) {
    return res.status(400).json({
      error: 'email is required',
      hint: 'Connect OAuth first: GET /api/auth/google/start',
      trace_id: traceId,
    });
  }

  try {
    const result = await processEndedMeetings(
      email,
      {
        days_back: req.body?.days_back ?? 7,
        poll: req.body?.poll !== false,
        poll_attempts: req.body?.poll_attempts ?? 4,
        poll_delay_sec: req.body?.poll_delay_sec ?? 45,
        sync_first: req.body?.sync_first !== false,
      },
      traceId
    );
    res.json({ status: 'ok', ...result, trace_id: traceId });
  } catch (err) {
    const consent = consentErrorResponse(err, traceId);
    if (consent) return res.status(consent.status).json(consent.body);
    const status = err.status || 500;
    res.status(status).json({
      error: err.message,
      connect_url: '/api/auth/google/start',
      trace_id: traceId,
    });
  }
});

/**
 * POST /api/meetings/agent/run-pipeline
 * Full GCP E2E: fetch transcripts → Gemini → gap/sentiment → notify seller.
 */
router.post('/agent/run-pipeline', async (req, res) => {
  const traceId = req.traceId;
  const email = req.body?.email || req.query?.email;
  if (!email) {
    return res.status(400).json({ error: 'email is required', trace_id: traceId });
  }

  try {
    const ingest = await processEndedMeetings(
      email,
      {
        days_back: req.body?.days_back ?? 7,
        poll: req.body?.poll !== false,
        poll_attempts: req.body?.poll_attempts ?? 4,
        poll_delay_sec: req.body?.poll_delay_sec ?? 45,
        sync_first: req.body?.sync_first !== false,
      },
      traceId
    );

    const { runIntelligenceAndNotify } = require('../services/meetPipelineGcp');
    const intelligence = await runIntelligenceAndNotify(
      email,
      {
        days_back: req.body?.days_back ?? 7,
        send_notifications: req.body?.send_notifications !== false,
        limit: req.body?.limit ?? 20,
      },
      traceId
    );

    res.json({ status: 'ok', ingest, intelligence, trace_id: traceId });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/agent/jobs?email=...
 */
router.get('/agent/jobs', async (req, res) => {
  const traceId = req.traceId;
  try {
    const jobs = await listJobs({
      email: req.query.email,
      status: req.query.status,
      limit: parseInt(req.query.limit, 10) || 50,
    });
    res.json({ count: jobs.length, jobs, trace_id: traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/agent/webhook
 * Agent (Recall / custom bot) delivers transcript → L0 passive-ingest.
 */
/**
 * GET /api/meetings/ingest/:ingest_id
 * Full L0 row including transcript.
 */
router.get('/ingest/:ingest_id', async (req, res) => {
  const traceId = req.traceId;
  try {
    const rows = await runQuery(
      `SELECT * FROM ${DATASET}.meeting_ingest_events WHERE ingest_id = @ingest_id LIMIT 1`,
      { ingest_id: req.params.ingest_id }
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Ingest not found', trace_id: traceId });
    }
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/ingest/:ingest_id/intelligence
 * Stored Gemini extraction for an ingest (if processed).
 */
router.get('/ingest/:ingest_id/intelligence', async (req, res) => {
  const traceId = req.traceId;
  try {
    const rows = await runQuery(
      `SELECT * FROM ${DATASET}.meeting_intelligence WHERE ingest_id = @ingest_id ORDER BY processed_at DESC LIMIT 1`,
      { ingest_id: req.params.ingest_id }
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'No intelligence for this ingest yet', trace_id: traceId });
    }
    const intel = rows[0];
    const { alerts, speaker_analysis, roster: rosterFromAlerts } = parseAlertsJson(intel.alerts_json);

    const ingestRows = await runQuery(
      `SELECT * FROM ${DATASET}.meeting_ingest_events WHERE ingest_id = @ingest_id LIMIT 1`,
      { ingest_id: req.params.ingest_id }
    );
    let roster = rosterFromAlerts;
    if (ingestRows[0]) {
      const fresh = await resolveRosterForIngest(ingestRows[0]);
      roster = {
        host: fresh.host,
        participants: fresh.participants || [],
        roster_source: fresh.source || getMeetingContextFromIngest(ingestRows[0]).roster_source,
      };
    }

    res.json({
      ...intel,
      alerts,
      speaker_analysis,
      host: roster?.host || null,
      participants: roster?.participants || [],
      roster_source: roster?.roster_source || null,
      trace_id: traceId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/intelligence/backfill
 * Process Gemini for ingests missing meeting_intelligence rows.
 */
router.post('/intelligence/backfill', async (req, res) => {
  const traceId = req.traceId;
  const limit = Math.min(parseInt(req.body?.limit, 10) || 10, 50);
  const force = req.body?.force === true;
  const send_email = req.body?.send_email === true;
  try {
    const pending = await runQuery(
      `
      SELECT i.*
      FROM \`${DATASET}.meeting_ingest_events\` i
      LEFT JOIN \`${DATASET}.meeting_intelligence\` intel ON intel.ingest_id = i.ingest_id
      WHERE i.transcript IS NOT NULL
        AND LENGTH(TRIM(i.transcript)) >= 50
        AND (i.source IS NULL OR i.source != 'diagnostic-script')
        AND (
          JSON_VALUE(i.raw_payload, '$.session_status') IS NULL
          OR JSON_VALUE(i.raw_payload, '$.session_status') = 'finalized'
        )
        ${force ? '' : 'AND intel.ingest_id IS NULL'}
      ORDER BY i.received_at DESC
      LIMIT @limit
      `,
      { limit }
    );

    const results = [];
    for (const ingest of pending) {
      try {
        const intel = await processIngestIntelligence(ingest, traceId, { force });
        let notify = null;
        if (send_email && !intel.skipped) {
          notify = await notifyHostAfterIntelligence({
            ingest,
            intel,
            email: req.body?.email,
            traceId,
            send: true,
          });
        }
        results.push({
          ingest_id: ingest.ingest_id,
          meeting_id: ingest.meeting_id,
          status: intel.skipped ? 'skipped' : 'ok',
          reason: intel.reason,
          extraction_source: intel.signals?.extraction_source,
          sentiment: intel.signals?.sentiment,
          email_delivered: notify?.delivered || 0,
        });
      } catch (err) {
        results.push({
          ingest_id: ingest.ingest_id,
          meeting_id: ingest.meeting_id,
          status: 'error',
          error: err.message,
        });
      }
    }

    res.json({
      processed: results.filter((r) => r.status === 'ok').length,
      skipped: results.filter((r) => r.status === 'skipped').length,
      errors: results.filter((r) => r.status === 'error').length,
      results,
      trace_id: traceId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/ingest/:ingest_id/notify
 * Send intelligence email to host + participants (if not already sent).
 */
router.post('/ingest/:ingest_id/notify', async (req, res) => {
  const traceId = req.traceId;
  const force = req.query.force === 'true' || req.body?.force === true;
  try {
    const rows = await runQuery(
      `SELECT * FROM ${DATASET}.meeting_ingest_events WHERE ingest_id = @ingest_id LIMIT 1`,
      { ingest_id: req.params.ingest_id }
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Ingest not found', trace_id: traceId });
    }
    const ingest = rows[0];
    const result = await notifyHostForIngestIfMissing({
      ingest,
      email: req.body?.email,
      traceId,
      send: true,
      force,
    });
    applyPipelineStepFromNotify(ingest.meeting_id, result, 'stored intelligence');
    res.json({ status: 'ok', ...result, trace_id: traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/ingest/:ingest_id/extract
 * Run Gemini on stored transcript (L2).
 */
router.post('/ingest/:ingest_id/extract', async (req, res) => {
  const traceId = req.traceId;
  const force = req.query.force === 'true' || req.body?.force === true;
  try {
    const rows = await runQuery(
      `SELECT * FROM ${DATASET}.meeting_ingest_events WHERE ingest_id = @ingest_id LIMIT 1`,
      { ingest_id: req.params.ingest_id }
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Ingest not found', trace_id: traceId });
    }
    const ingest = rows[0];
    if (!ingest.transcript || ingest.transcript.trim().length < 50) {
      return res.status(400).json({
        error: 'Transcript too short for extraction',
        trace_id: traceId,
      });
    }
    const intel = await processIngestIntelligence(ingest, traceId, { force });
    const notify = intel.skipped
      ? await notifyHostForIngestIfMissing({
          ingest,
          email: req.body?.email,
          traceId,
          send: true,
        })
      : await notifyHostAfterIntelligence({
          ingest,
          intel,
          email: req.body?.email,
          traceId,
          send: true,
        });
    if (intel.skipped) {
      return res.json({
        status: 'skipped',
        reason: intel.reason,
        ingest_id: ingest.ingest_id,
        meeting_id: ingest.meeting_id,
        email_delivered: notify?.delivered || 0,
        email_reason: notify?.reason,
        trace_id: traceId,
      });
    }
    res.json({
      status: 'ok',
      ...intel.signals,
      ingest_id: ingest.ingest_id,
      meeting_id: ingest.meeting_id,
      opportunity_id: ingest.opportunity_id,
      alerts: intel.alerts,
      host: intel.roster?.host || null,
      participants: intel.roster?.participants || [],
      speaker_analysis: intel.signals?.speaker_analysis || [],
      roster_source: intel.roster?.roster_source || null,
      extraction_source: intel.signals?.extraction_source,
      email_delivered: notify?.delivered || 0,
      trace_id: traceId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/agent/process-meeting
 * After a call ends: auto-fetch transcript → L0 → optional Gemini signals.
 * Body: { email, meeting_id, meet_link, title, meeting_end_at, opportunity_id,
 *         poll, poll_attempts, poll_delay_sec, extract_signals, force }
 */
router.post('/agent/process-meeting', async (req, res) => {
  const traceId = req.traceId;
  const {
    email,
    meeting_id,
    meet_link,
    title,
    meeting_end_at,
    opportunity_id,
    poll = true,
    poll_attempts = 5,
    poll_delay_sec = 45,
    extract_signals = true,
    force = false,
  } = req.body;

  if (!email || !meeting_id) {
    return res.status(400).json({
      error: 'email and meeting_id are required',
      trace_id: traceId,
    });
  }

  try {
    if (!force) {
      const existing = await runQuery(
        `SELECT ingest_id FROM ${DATASET}.meeting_ingest_events
         WHERE meeting_id = @meeting_id
         AND source != 'diagnostic-script'
         ORDER BY received_at DESC LIMIT 1`,
        { meeting_id }
      );
      if (existing.length) {
        const full = await runQuery(
          `SELECT * FROM ${DATASET}.meeting_ingest_events WHERE ingest_id = @ingest_id LIMIT 1`,
          { ingest_id: existing[0].ingest_id }
        );
        let intel = null;
        let notify = null;
        if (extract_signals && full[0]?.transcript) {
          intel = await processIngestIntelligence(full[0], traceId, { force });
          if (intel && !intel.skipped) {
            notify = await notifyHostAfterIntelligence({
              ingest: full[0],
              intel,
              traceId,
              send: true,
            });
          }
        }
        return res.json({
          status: 'already_ingested',
          found: true,
          ingest: full[0],
          signals: intel?.signals || null,
          intelligence: intel,
          email_delivered: notify?.delivered || 0,
          trace_id: traceId,
        });
      }
    }

    const opts = buildConsentedFetchOpts({ meeting_id, meet_link, title, meeting_end_at });
    const result = poll
      ? await autoFetchWithRetryForMeeting(email, opts, {
          attempts: Math.min(poll_attempts, 8),
          delayMs: Math.min(poll_delay_sec, 90) * 1000,
        })
      : await autoFetchTranscriptForMeeting(email, opts);

    if (!result.found) {
      return res.json({
        status: 'pending',
        found: false,
        steps_tried: result.steps_tried,
        reason: result.reason,
        hint: 'Enable Gemini notes in Meet before your next call.',
        trace_id: traceId,
      });
    }

    const row = await storeIngestFromTranscript(req, {
      meeting_id,
      transcript: result.transcript,
      opportunity_id,
      title: title || result.drive_file_name,
      email,
      meeting_end_at,
      meet_link,
      source: result.source,
      raw_payload: {
        drive_link: result.drive_link,
        steps_tried: result.steps_tried,
        attempt: result.attempt,
      },
    });

    let intel = null;
    let notify = null;
    if (extract_signals) {
      ({ intel, notify } = await runIntelligenceAfterIngest(row, traceId, { force }));
    }

    res.json({
      status: 'ok',
      found: true,
      ingest: row,
      signals: intel?.signals || null,
      intelligence: intel,
      email_delivered: notify?.delivered || 0,
      source: result.source,
      drive_link: result.drive_link,
      steps_tried: result.steps_tried,
      trace_id: traceId,
    });
  } catch (err) {
    const consent = consentErrorResponse(err, traceId);
    if (consent) return res.status(consent.status).json(consent.body);
    const status = err.status || 500;
    res.status(status).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/agent/lookup?meet_code=xxx&email=...
 * Resolve calendar meeting title from Meet code (for extension UI).
 */
router.get('/agent/lookup', async (req, res) => {
  const traceId = req.traceId;
  const { meet_code, email } = req.query;
  if (!meet_code || !email) {
    return res.status(400).json({ error: 'meet_code and email are required', trace_id: traceId });
  }
  try {
    const now = new Date();
    const events = await listUpcomingMeetings(String(email), {
      maxResults: 50,
      timeMin: new Date(now.getTime() - 14 * 86400000).toISOString(),
      timeMax: new Date(now.getTime() + 86400000).toISOString(),
    });
    if (events === null) {
      return res.json({ found: false, title: meet_code, trace_id: traceId });
    }
    const code = String(meet_code).toLowerCase();
    const match = events.find(
      (e) => e.meet_link && e.meet_link.toLowerCase().includes(code)
    );
    if (!match) {
      return res.json({
        found: false,
        title: meet_code,
        meeting_id: code,
        trace_id: traceId,
      });
    }

    res.json({
      found: true,
      title: match.summary || meet_code,
      summary: match.summary || null,
      description: match.description || null,
      event_id: match.event_id || null,
      meeting_id: match.meeting_id || code,
      meet_link: match.meet_link || null,
      start: match.start || null,
      end: match.end || null,
      duration_minutes: match.duration_minutes ?? null,
      duration_label: match.duration_label || null,
      organizer: match.organizer || null,
      organizer_name: match.organizer_name || null,
      host_email: match.host_email || match.organizer || null,
      host: match.host || null,
      participants: match.participants || [],
      attendees: match.attendees || [],
      location: match.location || null,
      html_link: match.html_link || null,
      trace_id: traceId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/agent/calendar-metadata?email=...&event_id=...|meet_code=...|meet_link=...
 * Full Google Calendar metadata for a meeting.
 */
router.get('/agent/calendar-metadata', async (req, res) => {
  const traceId = req.traceId;
  const { email, event_id, meet_code, meet_link } = req.query;
  if (!email) {
    return res.status(400).json({ error: 'email is required', trace_id: traceId });
  }
  if (!event_id && !meet_code && !meet_link) {
    return res.status(400).json({
      error: 'event_id, meet_code, or meet_link is required',
      trace_id: traceId,
    });
  }
  try {
    const metadata = await getCalendarMeetingMetadata({
      calendarEmail: String(email),
      eventId: event_id ? String(event_id) : null,
      meetCode: meet_code ? String(meet_code) : null,
      meetLink: meet_link ? String(meet_link) : null,
    });
    res.json({ ...metadata, trace_id: traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/agent/live-status
 * Active Live Agent sessions (for web app progress UI).
 */
router.get('/agent/live-status', (req, res) => {
  res.json({ sessions: listActive(), trace_id: req.traceId });
});

/**
 * GET /api/meetings/agent/session/:meeting_id/permission
 * Per-meeting host consent status (required before transcript fetch/capture).
 */
router.get('/agent/session/:meeting_id/permission', (req, res) => {
  const { meeting_id } = req.params;
  const meet_link = req.query.meet_link || null;
  res.json({
    meeting_id,
    ...getPermissionStatus({ meeting_id, meet_link }),
    trace_id: req.traceId,
  });
});

/**
 * POST /api/meetings/agent/session/:meeting_id/permission
 * Host grants or denies transcript capture for this meeting only.
 * Body: { action: 'grant' | 'deny', email, meet_link?, calendar_event_id?, host_email? }
 */
router.post('/agent/session/:meeting_id/permission', (req, res) => {
  const traceId = req.traceId;
  const { meeting_id } = req.params;
  const { action = 'grant', email, meet_link, calendar_event_id, host_email } = req.body || {};

  if (!email) {
    return res.status(400).json({ error: 'email is required', trace_id: traceId });
  }

  if (action === 'deny') {
    denyPermission(meeting_id);
    return res.json({
      meeting_id,
      status: 'denied',
      ...getPermissionStatus({ meeting_id, meet_link }),
      trace_id: traceId,
    });
  }

  const row = grantPermission({
    meeting_id,
    meet_link,
    calendar_event_id,
    granted_by: email,
    host_email: host_email || email,
  });

  res.json({
    meeting_id,
    status: 'granted',
    permission: row,
    ...getPermissionStatus({ meeting_id, meet_link }),
    trace_id: traceId,
  });
});

/**
 * POST /api/meetings/agent/session/status
 * Phase updates from extension / web agent without saving transcript.
 */
router.post('/agent/session/status', (req, res) => {
  const traceId = req.traceId;
  const { meeting_id, agent_phase, title, email, char_count } = req.body;
  if (!meeting_id) {
    return res.status(400).json({ error: 'meeting_id is required', trace_id: traceId });
  }
  let state = null;
  if (agent_phase === 'listening') {
    state = setListening(meeting_id, { title, email, char_count });
  } else if (agent_phase === 'idle') {
    setIdle(meeting_id);
    state = null;
  } else if (agent_phase === 'finalizing') {
    state = beginFinalize(meeting_id, { title, email });
  }
  res.json({ status: 'ok', live_state: state, trace_id: traceId });
});

/**
 * GET /api/meetings/agent/session/:meeting_id
 * Active draft for Live Agent UI; archived merge available separately.
 */
router.get('/agent/session/:meeting_id', async (req, res) => {
  const traceId = req.traceId;
  try {
    const { meeting_id } = req.params;
    const { transcript, is_draft, ingest_id } = await getAgentDisplayTranscript(meeting_id);
    const archived = await getMergedTranscript(meeting_id);
    let live_state = getState(meeting_id);
    if (!live_state) {
      const persisted = await getMeetingPipelineStatus(meeting_id);
      if (persisted) {
        live_state = hydrateFromPersistedStatus(meeting_id, persisted);
      }
    }
    res.json({
      meeting_id,
      transcript,
      is_draft,
      archived_transcript: archived,
      char_count: transcript.length,
      latest_live_ingest_id: ingest_id,
      live_state,
      permission: getPermissionStatus({ meeting_id }),
      trace_id: traceId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/agent/session/sync
 * Browser live agent pushes full accumulated transcript (works without Meet Premium).
 */
router.post('/agent/session/sync', async (req, res) => {
  const traceId = req.traceId;
  const {
    meeting_id,
    transcript,
    title,
    email,
    meet_link,
    host,
    participants,
    organizer_email,
    new_segment = false,
    segment_label,
    finalize = false,
    extract_signals: extractSignalsBody,
    agent_phase,
    new_session = false,
  } = req.body;

  const extract_signals = finalize
    ? extractSignalsBody !== false
    : extractSignalsBody === true;

  if (!meeting_id || typeof transcript !== 'string') {
    return res.status(400).json({
      error: 'meeting_id and transcript (string) are required',
      trace_id: traceId,
    });
  }

  try {
    // Live speech capture is optional — only GDrive fetch requires host consent (checked in fetch routes).
    if (finalize) {
      assertTranscriptAllowed({ meeting_id, meet_link });
    }

    if (!finalize && agent_phase === 'listening' && !(transcript || '').trim()) {
      const live_state = updateListening(meeting_id, {
        title,
        email,
        char_count: 0,
      });
      return res.json({
        status: 'listening',
        meeting_id,
        char_count: 0,
        live_state,
        trace_id: traceId,
      });
    }

    const calendarRoster = await resolveMeetingRoster({
      calendarEmail: email,
      eventId: meeting_id,
      meetLink: meet_link,
      title,
      organizerEmail: organizer_email || host?.email,
      host,
      participants,
    });

    const { row, segments, previous_ingest_id, skipped } = await syncLiveSession({
      meeting_id,
      transcript,
      title: title || calendarRoster.title,
      organizer_email: calendarRoster.host?.email || organizer_email || email,
      participants: calendarRoster.participant_emails,
      calendar_roster: { ...calendarRoster, sync_email: email || null },
      meeting_start_at: calendarRoster.start || null,
      meeting_end_at: calendarRoster.end || null,
      new_segment,
      new_session,
      segment_label,
      finalize,
      trace_id: traceId,
    });

    if (skipped || !row) {
      return res.json({
        status: 'skipped',
        meeting_id,
        char_count: (transcript || '').length,
        live_state: getState(meeting_id),
        trace_id: traceId,
      });
    }

    if (!finalize) {
      updateListening(meeting_id, {
        title: title || row.title,
        char_count: (row.transcript || '').length,
      });
      if ((row.transcript || '').trim().length > 0) {
        applyPipelineStep(meeting_id, 'transcript_saved', 'done');
      }
    }

    let signals = null;
    let notifications = null;
    const pipeline = [];

    if (finalize) {
      beginFinalize(meeting_id, { title: title || row.title, email: email || row.organizer_email });

      pipeline.push({
        step: 'transcript_saved',
        label: 'Transcript saved',
        status: 'done',
        ingest_id: row.ingest_id,
      });
      applyPipelineStep(meeting_id, 'transcript_saved', 'done', { ingest_id: row.ingest_id });

      const validation = validateMeetingIngestPayload({ meeting_id, transcript: row.transcript });
      if (!validation.valid) {
        applyPipelineStep(meeting_id, 'transcript_saved', 'error', { reason: validation.error });
        return res.status(400).json({
          error: validation.error,
          ingest_id: row.ingest_id,
          pipeline,
          live_state: getState(meeting_id),
          trace_id: traceId,
        });
      }

      if (extract_signals) {
        pipeline.push({
          step: 'gemini_extraction',
          label: 'Gemini extraction',
          status: 'active',
        });
        pipeline.push({
          step: 'notifications',
          label: 'Sending notifications',
          status: 'pending',
        });
        pipeline.push({ step: 'complete', label: 'Complete', status: 'pending' });
        applyPipelineStep(meeting_id, 'gemini_extraction', 'active');

        setImmediate(() => {
          runPostFinalizeIntelligence({ row, meeting_id, email, traceId });
        });
      }
    }

    res.json({
      status: finalize ? (extract_signals ? 'processing' : 'finalized') : 'synced',
      ingest_id: row.ingest_id,
      meeting_id,
      char_count: row.transcript.length,
      segments,
      previous_ingest_id,
      signals,
      notifications,
      pipeline,
      live_state: getState(meeting_id),
      trace_id: traceId,
    });
  } catch (err) {
    const consent = consentErrorResponse(err, traceId);
    if (consent) return res.status(consent.status).json(consent.body);
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/workspace/setup
 * GCP Pub/Sub + Workspace Events setup commands.
 */
router.get('/workspace/setup', (req, res) => {
  res.json({
    event_types: SUBSCRIBED_EVENT_TYPES,
    instructions: getWorkspaceEventsSetup(),
    trace_id: req.traceId,
  });
});

/**
 * POST /api/meetings/workspace/subscribe
 * Create Workspace Events subscription → Pub/Sub (meeting end + transcript ready).
 */
router.post('/workspace/subscribe', async (req, res) => {
  const traceId = req.traceId;
  const email = req.body?.email || process.env.DEFAULT_CALENDAR_EMAIL;
  if (!email) {
    return res.status(400).json({ error: 'email required (body or DEFAULT_CALENDAR_EMAIL)', trace_id: traceId });
  }
  try {
    const subscription = await createMeetUserSubscription(email, {
      eventTypes: req.body?.event_types,
      ttl: req.body?.ttl,
    });
    res.status(201).json({
      status: 'subscribed',
      email,
      subscription,
      event_types: SUBSCRIBED_EVENT_TYPES,
      trace_id: traceId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/meetings/workspace/subscriptions?email=
 */
router.get('/workspace/subscriptions', async (req, res) => {
  const traceId = req.traceId;
  const email = req.query.email || process.env.DEFAULT_CALENDAR_EMAIL;
  if (!email) {
    return res.status(400).json({ error: 'email query param required', trace_id: traceId });
  }
  try {
    const result = await listWorkspaceSubscriptions(email);
    res.json({ email, ...result, trace_id: traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/meetings/workspace/pubsub
 * Pub/Sub push endpoint — conference ended / transcript file generated → Drive fetch → Gemini.
 */
router.post('/workspace/pubsub', async (req, res) => {
  const traceId = req.traceId;
  res.status(204).send();
  setImmediate(async () => {
    try {
      const result = await handlePubSubPush(req.body, {
        email: req.body?.seller_email || process.env.DEFAULT_CALENDAR_EMAIL,
        traceId,
      });
      console.info(`[workspace/pubsub ${traceId}]`, result.ok ? 'ok' : result.reason, result.meeting_id || '');
    } catch (err) {
      console.error(`[workspace/pubsub ${traceId}]`, err.message);
    }
  });
});

router.post('/agent/webhook', requirePassiveIngestKey, async (req, res) => {
    const traceId = req.traceId;
    try {
      const normalized = normalizeAgentWebhook(req.body);
      const payload = {
        meeting_id: normalized.meeting_id,
        transcript: normalized.transcript,
        opportunity_id: normalized.opportunity_id,
        metadata: normalized.metadata,
      };

      const validation = validateMeetingIngestPayload(payload);
      if (!validation.valid) {
        return res.status(400).json({
          error: validation.error,
          validation_failed: true,
          trace_id: traceId,
        });
      }

      const {
        meeting_id,
        transcript,
        opportunity_id = null,
        metadata = {},
      } = payload;

      const now = new Date().toISOString();
      const row = {
        ingest_id: uuidv4(),
        meeting_id,
        platform: 'google_meet',
        opportunity_id,
        transcript,
        title: metadata.title || null,
        organizer_email: metadata.organizer_email || null,
        meeting_start_at: isValidDate(metadata.meeting_start_at)
          ? new Date(metadata.meeting_start_at).toISOString()
          : null,
        meeting_end_at: isValidDate(metadata.meeting_end_at)
          ? new Date(metadata.meeting_end_at).toISOString()
          : null,
        participants: Array.isArray(metadata.participants) ? metadata.participants : [],
        source: metadata.source || 'meet-agent-webhook',
        raw_payload: JSON.stringify(req.body),
        received_at: now,
        trace_id: traceId,
      };

      await insertRows('meeting_ingest_events', [row]);

      res.status(202).json({
        status: 'accepted',
        message: 'Agent webhook processed → L0 ingest stored.',
        ingest_id: row.ingest_id,
        meeting_id,
        trace_id: traceId,
      });
    } catch (err) {
      console.error(`[TRACE ${traceId}] Agent webhook error:`, err.message);
      res.status(500).json({ error: err.message, trace_id: traceId });
    }
});

module.exports = router;
