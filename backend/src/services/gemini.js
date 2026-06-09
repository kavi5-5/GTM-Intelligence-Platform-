const { GoogleGenAI } = require('@google/genai');
const { withCircuitBreaker, geminiBreaker } = require('./circuitBreaker');
const { extractSignalsLocally } = require('./localSignalExtract');
const { formatRosterForPrompt } = require('./calendarRoster');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { apiVersion: 'v1' },
});

const PRIMARY_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-pro';
const EXTRACT_MODELS = (
  process.env.GEMINI_EXTRACT_MODEL ||
  'gemini-2.5-flash,gemini-2.5-pro,gemini-2.5-flash-lite'
)
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);
const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'];
const EXTRACT_MAX_TRANSCRIPT_CHARS = Number(process.env.GEMINI_EXTRACT_MAX_CHARS) || 8000;
const MIN_EXTRACT_INTERVAL_MS = Number(process.env.GEMINI_MIN_INTERVAL_MS) || 5000;
const USE_RULES_FALLBACK = process.env.GEMINI_EXTRACT_FALLBACK !== 'false';

let extractQueue = Promise.resolve();
let lastExtractApiCallAt = 0;

function enqueueExtract(fn) {
  const run = extractQueue.then(fn, fn);
  extractQueue = run.catch(() => {});
  return run;
}

async function throttleExtractApi() {
  const elapsed = Date.now() - lastExtractApiCallAt;
  if (elapsed < MIN_EXTRACT_INTERVAL_MS) {
    await new Promise((r) => setTimeout(r, MIN_EXTRACT_INTERVAL_MS - elapsed));
  }
  lastExtractApiCallAt = Date.now();
}

function truncateTranscript(text, maxChars = EXTRACT_MAX_TRANSCRIPT_CHARS) {
  const t = (text || '').trim();
  if (t.length <= maxChars) return t;
  return t.slice(-maxChars);
}

function getRetryDelayMs(err, attempt, capMs = 30000) {
  try {
    const body = String(err?.message || '');
    const match = body.match(/retry[^0-9]*([0-9]+(?:\.[0-9]+)?)\s*s/i);
    if (match) return Math.min(Math.ceil(parseFloat(match[1]) * 1000) + 500, capMs);
  } catch (_) {}
  return Math.min(2 ** attempt * 2000, capMs);
}

function classifyError(err) {
  const msg = String(err?.message || err?.status || err?.code || '');
  if (msg.includes('CircuitBreaker')) return 'circuit_open';
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota') || msg.includes('429'))
    return 'rate_limit';
  if (msg.includes('UNAVAILABLE') || msg.includes('503') || msg.includes('high demand') || msg.includes('overloaded'))
    return 'unavailable';
  if (msg.includes('NOT_FOUND') || msg.includes('not found') || msg.includes('404'))
    return 'not_found';
  return 'other';
}

async function callGemini(prompt, maxRetries = 3) {
  return withCircuitBreaker(geminiBreaker, () =>
    _callGeminiInternal(prompt, maxRetries, {
      models: [PRIMARY_MODEL, ...FALLBACK_MODELS],
      jsonMode: false,
      rateLimitCapMs: 30000,
    })
  );
}

async function callGeminiExtract(prompt) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  return enqueueExtract(async () => {
    await throttleExtractApi();
    return _callGeminiInternal(prompt, 2, {
      models: EXTRACT_MODELS,
      jsonMode: true,
      rateLimitCapMs: 15000,
    });
  });
}

async function _callGeminiInternal(prompt, maxRetries, { models, jsonMode, rateLimitCapMs }) {
  const modelsToTry = models.length ? models : [PRIMARY_MODEL];
  let lastError;

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const request = { model, contents: prompt };
        const response = await ai.models.generateContent(request);
        if (model !== modelsToTry[0]) {
          console.info(`Gemini extract: using model "${model}"`);
        }
        return response.text;
      } catch (err) {
        lastError = err;
        const kind = classifyError(err);

        if (kind === 'rate_limit' && attempt < maxRetries) {
          const delay = getRetryDelayMs(err, attempt, rateLimitCapMs);
          console.warn(`[${model}] Rate limit. Retry in ${Math.round(delay / 1000)}s…`);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }

        if (kind === 'unavailable' && attempt < maxRetries) {
          const delay = Math.min(2 ** attempt * 2000, 8000);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }

        console.warn(`[${model}] ${kind}: ${err.message?.slice(0, 120)}`);
        break;
      }
    }
  }

  throw lastError || new Error('Gemini extract failed');
}

function getCircuitBreakerStatus() {
  return geminiBreaker.getStatus();
}

