/**
 * Live pipeline metrics — meeting_ingest_events, meeting_intelligence, seller_notifications only.
 * No seeded CRM / dummy opportunity data.
 */
const { runQuery, DATASET } = require('./bigquery');

const FINALIZED_FILTER = `
  AND transcript IS NOT NULL
  AND LENGTH(TRIM(transcript)) > 0
  AND (source IS NULL OR source != 'diagnostic-script')
  AND (
    JSON_VALUE(raw_payload, '$.session_status') IS NULL
    OR JSON_VALUE(raw_payload, '$.session_status') = 'finalized'
  )
`;

async function getDashboardSummary() {
  const [kpiRow] = await runQuery(`
    WITH ingests AS (
      SELECT ingest_id, meeting_id, title, source, received_at, LENGTH(transcript) AS chars
      FROM \`${DATASET}.meeting_ingest_events\`
      WHERE 1=1 ${FINALIZED_FILTER}
    ),
    intel AS (
      SELECT intelligence_id, meeting_id, sentiment_score, urgency, processed_at
      FROM \`${DATASET}.meeting_intelligence\`
    ),
    notifies AS (
      SELECT notification_id, delivery_status
      FROM \`${DATASET}.seller_notifications\`
    )
    SELECT
      (SELECT COUNT(DISTINCT meeting_id) FROM ingests) AS meetings_captured,
      (SELECT COUNT(*) FROM ingests) AS transcripts_saved,
      (SELECT COUNT(*) FROM intel) AS intelligence_processed,
      (SELECT AVG(sentiment_score) FROM intel) AS avg_sentiment,
      (SELECT COUNT(*) FROM intel WHERE urgency = 'high' OR sentiment_score <= -0.3) AS high_priority_count,
      (SELECT COUNT(*) FROM notifies) AS notifications_total,
      (SELECT COUNT(*) FROM notifies WHERE delivery_status = 'delivered') AS notifications_delivered
  `);

  const stageBreakdown = await runQuery(`
    SELECT
      COALESCE(source, 'unknown') AS stage,
      COUNT(*) AS count,
      SUM(LENGTH(transcript)) AS value
    FROM \`${DATASET}.meeting_ingest_events\`
    WHERE 1=1 ${FINALIZED_FILTER}
    GROUP BY source
    ORDER BY count DESC
  `);

  const sentimentTrend = await runQuery(`
    SELECT
      DATE_TRUNC(processed_at, WEEK) AS week,
      AVG(sentiment_score) AS avg_sentiment,
      COUNT(*) AS transcript_count
    FROM \`${DATASET}.meeting_intelligence\`
    WHERE processed_at IS NOT NULL
    GROUP BY week
    ORDER BY week DESC
    LIMIT 12
  `);

  const signalBreakdown = await runQuery(`
    SELECT
      'risk' AS signal_type,
      COALESCE(urgency, 'medium') AS severity,
      COUNT(*) AS count
    FROM \`${DATASET}.meeting_intelligence\`
    WHERE ARRAY_LENGTH(risk_flags) > 0 OR urgency IN ('high', 'medium')
    GROUP BY urgency
    ORDER BY count DESC
  `);

  const topRiskMeetings = await runQuery(`
    SELECT
      i.meeting_id,
      COALESCE(i.title, i.meeting_id) AS account_name,
      intel.sentiment_score AS risk_score,
      intel.urgency AS stage,
      intel.summary,
      intel.processed_at AS received_at
    FROM \`${DATASET}.meeting_intelligence\` intel
    JOIN \`${DATASET}.meeting_ingest_events\` i ON i.ingest_id = intel.ingest_id
    ORDER BY intel.sentiment_score ASC, intel.processed_at DESC
    LIMIT 8
  `);

  const recentMeetings = await runQuery(`
    SELECT ingest_id, meeting_id, title, source, organizer_email, received_at, LENGTH(transcript) AS char_count
    FROM \`${DATASET}.meeting_ingest_events\`
    WHERE 1=1 ${FINALIZED_FILTER}
    ORDER BY received_at DESC
    LIMIT 10
  `);

  const kpis = kpiRow || {};
  return {
    kpis: {
      meetings_captured: kpis.meetings_captured || 0,
      transcripts_saved: kpis.transcripts_saved || 0,
      intelligence_processed: kpis.intelligence_processed || 0,
      avg_sentiment: kpis.avg_sentiment ?? 0,
      high_priority_count: kpis.high_priority_count || 0,
      notifications_total: kpis.notifications_total || 0,
      notifications_delivered: kpis.notifications_delivered || 0,
      total_opportunities: kpis.meetings_captured || 0,
      total_pipeline_value: kpis.transcripts_saved || 0,
      avg_risk_score: kpis.avg_sentiment != null ? Math.max(0, -kpis.avg_sentiment) : 0,
      high_risk_count: kpis.high_priority_count || 0,
      closed_won_count: kpis.intelligence_processed || 0,
      closed_won_value: kpis.notifications_delivered || 0,
    },
    stage_breakdown: stageBreakdown.map((r) => ({
      stage: r.stage,
      count: r.count,
      value: r.value,
    })),
    sentiment_trend: sentimentTrend,
    signal_breakdown: signalBreakdown,
    top_risk_opportunities: topRiskMeetings.map((r) => ({
      opportunity_id: r.meeting_id,
      account_name: r.account_name,
      deal_value: 0,
      risk_score: r.risk_score != null ? Math.max(0, -Number(r.risk_score)) : 0.5,
      stage: r.stage || 'processed',
      summary: r.summary,
    })),
    recent_meetings: recentMeetings,
    data_source: 'live_pipeline',
    generated_at: new Date().toISOString(),
  };
}

