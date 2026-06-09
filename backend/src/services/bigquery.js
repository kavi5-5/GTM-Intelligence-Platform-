const fs = require('fs');
const path = require('path');
const { BigQuery } = require('@google-cloud/bigquery');

// In production (Cloud Run), pass the key JSON as GOOGLE_APPLICATION_CREDENTIALS_JSON env var.
// Locally, use the key file path in GOOGLE_APPLICATION_CREDENTIALS.
const gcpAuthOptions = process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON
  ? { credentials: JSON.parse(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON) }
  : { keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS };

const bigquery = new BigQuery({
  projectId: process.env.GCP_PROJECT_ID,
  location: process.env.BIGQUERY_LOCATION || 'US',
  ...gcpAuthOptions,
});

const DATASET = process.env.BIGQUERY_DATASET || 'gtm_intelligence';

/**
 * BigQuery wraps INT64, DATE, TIMESTAMP, NUMERIC values in {value: "..."} objects.
 * This recursively unwraps them to plain JS primitives so React can render them.
 */
function sanitizeRow(obj) {
  if (obj === null || obj === undefined) return obj;

  // BigQuery special value wrapper: {value: "..."}
  if (typeof obj === 'object' && Object.keys(obj).length === 1 && 'value' in obj) {
    const v = obj.value;
    // Try to coerce numeric strings to numbers
    if (typeof v === 'string' && v !== '' && !isNaN(Number(v))) return Number(v);
    return v;
  }

  if (Array.isArray(obj)) return obj.map(sanitizeRow);

  if (typeof obj === 'object') {
    const result = {};
    for (const key of Object.keys(obj)) {
      result[key] = sanitizeRow(obj[key]);
    }
    return result;
  }

  return obj;
}

/**
 * Run a raw SQL query against BigQuery
 */
async function runQuery(sql, params = []) {
  const options = {
    query: sql,
    location: process.env.BIGQUERY_LOCATION || 'US',
  };
  const hasParams = Array.isArray(params)
    ? params.length > 0
    : params && typeof params === 'object' && Object.keys(params).length > 0;
  if (hasParams) {
    options.params = params;
  }
  const [rows] = await bigquery.query(options);
  return rows.map(sanitizeRow);
}

/**
 * Insert rows into a BigQuery table using a Load Job (free-tier compatible).
 * Load jobs accept local NDJSON files — no billing required.
 */
async function insertRows(tableName, rows) {
  if (!rows || rows.length === 0) return;

  const tmpFile = path.join(
    require('os').tmpdir(),
    `bq_insert_${tableName}_${Date.now()}.ndjson`
  );

  const ndjson = rows.map((r) => JSON.stringify(r)).join('\n');
  fs.writeFileSync(tmpFile, ndjson, 'utf8');

  try {
    const [job] = await bigquery.dataset(DATASET).table(tableName).load(tmpFile, {
      sourceFormat: 'NEWLINE_DELIMITED_JSON',
      autodetect: false,
      writeDisposition: 'WRITE_APPEND',
      location: process.env.BIGQUERY_LOCATION || 'US',
    });

    const errors = job.status.errors;
    if (errors && errors.length > 0) {
      throw new Error(errors.map((e) => e.message).join('; '));
    }
  } finally {
    fs.unlinkSync(tmpFile);
  }
}

/**
 * Get dataset schema — used by the AI to understand available tables
 */
async function getDatasetSchema() {
  const [tables] = await bigquery.dataset(DATASET).getTables();
  const schema = {};
  for (const table of tables) {
    const [metadata] = await table.getMetadata();
    schema[table.id] = metadata.schema.fields.map((f) => ({
      name: f.name,
      type: f.type,
      description: f.description || '',
    }));
  }
  return schema;
}

module.exports = { bigquery, runQuery, insertRows, getDatasetSchema, DATASET };