function getGeminiConfig() {
  return {
    api_key_set: !!process.env.GEMINI_API_KEY,
    project_id: process.env.GEMINI_PROJECT_ID || null,
    project_number: process.env.GEMINI_PROJECT_NUMBER || null,
    primary_model: process.env.GEMINI_MODEL || 'gemini-2.5-pro',
    extract_models: (process.env.GEMINI_EXTRACT_MODEL || 'gemini-2.5-flash,gemini-2.5-pro,gemini-2.5-flash-lite')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean),
    rules_fallback: process.env.GEMINI_EXTRACT_FALLBACK !== 'false',
  };
}

async function naturalLanguageToSQL(question, schema) {
  const schemaDescription = Object.entries(schema)
    .map(([table, fields]) => {
      const cols = fields.map((f) => `  ${f.name} (${f.type})`).join('\n');
      return `Table: ${table}\nColumns:\n${cols}`;
    })
    .join('\n\n');

  const prompt = `You are a BigQuery SQL expert for a sales intelligence platform.

Dataset: gtm_intelligence
Available tables and their schemas:

${schemaDescription}

User question: "${question}"

Generate a valid BigQuery SQL query that answers this question.
Rules:
- Use fully qualified table names: gtm_intelligence.table_name
- Return only the SQL query, no explanation
- Use standard SQL syntax compatible with BigQuery
- Limit results to 500 rows unless user specifies otherwise
- Add ORDER BY and useful aggregations where appropriate

SQL:`;

  const text = await callGemini(prompt);
  return text
    .replace(/```sql\n?/gi, '')
    .replace(/```\n?/gi, '')
    .trim();
}

async function extractSignals(transcriptText, meetingContext = {}) {
  const transcript = truncateTranscript(transcriptText);

  if (!transcript) {
    return extractSignalsLocally('');
  }

  const rosterContext = formatRosterForPrompt(meetingContext);
  const rosterIntro = meetingContext.pii_safe
    ? 'Known meeting roles (PII redacted — use role labels when attributing speech):'
    : 'Known meeting roster (from Google Calendar — use these real names when attributing speech):';
  const rosterSection = rosterContext ? `\n${rosterIntro}\n${rosterContext}\n` : '';

  try {
    const prompt = `Analyze this sales call transcript. Attribute statements to named people when possible using the roster below.
${rosterSection}
Transcript:
"""
${transcript}
"""

Return JSON only. JSON schema:
{
  "sentiment": "positive" | "negative" | "neutral",
  "sentiment_score": number -1 to 1,
  "risk_flags": string[],
  "intent": "buy" | "delay" | "cancel" | "evaluate" | "unknown",
  "action_items": string[],
  "forecast_impact": "positive" | "negative" | "neutral",
  "key_concerns": string[],
  "urgency": "high" | "medium" | "low",
  "summary": string,
  "host_name": string,
  "active_participants": string[],
  "speaker_analysis": [
    {
      "speaker": "person name from roster or best guess",
      "role": "host" | "participant",
      "summary": "what this person said or their main points",
      "sentiment": "positive" | "negative" | "neutral"
    }
  ]
}`;

    const started = Date.now();
    const text = await callGeminiExtract(prompt);
    const json = text.replace(/```json\n?/gi, '').replace(/```\n?/gi, '').trim();
    const parsed = JSON.parse(json);
    console.info(
      `Gemini extractSignals OK in ${Date.now() - started}ms (${transcript.length} chars, roster=${!!rosterContext})`
    );
    return { ...parsed, extraction_source: 'gemini' };
  } catch (err) {
    if (!USE_RULES_FALLBACK) {
      throw new Error(
        `Gemini AI rate limit or unavailable. Wait a minute and retry, or check API quota. (${err.message})`
      );
    }
    console.warn(
      `Gemini extract unavailable — using rules fallback: ${err.message?.slice(0, 100)}`
    );
    return extractSignalsLocally(transcript);
  }
}

async function generateNarrative(question, sqlQuery, results) {
  const prompt = `You are a sales intelligence analyst. A user asked: "${question}"

The following SQL was run: ${sqlQuery}

Results (first 10 rows): ${JSON.stringify(results.slice(0, 10), null, 2)}
Total rows returned: ${results.length}

Write a concise business insight (2-4 sentences) that explains what the data shows and any recommended action.`;

  return callGemini(prompt);
}

module.exports = {
  naturalLanguageToSQL,
  extractSignals,
  generateNarrative,
  getCircuitBreakerStatus,
  getGeminiConfig,
  truncateTranscript,
};
