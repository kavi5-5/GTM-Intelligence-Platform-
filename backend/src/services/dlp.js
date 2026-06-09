/**
 * L1.5 — Cloud DLP de-identification before Gemini extraction.
 * Raw transcripts stay in BigQuery; only redacted text is sent to Gemini.
 */
const { v4: uuidv4 } = require('uuid');
const { insertRows } = require('./bigquery');

const DEFAULT_INFO_TYPES = [
  'PERSON_NAME',
  'EMAIL_ADDRESS',
  'PHONE_NUMBER',
  'CREDIT_CARD_NUMBER',
  'US_SOCIAL_SECURITY_NUMBER',
  'ORGANIZATION_NAME',
];

let dlpClient = null;

function getDlpConfig() {
  const infoTypes = (process.env.DLP_INFO_TYPES || DEFAULT_INFO_TYPES.join(','))
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  return {
    enabled: process.env.DLP_ENABLED === 'true',
    fail_closed: process.env.DLP_FAIL_CLOSED !== 'false',
    location: process.env.DLP_LOCATION || 'global',
    project_id: process.env.GCP_PROJECT_ID || null,
    info_types: infoTypes,
  };
}

function isDlpEnabled() {
  return getDlpConfig().enabled;
}

function isDlpRequired() {
  const cfg = getDlpConfig();
  return cfg.enabled && cfg.fail_closed;
}

function getDlpClient() {
  if (dlpClient) return dlpClient;

  const { DlpServiceClient } = require('@google-cloud/dlp');

  const gcpAuthOptions = process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON
    ? { credentials: JSON.parse(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON) }
    : process.env.GOOGLE_APPLICATION_CREDENTIALS
      ? { keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS }
      : {};

  dlpClient = new DlpServiceClient({
    projectId: process.env.GCP_PROJECT_ID,
    ...gcpAuthOptions,
  });
  return dlpClient;
}

function parseFindingCounts(response = {}) {
  const counts = {};
  const stats = response.inspectResult?.infoTypeStats || [];
  for (const stat of stats) {
    const name = stat.infoType?.name || stat.infoType;
    const count = Number(stat.count || stat.excludedCount || 0);
    if (name && count > 0) counts[name] = (counts[name] || 0) + count;
  }
  return counts;
}

/**
 * Strip emails/names from Calendar roster before sending context to Gemini.
 * Mapping (ingest_id, organizer_email, participants[]) stays on the BigQuery row.
 */
function sanitizeMeetingContextForGemini(context = {}) {
  const participants = (context.participants || [])
    .filter((p) => p.role !== 'host')
    .map((p, index) => ({
      role: p.role || 'participant',
      label: `Participant ${index + 1}`,
    }));

  return {
    title: context.title,
    pii_safe: true,
    host: context.host || context.organizer_email
      ? { role: 'host', label: 'Host' }
      : null,
    participants,
    roster_source: context.roster_source || null,
  };
}

/**
 * De-identify transcript text via Cloud DLP token replacement.
 * @returns {{ ok: boolean, deidentifiedText: string, findingCounts: object, transformedBytes: number, error?: string }}
 */
async function deidentifyTranscript(transcriptText, { ingest_id, meeting_id, trace_id } = {}) {
  const text = (transcriptText || '').trim();
  if (!text) {
    return {
      ok: true,
      deidentifiedText: '',
      findingCounts: {},
      transformedBytes: 0,
      skipped: true,
    };
  }

  const cfg = getDlpConfig();
  if (!cfg.enabled) {
    return {
      ok: true,
      deidentifiedText: text,
      findingCounts: {},
      transformedBytes: 0,
      skipped: true,
    };
  }

  if (!cfg.project_id) {
    return {
      ok: false,
      deidentifiedText: text,
      findingCounts: {},
      transformedBytes: 0,
      error: 'GCP_PROJECT_ID is not configured for DLP',
    };
  }

  try {
    const client = getDlpClient();
    const parent = `projects/${cfg.project_id}/locations/${cfg.location}`;

    const [response] = await client.deidentifyContent({
      parent,
      deidentifyConfig: {
        infoTypeTransformations: {
          transformations: [
            {
              primitiveTransformation: {
                replaceWithInfoTypeConfig: {},
              },
            },
          ],
        },
      },
      inspectConfig: {
        infoTypes: cfg.info_types.map((name) => ({ name })),
        minLikelihood: 'POSSIBLE',
      },
      item: { value: text },
    });

    const deidentifiedText = response.item?.value ?? text;
    const findingCounts = parseFindingCounts(response);
    const transformedBytes = Number(response.overview?.transformedBytes || 0);

    console.info(
      `[TRACE ${trace_id || 'n/a'}] DLP de-identified ingest=${ingest_id || 'n/a'} ` +
        `(${text.length} → ${deidentifiedText.length} chars, findings=${JSON.stringify(findingCounts)})`
    );

    return {
      ok: true,
      deidentifiedText,
      findingCounts,
      transformedBytes,
      info_types: cfg.info_types,
      original_chars: text.length,
      redacted_chars: deidentifiedText.length,
    };
  } catch (err) {
    console.error(
      `[TRACE ${trace_id || 'n/a'}] DLP de-identification failed for ingest=${ingest_id || 'n/a'}:`,
      err.message
    );
    return {
      ok: false,
      deidentifiedText: text,
      findingCounts: {},
      transformedBytes: 0,
      error: err.message,
    };
  }
}

async function writeDlpAuditLog({
  ingest_id,
  meeting_id,
  trace_id,
  status,
  info_types,
  findingCounts,
  transformedBytes,
  original_chars,
  redacted_chars,
  error,
}) {
  try {
    await insertRows('dlp_audit_log', [
      {
        audit_id: uuidv4(),
        ingest_id: ingest_id || null,
        meeting_id: meeting_id || null,
        trace_id: trace_id || null,
        status: status || 'unknown',
        info_types_json: JSON.stringify(info_types || []),
        finding_counts_json: JSON.stringify(findingCounts || {}),
        transformed_bytes: transformedBytes ?? null,
        original_chars: original_chars ?? null,
        redacted_chars: redacted_chars ?? null,
        error_message: error || null,
        created_at: new Date().toISOString(),
      },
    ]);
  } catch (auditErr) {
    console.warn(`DLP audit log write failed: ${auditErr.message}`);
  }
}

module.exports = {
  getDlpConfig,
  isDlpEnabled,
  isDlpRequired,
  deidentifyTranscript,
  sanitizeMeetingContextForGemini,
  writeDlpAuditLog,
};
