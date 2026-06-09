/**
 * Generates PHASE1-PROPOSAL.docx
 * Run: node docs/generate-phase1-docx.js
 */
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel,
  Table, TableRow, TableCell, WidthType, BorderStyle,
  AlignmentType, ShadingType, convertInchesToTwip,
} = require('docx');
const fs = require('fs');
const path = require('path');

const C = {
  navy:'1a237e', blue:'3f51b5', lightBlue:'e8eaf6',
  green:'4caf50', orange:'ff9800', red:'f44336',
  grey:'757575', white:'ffffff', black:'212121',
  code:'1565C0', codeBg:'EEF2FF', teal:'00695c',
  amber:'f57f17', purple:'6a1b9a', lightGreen:'E8F5E9',
};

const sp  = () => new Paragraph({ text:'', spacing:{ before:80, after:80 } });
const hr  = () => new Paragraph({ border:{ bottom:{ color:C.blue, size:6, style:BorderStyle.SINGLE } }, spacing:{ before:200, after:200 } });

const coverTitle = (t) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:56, color:C.navy })],
  alignment:AlignmentType.CENTER, spacing:{ before:600, after:160 },
});
const coverSub = (t) => new Paragraph({
  children:[new TextRun({ text:t, size:30, color:C.blue })],
  alignment:AlignmentType.CENTER, spacing:{ before:0, after:120 },
});
const coverNote = (t) => new Paragraph({
  children:[new TextRun({ text:t, size:22, color:C.grey, italics:true })],
  alignment:AlignmentType.CENTER, spacing:{ before:0, after:80 },
});

const h1 = (t) => new Paragraph({
  children:[new TextRun({ text:`  ${t}  `, bold:true, size:32, color:C.white })],
  shading:{ type:ShadingType.SOLID, color:C.navy, fill:C.navy },
  spacing:{ before:480, after:200 },
});
const h2 = (t) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:26, color:C.navy })],
  border:{ bottom:{ color:C.blue, size:6, style:BorderStyle.SINGLE } },
  spacing:{ before:320, after:140 },
});
const h3 = (t) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:22, color:C.blue })],
  spacing:{ before:240, after:100 },
});
const h4 = (t) => new Paragraph({
  children:[new TextRun({ text:t, bold:true, size:20, color:C.teal })],
  spacing:{ before:180, after:80 },
});
const body = (t, color=C.black) => new Paragraph({
  children:[new TextRun({ text:t, size:20, color })],
  spacing:{ before:60, after:60 },
});
const bold = (t) => new Paragraph({
  children:[new TextRun({ text:t, size:20, bold:true })],
  spacing:{ before:60, after:60 },
});
const bullet = (t, lvl=0) => new Paragraph({
  children:[new TextRun({ text:t, size:20 })],
  bullet:{ level:lvl }, spacing:{ before:40, after:40 },
  indent:{ left:convertInchesToTwip(lvl*0.25+0.3) },
});
const code = (t) => new Paragraph({
  children:[new TextRun({ text:t, font:'Courier New', size:17, color:C.code })],
  shading:{ type:ShadingType.SOLID, color:C.codeBg, fill:C.codeBg },
  spacing:{ before:16, after:16 },
  indent:{ left:convertInchesToTwip(0.3) },
});
const clines = (ls) => ls.map(code);
const infoBox = (t) => new Paragraph({
  children:[new TextRun({ text:t, size:19, color:C.teal, italics:true })],
  shading:{ type:ShadingType.SOLID, color:'E0F2F1', fill:'E0F2F1' },
  spacing:{ before:80, after:80 },
  indent:{ left:convertInchesToTwip(0.2) },
});
const alertBox = (t) => new Paragraph({
  children:[new TextRun({ text:t, size:19, color:'B71C1C', bold:true })],
  shading:{ type:ShadingType.SOLID, color:'FFEBEE', fill:'FFEBEE' },
  spacing:{ before:80, after:80 },
  indent:{ left:convertInchesToTwip(0.2) },
});

