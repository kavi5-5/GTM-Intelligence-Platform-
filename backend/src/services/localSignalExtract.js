/**
 * Rule-based signal extraction when Gemini API is rate-limited or unavailable.
 */
function extractSignalsLocally(transcriptText) {
  const transcript = (transcriptText || '').trim();
  const text = transcript.toLowerCase();

  const negativePatterns = [
    { re: /\b(remove|layoff|cut|reduction|headcount)\b/i, flag: 'Staffing or team reduction discussed' },
    { re: /\b(budget|cost|concern|constraint|cutback)\b/i, flag: 'Budget constraints mentioned' },
    { re: /\b(delay|postpone|hold off|push back)\b/i, flag: 'Timeline delay signals' },
    { re: /\b(cancel|terminate|churn|leave)\b/i, flag: 'Cancellation or churn risk' },
    { re: /\b(unhappy|frustrated|concerned|worried|stress)\b/i, flag: 'Customer concern or stress' },
  ];

  const positivePatterns = [
    /\b(happy|excited|great|thank|approved|signed|new project)\b/i,
    /\b(expand|growth|partnership|move forward)\b/i,
  ];

  const risk_flags = [];
  for (const { re, flag } of negativePatterns) {
    if (re.test(text) && !risk_flags.includes(flag)) risk_flags.push(flag);
  }

  let score = 0;
  for (const re of positivePatterns) {
    if (re.test(text)) score += 0.2;
  }
  score -= risk_flags.length * 0.18;
  score = Math.max(-1, Math.min(1, Math.round(score * 100) / 100));

  let intent = 'unknown';
  if (/\b(cancel|terminate|end contract)\b/i.test(text)) intent = 'cancel';
  else if (/\b(delay|postpone|wait|later)\b/i.test(text)) intent = 'delay';
  else if (/\b(buy|purchase|sign|approve|proceed)\b/i.test(text)) intent = 'buy';
  else if (/\b(evaluat|review|consider|explore)\b/i.test(text)) intent = 'evaluate';

  const sentences = transcript.split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
  const summary = (sentences.slice(0, 2).join('. ') || transcript).slice(0, 240);

  const urgency =
    risk_flags.length >= 2 || intent === 'cancel' || score <= -0.4
      ? 'high'
      : risk_flags.length >= 1 || intent === 'delay'
        ? 'medium'
        : 'low';

  return {
    sentiment: score > 0.15 ? 'positive' : score < -0.15 ? 'negative' : 'neutral',
    sentiment_score: score,
    risk_flags,
    intent,
    action_items: risk_flags.length
      ? ['Review call concerns and schedule follow-up with the customer']
      : ['Review transcript and update CRM notes'],
    forecast_impact: score <= -0.25 ? 'negative' : score >= 0.25 ? 'positive' : 'neutral',
    key_concerns: risk_flags.slice(0, 5),
    urgency,
    summary: summary || 'Call transcript captured for review.',
    extraction_source: 'rules_fallback',
  };
}

module.exports = { extractSignalsLocally };
