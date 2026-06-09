/**
 * L2–L4 for meeting ingests: Gemini extract, gap detection, store signals.
 */
const { v4: uuidv4 } = require('uuid');
const { extractSignals } = require('./gemini');
const { getMeetingContextFromIngest, resolveRosterForIngest } = require('./calendarRoster');
const {
  isDlpEnabled,
  isDlpRequired,
  deidentifyTranscript,
  sanitizeMeetingContextForGemini,
  writeDlpAuditLog,
} = require('./dlp');
const { normalizeMeetingTitle } = require('../templates/meetIntelligenceEmail');
const { runQuery, insertRows, DATASET } = require('./bigquery');

async function getPreviousSentiment({ opportunity_id, meeting_id, beforeISO }) {
  if (opportunity_id) {
    const rows = await runQuery(
      `SELECT sentiment_score, created_at FROM ${DATASET}.transcripts
       WHERE opportunity_id = @opportunity_id
       AND created_at < @before
       ORDER BY created_at DESC LIMIT 1`,
      { opportunity_id, before: beforeISO }
    );
    if (rows.length) return rows[0];
  }

  const rows = await runQuery(
    `SELECT CAST(JSON_VALUE(raw_payload, '$.sentiment_score') AS FLOAT64) AS sentiment_score,
            received_at AS created_at
     FROM ${DATASET}.meeting_ingest_events
     WHERE meeting_id = @meeting_id AND received_at < @before
       AND JSON_VALUE(raw_payload, '$.sentiment_score') IS NOT NULL
     ORDER BY received_at DESC LIMIT 1`,
    { meeting_id, before: beforeISO }
  );
  return rows[0] || null;
}

async function detectActivityGap(opportunity_id, meetingEndISO) {
  if (!opportunity_id) return null;

  const rows = await runQuery(
    `SELECT opportunity_id, account_name, deal_value, last_activity_date, stage
     FROM ${DATASET}.opportunities WHERE opportunity_id = @opportunity_id LIMIT 1`,
    { opportunity_id }
  );
  if (!rows.length || !rows[0].last_activity_date) return null;

  const last = new Date(rows[0].last_activity_date.value || rows[0].last_activity_date);
  const meetingEnd = new Date(meetingEndISO);
  const gapDays = Math.floor((meetingEnd - last) / 86400000);

  if (gapDays < 14) return null;

  return {
    type: 'activity_gap',
    priority: gapDays >= 30 ? 'high' : 'medium',
    gap_days: gapDays,
    account_name: rows[0].account_name,
    deal_value: rows[0].deal_value,
    stage: rows[0].stage,
    message: `CRM last activity was ${gapDays} days before this call — update CRM and follow up.`,
  };
}