const tbl = (headers, rows, hColor=C.navy) => {
  const hRow = new TableRow({
    tableHeader:true,
    children: headers.map(h => new TableCell({
      children:[new Paragraph({ children:[new TextRun({ text:h, bold:true, size:18, color:C.white })], alignment:AlignmentType.LEFT })],
      shading:{ type:ShadingType.SOLID, color:hColor, fill:hColor },
      margins:{ top:80, bottom:80, left:120, right:120 },
    })),
  });
  const dRows = rows.map((row,i) => new TableRow({
    children: row.map(cell => new TableCell({
      children:[new Paragraph({ children:[new TextRun({ text:String(cell??''), size:18 })] })],
      shading:{ type:ShadingType.SOLID, color:i%2===0?C.white:'F5F5F5', fill:i%2===0?C.white:'F5F5F5' },
      margins:{ top:60, bottom:60, left:120, right:120 },
    })),
  }));
  return new Table({ rows:[hRow,...dRows], width:{ size:100, type:WidthType.PERCENTAGE } });
};

// ── Sections ──────────────────────────────────────────────────────────────────

const cover = [
  sp(),sp(),sp(),
  coverTitle('PHASE 1 — PROJECT PROPOSAL'),
  coverSub('GTM Intelligence Platform'),
  coverSub('E2E Pipeline Architecture & Dark Data Strategy'),
  sp(),
  coverNote('Document Type: Pre-Implementation Proposal'),
  coverNote('Audience: Project Manager, Stakeholders, Technical Lead'),
  coverNote('Date: May 2026'),
  sp(),
  tbl(['Property','Value'],[
    ['Project Name','Enterprise GTM Intelligence Platform'],
    ['GCP Project','transporthub-e8f99'],
    ['BigQuery Dataset','gtm_intelligence'],
    ['Phase','Phase 1 — Design & Architecture'],
    ['AI Model','Gemini 2.5 Flash'],
    ['Backend','Node.js + Express'],
    ['Frontend','React 19 + TypeScript'],
    ['Prepared','May 2026'],
  ]),
  sp(),sp(),
];

const sec1 = [
  h1('1. Executive Summary'),
  body('Sales teams generate large volumes of conversations, meetings, and emails every day. Most of this information is never captured in CRM systems — it exists only in call recordings, email threads, and meeting notes. This is called Dark Data.'),
  sp(),
  body('The GTM Intelligence Platform solves this by:', C.blue),
  bullet('Extracting structured signals from unstructured conversation transcripts using Gemini AI'),
  bullet('Storing extracted signals in Google BigQuery for querying and analytics'),
  bullet('Surfacing intelligence across a live dashboard, risk monitor, and notification system'),
  bullet('Enabling natural language queries — any business user asks a question in plain English and gets a BigQuery result with an AI-written business insight'),
  sp(),
  infoBox('Result: Sales managers and analysts gain visibility into deal health, customer sentiment, and risk signals that were previously invisible.'),
];

const sec2 = [
  h1('2. Problem Statement — Why This Project Exists'),
  h2('Current State: What CRM Captures vs What It Misses'),
  tbl(['What CRM Captures Today ✅','What CRM Misses Today ❌'],[
    ['Deal name & value','Customer tone in last call'],
    ['Deal stage (Proposal, etc.)','Budget concerns mentioned verbally'],
    ['Expected close date','Competitor mentioned by customer'],
    ['Last activity date','Decision maker going on leave'],
    ['Forecast category','Customer intent (delay vs buy)'],
    ['','Urgency of the situation'],
    ['','Recommended next actions'],
    ['','Sentiment trend over time'],
  ], C.teal),
  sp(),
  h2('The Business Impact of Ignoring Dark Data'),
  tbl(['Problem','Business Cost'],[
    ['Sales rep doesn\'t log risk signals from a call','Deal silently slips without manager awareness'],
    ['Budget concern mentioned verbally but not in CRM','No escalation, deal lost without warning'],
    ['Competitor offering discount not recorded','No competitive response prepared'],
    ['Customer sentiment declining over 3 calls','No intervention until customer cancels'],
    ['Manager reviews CRM and sees "Commit"','Call data shows customer is actually delaying'],
  ]),
  sp(),
  alertBox('Core Problem: A sales manager looking only at CRM data is making decisions on 30% of the available information. The other 70% lives in conversations that are never analyzed.'),
];