async function getMeetingPipeline(limit = 100) {
  return runQuery(
    `
    SELECT
      i.meeting_id AS opportunity_id,
      COALESCE(i.title, i.meeting_id) AS account_name,
      0 AS deal_value,
      CASE
        WHEN intel.intelligence_id IS NOT NULL THEN 'Processed'
        ELSE 'Ingested'
      END AS stage,
      CAST(DATE(i.received_at) AS STRING) AS close_date,
      CAST(DATE(COALESCE(intel.processed_at, i.received_at)) AS STRING) AS last_activity_date,
      COALESCE(intel.intent, i.source, 'meet') AS forecast_category,
      CASE
        WHEN intel.sentiment_score IS NULL THEN 0.3
        ELSE GREATEST(0, LEAST(1, -intel.sentiment_score))
      END AS risk_score,
      i.ingest_id,
      i.source,
      intel.urgency,
      intel.summary
    FROM \`${DATASET}.meeting_ingest_events\` i
    LEFT JOIN \`${DATASET}.meeting_intelligence\` intel ON intel.ingest_id = i.ingest_id
    WHERE 1=1 ${FINALIZED_FILTER}
    QUALIFY ROW_NUMBER() OVER (PARTITION BY i.meeting_id ORDER BY i.received_at DESC) = 1
    ORDER BY i.received_at DESC
    LIMIT @limit
    `,
    { limit: Math.min(parseInt(limit, 10) || 100, 200) }
  );
}

async function getHighRiskMeetings(limit = 20) {
  return runQuery(
    `
    SELECT
      i.meeting_id AS opportunity_id,
      COALESCE(i.title, i.meeting_id) AS account_name,
      0 AS deal_value,
      COALESCE(intel.urgency, 'high') AS stage,
      CAST(DATE(i.received_at) AS STRING) AS close_date,
      CAST(DATE(intel.processed_at) AS STRING) AS last_activity_date,
      intel.intent AS forecast_category,
      GREATEST(0, LEAST(1, -intel.sentiment_score)) AS risk_score,
      ARRAY_LENGTH(intel.risk_flags) AS signal_count,
      intel.summary
    FROM \`${DATASET}.meeting_intelligence\` intel
    JOIN \`${DATASET}.meeting_ingest_events\` i ON i.ingest_id = intel.ingest_id
    WHERE intel.urgency = 'high'
       OR intel.sentiment_score <= -0.3
       OR ARRAY_LENGTH(intel.risk_flags) >= 2
    ORDER BY intel.sentiment_score ASC, intel.processed_at DESC
    LIMIT @limit
    `,
    { limit: Math.min(parseInt(limit, 10) || 20, 50) }
  );
}

