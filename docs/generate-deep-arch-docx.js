/**
 * Generates DEEP-ARCHITECTURE-6-LAYERS.docx
 * Run: node docs/generate-deep-arch-docx.js
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  WidthType, BorderStyle, AlignmentType, ShadingType, convertInchesToTwip,
} = require('docx');
const fs = require('fs');
const path = require('path');

const C = {
  navy:'1a237e', blue:'1565C0', green:'1b5e20', orange:'e65100',
  teal:'004d40', purple:'4a148c', grey:'424242', white:'ffffff',
  black:'212121', code:'0d47a1', codeBg:'E3F2FD', red:'b71c1c',
  L0:'757575', L1:'1565C0', L2:'6a1b9a', L3:'004d40', L4:'1b5e20', L5:'e65100',
};

const sp  = () => new Paragraph({ text:'', spacing:{ before:60, after:60 } });
const hr  = () => new Paragraph({ border:{ bottom:{ color:C.blue, size:8, style:BorderStyle.SINGLE } }, spacing:{ before:180, after:180 } });

const layerBanner = (num, name, color, desc) => [
  new Paragraph({
    children:[new TextRun({ text:`  LAYER ${num} — ${name}  `, bold:true, size:34, color:C.white })],
    shading:{ type:ShadingType.SOLID, color, fill:color },
    spacing:{ before:440, after:80 },
  }),
  new Paragraph({
    children:[new TextRun({ text:desc, size:19, color, italics:true })],
    spacing:{ before:0, after:140 },
  }),
];

const coverTitle = (t) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:52, color:C.navy })],
  alignment:AlignmentType.CENTER, spacing:{ before:500, after:140 },
});
const coverSub = (t, color=C.blue) => new Paragraph({
  children:[new TextRun({ text:t, size:26, color })],
  alignment:AlignmentType.CENTER, spacing:{ before:0, after:100 },
});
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
const bullet = (t, lvl=0) => new Paragraph({
  children:[new TextRun({ text:t, size:20 })],
  bullet:{ level:lvl }, spacing:{ before:36, after:36 },
  indent:{ left:convertInchesToTwip(lvl*0.25+0.3) },
});
const code = (t) => new Paragraph({
  children:[new TextRun({ text:t, font:'Courier New', size:17, color:C.code })],
  shading:{ type:ShadingType.SOLID, color:C.codeBg, fill:C.codeBg },
  spacing:{ before:12, after:12 },
  indent:{ left:convertInchesToTwip(0.3) },
});
const cl = (ls) => ls.map(code);
const infoBox = (t, bg='E0F2F1', fg=C.teal) => new Paragraph({
  children:[new TextRun({ text:t, size:19, color:fg, italics:true })],
  shading:{ type:ShadingType.SOLID, color:bg, fill:bg },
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

// ── Content ───────────────────────────────────────────────────────────────────

const cover = [
  sp(),sp(),sp(),
  coverTitle('DEEP ARCHITECTURE'),
  coverSub('GTM Intelligence Platform — 6-Layer Data Pipeline'),
  coverSub('Based on Manager Review: Sanket Maheshwari', C.grey),
  sp(),
  tbl(['Property','Value'],[
    ['Layers','Layer 0 → Layer 5 (6 total)'],
    ['Key Requirement','Cloud Storage buckets + TTL + Scalability'],
    ['GCP Project','transporthub-e8f99'],
    ['BigQuery Dataset','gtm_intelligence'],
    ['MVP Target','< 100 users → design for 10,000+'],
    ['Diagram Tool','draw.io / diagrams.net'],
    ['Date','May 2026'],
  ]),
  sp(),sp(),
];

const overview = [
  h2('Why 6 Layers — From Manager Discussion'),
  body('The 4-stage pipeline is correct in concept but too coarse for production. Sanket\'s key question: "What happens when processing fails? Is raw data still there to retry?" The 6-layer design answers this before writing code.'),
  sp(),
  tbl(['Layer','Name','Purpose','Color Code'],[
    ['0','Raw Collection','Receive all raw input — no transformation','Grey'],
    ['1','Ingestion + Storage','Cloud Storage buckets with TTL policies','Blue'],
    ['2','Extraction (AI)','Gemini reads text, pulls 9 entities','Purple'],
    ['3','Normalization','Reshape, validate, flatten for BigQuery schema','Teal'],
    ['4','Analytical Storage','BigQuery tables — permanent queryable store','Green'],
    ['5','Intelligence Serving','Cloud Run API + React Frontend','Orange'],
  ]),
];

const lay0 = [
  ...layerBanner(0,'RAW DATA COLLECTION', C.L0,
    'Entry point. All raw, unprocessed data is received here. Nothing is transformed. This layer is purely about receiving.'),
  tbl(['Source','Format','Method','Phase'],[
    ['Sales call transcript','Plain text','User paste via UI','MVP ✅'],
    ['Meeting notes','Plain text','User paste via UI','MVP ✅'],
    ['CRM deal records','JSON / CSV','Seed script / API','MVP ✅'],
    ['Email content','Plain text','Gmail API','Phase 2'],
    ['Zoom recording','Audio → transcript','Zoom API + Speech-to-Text','Phase 2'],
    ['Gong.io export','Structured JSON','Gong API','Phase 3'],
  ], C.L0),
  sp(),
  h3('GCP Service at Layer 0', C.L0),
  body('MVP: None — data comes directly via HTTP POST from frontend.'),
  body('Scale: Cloud Pub/Sub — sources push messages to a topic which decouples ingestion from processing.'),
  ...cl([
    'Zoom webhook  ──►  Pub/Sub Topic: raw-transcripts  ──►  Layer 1',
    'UI paste      ──►  Direct HTTP POST                ──►  Layer 1',
  ]),
];

const lay1 = [
  ...layerBanner(1,'INGESTION + STORAGE (BUCKETS)', C.L1,
    'Accept raw data, store safely in Cloud Storage, trigger processing. Raw data persists independently of whether processing succeeds or fails — enabling retries.'),

  h2('The 3-Bucket Design', C.L1),
  infoBox("Sanket's key insight: Raw data must be stored separately from processed data so if extraction fails, you can re-process without losing anything.", 'E3F2FD', C.L1),
  sp(),
  tbl(['Bucket','Name','Contents','TTL','Storage Class','Cost/GB/mo'],[
    ['Bucket 1','gtm-raw-transcripts','Raw transcript text files','30 days','Standard','$0.020'],
    ['Bucket 2','gtm-extracted-entities','Extracted JSON entity files','90 days','Standard','$0.020'],
    ['Bucket 3','gtm-archive','Long-term raw + extracted','7 years','Coldline','$0.004'],
  ], C.L1),
  sp(),

  h3('Bucket 1 — Raw Transcripts (gtm-raw-transcripts)', C.L1),
  body('When a transcript arrives, raw text is written first. Triggers processing. Kept 30 days for retry window.'),
  ...cl([
    'File path: gs://gtm-raw-transcripts/{opportunity_id}/{YYYY-MM-DD}_{uuid}.txt',
    '',
    'gs://gtm-raw-transcripts/',
    '  OPP-001/',
    '    2026-05-14_TXN-a1b2c3.txt   ← raw transcript',
    '    2026-05-15_TXN-d4e5f6.txt',
    '  unlinked/                      ← no opportunity_id',
    '    2026-05-14_TXN-j0k1l2.txt',
  ]),
  sp(),

  h3('Bucket 2 — Extracted Entities (gtm-extracted-entities)', C.L1),
  body('Structured JSON written after Gemini extraction succeeds. Kept 90 days for audit trail and BigQuery re-loading.'),
  ...cl([
    'File contents:',
    '{',
    '  "transcript_id": "TXN-a1b2c3",',
    '  "opportunity_id": "OPP-001",',
    '  "extracted_at": "2026-05-14T07:15:00Z",',
    '  "raw_file": "gs://gtm-raw-transcripts/OPP-001/...",',
    '  "entities": {',
    '    "sentiment": "negative", "sentiment_score": -0.7,',
    '    "risk_flags": ["budget freeze", "competitor pressure"],',
    '    "intent": "delay", "urgency": "high",',
    '    "action_items": ["Call CFO", "Send ROI doc"],',
    '    "key_concerns": ["pricing", "timeline"],',
    '    "forecast_impact": "negative",',
    '    "summary": "Deal at risk due to budget freeze."',
    '  }',
    '}',
  ]),
  sp(),

  h3('Bucket 3 — Archive (gtm-archive)', C.L1),
  body('Long-term compliance storage. Rarely accessed. Coldline storage reduces cost by 80%.'),
  body('TTL: 7 years (legal/regulatory). Encryption: CMEK. Access: Audit-logged.'),
];

const lay2 = [
  ...layerBanner(2,'EXTRACTION (AI PROCESSING)', C.L2,
    'Read raw data from Bucket 1, send to Gemini AI, receive 9 structured entities, write result to Bucket 2.'),

  h2('Extraction Flow', C.L2),
  ...cl([
    'Cloud Run receives trigger',
    '  │',
    '  ├─ Read raw transcript from Bucket 1',
    '  ├─ Build Gemini zero-shot extraction prompt',
    '  ├─ Call Gemini 2.5 Flash API',
    '  │    → Retry on 429 (rate limit) — up to 3×',
    '  │    → Retry on 503 (model overload) — up to 3×',
    '  │    → Fallback: 2.5-flash → 2.5-flash-lite → 2.5-pro → 2.0-flash',
    '  ├─ Strip code fences → JSON.parse() → 9 entities',
    '  └─ Write extracted JSON to Bucket 2',
  ]),
  sp(),

  h2('Future-Proof Gemini Design', C.L2),
  ...cl([
    '// Model is an env variable — only this changes when Gemini 3 launches:',
    'GEMINI_MODEL=gemini-2.5-flash   ← today',
    'GEMINI_MODEL=gemini-3.0-flash   ← tomorrow (1 line change)',
    '',
    '// In gemini.js:',
    'const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";',
    '// Referenced in ONE place — zero other code changes needed',
  ]),
  sp(),
  tbl(['Service','Role','MVP','Scale'],[
    ['Gemini 2.5 Flash','Entity extraction','✅ Now','✅ Swap model via env var'],
    ['Cloud Run','Run extraction job','✅ Now','✅ Auto-scales 0→N instances'],
    ['Cloud Tasks','Queue jobs for rate limiting','❌ Not yet','✅ Add when volume grows'],
    ['Vertex AI','Fine-tuned extraction model','❌ Not yet','✅ Replace Gemini if needed'],
  ], C.L2),
];

const lay3 = [
  ...layerBanner(3,'NORMALIZATION + TRANSFORM', C.L3,
    'Read extracted entities from Bucket 2, reshape to match BigQuery schemas, validate data types, generate IDs and timestamps, split into table-specific rows.'),

  h2('Transform Operations', C.L3),
  tbl(['Input Field','Transform','Output Field/Location'],[
    ['entities.risk_flags[]','Flatten array → one row per flag','signals.description (N rows)'],
    ['entities.urgency','Rename field','signals.severity'],
    ['entities.sentiment_score','Pass through','transcripts.sentiment_score'],
    ['entities.risk_flags[]','Pass through','transcripts.risk_flags[]'],
    ['full transcript text','Pass through','transcripts.content'],
    ['opportunity_id','Pass through','both tables (foreign key)'],
    ['(generated)','UUID generated','signal_id, transcript_id'],
    ['(generated)','Timestamp added','extracted_at, created_at'],
    ['intent, action_items, key_concerns, forecast_impact, summary','DROPPED Phase 1','Stored in Bucket 2 only'],
  ], C.L3),
  sp(),

  h2('Validation Rules at Layer 3', C.L3),
  bullet('sentiment_score must be between -1.0 and +1.0 → clamp + log warning if outside'),
  bullet('urgency must be "high", "medium", or "low" → default to "medium" if invalid'),
  bullet('risk_flags must be an array → use [] if null, skip signal row creation'),
  bullet('transcript content must not be empty → reject, return error to Layer 1'),
  bullet('opportunity_id format if provided → must match OPP-XXX or UUID'),
];

const lay4 = [
  ...layerBanner(4,'ANALYTICAL STORAGE (BIGQUERY)', C.L4,
    'Permanently store normalized rows in queryable tables. Source of truth for all intelligence surfaces.'),

  h2('BigQuery Table Design', C.L4),
  tbl(['Table','Type','Partitioned By','Clustered By','Written By'],[
    ['opportunities','Table','close_date','stage, risk_score','seedBigQuery.js / Salesforce sync'],
    ['signals','Table','extracted_at (DATE)','severity, signal_type','Layer 4 insertRows() Load Job'],
    ['transcripts','Table','created_at (DATE)','opportunity_id','Layer 4 insertRows() Load Job'],
    ['opportunity_features','VIEW','N/A (derived)','N/A','BigQuery VIEW joining all 3 tables'],
  ], C.L4),
  sp(),

  h2('Write Path — Load Job vs Streaming', C.L4),
  tbl(['Method','Free Tier?','Latency','Use When'],[
    ['BigQuery Load Jobs (current)','✅ YES — free','~30 seconds','MVP — no billing needed'],
    ['BigQuery Streaming Insert','❌ Requires billing','~1 second','Scale — real-time needed'],
    ['BigQuery DML INSERT SQL','❌ Requires billing','~5 seconds','Not recommended for bulk'],
  ], C.L4),
  sp(),

  h2('Future-Proof Insert Design', C.L4),
  ...cl([
    '// MVP — Load Jobs (free tier):',
    'async function insertRows(tableName, rows) {',
    '  // write NDJSON → Load Job → delete temp file',
    '}',
    '',
    '// Scale — Streaming (when billing enabled):',
    'async function insertRows(tableName, rows) {',
    '  await bigquery.dataset(DATASET).table(tableName).insert(rows);',
    '}',
    '// Only this function changes — ALL callers stay identical',
  ]),
];

const lay5 = [
  ...layerBanner(5,'INTELLIGENCE SERVING', C.L5,
    'Expose BigQuery data through a secure, scalable API. Handle AI-assisted queries. Surface intelligence across all application pages.'),

  h2('API Routes + What They Do', C.L5),
  tbl(['Endpoint','What It Does','Layers Called'],[
    ['GET /api/dashboard/summary','5 BigQuery queries → KPIs, charts, risk table','Layer 4'],
    ['POST /api/analyst/query','Gemini NL→SQL → BigQuery → Gemini narrative','Layer 2 + 4'],
    ['GET /api/opportunities','BigQuery SELECT with filters, ORDER BY risk DESC','Layer 4'],
    ['POST /api/signals/extract','Full pipeline: Layer 2 → 3 → 4','Layers 2, 3, 4'],
    ['GET /api/notifications','3 BigQuery rule queries → priority sort','Layer 4'],
  ], C.L5),
  sp(),

  h2('Scalability at Layer 5', C.L5),
  tbl(['Scale Level','Users','Cloud Run Config','Extra Services'],[
    ['MVP (now)','< 100','1 instance, 80 concurrent','None'],
    ['Early growth','100 – 1,000','Auto-scale, max 10 instances','Cloud CDN'],
    ['Medium scale','1,000 – 5,000','Auto-scale, max 50 instances','CDN + Redis cache'],
    ['High scale','5,000 – 10K+','Auto-scale, max 100 instances','CDN + Redis + LB + Armor'],
  ], C.L5),
];

const scaleSection = [
  hr(),
  h2('Scalability Plan — Service Swap Matrix'),
  body('Key principle from Sanket: "When you move from service X to service Y, there won\'t be much change. Only the environment variable will change."'),
  sp(),
  tbl(['Current Service','Swap Trigger','Replace With','Code Change Required'],[
    ['Gemini 2.5 Flash','New model launches','Gemini 3.0 / newer','Change 1 env var: GEMINI_MODEL'],
    ['BigQuery Load Jobs','Need real-time inserts','BigQuery Streaming API','Change insertRows() function only'],
    ['Cloud Run (1 instance)','Traffic > 1K RPS','Cloud Run + Load Balancer','Add LB config, no app code change'],
    ['Direct HTTP ingest','Need async processing','Pub/Sub + Cloud Run','Add Pub/Sub consumer, keep same logic'],
    ['Manual seed script','Need live CRM data','Salesforce → Pub/Sub','Add new Layer 0 source, others unchanged'],
  ]),
];

const bucketSection = [
  hr(),
  h2('Cloud Storage Bucket Summary'),
  tbl(['Bucket','Contents','TTL','Storage Class','Cost/GB/month','Access Pattern'],[
    ['gtm-raw-transcripts','Raw transcript text files','30 days','Standard','$0.020','High — written + read frequently'],
    ['gtm-extracted-entities','Extracted JSON entity files','90 days','Standard','$0.020','Medium — read by BigQuery Load Jobs'],
    ['gtm-archive','Long-term raw + extracted','7 years','Coldline','$0.004','Low — audit/compliance only'],
  ]),
];

const servicesSection = [
  hr(),
  h2('All GCP Services — Layer by Layer'),
  tbl(['GCP Service','Layer','MVP','Scale','Free Tier'],[
    ['Cloud Storage (3 buckets)','1','✅','✅','Yes'],
    ['Cloud Storage Lifecycle (TTL)','1','✅','✅','Free'],
    ['Cloud Pub/Sub','0,1','❌','✅','$0.04/1M msgs'],
    ['Cloud Run (backend API)','5','✅','✅','2M req/month free'],
    ['Cloud Tasks (job queue)','2','❌','✅','$0.40/1M tasks'],
    ['BigQuery Storage','4','✅','✅','10GB free'],
    ['BigQuery Queries','4,5','✅','✅','1TB/month free'],
    ['BigQuery Load Jobs','4','✅','✅','Free'],
    ['BigQuery Streaming','4','❌','✅','$0.01/200MB'],
    ['BigQuery ML','4','❌','✅','$250/TB processed'],
    ['Gemini API (AI Studio)','2','✅','✅','Free tier available'],
    ['Firebase Hosting','5','✅','✅','10GB/month free'],
    ['Memorystore (Redis)','5','❌','✅','~$35/month (1GB)'],
    ['Cloud CDN','5','❌','✅','$0.02/GB'],
    ['Cloud Armor (DDoS)','5','❌','✅','$5/policy'],
    ['Secret Manager','All','❌','✅','$0.06/secret/month'],
  ]),
];

const drawioSection = [
  hr(),
  h2('Draw.io Flow Diagram — Reference'),
  infoBox('Sanket asked: Use draw.io / diagrams.net to visualise the architecture. Link: https://app.diagrams.net', 'FFF8E1', C.L5),
  sp(),
  body('Shape color coding for Draw.io:'),
  bullet('Layer 0 — Grey (#757575) — Raw Input boxes'),
  bullet('Layer 1 — Blue (#1565C0) — Cloud Storage cylinders'),
  bullet('Layer 2 — Purple (#6A1B9A) — Gemini AI processing rectangles'),
  bullet('Layer 3 — Teal (#004D40) — Transform rectangles'),
  bullet('Layer 4 — Green (#1B5E20) — BigQuery cylinders'),
  bullet('Layer 5 — Orange (#E65100) — API + Frontend rectangles'),
  sp(),
  body('Shape types:'),
  bullet('Rectangle — Processing steps'),
  bullet('Cylinder — Storage (buckets, BigQuery)'),
  bullet('Diamond — Decision point (if opportunity_id present?)'),
  bullet('Arrow — Data flow direction'),
  bullet('Dashed arrow — Async / event-driven flow'),
];

const doc = new Document({
  styles:{ default:{ document:{ run:{ font:'Calibri', size:20, color:C.black } } } },
  sections:[{
    properties:{ page:{ margin:{ top:1080, bottom:1080, left:1080, right:1080 } } },
    children:[
      ...cover, hr(),
      ...overview, hr(),
      ...lay0, hr(),
      ...lay1, hr(),
      ...lay2, hr(),
      ...lay3, hr(),
      ...lay4, hr(),
      ...lay5,
      ...scaleSection,
      ...bucketSection,
      ...servicesSection,
      ...drawioSection,
      sp(),
      new Paragraph({
        children:[new TextRun({ text:'GTM Intelligence Platform — Deep Architecture 6 Layers | Based on Manager Review with Sanket Maheshwari | May 2026', size:16, color:C.grey, italics:true })],
        alignment:AlignmentType.CENTER, spacing:{ before:400 },
      }),
    ],
  }],
});

Packer.toBuffer(doc).then(buf => {
  const out = path.join(__dirname, 'DEEP-ARCHITECTURE-6-LAYERS.docx');
  fs.writeFileSync(out, buf);
  console.log(`✅  Created: ${out}`);
});