const sec3 = [
  h1('3. What is Dark Data'),
  body('Dark Data is business information that exists in unstructured formats and is never captured in structured systems like CRM.'),
  sp(),
  h2('Sources of Dark Data in a Sales Organization'),
  tbl(['Source','Type','Example Signal'],[
    ['Sales Call Recordings','Audio / Transcript','Customer said budget frozen until Q3'],
    ['Email Threads','Text','CFO needs to review before approval'],
    ['Meeting Notes','Text','Competitor offered 20% discount'],
    ['Chat Messages','Text','They seem interested but hesitant'],
    ['Support Tickets','Text','Customer frustrated with onboarding'],
    ['Proposal Feedback','Text','Pricing is too high compared to alternatives'],
  ]),
  sp(),
  h2('Why Dark Data Matters'),
  bullet('70% of business-critical information exists only in unstructured formats'),
  bullet('Sales calls contain the most honest signals about deal health'),
  bullet('A customer will say things in a call that they will never type into a form'),
  bullet('Risk signals discovered early → intervention is possible'),
  bullet('Risk signals discovered after deal is lost → too late to act'),
  sp(),
  infoBox('Our Approach: Convert dark data into structured, queryable entities using Gemini AI — a process called Entity Extraction.'),
];

const sec4 = [
  h1('4. Proposed Solution Overview'),
  body('The GTM Intelligence Platform is built on three layers: Ingestion, AI Processing, and Storage + Display.'),
  sp(),
  tbl(['Layer','What It Does','Technologies'],[
    ['Layer 1 — Ingestion','CRM data loaded into BigQuery. Transcripts submitted via UI.','React UI, BigQuery Load Jobs'],
    ['Layer 2 — AI Processing','Gemini generates SQL from questions. Gemini extracts entities from transcripts.','Gemini 2.5 Flash, Node.js'],
    ['Layer 3 — Storage & Display','Signals saved to BigQuery. Intelligence shown across 6 app pages.','BigQuery, React Dashboard'],
  ]),
];

const sec5 = [
  h1('5. End-to-End Pipeline Architecture'),
  body('We are building two active pipelines and one read pipeline.'),
  sp(),

  h2('Pipeline A — Structured Query Pipeline (Super Analyst)'),
  body('Purpose: Let any business user ask a question in plain English and get live BigQuery data with an AI-written insight.'),
  sp(),
  ...clines([
    'STEP 1 — User types: "Which deals have been inactive for 20+ days?"',
    '',
    'STEP 2 — Backend fetches BigQuery schema (tables + columns)',
    '         Schema passed to Gemini so it knows what data exists',
    '',
    'STEP 3 — Gemini AI generates BigQuery SQL:',
    '         SELECT account_name, stage,',
    '           DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) AS days_inactive',
    '         FROM gtm_intelligence.opportunities',
    '         WHERE DATE_DIFF(...) >= 20',
    '         ORDER BY days_inactive DESC',
    '',
    'STEP 4 — SQL executes against BigQuery → returns result rows',
    '',
    'STEP 5 — Gemini writes business insight from results:',
    '         "Three deals inactive 20+ days. Acme Corp most concerning',
    '          at 32 days. Immediate outreach recommended."',
    '',
    'STEP 6 — User sees: SQL + Results Table + AI Insight on screen',
  ]),
  sp(),

  h2('Pipeline B — Dark Data Pipeline (Entity Extraction)'),
  body('Purpose: Convert unstructured conversation transcripts into structured business signals stored in BigQuery.'),
  sp(),
  ...clines([
    'STEP 1 — User pastes transcript:',
    '         "Customer said budget is frozen, CFO reviewing until Q3.',
    '          Competitor offered 20% discount. Team seems hesitant..."',
    '         Optional: links to Opportunity ID "OPP-001"',
    '',
    'STEP 2 — Gemini AI extracts 9 entities from the raw text:',
    '         { sentiment: "negative", sentiment_score: -0.7,',
    '           risk_flags: ["budget freeze", "competitor pressure"],',
    '           intent: "delay", urgency: "high",',
    '           forecast_impact: "negative",',
    '           key_concerns: ["pricing", "timeline"],',
    '           action_items: ["Schedule CFO call", "Send ROI doc"],',
    '           summary: "Deal at risk — budget frozen, competitor active." }',
    '',
    'STEP 3A — Save to BigQuery (if Opportunity ID provided):',
    '          signals table: one row per risk_flag',
    '          transcripts table: one row for full conversation + sentiment',
    '',
    'STEP 3B — Display on screen (always):',
    '          All 9 entities rendered as chips, meters, lists, text',
  ]),
  sp(),

  h2('Pipeline C — Dashboard Read Pipeline'),
  body('Purpose: Show executive KPIs and charts by reading live BigQuery data on Dashboard load.'),
  sp(),
  tbl(['Query #','What It Fetches','Powers'],[
    ['1','COUNT deals, SUM pipeline value, AVG risk (1 aggregate row)','4 KPI cards at dashboard top'],
    ['2','Pipeline value grouped by deal stage','Bar chart'],
    ['3','Signal counts by type and severity','Signal intelligence overview'],
    ['4','Weekly average sentiment — last 12 weeks','Sentiment trend line chart'],
    ['5','Top 5 highest-risk open deals','Risk table at page bottom'],
  ]),
];

