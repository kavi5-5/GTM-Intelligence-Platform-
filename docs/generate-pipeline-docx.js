/**
 * Generates PIPELINE-AND-ENTITY-EXTRACTION.docx
 * Run: node docs/generate-pipeline-docx.js
 */
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel,
  Table, TableRow, TableCell, WidthType, BorderStyle,
  AlignmentType, ShadingType, convertInchesToTwip,
} = require('docx');
const fs = require('fs');
const path = require('path');

const C = {
  navy:      '1a237e', blue:  '3f51b5', lightBlue: 'e8eaf6',
  green:     '4caf50', orange:'ff9800', red:       'f44336',
  grey:      '757575', light: 'f5f7ff', white:     'ffffff',
  black:     '212121', code:  '1565C0', codeBg:    'EEF2FF',
  teal:      '00695c', amber: 'f57f17',
};

// ── Helpers ──────────────────────────────────────────────────────────────────
const sp  = ()  => new Paragraph({ text: '', spacing: { before: 80, after: 80 } });
const hr  = ()  => new Paragraph({ border: { bottom: { color: C.blue, size: 6, style: BorderStyle.SINGLE } }, spacing: { before: 160, after: 160 } });

const title = (text) => new Paragraph({
  children: [new TextRun({ text, bold: true, size: 52, color: C.navy })],
  alignment: AlignmentType.CENTER,
  spacing: { before: 600, after: 160 },
});
const subtitle = (text) => new Paragraph({
  children: [new TextRun({ text, size: 28, color: C.blue })],
  alignment: AlignmentType.CENTER,
  spacing: { before: 0, after: 400 },
});
const h1 = (text) => new Paragraph({
  children: [new TextRun({ text: `  ${text}  `, bold: true, size: 32, color: C.white })],
  shading: { type: ShadingType.SOLID, color: C.navy, fill: C.navy },
  spacing: { before: 480, after: 200 },
});
const h2 = (text) => new Paragraph({
  children: [new TextRun({ text, bold: true, size: 26, color: C.navy })],
  border: { bottom: { color: C.blue, size: 6, style: BorderStyle.SINGLE } },
  spacing: { before: 360, after: 160 },
});
const h3 = (text) => new Paragraph({
  children: [new TextRun({ text, bold: true, size: 22, color: C.blue })],
  spacing: { before: 260, after: 100 },
});
const h4 = (text) => new Paragraph({
  children: [new TextRun({ text, bold: true, size: 20, color: C.teal })],
  spacing: { before: 200, after: 80 },
});

const body = (text, color = C.black) => new Paragraph({
  children: [new TextRun({ text, size: 20, color })],
  spacing: { before: 60, after: 60 },
});
const bold = (text) => new Paragraph({
  children: [new TextRun({ text, size: 20, bold: true, color: C.black })],
  spacing: { before: 60, after: 60 },
});
const bullet = (text, level = 0) => new Paragraph({
  children: [new TextRun({ text, size: 20, color: C.black })],
  bullet: { level },
  spacing: { before: 40, after: 40 },
  indent: { left: convertInchesToTwip(level * 0.25 + 0.3) },
});
const code = (text) => new Paragraph({
  children: [new TextRun({ text, font: 'Courier New', size: 17, color: C.code })],
  shading: { type: ShadingType.SOLID, color: C.codeBg, fill: C.codeBg },
  spacing: { before: 20, after: 20 },
  indent: { left: convertInchesToTwip(0.3), right: convertInchesToTwip(0.3) },
});
const codeLines = (lines) => lines.map(code);

const infoBox = (text) => new Paragraph({
  children: [new TextRun({ text, size: 19, color: C.teal, italics: true })],
  shading: { type: ShadingType.SOLID, color: 'E0F2F1', fill: 'E0F2F1' },
  spacing: { before: 80, after: 80 },
  indent: { left: convertInchesToTwip(0.2) },
});