async function getLiveSignals(limit = 50, { severity, opportunity_id } = {}) {
  const params = { limit: Math.min(parseInt(limit, 10) || 50, 100) };
  let filter = '1=1';
  if (opportunity_id) {
    filter += ' AND intel.meeting_id = @opportunity_id';
    params.opportunity_id = opportunity_id;
  }
  if (severity) {
    filter += ' AND intel.urgency = @severity';
    params.severity = severity;
  }

  return runQuery(
    `
    SELECT
      CONCAT(intel.intelligence_id, '-', CAST(off AS STRING)) AS signal_id,
      intel.meeting_id AS opportunity_id,
      intel.ingest_id,
      'risk' AS signal_type,
      flag AS description,
      COALESCE(intel.urgency, 'medium') AS severity,
      intel.processed_at AS extracted_at
    FROM \`${DATASET}.meeting_intelligence\` intel,
    UNNEST(intel.risk_flags) AS flag WITH OFFSET AS off
    WHERE ARRAY_LENGTH(intel.risk_flags) > 0 AND ${filter.replace(/intel\./g, 'intel.')}

    UNION ALL

    SELECT
      intel.intelligence_id AS signal_id,
      intel.meeting_id AS opportunity_id,
      intel.ingest_id,
      'insight' AS signal_type,
      COALESCE(intel.summary, 'Meeting intelligence processed') AS description,
      COALESCE(intel.urgency, 'medium') AS severity,
      intel.processed_at AS extracted_at
    FROM \`${DATASET}.meeting_intelligence\` intel
    WHERE (intel.risk_flags IS NULL OR ARRAY_LENGTH(intel.risk_flags) = 0)
      AND intel.urgency IN ('high', 'medium')
      AND ${filter}

    ORDER BY extracted_at DESC
    LIMIT @limit
    `,
    params
  );
}

async function getLiveTranscripts(limit = 50) {
  return runQuery(
    `
    SELECT
      i.ingest_id,
      i.meeting_id,
      i.title,
      i.organizer_email,
      i.source,
      i.received_at,
      LENGTH(i.transcript) AS char_count,
      intel.sentiment,
      intel.sentiment_score,
      intel.summary,
      intel.urgency,
      n.delivery_status AS email_status,
      n.recipient_email AS email_sent_to,
      n.delivered_at AS email_sent_at
    FROM \`${DATASET}.meeting_ingest_events\` i
    LEFT JOIN \`${DATASET}.meeting_intelligence\` intel ON intel.ingest_id = i.ingest_id
    LEFT JOIN \`${DATASET}.seller_notifications\` n ON n.ingest_id = i.ingest_id
    WHERE 1=1 ${FINALIZED_FILTER}
    ORDER BY i.received_at DESC
    LIMIT @limit
    `,
    { limit: Math.min(parseInt(limit, 10) || 50, 100) }
  );
}

async function getMeetingPipelineStatus(meetingId) {
  const rows = await runQuery(
    `
    SELECT
      i.ingest_id,
      i.meeting_id,
      i.title,
      i.organizer_email,
      i.received_at,
      intel.ingest_id IS NOT NULL AS has_intelligence,
      intel.summary,
      n.delivery_status,
      n.recipient_email,
      n.delivered_at
    FROM \`${DATASET}.meeting_ingest_events\` i
    LEFT JOIN \`${DATASET}.meeting_intelligence\` intel ON intel.ingest_id = i.ingest_id
    LEFT JOIN \`${DATASET}.seller_notifications\` n ON n.ingest_id = i.ingest_id
    WHERE i.meeting_id = @meeting_id
    ${FINALIZED_FILTER}
    ORDER BY i.received_at DESC
    LIMIT 1
    `,
    { meeting_id: meetingId }
  );
  return rows[0] || null;
}

module.exports = {
  getDashboardSummary,
  getMeetingPipeline,
  getHighRiskMeetings,
  getLiveSignals,
  getLiveTranscripts,
  getMeetingPipelineStatus,
};