const sec6 = [
  h1('6. Entity Extraction Approach for Dark Data'),

  h2('What is Entity Extraction'),
  body('Entity extraction is the process of identifying and pulling specific, named pieces of information out of free-form text and converting them into a structured format that can be stored, queried, and analyzed.'),
  sp(),
  bold('Before extraction (unstructured — cannot be queried):'),
  infoBox('"The CFO mentioned the budget has been frozen and they won\'t move forward until Q3. They are also talking to another vendor who is cheaper. The team seems really concerned about the timeline."'),
  sp(),
  bold('After extraction (structured — fully queryable):'),
  ...clines([
    'sentiment       = "negative"',
    'sentiment_score = -0.72',
    'risk_flags      = ["budget freeze", "competitor evaluation", "timeline concern"]',
    'intent          = "delay"',
    'urgency         = "high"',
    'key_concerns    = ["budget", "pricing", "timeline"]',
    'action_items    = ["Engage CFO directly", "Send competitive comparison"]',
    'forecast_impact = "negative"',
    'summary         = "Deal likely to slip to Q3 — budget frozen, competitor present."',
  ]),
  sp(),

  h2('Chosen Approach: Zero-Shot AI Extraction'),
  body('We give Gemini AI the raw transcript text plus a strict JSON output schema. Gemini extracts all entities in a single API call — no training data required, no custom ML model needed.'),
  sp(),
  tbl(['Approach','What It Is','Pros','Cons','Our Choice?'],[
    ['Zero-Shot AI (Gemini)','Send text + schema to LLM, get JSON back','No training needed, works immediately, understands context','API cost, rate limits','✅ YES — Phase 1'],
    ['Rule-Based (regex)','Write rules: "if text contains budget"','Fast, free','Misses context, breaks on phrasing changes','❌ Too brittle'],
    ['Fine-Tuned ML Model','Train custom NER on labeled data','Very accurate','Needs 1000+ examples, months to build','❌ Phase 3+'],
    ['Traditional NLP (spaCy)','Named entity recognition library','Open source','Only finds people/places/orgs, not business signals','❌ Wrong use case'],
  ]),
  sp(),

  h2('The 9 Entities We Will Extract'),
  tbl(['#','Entity','Type','What It Captures','Example'],[
    ['1','sentiment','Enum','Overall emotional tone of conversation','"negative"'],
    ['2','sentiment_score','Float','Strength of sentiment — stored for trend analysis','-0.72'],
    ['3','risk_flags','String Array','Specific business risks mentioned','"budget freeze", "competitor"'],
    ['4','intent','Enum','What customer plans to do next','"delay"'],
    ['5','urgency','Enum','How urgent is attention needed','"high"'],
    ['6','forecast_impact','Enum','Effect on quarterly revenue forecast','"negative"'],
    ['7','key_concerns','String Array','What the customer is worried about','"pricing", "timeline"'],
    ['8','action_items','String Array','Recommended next steps for sales team','"Call CFO", "Send ROI doc"'],
    ['9','summary','Generated text','One-sentence business situation summary','"Deal at risk — budget frozen."'],
  ]),
  sp(),

  h2('Where Each Entity Goes After Extraction'),
  tbl(['Entity','Saved to BigQuery?','Location','Used In App'],[
    ['sentiment','NO — Phase 2','UI display only','Sentiment chip (Dark Data page)'],
    ['sentiment_score','YES','transcripts.sentiment_score','Dashboard trend chart + Dark Data meter'],
    ['risk_flags','YES (×2)','transcripts.risk_flags + signals.description','Risk Monitor, Notifications, Dark Data'],
    ['intent','NO — Phase 2','UI display only','Intent chip (Dark Data page)'],
    ['urgency','YES (as severity)','signals.severity','Risk Monitor filter'],
    ['forecast_impact','NO — Phase 2','UI display only','Forecast chip (Dark Data page)'],
    ['key_concerns','NO — Phase 2','UI display only','Key Concerns chips (Dark Data page)'],
    ['action_items','NO — Phase 2','UI display only','Action Items list (Dark Data page)'],
    ['summary','NO — Phase 2','UI display only','Summary paragraph (Dark Data page)'],
  ]),
];

