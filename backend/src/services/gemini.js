const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { apiVersion: 'v1' },
});

// Primary model + ordered fallbacks tried automatically on 503/unavailable
const PRIMARY_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const FALLBACK_MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.0-flash'];

/**
 * Extract the retry-after delay (ms) from a Gemini 429 error response.
 * Falls back to exponential backoff if no retryDelay field is present.
 */
function getRetryDelayMs(err, attempt) {
  try {
    const body = String(err?.message || '');
    const match = body.match(/retry[^0-9]*([0-9]+(?:\.[0-9]+)?)\s*s/i);
    if (match) return Math.ceil(parseFloat(match[1]) * 1000) + 500;
  } catch (_) {}
  return Math.min(2 ** attempt * 3000, 30000); // 3s, 6s, 12s … capped at 30s
}

function classifyError(err) {
  const msg = String(err?.message || err?.status || err?.code || '');
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota') || msg.includes('429'))
    return 'rate_limit';
  if (msg.includes('UNAVAILABLE') || msg.includes('503') || msg.includes('high demand') || msg.includes('overloaded'))
    return 'unavailable';
  if (msg.includes('NOT_FOUND') || msg.includes('not found') || msg.includes('404'))
    return 'not_found';
  return 'other';
}

/**
 * Call Gemini with automatic retry on 429 (rate limit) and 503 (overloaded).
 * Falls back through FALLBACK_MODELS if the primary model stays unavailable.
 */
async function callGemini(prompt, maxRetries = 3) {
  const modelsToTry = [PRIMARY_MODEL, ...FALLBACK_MODELS];

  for (const model of modelsToTry) {
    let lastError;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await ai.models.generateContent({ model, contents: prompt });
        if (model !== PRIMARY_MODEL) {
          console.info(`Gemini: using fallback model "${model}"`);
        }
        return response.text;
      } catch (err) {
        lastError = err;
        const kind = classifyError(err);

        if (kind === 'rate_limit' && attempt < maxRetries) {
          const delay = getRetryDelayMs(err, attempt);
          console.warn(`[${model}] Rate limit. Retrying in ${Math.round(delay / 1000)}s (attempt ${attempt + 1}/${maxRetries})...`);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }

        if (kind === 'unavailable' && attempt < maxRetries) {
          const delay = Math.min(2 ** attempt * 3000, 15000);
          console.warn(`[${model}] Overloaded (503). Retrying in ${Math.round(delay / 1000)}s (attempt ${attempt + 1}/${maxRetries})...`);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }

        // 503 after all retries → try next fallback model
        if (kind === 'unavailable') {
          console.warn(`[${model}] Still unavailable after ${maxRetries} retries. Trying next model...`);
          break;
        }

        // 429 after retries or any other error → stop immediately
        break;
      }
    }

    // If we exhausted retries on rate_limit, no point trying fallback models
    if (lastError && classifyError(lastError) === 'rate_limit') {
      const delay = getRetryDelayMs(lastError, 0);
      throw new Error(
        `Gemini AI rate limit reached. Please wait ${Math.ceil(delay / 1000)}s and try again.`
      );
    }
  }

  // All models failed
  throw new Error(
    'Gemini AI is currently unavailable across all models. Please try again in a few minutes.'
  );
}

/**
 * Convert a natural language question into a BigQuery SQL query
 */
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

/**
 * Extract business signals from a conversation transcript
 */
async function extractSignals(transcriptText) {
  const prompt = `You are a sales intelligence AI. Analyze this seller-customer conversation and extract structured business signals.

Conversation:
"${transcriptText}"

Return a JSON object with these fields:
{
  "sentiment": "positive" | "negative" | "neutral",
  "sentiment_score": number between -1 and 1,
  "risk_flags": array of strings describing detected risks,
  "intent": "buy" | "delay" | "cancel" | "evaluate" | "unknown",
  "action_items": array of recommended follow-up actions,
  "forecast_impact": "positive" | "negative" | "neutral",
  "key_concerns": array of strings,
  "urgency": "high" | "medium" | "low",
  "summary": one sentence business summary
}

Return only valid JSON, no explanation.`;

  const text = await callGemini(prompt);
  const json = text.replace(/```json\n?/gi, '').replace(/```\n?/gi, '').trim();
  return JSON.parse(json);
}

/**
 * Generate a business narrative from query results
 */
async function generateNarrative(question, sqlQuery, results) {
  const prompt = `You are a sales intelligence analyst. A user asked: "${question}"

The following SQL was run: ${sqlQuery}

Results (first 10 rows): ${JSON.stringify(results.slice(0, 10), null, 2)}
Total rows returned: ${results.length}

Write a concise business insight (2-4 sentences) that explains what the data shows and any recommended action.`;

  return callGemini(prompt);
}

module.exports = { naturalLanguageToSQL, extractSignals, generateNarrative };