function buildAlertsFromSignals(signals, { sentimentDelta, gap, ingest }) {
  const alerts = [];
  const title = normalizeMeetingTitle(ingest.title || ingest.meeting_id);

  if (gap) {
    alerts.push({
      category: 'activity_gap',
      type: 'warning',
      priority: gap.priority,
      title: 'Activity gap detected',
      message: `${gap.account_name || title}: ${gap.message}`,
      gap_days: gap.gap_days,
      opportunity_id: ingest.opportunity_id,
    });
  }

  if (signals.sentiment_score != null && signals.sentiment_score < -0.3) {
    alerts.push({
      category: 'sentiment',
      type: 'error',
      priority: signals.sentiment_score < -0.6 ? 'high' : 'medium',
      title: 'Negative call sentiment',
      message: `"${title}" — sentiment ${signals.sentiment_score.toFixed(2)}. ${signals.summary || ''}`,
      sentiment_score: signals.sentiment_score,
      opportunity_id: ingest.opportunity_id,
    });
  }

  if (sentimentDelta != null && sentimentDelta <= -0.25) {
    alerts.push({
      category: 'sentiment_drop',
      type: 'error',
      priority: sentimentDelta <= -0.4 ? 'high' : 'medium',
      title: 'Sentiment dropped vs last call',
      message: `"${title}" — dropped ${Math.abs(sentimentDelta).toFixed(2)} points vs previous conversation.`,
      sentiment_score: signals.sentiment_score,
      sentiment_delta: sentimentDelta,
      opportunity_id: ingest.opportunity_id,
    });
  }

  if (signals.urgency === 'high') {
    alerts.push({
      category: 'urgency',
      type: 'error',
      priority: 'high',
      title: 'High urgency — act today',
      message: `"${title}": ${signals.summary || 'Customer needs immediate follow-up.'}`,
      opportunity_id: ingest.opportunity_id,
    });
  }

  if (signals.intent === 'delay' || signals.intent === 'cancel') {
    alerts.push({
      category: 'intent',
      type: 'error',
      priority: 'high',
      title: `Customer intent: ${signals.intent}`,
      message: `"${title}" — deal may slip or churn. ${signals.summary || ''}`,
      opportunity_id: ingest.opportunity_id,
    });
  }

  for (const flag of signals.risk_flags || []) {
    alerts.push({
      category: 'risk',
      type: 'warning',
      priority: signals.urgency === 'high' ? 'high' : 'medium',
      title: 'Risk flag from call',
      message: `"${title}": ${flag}`,
      opportunity_id: ingest.opportunity_id,
    });
  }

  if (!ingest.opportunity_id && (signals.risk_flags?.length || signals.sentiment_score < -0.2)) {
    alerts.push({
      category: 'crm_link',
      type: 'info',
      priority: 'medium',
      title: 'Link call to opportunity',
      message: `"${title}" has signals but no opportunity_id — link in CRM for full gap tracking.`,
      opportunity_id: null,
    });
  }

  // Always email host a post-call summary after Gemini extraction
  const summaryParts = [
    signals.summary,
    signals.sentiment != null ? `Sentiment: ${signals.sentiment} (${signals.sentiment_score?.toFixed(2) ?? 'n/a'})` : null,
    signals.urgency ? `Urgency: ${signals.urgency}` : null,
    signals.intent ? `Intent: ${signals.intent}` : null,
    signals.risk_flags?.length ? `Risk flags: ${signals.risk_flags.join('; ')}` : null,
    signals.action_items?.length ? `Actions: ${signals.action_items.join('; ')}` : null,
  ].filter(Boolean);

  alerts.unshift({
    category: 'meeting_summary',
    type: signals.sentiment === 'negative' ? 'warning' : 'info',
    priority: signals.urgency === 'high' ? 'high' : 'medium',
    title: `Meet summary: ${title}`,
    message: summaryParts.join(' · ') || `Gemini processed your Meet call "${title}".`,
    sentiment_score: signals.sentiment_score ?? null,
    opportunity_id: ingest.opportunity_id,
  });

  return alerts;
}

async function resolveHostEmailFromIngestAsync(ingest) {
  const roster = await resolveRosterForIngest(ingest);
  return roster.host?.email || ingest.organizer_email || null;
}

function resolveHostEmailFromIngest(ingest) {
  const context = getMeetingContextFromIngest(ingest);
  return context.host?.email || ingest.organizer_email || null;
}

/** Email the Meet host (Calendar organizer), not the OAuth login account. */
function resolveNotificationRecipient(ingest, explicitRecipient) {
  if (explicitRecipient) return explicitRecipient;
  const hostEmail = resolveHostEmailFromIngest(ingest);
  if (hostEmail) return hostEmail;
  return process.env.SELLER_NOTIFY_EMAIL || process.env.DEFAULT_CALENDAR_EMAIL || null;
}

async function resolveNotificationRecipientAsync(ingest, explicitRecipient) {
  const recipients = await resolveNotificationRecipientsAsync(ingest, explicitRecipient);
  return recipients[0] || null;
}

function emailsFromRoster(roster) {
  const seen = new Map();
  const add = (entry) => {
    const email = typeof entry === 'string' ? entry : entry?.email;
    if (!email || !String(email).includes('@')) return;
    if (String(email).endsWith('@resource.calendar.google.com')) return;
    const lower = String(email).toLowerCase();
    if (!seen.has(lower)) seen.set(lower, email);
  };
  add(roster?.host?.email);
  for (const p of roster?.participants || []) add(p);
  for (const e of roster?.participant_emails || []) add(e);
  return [...seen.values()];
}