const sec7 = [
  h1('7. Data Sorting Strategy'),
  body('All sorting decisions are driven by business priority — the most urgent, highest-risk information always appears at the top of every view.'),
  sp(),
  tbl(['Page','Data Sorted','Sort Rule','Business Reason'],[
    ['Dashboard — KPIs','Aggregate totals','No sort — single row','Totals and averages, no ordering needed'],
    ['Dashboard — Pipeline Chart','Deal stages','By total value DESC','Biggest revenue stages first'],
    ['Dashboard — Risk Table','Open deals','By risk_score DESC, top 5','Worst 5 deals get immediate attention'],
    ['Dashboard — Sentiment Chart','Weekly averages','By week DESC, last 12','Most recent sentiment first'],
    ['Opportunities','All deals','By risk_score DESC','Highest-risk deals at top of list'],
    ['Risk Monitor','Deals with risk ≥ 70%','By risk_score DESC','Most dangerous deals first'],
    ['Signals Feed','All signals','By extracted_at DESC','Most recently detected risks first'],
    ['Notifications','All alerts','By priority: high→medium→low','Most urgent business alerts first'],
    ['Dark Data','Extracted entities','Displayed as extracted','Results shown immediately in order'],
  ]),
  sp(),
  h2('Notification Priority Calculation'),
  body('Notifications are generated from 3 business rules, each assigned a priority level:'),
  ...clines([
    'Rule 1: Deals with no activity for 20+ days',
    '         Priority: HIGH   if inactive 30+ days',
    '         Priority: MEDIUM if inactive 20-29 days',
    '',
    'Rule 2: Deals with risk_score >= 0.75',
    '         Priority: HIGH   (always — high risk = urgent)',
    '',
    'Rule 3: Deals closing within 14 days',
    '         Priority: HIGH   if closing within 3 days',
    '         Priority: MEDIUM if closing within 4-14 days',
    '',
    'Final combined sort:',
    '  HIGH priority first → MEDIUM priority → LOW priority',
    '  Within same priority: most critical business case first',
  ]),
];