const tbl = (headers, rows, headerColor = C.navy) => {
  const hRow = new TableRow({
    tableHeader: true,
    children: headers.map(h => new TableCell({
      children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 18, color: C.white })], alignment: AlignmentType.LEFT })],
      shading: { type: ShadingType.SOLID, color: headerColor, fill: headerColor },
      margins: { top: 80, bottom: 80, left: 120, right: 120 },
    })),
  });
  const dRows = rows.map((row, i) => new TableRow({
    children: row.map(cell => new TableCell({
      children: [new Paragraph({ children: [new TextRun({ text: String(cell ?? ''), size: 18 })] })],
      shading: { type: ShadingType.SOLID, color: i % 2 === 0 ? C.white : 'F5F5F5', fill: i % 2 === 0 ? C.white : 'F5F5F5' },
      margins: { top: 60, bottom: 60, left: 120, right: 120 },
    })),
  }));
  return new Table({ rows: [hRow, ...dRows], width: { size: 100, type: WidthType.PERCENTAGE } });
};

// ── Content Sections ──────────────────────────────────────────────────────────

const coverPage = [
  sp(), sp(), sp(),
  title('END-TO-END PIPELINE ARCHITECTURE'),
  subtitle('& Entity Extraction for Dark Data'),
  sp(),
  tbl(['Property', 'Value'], [
    ['Project Name', 'Enterprise GTM Intelligence Platform'],
    ['GCP Project', 'transporthub-e8f99'],
    ['BigQuery Dataset', 'gtm_intelligence'],
    ['AI Model', 'Gemini 2.5 Flash (with fallbacks)'],
    ['Backend', 'Node.js + Express'],
    ['Frontend', 'React 19 + TypeScript'],
    ['Last Updated', 'May 2026'],
  ]),
  sp(), sp(),
];

const sec1 = [
  h1('1. What is a Pipeline in This Project'),
  body('A pipeline is the complete journey data takes from the moment a user does something (types a question, pastes a transcript) to the moment a result appears on screen and is stored in BigQuery.'),
  sp(),
  body('This project has two active pipelines and one read pipeline:', C.blue),
  sp(),
  tbl(['Pipeline', 'Trigger', 'What It Does'], [
    ['Structured Query', 'User types a question in Super Analyst', 'NL → AI → SQL → BigQuery → AI Narrative → Screen'],
    ['Dark Data', 'User pastes transcript in Dark Data page', 'Raw Text → AI Extraction → JSON → BigQuery → Screen'],
    ['Dashboard Read', 'Dashboard page loads', '5 SQL queries → BigQuery → KPI cards + charts'],
  ]),
];

const sec2a = [
  h1('2A. Structured Query Pipeline (Super Analyst)'),
  body('This pipeline converts a plain English question into live BigQuery data using Gemini AI.'),
  sp(),
  h3('STEP 1 — User Input'),
  infoBox('File: frontend/src/pages/SuperAnalyst.tsx'),
  body('User types a question and clicks "Ask AI". Frontend sends:'),
  ...codeLines(['POST /api/analyst/query', '{ "question": "Which deals have been inactive for more than 20 days?" }']),
  sp(),

  h3('STEP 2 — Schema Fetch'),
  infoBox('File: backend/src/routes/analyst.js  |  Function: getDatasetSchema() in bigquery.js'),
  body('Calls BigQuery API to list all tables in the gtm_intelligence dataset. For each table, fetches column names and types. Returns a schema object so Gemini knows what data is available.'),
  ...codeLines([
    'Schema returned to Gemini:',
    'opportunities: [ opportunity_id (STRING), account_name (STRING),',
    '                 deal_value (FLOAT), stage (STRING), risk_score (FLOAT), ... ]',
    'signals:       [ signal_id (STRING), signal_type (STRING), severity (STRING), ... ]',
    'transcripts:   [ transcript_id (STRING), sentiment_score (FLOAT), ... ]',
  ]),
  sp(),

  h3('STEP 3 — AI SQL Generation'),
  infoBox('File: backend/src/services/gemini.js  |  Function: naturalLanguageToSQL()'),
  body('Builds a prompt combining the user question + table schemas + rules. Sends to Gemini 2.5 Flash. Strips markdown code fences (```sql) from response.'),
  body('Gemini returns SQL:'),
  ...codeLines([
    'SELECT account_name, stage, deal_value,',
    '  DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) AS days_inactive',
    'FROM gtm_intelligence.opportunities',
    'WHERE DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) >= 20',
    'ORDER BY days_inactive DESC',
    'LIMIT 500',
  ]),
  sp(),

  h3('STEP 4 — BigQuery Execution'),
  infoBox('File: backend/src/services/bigquery.js  |  Function: runQuery()'),
  body('Executes generated SQL against BigQuery using @google-cloud/bigquery SDK. After rows return, sanitizeRow() is applied to every row to unwrap BigQuery\'s {value:"..."} wrapper objects into plain JS primitives.'),
  sp(),

  h3('STEP 5 — AI Narrative Generation'),
  infoBox('File: backend/src/services/gemini.js  |  Function: generateNarrative()'),
  body('Sends to Gemini: original question + SQL used + first 10 rows + total count. Receives a 2-4 sentence business insight explaining what the data shows and recommending action.'),
  sp(),

  h3('STEP 6 — Frontend Display'),
  infoBox('File: frontend/src/pages/SuperAnalyst.tsx'),
  body('Renders three cards on screen:'),
  bullet('AI Business Insight — narrative text from Gemini'),
  bullet('Generated SQL — syntax-highlighted code block'),
  bullet('Query Results — dynamic table showing up to 50 rows'),
];

