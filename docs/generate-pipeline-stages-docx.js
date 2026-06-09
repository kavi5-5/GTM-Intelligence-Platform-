/**
 * Generates PHASE1-DATA-PIPELINE-STAGES.docx
 * Run: node docs/generate-pipeline-stages-docx.js
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  WidthType, BorderStyle, AlignmentType, ShadingType, convertInchesToTwip,
} = require('docx');
const fs = require('fs');
const path = require('path');

const C = {
  navy:'1a237e', blue:'3f51b5', green:'1b5e20', orange:'e65100',
  teal:'004d40', purple:'4a148c', grey:'616161', white:'ffffff',
  black:'212121', code:'0d47a1', codeBg:'E3F2FD', red:'b71c1c',
  stage1:'1565C0', stage2:'6a1b9a', stage3:'00695c', stage4:'1b5e20',
  hdr1:'BBDEFB', hdr2:'E1BEE7', hdr3:'B2DFDB', hdr4:'C8E6C9',
};

const sp  = ()  => new Paragraph({ text:'', spacing:{ before:60, after:60 } });
const hr  = ()  => new Paragraph({ border:{ bottom:{ color:C.blue, size:8, style:BorderStyle.SINGLE } }, spacing:{ before:160, after:160 } });
const stageHr = (color) => new Paragraph({ border:{ bottom:{ color, size:12, style:BorderStyle.SINGLE } }, spacing:{ before:240, after:120 } });

const coverTitle = (t) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:56, color:C.navy })],
  alignment:AlignmentType.CENTER, spacing:{ before:500, after:160 },
});
const coverSub = (t, color=C.blue) => new Paragraph({
  children:[new TextRun({ text:t, size:26, color })],
  alignment:AlignmentType.CENTER, spacing:{ before:0, after:100 },
});

const stageHeader = (num, name, color, desc) => [
  new Paragraph({
    children:[new TextRun({ text:`  STAGE ${num} — ${name}  `, bold:true, size:36, color:C.white })],
    shading:{ type:ShadingType.SOLID, color, fill:color },
    spacing:{ before:440, after:100 },
  }),
  new Paragraph({
    children:[new TextRun({ text:desc, size:20, color, italics:true })],
    spacing:{ before:0, after:160 },
  }),
];

const h2 = (t, color=C.navy) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:24, color })],
  border:{ bottom:{ color, size:4, style:BorderStyle.SINGLE } },
  spacing:{ before:280, after:120 },
});
const h3 = (t, color=C.blue) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:21, color })],
  spacing:{ before:220, after:80 },
});
const body = (t, color=C.black) => new Paragraph({
  children:[new TextRun({ text:t, size:20, color })],
  spacing:{ before:50, after:50 },
});
const bold = (t, color=C.black) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:20, color })],
  spacing:{ before:60, after:40 },
});
const bullet = (t) => new Paragraph({
  children:[new TextRun({ text:t, size:20 })],
  bullet:{ level:0 }, spacing:{ before:36, after:36 },
  indent:{ left:convertInchesToTwip(0.3) },
});
const code = (t) => new Paragraph({
  children:[new TextRun({ text:t, font:'Courier New', size:17, color:C.code })],
  shading:{ type:ShadingType.SOLID, color:C.codeBg, fill:C.codeBg },
  spacing:{ before:14, after:14 },
  indent:{ left:convertInchesToTwip(0.3) },
});
const cl = (ls) => ls.map(code);
const infoBox = (t, bgColor='E8F5E9', textColor=C.teal) => new Paragraph({
  children:[new TextRun({ text:t, size:19, color:textColor, italics:true })],
  shading:{ type:ShadingType.SOLID, color:bgColor, fill:bgColor },
  spacing:{ before:80, after:80 },
  indent:{ left:convertInchesToTwip(0.2) },
});

const tbl = (headers, rows, hColor=C.navy) => {
  const hRow = new TableRow({
    tableHeader:true,
    children:headers.map(h => new TableCell({
      children:[new Paragraph({ children:[new TextRun({ text:h, bold:true, size:18, color:C.white })], alignment:AlignmentType.LEFT })],
      shading:{ type:ShadingType.SOLID, color:hColor, fill:hColor },
      margins:{ top:80, bottom:80, left:120, right:120 },
    })),
  });
  const dRows = rows.map((row,i) => new TableRow({
    children:row.map(cell => new TableCell({
      children:[new Paragraph({ children:[new TextRun({ text:String(cell??''), size:18 })] })],
      shading:{ type:ShadingType.SOLID, color:i%2===0?C.white:'F5F5F5', fill:i%2===0?C.white:'F5F5F5' },
      margins:{ top:60, bottom:60, left:120, right:120 },
    })),
  }));
  return new Table({ rows:[hRow,...dRows], width:{ size:100, type:WidthType.PERCENTAGE } });
};

// ── Content ──────────────────────────────────────────────────────────────────

const cover = [
  sp(),sp(),sp(),
  coverTitle('PHASE 1 — DATA PIPELINE STAGES'),
  coverSub('GTM Intelligence Platform'),
  coverSub('Ingest  →  Extract  →  Normalize  →  Store', C.teal),
  sp(),
  tbl(['Property','Value'],[
    ['Document Type','Data Pipeline Design — Pre-Implementation'],
    ['Pipeline Stages','Ingest → Extract → Normalize → Store'],
    ['Audience','Project Manager, Data Engineer, Stakeholder'],
    ['GCP Project','transporthub-e8f99'],
    ['BigQuery Dataset','gtm_intelligence'],
    ['AI Model','Gemini 2.5 Flash'],
    ['Date','May 2026'],
  ]),
  sp(),sp(),
];

const overview = [
  h2('Overview — The 4 Pipeline Stages'),
  body('Every piece of data in this platform travels through exactly four stages before it becomes a queryable, actionable business insight.'),
  sp(),
  ...cl([
    '┌──────────┐    ┌──────────┐    ┌───────────┐    ┌──────────┐',
    '│  INGEST  │───►│ EXTRACT  │───►│ NORMALIZE │───►│  STORE   │',
    '│          │    │          │    │           │    │          │',
    '│ Raw data │    │ Gemini   │    │ Clean &   │    │ BigQuery │',
    '│ enters   │    │ AI reads │    │ shape for │    │ tables   │',
    '│ system   │    │ entities │    │ storage   │    │ queryable│',
    '└──────────┘    └──────────┘    └───────────┘    └──────────┘',
    ' Stage 1          Stage 2         Stage 3          Stage 4',
    ' Entry point      gemini.js       signals.js       bigquery.js',
    '                  extractSignals  sanitizeRow()    insertRows()',
  ]),
  sp(),
  tbl(['Mode','Input','Stages Applied'],[
    ['Dark Data Mode','Raw conversation transcript','Ingest → Extract → Normalize → Store (all 4)'],
    ['CRM Data Mode','Structured deal records','Ingest → Normalize → Store (skips Extract)'],
  ]),
];

const stage1 = [
  ...stageHeader(1,'INGEST', C.stage1,
    'The point where raw data first enters the system. No transformation happens here. Data arrives exactly as the source provides it.'),

  h3('What Happens at This Stage', C.stage1),
  body('Ingestion is the front door of the pipeline. The system accepts data in its original, unprocessed form. There are two ingestion paths:'),
  sp(),

  h2('Path A — Dark Data (Unstructured Text)', C.stage1),
  body('Source: User pastes a raw conversation transcript into the Dark Data page.'),
  body('What arrives (raw, unprocessed):'),
  ...cl([
    '"Customer said the budget has been frozen by the CFO and they',
    " won't be able to move forward until Q3. They are also talking",
    ' to a competitor who has offered a 20% discount. The team seems',
    ' really concerned about the timeline and pricing..."',
  ]),
  sp(),
  body('File: frontend/src/pages/Transcripts.tsx → POST /api/signals/extract'),
  ...cl([
    'Body: {',
    '  "transcript": "Customer said the budget has been frozen...",',
    '  "opportunity_id": "OPP-001"',
    '}',
  ]),
  sp(),
  bold('Validation at ingestion:'),
  bullet('transcript must be present — if missing → 400 Bad Request'),
  bullet('transcript must be non-empty — frontend disables button'),
  bullet('opportunity_id is optional — pipeline continues without it'),
  sp(),
  infoBox('Data state at end of Stage 1 (Path A): Raw unstructured string — unprocessed, unanalyzed, unstored', 'E3F2FD', C.stage1),
  sp(),

  h2('Path B — CRM Data (Structured Records)', C.stage1),
  body('Source: Seed script loads pre-structured deal data directly into BigQuery.'),
  ...cl([
    '{ opportunity_id: "OPP-001", account_name: "Acme Corp",',
    '  deal_value: 250000, stage: "Proposal",',
    '  close_date: "2026-06-15", risk_score: 0.82 }',
  ]),
  infoBox('Data state at end of Stage 1 (Path B): Structured JS object — ready for Stage 3 (skips Extract)', 'E3F2FD', C.stage1),
  sp(),
  tbl(['Property','Dark Data Path','CRM Data Path'],[
    ['Input format','Plain text (unstructured)','JS object (structured)'],
    ['Source','User paste via UI','Seed script / future API'],
    ['Validation','transcript must be present','Schema fields must match'],
    ['Next stage','Extract (Stage 2)','Normalize (Stage 3)'],
    ['File','Transcripts.tsx, signals.js','seedBigQuery.js'],
  ], C.stage1),
];

const stage2 = [
  ...stageHeader(2,'EXTRACT', C.stage2,
    'Pull specific, named business entities out of raw unstructured text. Convert unreadable prose into a structured data object. Applies to Dark Data only — CRM data skips this stage.'),

  h3('What Happens at This Stage', C.stage2),
  body('The raw transcript text is sent to Gemini 2.5 Flash AI with a precise instruction: read the conversation as a sales intelligence expert and return exactly 9 named entities in JSON format.'),
  body('Method: Zero-Shot Entity Extraction — no training data required.'),
  body('File: backend/src/services/gemini.js → extractSignals()'),
  sp(),

  h2('The Extraction Prompt', C.stage2),
  ...cl([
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
    'Return only valid JSON, no explanation."',
  ]),
  sp(),

  h2('Gemini Response + Cleanup', C.stage2),
  body('Gemini returns raw text. Code strips markdown fences and parses JSON:'),
  ...cl([
    'const json = text',
    "  .replace(/```json\\n?/gi, '')",
    "  .replace(/```\\n?/gi, '')",
    '  .trim();',
    'return JSON.parse(json);',
  ]),
  sp(),

  h2('The 9 Extracted Entities', C.stage2),
  tbl(['Entity','Type','Example Value','Business Meaning'],[
    ['sentiment','Enum','negative','Overall emotional tone of conversation'],
    ['sentiment_score','Float','-0.7','Strength: -1.0 (worst) to +1.0 (best)'],
    ['risk_flags','String[]','["budget freeze", "competitor"]','Specific risks detected in text'],
    ['intent','Enum','delay','What customer plans to do next'],
    ['action_items','String[]','["Call CFO", "Send doc"]','AI-recommended next steps'],
    ['forecast_impact','Enum','negative','Effect on quarterly revenue forecast'],
    ['key_concerns','String[]','["pricing", "timeline"]','What customer is worried about'],
    ['urgency','Enum','high','How urgently deal needs attention'],
    ['summary','Text','Deal at risk...','One-sentence business summary'],
  ], C.stage2),
  sp(),

  tbl(['Property','Value'],[
    ['Input','Raw transcript string'],
    ['AI Tool','Gemini 2.5 Flash via Google Gen AI SDK (v1 API)'],
    ['Method','Zero-Shot Prompt-Based Extraction'],
    ['Output','Structured JS object with 9 named entities'],
    ['Error handling','JSON.parse failure → 500 returned to user'],
    ['Retry on 429 (rate limit)','Auto-retry 3× with exact delay from error response'],
    ['Retry on 503 (overload)','Auto-retry 3× then fall to next fallback model'],
    ['Fallback chain','2.5-flash → 2.5-flash-lite → 2.5-pro → 2.0-flash'],
    ['File','backend/src/services/gemini.js'],
  ], C.stage2),
];

const stage3 = [
  ...stageHeader(3,'NORMALIZE', C.stage3,
    'Shape, clean, and restructure extracted data to match BigQuery table schemas. Resolve type mismatches. Assign system-generated fields. Split one object into multiple table-ready rows.'),

  h3('What Happens at This Stage', C.stage3),
  body('After extraction, the data is a single JS object with 9 fields. BigQuery has two separate tables — signals and transcripts — each with their own schema. Normalization transforms the extracted object into rows matching each table exactly.'),
  sp(),

  h2('Sub-Step 3A — Normalize for signals Table', C.stage3),
  body('Rule: Each risk_flag string becomes one row in signals. All flags from the same transcript share the same urgency (severity).'),
  body('File: backend/src/routes/signals.js'),
  ...cl([
    '// Extracted: risk_flags: ["budget freeze", "competitor pressure"], urgency: "high"',
    '',
    'const rows = signals.risk_flags.map((flag) => ({',
    '  signal_id:      uuidv4(),           // ← generated unique ID',
    '  opportunity_id: opportunity_id,     // ← from request body',
    "  signal_type:    'risk',             // ← hardcoded category",
    '  description:    flag,              // ← one flag per row (FLATTEN)',
    '  severity:       signals.urgency,   // ← RENAMED from urgency',
    '  extracted_at:   new Date().toISOString(), // ← TIMESTAMP ADDED',
    '}));',
  ]),
  sp(),
  bold('Transformations applied:'),
  bullet('risk_flags[] array → flattened to individual rows (1 array → N rows)'),
  bullet('urgency field RENAMED to severity (schema alignment)'),
  bullet('signal_type ASSIGNED as "risk" (business categorization)'),
  bullet('signal_id GENERATED as UUID (primary key)'),
  bullet('extracted_at SET to current ISO timestamp'),
  sp(),
  bold('Result — 2 separate rows ready for BigQuery:'),
  ...cl([
    '{ signal_id:"a1b2...", description:"budget freeze", severity:"high", ... }',
    '{ signal_id:"e5f6...", description:"competitor pressure", severity:"high", ... }',
  ]),
  sp(),

  h2('Sub-Step 3B — Normalize for transcripts Table', C.stage3),
  body('Rule: Full transcript + selected entities become one row. Only 2 of 9 entities are stored in Phase 1.'),
  ...cl([
    'insertRows("transcripts", [{',
    '  transcript_id:   uuidv4(),              // ← GENERATED',
    '  opportunity_id:  opportunity_id,',
    "  speaker:         'seller',              // ← HARDCODED Phase 1",
    '  content:         transcript,            // ← full raw text',
    '  sentiment_score: signals.sentiment_score,',
    '  risk_flags:      signals.risk_flags,',
    '  created_at:      new Date().toISOString(), // ← TIMESTAMP ADDED',
    '  // intent, urgency, action_items, key_concerns,',
    '  // forecast_impact, summary → DROPPED in Phase 1',
    '}]);',
  ]),
  sp(),

  h2('Sub-Step 3C — BigQuery Read Normalization (sanitizeRow)', C.stage3),
  body('When data is READ from BigQuery, it wraps values in {value:"..."} objects. sanitizeRow() unwraps them automatically on every query.'),
  body('File: backend/src/services/bigquery.js → sanitizeRow()'),
  ...cl([
    '// BigQuery raw response:',
    '{ deal_value: { value: "250000" }, risk_score: { value: "0.82" } }',
    '',
    '// After sanitizeRow():',
    '{ deal_value: 250000, risk_score: 0.82 }',
  ]),
  sp(),

  tbl(['Sub-Step','Input','Output','File'],[
    ['3A — signals rows','Extracted object with risk_flags[]','N rows (one per flag) shaped for signals table','signals.js'],
    ['3B — transcripts row','Extracted object + raw text','1 row shaped for transcripts table','signals.js'],
    ['3C — read sanitize','BigQuery raw query response','Plain JS primitives (no {value:} wrappers)','bigquery.js'],
  ], C.stage3),
  sp(),
  bold('All normalization rules applied:'),
  bullet('Array flattening — risk_flags[] → individual rows'),
  bullet('Field renaming — urgency → severity'),
  bullet('Type coercion — string "250000" → number 250000'),
  bullet('ID generation — UUID for every new row'),
  bullet('Timestamp stamping — new Date().toISOString()'),
  bullet('Field selection — 7 of 9 entities intentionally dropped in Phase 1'),
];

const stage4 = [
  ...stageHeader(4,'STORE', C.stage4,
    'Write normalized, schema-compliant rows into BigQuery tables permanently. Data is now queryable, joinable, and available to all application surfaces.'),

  h3('What Happens at This Stage', C.stage4),
  body('Normalized rows are written to BigQuery using Load Jobs — the free-tier compatible insert method. A temporary NDJSON file is written locally, uploaded to BigQuery as a batch, then deleted.'),
  body('File: backend/src/services/bigquery.js → insertRows()'),
  sp(),

  h2('How insertRows() Works — Step by Step', C.stage4),
  ...cl([
    'async function insertRows(tableName, rows) {',
    '',
    '  // Step 1: Write rows to temp NDJSON file (one JSON per line)',
    '  const tmpFile = path.join(os.tmpdir(),',
    '    `bq_insert_${tableName}_${Date.now()}.ndjson`);',
    '',
    '  const ndjson = rows.map((r) => JSON.stringify(r)).join("\\n");',
    '  fs.writeFileSync(tmpFile, ndjson, "utf8");',
    '',
    '  // Step 2: Submit Load Job to BigQuery',
    '  const [job] = await bigquery.dataset(DATASET)',
    '    .table(tableName).load(tmpFile, {',
    '      sourceFormat:     "NEWLINE_DELIMITED_JSON",',
    '      autodetect:       false,',
    '      writeDisposition: "WRITE_APPEND",',
    '      location:         "US",',
    '    });',
    '',
    '  // Step 3: Check Load Job for errors',
    '  const errors = job.status.errors;',
    '  if (errors && errors.length > 0)',
    '    throw new Error(errors.map((e) => e.message).join("; "));',
    '',
    '  // Step 4: Always delete temp file',
    '  fs.unlinkSync(tmpFile);',
    '}',
  ]),
  sp(),

  h2('Why Load Jobs (Not Streaming Inserts)', C.stage4),
  tbl(['Method','Free Tier?','How It Works'],[
    ['Streaming Insert (table.insert())','❌ NO — blocked','Sends rows directly via real-time API'],
    ['Load Job (table.load()) ← WE USE THIS','✅ YES — free','Writes NDJSON file → uploads → BigQuery loads batch'],
    ['DML INSERT SQL','❌ NO — blocked','SQL INSERT INTO via query API — requires billing'],
  ], C.stage4),
  sp(),

  h2('Final State in BigQuery After One Transcript', C.stage4),
  body('gtm_intelligence.signals — 2 new rows permanently stored:'),
  tbl(['signal_id','opportunity_id','signal_type','description','severity','extracted_at'],[
    ['a1b2c3...','OPP-001','risk','budget freeze','high','2026-05-14T07:15:00Z'],
    ['e5f6g7...','OPP-001','risk','competitor pressure','high','2026-05-14T07:15:00Z'],
  ], C.stage4),
  sp(),
  body('gtm_intelligence.transcripts — 1 new row permanently stored:'),
  tbl(['transcript_id','opportunity_id','speaker','sentiment_score','risk_flags','created_at'],[
    ['i9j0k1...','OPP-001','seller','-0.7','[budget freeze, competitor...]','2026-05-14T07:15:00Z'],
  ], C.stage4),
  sp(),
  body('Now queryable by: Risk Monitor, Notifications, Dashboard sentiment trend, Super Analyst'),
  sp(),
  tbl(['Property','Value'],[
    ['Input','Normalized rows (schema-matched JS objects)'],
    ['Method','BigQuery Load Job via NDJSON temp file'],
    ['Write mode','WRITE_APPEND — adds to existing data, never replaces'],
    ['Free tier','Yes — no billing required'],
    ['Temp file lifecycle','Written → uploaded → deleted in same function call'],
    ['Error handling','Load Job errors surfaced and thrown to route handler'],
    ['File','backend/src/services/bigquery.js'],
  ], C.stage4),
];

const summary = [
  hr(),
  h2('Quick Reference — All 4 Stages'),
  tbl(['Stage','Name','What It Does','Input','Output','File'],[
    ['1','INGEST','Accept raw data into system','UI paste or seed script','Raw string or JS object','Transcripts.tsx, signals.js, seedBigQuery.js'],
    ['2','EXTRACT','Pull 9 named entities from unstructured text','Raw transcript string','Structured 9-field JS object','gemini.js → extractSignals()'],
    ['3','NORMALIZE','Reshape data to match BigQuery schemas','Extracted 9-field object','Multiple table-ready rows','signals.js, bigquery.js → sanitizeRow()'],
    ['4','STORE','Write rows into BigQuery permanently','Schema-matched rows','Rows in BigQuery, queryable','bigquery.js → insertRows()'],
  ]),
  sp(),
  h2('Error Handling at Each Stage'),
  tbl(['Stage','Possible Error','What Happens'],[
    ['INGEST','transcript missing from body','400 Bad Request returned immediately'],
    ['INGEST','Empty textarea on frontend','Submit button disabled — cannot proceed'],
    ['EXTRACT','Gemini rate limit (429)','Auto-retry 3× with exact delay from error response'],
    ['EXTRACT','Gemini model overloaded (503)','Auto-retry 3× then fall to next fallback model'],
    ['EXTRACT','Gemini returns malformed JSON','JSON.parse throws → 500 error returned to user'],
    ['NORMALIZE','risk_flags is empty array','rows is empty → insertRows skips silently'],
    ['STORE','BigQuery Load Job fails','Error thrown → caught by route handler → 500 returned'],
    ['READ','BigQuery returns {value:...} objects','sanitizeRow() unwraps automatically on every query'],
  ]),
];

const doc = new Document({
  styles:{ default:{ document:{ run:{ font:'Calibri', size:20, color:C.black } } } },
  sections:[{
    properties:{ page:{ margin:{ top:1080, bottom:1080, left:1080, right:1080 } } },
    children:[
      ...cover, hr(),
      ...overview, hr(),
      ...stage1, hr(),
      ...stage2, hr(),
      ...stage3, hr(),
      ...stage4,
      ...summary, sp(),
      new Paragraph({
        children:[new TextRun({ text:'GTM Intelligence Platform — Phase 1 Data Pipeline Stages | transporthub-e8f99 | May 2026', size:16, color:C.grey, italics:true })],
        alignment:AlignmentType.CENTER, spacing:{ before:400 },
      }),
    ],
  }],
});

Packer.toBuffer(doc).then(buf => {
  const out = path.join(__dirname, 'PHASE1-DATA-PIPELINE-STAGES.docx');
  fs.writeFileSync(out, buf);
  console.log(`✅  Created: ${out}`);
});