const sec8 = [
  h1('8. Technology Choices & Justification'),
  tbl(['Technology','Role','Why Chosen'],[
    ['Google BigQuery','Cloud data warehouse','Analytical SQL, 1TB/month free, native Gemini integration'],
    ['Gemini 2.5 Flash','AI engine','Latest model, understands sales context, no training needed, structured JSON output'],
    ['Node.js + Express','Backend API','Lightweight, fast, excellent BigQuery and Gemini SDK support'],
    ['React + TypeScript','Frontend','Component-based UI, type safety, MUI design system'],
    ['GCP Service Account','Authentication','Secure machine-to-machine auth — no passwords in code'],
    ['BigQuery Load Jobs','Data insertion','Free-tier compatible — no streaming costs, reliable batch insert'],
  ]),
];

const sec9 = [
  h1('9. What Will Be Built — Feature List'),
  tbl(['Feature','Description','Data Source'],[
    ['Executive Dashboard','KPI cards, pipeline bar chart, sentiment trend, risk table','BigQuery — all 3 tables'],
    ['Super Analyst','Natural language → AI SQL → live results + business narrative','BigQuery + Gemini'],
    ['Opportunities Browser','Filterable deal table with risk scores','BigQuery — opportunities'],
    ['Risk Monitor','High-risk deals (risk ≥ 70%) + associated signals','BigQuery — opportunities + signals'],
    ['Dark Data Analyzer','Paste transcript → AI extracts 9 entities → display + save to BigQuery','Gemini + BigQuery'],
    ['Notifications','Rule-based AI alerts for inactive, high-risk, closing-soon deals','BigQuery — all tables'],
  ]),
];

const sec10 = [
  h1('10. Risks & Mitigations'),
  tbl(['Risk','Likelihood','Impact','Mitigation'],[
    ['Gemini API rate limit hit','Medium','Medium','Auto-retry with backoff + fallback to 3 alternative models'],
    ['Gemini returns malformed JSON','Low','Medium','JSON.parse in try/catch, graceful error shown to user'],
    ['BigQuery returns wrapped objects','Certain','High','sanitizeRow() function unwraps all {value:...} objects'],
    ['Free-tier blocks streaming inserts','Certain','High','Use Load Jobs (NDJSON file upload) — free-tier compatible'],
    ['Service account key exposed','Low','Critical','Key in .gitignore, never committed to GitHub'],
    ['Gemini model unavailable (503)','Low','Medium','Fallback chain: 2.5-flash → 2.5-flash-lite → 2.5-pro → 2.0-flash'],
  ]),
];

const sec11 = [
  h1('11. Manager Q&A — How to Answer Key Questions'),
  sp(),

  h3('Q: "What is the E2E Pipeline Architecture?"'),
  infoBox('Answer:'),
  body('"We are building a three-layer pipeline. In Layer 1, data enters from two sources — structured CRM data loaded into BigQuery, and unstructured conversation transcripts submitted by users. In Layer 2, our backend processes this data using Gemini AI — either generating SQL from plain English questions, or extracting structured signals from transcript text. In Layer 3, extracted signals are stored in BigQuery and surfaced across six application pages: a dashboard, AI analyst, opportunities browser, risk monitor, dark data analyzer, and notifications system."'),
  sp(),

  h3('Q: "How will you discover entities from dark data?"'),
  infoBox('Answer:'),
  body('"We will use zero-shot AI extraction. This means we send the raw transcript to Gemini AI with a strict JSON schema — 9 specific fields we want extracted. Gemini reads the full context, understands sales language without any training, and returns structured JSON. No labeled training data is required. The 9 entities are: sentiment, sentiment score, risk flags, customer intent, urgency level, forecast impact, key concerns, recommended action items, and a one-sentence business summary."'),
  sp(),

  h3('Q: "How will you sort the extracted data?"'),
  infoBox('Answer:'),
  body('"All sorting decisions are driven by business priority. On every page, the highest-risk deals appear at the top, sorted by risk score descending. Signals are sorted by extraction time, newest first. Notifications are sorted into a priority queue — high urgency first, then medium, then low — regardless of when they were created. This ensures the most critical information is always visible immediately without scrolling."'),
  sp(),

  h3('Q: "Why BigQuery instead of a regular database?"'),
  infoBox('Answer:'),
  body('"BigQuery is Google\'s analytical data warehouse. Unlike MySQL or PostgreSQL, BigQuery is designed for aggregations, joins, and trend calculations across large datasets. It also integrates natively with our AI stack and gives us 1TB of free queries per month. For a sales intelligence platform that needs to calculate sentiment trends, risk distributions, and pipeline forecasts, BigQuery is the right tool."'),
  sp(),

  h3('Q: "What if the AI gives a wrong answer?"'),
  infoBox('Answer:'),
  body('"For SQL generation, wrong SQL either returns no results or a query error — both surfaced clearly to the user. For entity extraction, we validate the JSON structure before saving. If Gemini returns invalid format, the error is caught and shown to the user without corrupting the database. In Phase 2, we can add human review workflows for high-stakes signals."'),
];