const sec2b = [
  h1('2B. Dark Data Pipeline (Entity Extraction)'),
  body('This pipeline reads unstructured conversation text and converts it into structured, queryable business intelligence stored in BigQuery.'),
  sp(),

  h3('STEP 1 — User Input'),
  infoBox('File: frontend/src/pages/Transcripts.tsx'),
  body('User provides an Opportunity ID (optional) and pastes raw transcript text. Clicks "Extract AI Signals". Frontend sends:'),
  ...codeLines([
    'POST /api/signals/extract',
    '{ "transcript": "Customer said budget is frozen, CFO reviewing',
    '   until Q3. Competitor offered 20% discount...",',
    '  "opportunity_id": "OPP-001" }',
  ]),
  sp(),

  h3('STEP 2 — AI Entity Extraction'),
  infoBox('File: backend/src/routes/signals.js + backend/src/services/gemini.js  |  Function: extractSignals()'),
  body('Sends transcript text to Gemini with a strict JSON schema prompt. Gemini reads full context, understands sales language, and returns 9 structured entities.'),
  body('Extracted entity object:'),
  ...codeLines([
    '{',
    '  "sentiment":        "negative",',
    '  "sentiment_score":  -0.7,',
    '  "risk_flags":       ["budget freeze", "competitor pressure"],',
    '  "intent":           "delay",',
    '  "action_items":     ["Schedule CFO call", "Send ROI analysis"],',
    '  "forecast_impact":  "negative",',
    '  "key_concerns":     ["pricing", "timeline"],',
    '  "urgency":          "high",',
    '  "summary":          "Deal at risk due to budget freeze."',
    '}',
  ]),
  sp(),

  h3('STEP 3A — Persist to BigQuery (if opportunity_id given)'),
  infoBox('File: backend/src/services/bigquery.js  |  Function: insertRows() via Load Jobs'),
  body('Each risk_flag becomes one row in the signals table:'),
  ...codeLines([
    'signals table — one row per risk_flag:',
    '{ signal_id: uuid(), opportunity_id: "OPP-001",',
    '  signal_type: "risk", description: "budget freeze",',
    '  severity: "high", extracted_at: "2026-05-14T..." }',
    '',
    'transcripts table — one row per extraction session:',
    '{ transcript_id: uuid(), opportunity_id: "OPP-001",',
    '  speaker: "seller", content: "[full text]",',
    '  sentiment_score: -0.7, risk_flags: ["budget freeze", "competitor pressure"],',
    '  created_at: "2026-05-14T..." }',
  ]),
  body('Write method: NDJSON Load Job (free-tier compatible — no billing required)'),
  sp(),

  h3('STEP 3B — Return to Frontend (always)'),
  body('Extracted entities are returned as JSON to the Dark Data page, which renders:'),
  bullet('Sentiment chip with color-coded score meter'),
  bullet('Intent chip (buy / delay / cancel / evaluate)'),
  bullet('Urgency chip (high / medium / low)'),
  bullet('Forecast Impact chip (positive / negative / neutral)'),
  bullet('Risk Flags as red chips'),
  bullet('Key Concerns as orange chips'),
  bullet('Action Items as a bullet list'),
  bullet('AI Summary paragraph'),
];