function mergeParticipantsFromIngest(roster, ingest) {
  const base = roster || {
    participants: [],
    participant_emails: [],
    host: null,
    source: 'unknown',
  };
  const seen = new Map();
  const add = (entry) => {
    const email = typeof entry === 'string' ? entry : entry?.email;
    if (!email || !String(email).includes('@')) return;
    if (String(email).endsWith('@resource.calendar.google.com')) return;
    const lower = String(email).toLowerCase();
    if (!seen.has(lower)) {
      seen.set(lower, {
        email,
        name: (typeof entry === 'object' && entry?.name) || String(email).split('@')[0],
        role: entry?.role || (email === base.host?.email ? 'host' : 'participant'),
        response: entry?.response || null,
      });
    }
  };

  add(base.host);
  for (const p of base.participants || []) add(p);
  for (const e of base.participant_emails || []) add(e);
  if (Array.isArray(ingest?.participants)) {
    for (const e of ingest.participants) add(e);
  }
  if (ingest?.organizer_email) add({ email: ingest.organizer_email, role: 'host' });

  const participants = [...seen.values()];
  const host =
    base.host ||
    participants.find((p) => p.role === 'host') ||
    (ingest?.organizer_email ? { email: ingest.organizer_email, name: ingest.organizer_email.split('@')[0], role: 'host' } : null);

  return {
    ...base,
    host,
    host_email: host?.email || base.host_email || ingest?.organizer_email || null,
    participants,
    participant_emails: participants.map((p) => p.email),
  };
}

/** Host + all participants from Calendar roster and ingest row. Never collapse to one address. */
async function resolveNotificationRecipientsAsync(ingest, explicitRecipient) {
  let roster = await resolveRosterForIngest(ingest);
  roster = mergeParticipantsFromIngest(roster, ingest);
  const emails = emailsFromRoster(roster);

  if (emails.length) return emails;

  const fallback =
    explicitRecipient ||
    roster?.host?.email ||
    ingest?.organizer_email ||
    process.env.SELLER_NOTIFY_EMAIL ||
    process.env.DEFAULT_CALENDAR_EMAIL ||
    null;
  return fallback ? [fallback] : [];
}

function resolveHostEmail(ingest, emailOverride) {
  return resolveNotificationRecipient(ingest, emailOverride);
}

/**
 * Run Gemini + gap rules on one L0 ingest row. Idempotent via raw_payload flag.
 */