const sec12 = [
  h1('12. Phase 1 Deliverables & Timeline'),
  sp(),
  h2('Deliverables'),
  tbl(['Deliverable','Description','Status'],[
    ['GCP project setup','BigQuery dataset, service account, APIs enabled','Planned'],
    ['Database schema','3 tables: opportunities, signals, transcripts','Planned'],
    ['Sample data','8 opportunities, 5 signals, 3 transcripts seeded','Planned'],
    ['Backend API','5 routes: dashboard, analyst, opportunities, signals, notifications','Planned'],
    ['Gemini AI service','NL→SQL, entity extraction, narrative + retry logic','Planned'],
    ['BigQuery service','runQuery, insertRows (Load Jobs), getSchema, sanitizeRow','Planned'],
    ['Frontend application','6 pages with MUI design system','Planned'],
    ['Documentation','Technical docs, GCP guide, pipeline guide, data science guide','Planned'],
  ]),
  sp(),
  h2('Proposed Timeline'),
  tbl(['Week','Focus','Key Output'],[
    ['Week 1','GCP setup, BigQuery schema, seed data','Live database with sample data'],
    ['Week 2','Backend API + Gemini AI integration','All 5 API routes working'],
    ['Week 3','Frontend — Dashboard + Opportunities + Risk Monitor','3 pages live'],
    ['Week 4','Frontend — Super Analyst + Dark Data + Notifications','All 6 pages live'],
    ['Week 5','Testing, error handling, documentation','Production-ready build'],
  ]),
  sp(),
  h2('Success Criteria for Phase 1'),
  tbl(['Criteria','Measure'],[
    ['Dashboard loads with real BigQuery data','All 4 KPI cards show accurate numbers'],
    ['Super Analyst works end to end','Question → SQL generated → results shown → narrative written'],
    ['Dark Data extraction works','Transcript pasted → 9 entities extracted → signals saved to BigQuery'],
    ['Notifications are accurate','Inactive, high-risk, and closing deals all trigger alerts correctly'],
    ['No secrets in codebase','service-account-key.json excluded from all commits'],
  ]),
];

// ── Build document ────────────────────────────────────────────────────────────
const doc = new Document({
  styles:{ default:{ document:{ run:{ font:'Calibri', size:20, color:C.black } } } },
  sections:[{
    properties:{ page:{ margin:{ top:1080, bottom:1080, left:1080, right:1080 } } },
    children:[
      ...cover, hr(),
      ...sec1,  hr(),
      ...sec2,  hr(),
      ...sec3,  hr(),
      ...sec4,  hr(),
      ...sec5,  hr(),
      ...sec6,  hr(),
      ...sec7,  hr(),
      ...sec8,  hr(),
      ...sec9,  hr(),
      ...sec10, hr(),
      ...sec11, hr(),
      ...sec12, sp(),
      new Paragraph({
        children:[new TextRun({ text:'GTM Intelligence Platform — Phase 1 Proposal | transporthub-e8f99 | May 2026', size:16, color:C.grey, italics:true })],
        alignment:AlignmentType.CENTER, spacing:{ before:400 },
      }),
    ],
  }],
});

Packer.toBuffer(doc).then(buf => {
  const out = path.join(__dirname, 'PHASE1-PROPOSAL.docx');
  fs.writeFileSync(out, buf);
  console.log(`✅  Created: ${out}`);
});