const sec2c = [
  h1('2C. Dashboard Read Pipeline'),
  body('Every time the Dashboard page loads, 5 separate BigQuery queries run in sequence.'),
  sp(),
  tbl(['Query #', 'What it fetches', 'Sort Order', 'Powers'], [
    ['1', 'Pipeline KPIs (totals)', 'No sort — 1 aggregate row', 'KPI cards (pipeline value, risk count)'],
    ['2', 'Stage breakdown', 'ORDER BY value DESC', 'Pipeline bar chart'],
    ['3', 'Signal breakdown', 'ORDER BY count DESC', 'Signal type overview'],
    ['4', 'Sentiment trend (weekly)', 'ORDER BY week DESC LIMIT 12', 'Sentiment line chart'],
    ['5', 'Top 5 risk opportunities', 'ORDER BY risk_score DESC LIMIT 5', 'Risk table at bottom'],
  ]),
];

const sec3 = [
  h1('3. Where Every File Fits'),
  sp(),
  tbl(['File', 'Layer', 'Role in Pipeline'], [
    ['SuperAnalyst.tsx', 'Frontend', 'Input UI + display for Structured Query pipeline'],
    ['Transcripts.tsx', 'Frontend', 'Input UI + display for Dark Data pipeline'],
    ['Dashboard.tsx', 'Frontend', 'Display only — renders 5 BigQuery queries'],
    ['api/index.ts', 'Frontend', 'All Axios API call definitions'],
    ['types/index.ts', 'Frontend', 'TypeScript interfaces for all data shapes'],
    ['server.js', 'Backend', 'Express app — registers routes, handles CORS'],
    ['routes/analyst.js', 'Backend', 'Orchestrates Structured Query pipeline (Steps 1-5)'],
    ['routes/signals.js', 'Backend', 'Orchestrates Dark Data pipeline (Steps 1-3)'],
    ['routes/dashboard.js', 'Backend', 'Runs 5 SQL queries for Dashboard Read pipeline'],
    ['routes/opportunities.js', 'Backend', 'Reads opportunities with filters + risk join'],
    ['routes/notifications.js', 'Backend', '3 rule-based alert queries + priority sort'],
    ['services/gemini.js', 'Backend Service', 'ALL AI calls: NL→SQL, extractSignals(), narrative, retry logic'],
    ['services/bigquery.js', 'Backend Service', 'ALL BigQuery: runQuery(), sanitizeRow(), insertRows(), getSchema()'],
    ['scripts/seedBigQuery.js', 'One-time Setup', 'Creates tables + loads sample data via Load Jobs'],
  ]),
];