async function processIngestIntelligence(ingest, traceId, { force = false } = {}) {
  let payload = {};
  try {
    payload = JSON.parse(ingest.raw_payload || '{}');
  } catch {
    payload = {};
  }

  if (!force && payload.intelligence_processed) {
    return { skipped: true, ingest_id: ingest.ingest_id, alerts: [], reason: 'already_processed' };
  }

  const existingIntel = await runQuery(
    `SELECT ingest_id FROM ${DATASET}.meeting_intelligence WHERE ingest_id = @ingest_id LIMIT 1`,
    { ingest_id: ingest.ingest_id }
  );
  if (!force && existingIntel.length) {
    return { skipped: true, ingest_id: ingest.ingest_id, alerts: [], reason: 'intelligence_exists' };
  }

  const roster = await resolveRosterForIngest(ingest);
  const meetingContext = {
    title: ingest.title,
    organizer_email: roster.host?.email || ingest.organizer_email,
    host: roster.host,
    participants: roster.participants || [],
    roster_source: roster.source || null,
  };

  let transcriptForGemini = ingest.transcript;
  let geminiContext = meetingContext;

  if (isDlpEnabled()) {
    const dlpResult = await deidentifyTranscript(ingest.transcript, {
      ingest_id: ingest.ingest_id,
      meeting_id: ingest.meeting_id,
      trace_id: traceId,
    });

    if (!dlpResult.ok) {
      await writeDlpAuditLog({
        ingest_id: ingest.ingest_id,
        meeting_id: ingest.meeting_id,
        trace_id: traceId,
        status: 'failed',
        error: dlpResult.error,
        original_chars: ingest.transcript?.length ?? null,
      });
      if (isDlpRequired()) {
        throw new Error(`DLP de-identification failed: ${dlpResult.error}`);
      }
      console.warn(`[TRACE ${traceId}] DLP failed (fail-open) — sending raw transcript to Gemini`);
    } else if (!dlpResult.skipped) {
      transcriptForGemini = dlpResult.deidentifiedText;
      geminiContext = sanitizeMeetingContextForGemini(meetingContext);
      payload.dlp_applied = true;
      payload.dlp_finding_counts = dlpResult.findingCounts;
      await writeDlpAuditLog({
        ingest_id: ingest.ingest_id,
        meeting_id: ingest.meeting_id,
        trace_id: traceId,
        status: 'success',
        info_types: dlpResult.info_types,
        findingCounts: dlpResult.findingCounts,
        transformedBytes: dlpResult.transformedBytes,
        original_chars: dlpResult.original_chars,
        redacted_chars: dlpResult.redacted_chars,
      });
    }
  }

  const signals = await extractSignals(transcriptForGemini, geminiContext);
  const beforeISO = ingest.received_at || new Date().toISOString();

  const [prev, gap] = await Promise.all([
    getPreviousSentiment({
      opportunity_id: ingest.opportunity_id,
      meeting_id: ingest.meeting_id,
      beforeISO,
    }),
    ingest.opportunity_id
      ? detectActivityGap(ingest.opportunity_id, ingest.meeting_end_at || beforeISO)
      : Promise.resolve(null),
  ]);

  const sentimentDelta =
    prev?.sentiment_score != null && signals.sentiment_score != null
      ? signals.sentiment_score - prev.sentiment_score
      : null;

  const alerts = buildAlertsFromSignals(signals, { sentimentDelta, gap, ingest });

  if (ingest.opportunity_id) {
    const signalRows = (signals.risk_flags || []).map((flag) => ({
      signal_id: uuidv4(),
      opportunity_id: ingest.opportunity_id,
      signal_type: 'risk',
      description: flag,
      severity: signals.urgency || 'medium',
      extracted_at: new Date().toISOString(),
    }));

    if (signalRows.length) await insertRows('signals', signalRows);

    await insertRows('transcripts', [
      {
        transcript_id: uuidv4(),
        opportunity_id: ingest.opportunity_id,
        speaker: 'seller',
        content: ingest.transcript,
        sentiment_score: signals.sentiment_score,
        risk_flags: signals.risk_flags || [],
        created_at: new Date().toISOString(),
      },
    ]);
  }

  payload.intelligence_processed = true;
  payload.sentiment_score = signals.sentiment_score;
  payload.extraction_source = signals.extraction_source || 'gemini';

  await insertRows('meeting_intelligence', [
    {
      intelligence_id: uuidv4(),
      ingest_id: ingest.ingest_id,
      meeting_id: ingest.meeting_id,
      opportunity_id: ingest.opportunity_id || null,
      seller_email: roster.host?.email || resolveHostEmailFromIngest(ingest),
      sentiment: signals.sentiment,
      sentiment_score: signals.sentiment_score,
      sentiment_delta: sentimentDelta,
      urgency: signals.urgency,
      intent: signals.intent,
      summary: signals.extraction_source === 'rules_fallback'
        ? `[Rule-based] ${signals.summary || ''}`
        : signals.summary || null,
      risk_flags: signals.risk_flags || [],
      gap_days: gap?.gap_days ?? null,
      alerts_json: JSON.stringify({
        alerts,
        speaker_analysis: signals.speaker_analysis || [],
        roster: meetingContext,
      }),
      processed_at: new Date().toISOString(),
      trace_id: traceId,
    },
  ]);

  return {
    skipped: false,
    ingest_id: ingest.ingest_id,
    meeting_id: ingest.meeting_id,
    signals,
    sentiment_delta: sentimentDelta,
    gap,
    alerts,
    roster: meetingContext,
    roster_source: roster.source || meetingContext.roster_source,
  };
}

module.exports = {
  processIngestIntelligence,
  detectActivityGap,
  buildAlertsFromSignals,
  resolveHostEmail,
  resolveHostEmailFromIngest,
  resolveHostEmailFromIngestAsync,
  resolveNotificationRecipient,
  resolveNotificationRecipientAsync,
  resolveNotificationRecipientsAsync,
  mergeParticipantsFromIngest,
};