const sec4 = [
  h1('4. Entity Extraction — Full Breakdown'),

  h2('4A. What is Entity Extraction'),
  body('Entity extraction (also called Named Entity Recognition or Information Extraction) is the process of identifying and pulling specific, named pieces of information out of free-form text and converting them into a structured format that can be stored, queried, and analyzed.'),
  sp(),
  bold('Before extraction (unstructured):'),
  infoBox('"The CFO mentioned the budget has been frozen and they won\'t move forward until Q3. They are also talking to another vendor who is cheaper. The team seems really concerned about the timeline."'),
  sp(),
  bold('After extraction (structured):'),
  ...codeLines([
    'sentiment       = "negative"',
    'sentiment_score = -0.72',
    'risk_flags      = ["budget freeze", "competitor evaluation", "timeline concern"]',
    'intent          = "delay"',
    'urgency         = "high"',
    'key_concerns    = ["budget", "pricing", "timeline"]',
    'action_items    = ["Engage CFO directly", "Send competitive comparison"]',
    'forecast_impact = "negative"',
    'summary         = "Deal likely to slip to Q3 due to budget and competition."',
  ]),
  sp(),

  h2('4B. The Extraction Approach Used'),
  body('Approach: Zero-Shot Prompt-Based Entity Extraction', C.blue),
  body('This means Gemini is given instructions and a schema with no examples — it uses its own understanding of sales language to extract entities.'),
  sp(),
  body('The exact prompt sent (from gemini.js):'),
  ...codeLines([
    '"You are a sales intelligence AI. Analyze this seller-customer',
    ' conversation and extract structured business signals.',
    '',
    'Conversation: "[RAW TRANSCRIPT TEXT]"',
    '',
    'Return a JSON object with these fields:',
    '{',
    '  "sentiment": "positive" | "negative" | "neutral",',
    '  "sentiment_score": number between -1 and 1,',
    '  "risk_flags": array of strings describing detected risks,',
    '  "intent": "buy" | "delay" | "cancel" | "evaluate" | "unknown",',
    '  "action_items": array of recommended follow-up actions,',
    '  "forecast_impact": "positive" | "negative" | "neutral",',
    '  "key_concerns": array of strings,',
    '  "urgency": "high" | "medium" | "low",',
    '  "summary": one sentence business summary',
    '}',
    '',
    'Return only valid JSON, no explanation."',
  ]),
  sp(),

  h2('4C. All 9 Entities — Detailed Breakdown'),
  sp(),

  h4('Entity 1: sentiment (Classification)'),
  tbl(['Property', 'Detail'], [
    ['Type', 'Enum Classification'],
    ['Values', 'positive / negative / neutral'],
    ['Stored in BigQuery?', 'NO — returned to UI only'],
    ['Used for', 'Sentiment chip color on Dark Data page'],
    ['Positive triggers', 'excited, love the features, fast-track, approved, confirmed'],
    ['Negative triggers', 'concerned, not sure, competitor, budget frozen, delay'],
    ['Neutral triggers', 'factual updates, scheduling, information requests'],
  ]),
  sp(),

  h4('Entity 2: sentiment_score (Float Scalar)'),
  tbl(['Property', 'Detail'], [
    ['Type', 'Float number'],
    ['Range', '-1.0 (very negative) to +1.0 (very positive), 0 = neutral'],
    ['Stored in BigQuery?', 'YES — transcripts.sentiment_score'],
    ['Used for', 'Sentiment meter bar on Dark Data page + weekly trend chart on Dashboard'],
  ]),
  sp(),

  h4('Entity 3: risk_flags (String Array — Most Important)'),
  tbl(['Property', 'Detail'], [
    ['Type', 'Array of strings'],
    ['Format', 'Short phrases describing each specific risk'],
    ['Stored in BigQuery?', 'YES — two places'],
    ['Storage 1', 'transcripts.risk_flags as ARRAY<STRING> (full list per transcript)'],
    ['Storage 2', 'signals.description — one row per flag (individual signal records)'],
    ['Common examples', 'budget freeze, competitor pressure, Q3 slippage, decision maker absent, price sensitivity'],
  ]),
  sp(),

  h4('Entity 4: intent (Enum Classification)'),
  tbl(['Property', 'Detail'], [
    ['Type', 'Enum'],
    ['Values', 'buy / delay / cancel / evaluate / unknown'],
    ['buy', 'Positive signals, customer moving forward'],
    ['delay', 'Customer wants to wait, timeline shifting'],
    ['cancel', 'Customer withdrawing from the deal'],
    ['evaluate', 'Customer still comparing options'],
    ['unknown', 'Cannot determine from conversation context'],
    ['Stored in BigQuery?', 'NO — shown on UI only (missing data)'],
  ]),
  sp(),

  h4('Entity 5: urgency (Used as Signal Severity)'),
  tbl(['Property', 'Detail'], [
    ['Type', 'Enum'],
    ['Values', 'high / medium / low'],
    ['Stored in BigQuery?', 'YES — signals.severity column'],
    ['Important note', 'All risk_flags from one transcript get the SAME urgency/severity level'],
  ]),
  sp(),

  h4('Entity 6: forecast_impact'),
  tbl(['Property', 'Detail'], [
    ['Type', 'Classification'],
    ['Values', 'positive / negative / neutral'],
    ['Stored in BigQuery?', 'NO — shown on UI only (missing data)'],
    ['Meaning', 'Whether this conversation will help or hurt quarterly revenue forecast'],
  ]),
  sp(),

  h4('Entity 7: key_concerns (String Array)'),
  tbl(['Property', 'Detail'], [
    ['Type', 'Array of strings'],
    ['Examples', 'pricing, implementation timeline, support quality, ROI, security, integration'],
    ['Difference from risk_flags', 'risk_flags = what happened; key_concerns = what customer worries about'],
    ['Stored in BigQuery?', 'NO — shown on UI only (missing data)'],
  ]),
  sp(),

  h4('Entity 8: action_items (String Array)'),
  tbl(['Property', 'Detail'], [
    ['Type', 'Array of strings'],
    ['Examples', 'Schedule CFO call, Send competitive analysis, Propose phased rollout, Offer discount approval'],
    ['Stored in BigQuery?', 'NO — shown on UI only (missing data)'],
    ['Impact', 'Sales reps cannot retrieve AI-recommended actions from BigQuery later'],
  ]),
  sp(),

  h4('Entity 9: summary (Generated Text)'),
  tbl(['Property', 'Detail'], [
    ['Type', 'One sentence generated text'],
    ['Example', 'Deal at risk due to budget freeze and competitive pricing pressure from Q3.'],
    ['Stored in BigQuery?', 'NO — shown on UI only (missing data)'],
  ]),
  sp(),

  h2('4D. Entity Storage Map'),
  tbl(['Entity', 'Stored?', 'BigQuery Location', 'Used In App'], [
    ['sentiment', 'NO', '— UI only', 'Sentiment chip (Dark Data)'],
    ['sentiment_score', 'YES', 'transcripts.sentiment_score', 'Dashboard chart + Dark Data meter'],
    ['risk_flags', 'YES ×2', 'transcripts.risk_flags + signals.description', 'Risk Monitor, Notifications, Dark Data'],
    ['intent', 'NO', '— UI only', 'Intent chip (Dark Data)'],
    ['urgency', 'YES', 'signals.severity', 'Risk Monitor severity filter'],
    ['forecast_impact', 'NO', '— UI only', 'Forecast chip (Dark Data)'],
    ['key_concerns', 'NO', '— UI only', 'Key Concerns chips (Dark Data)'],
    ['action_items', 'NO', '— UI only', 'Action Items list (Dark Data)'],
    ['summary', 'NO', '— UI only', 'Summary paragraph (Dark Data)'],
  ]),
];

const sec5 = [
  h1('5. How Data is Sorted in Every Table'),
  sp(),
  tbl(['Route', 'Table', 'Sort Order', 'Business Reason'], [
    ['GET /api/opportunities', 'opportunities', 'ORDER BY risk_score DESC', 'Most dangerous deals shown first'],
    ['GET /api/opportunities/risk/high', 'opportunities', 'ORDER BY risk_score DESC', 'Highest risk deals for Risk Monitor'],
    ['Dashboard — stages', 'opportunities', 'ORDER BY value DESC', 'Highest revenue stage first'],
    ['Dashboard — top risk', 'opportunities', 'ORDER BY risk_score DESC LIMIT 5', 'Top 5 worst deals'],
    ['GET /api/signals', 'signals', 'ORDER BY extracted_at DESC', 'Most recently extracted signals first'],
    ['Dashboard — signals', 'signals', 'ORDER BY count DESC', 'Most frequent signal type first'],
    ['Dashboard — sentiment', 'transcripts', 'ORDER BY week DESC LIMIT 12', 'Last 12 weeks, most recent first'],
    ['GET /opportunities/:id', 'transcripts', 'ORDER BY created_at DESC', 'Most recent conversation first'],
    ['GET /api/notifications', 'combined', 'priority: high→medium→low', 'Most urgent alerts first'],
  ]),
  sp(),
  h3('Notification Priority Sort Logic'),
  body('The notifications route runs 3 separate queries and combines + sorts in Node.js:'),
  ...codeLines([
    'Step 1: inactive deals  → sorted by days_inactive DESC',
    'Step 2: high-risk deals → sorted by risk_score DESC',
    'Step 3: closing deals   → sorted by days_to_close ASC',
    '',
    'Combined priority sort:',
    'priorityOrder = { high: 0, medium: 1, low: 2 }',
    'notifications.sort((a,b) => priorityOrder[a.priority] - priorityOrder[b.priority])',
    '',
    'Result: high priority first → medium → low',
  ]),
];

const sec6 = [
  h1('6. What is Missing / What Can Be Improved'),
  sp(),
  h2('Missing Entity Storage'),
  body('7 of 9 extracted entities are displayed in the UI but never saved to BigQuery:'),
  tbl(['Missing Entity', 'Impact of Not Storing', 'Fix Required'], [
    ['intent', 'Cannot query "show deals where customer intends to delay"', 'Add intent column to signals or transcripts'],
    ['forecast_impact', 'Cannot trend forecast impact over time', 'Add forecast_impact column to transcripts'],
    ['key_concerns', 'Cannot find all deals with "pricing" concern', 'Add key_concerns as ARRAY<STRING> to transcripts'],
    ['action_items', 'Sales reps cannot retrieve AI actions from BigQuery', 'Add action_items as ARRAY<STRING> to transcripts'],
    ['summary', 'Cannot search past AI summaries', 'Add summary column to transcripts'],
    ['urgency (deal-level)', 'Urgency saved as signal severity, not on deal itself', 'Add urgency to opportunities or a derived view'],
  ]),
  sp(),
  h2('Missing Extraction Approaches'),
  tbl(['Approach', 'What it Adds', 'Complexity'], [
    ['Speaker-level extraction', 'Separate seller insights from customer insights', 'Medium — split transcript, run per speaker'],
    ['Entity deduplication', 'Prevent same risk flag creating 3 rows across 3 transcripts', 'Medium — check existing signals before INSERT'],
    ['Competitor mention detection', 'Tag competitor names as specific entities', 'Low — add competitor_mentions[] to prompt'],
    ['Topic classification', 'Classify into: Budget, Timeline, Technical, Relationship', 'Low — add topic enum to prompt'],
    ['TF-IDF keyword extraction', 'Find key words without Gemini (no API cost)', 'Medium — Python + scikit-learn'],
    ['Sentiment per speaker', 'Customer vs seller sentiment separately', 'Medium — requires speaker-split input'],
  ]),
  sp(),
  h2('Missing Pipeline Features'),
  tbl(['Feature', 'Impact'], [
    ['File upload (.txt, .pdf)', 'Currently only manual paste is supported'],
    ['Auto-update risk_score after extraction', 'Risk scores are static — not updated when signals detected'],
    ['Event-based notifications', 'Notifications are query-based on load, not triggered by new signals'],
    ['Past transcript history browser', 'No way to view previous Dark Data analyses in the app'],
    ['Batch processing', 'Only one transcript can be processed at a time'],
  ]),
];

const sec7 = [
  h1('7. Glossary'),
  tbl(['Term', 'Definition'], [
    ['Pipeline', 'The complete path data takes from input to storage to display'],
    ['Entity', 'A specific named piece of information extracted from text'],
    ['Entity Extraction', 'Converting unstructured text into named, typed, structured data fields'],
    ['Zero-Shot Prompting', 'Asking AI to perform a task with only instructions, no examples'],
    ['Sentiment Score', 'Float from -1.0 to +1.0 representing emotional tone of a conversation'],
    ['Risk Flag', 'A specific business risk detected in a conversation, stored as text'],
    ['Signal', 'One extracted intelligence item about a deal stored in BigQuery signals table'],
    ['Load Job', 'BigQuery data ingestion via NDJSON file upload — free-tier compatible'],
    ['NDJSON', 'Newline-Delimited JSON — one JSON object per line, used for BigQuery inserts'],
    ['sanitizeRow', 'Function in bigquery.js that unwraps BigQuery {value:"..."} objects to plain JS values'],
    ['Dark Data', 'Unstructured business info (transcripts, emails, notes) not captured in CRM fields'],
    ['Fallback Model', 'Secondary AI model tried automatically if primary is unavailable (503) or rate-limited'],
    ['schema', 'List of tables and columns in BigQuery, passed to Gemini for SQL generation'],
  ]),
];

// ── Build and export ──────────────────────────────────────────────────────────
const doc = new Document({
  styles: { default: { document: { run: { font: 'Calibri', size: 20, color: C.black } } } },
  sections: [{
    properties: { page: { margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 } } },
    children: [
      ...coverPage, hr(),
      ...sec1,  hr(),
      ...sec2a, hr(),
      ...sec2b, hr(),
      ...sec2c, hr(),
      ...sec3,  hr(),
      ...sec4,  hr(),
      ...sec5,  hr(),
      ...sec6,  hr(),
      ...sec7,  sp(),
      new Paragraph({
        children: [new TextRun({ text: 'GTM Intelligence Platform — Pipeline & Entity Extraction | transporthub-e8f99 | May 2026', size: 16, color: C.grey, italics: true })],
        alignment: AlignmentType.CENTER,
        spacing: { before: 400 },
      }),
    ],
  }],
});

Packer.toBuffer(doc).then(buf => {
  const out = path.join(__dirname, 'PIPELINE-AND-ENTITY-EXTRACTION.docx');
  fs.writeFileSync(out, buf);
  console.log(`✅  Created: ${out}`);
});
