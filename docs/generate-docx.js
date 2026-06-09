/**
 * Generates DATA-SCIENCE.docx from the markdown content.
 * Run: node docs/generate-docx.js
 */
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel,
  Table, TableRow, TableCell, WidthType, BorderStyle,
  AlignmentType, ShadingType, convertInchesToTwip,
} = require('docx');
const fs = require('fs');
const path = require('path');

// ─── Color palette ────────────────────────────────────────────────────────────
const COLORS = {
  navy:      '1a237e',
  blue:      '3f51b5',
  lightBlue: 'e8eaf6',
  green:     '4caf50',
  orange:    'ff9800',
  red:       'f44336',
  grey:      '757575',
  lightGrey: 'f5f5f5',
  white:     'ffffff',
  black:     '212121',
};

// ─── Helper builders ──────────────────────────────────────────────────────────
const h1 = (text) => new Paragraph({
  text,
  heading: HeadingLevel.HEADING_1,
  spacing: { before: 400, after: 200 },
  shading: { type: ShadingType.SOLID, color: COLORS.navy, fill: COLORS.navy },
  run: { color: COLORS.white, bold: true },
});

const h2 = (text) => new Paragraph({
  children: [new TextRun({ text, bold: true, size: 28, color: COLORS.navy })],
  spacing: { before: 360, after: 160 },
  border: { bottom: { color: COLORS.blue, size: 8, style: BorderStyle.SINGLE } },
});

const h3 = (text) => new Paragraph({
  children: [new TextRun({ text, bold: true, size: 24, color: COLORS.blue })],
  spacing: { before: 280, after: 120 },
});

const h4 = (text) => new Paragraph({
  children: [new TextRun({ text, bold: true, size: 22, color: COLORS.grey })],
  spacing: { before: 200, after: 80 },
});

const body = (text, opts = {}) => new Paragraph({
  children: [new TextRun({ text, size: 20, color: COLORS.black, ...opts })],
  spacing: { before: 80, after: 80 },
});

const bullet = (text, level = 0) => new Paragraph({
  children: [new TextRun({ text, size: 20 })],
  bullet: { level },
  spacing: { before: 60, after: 60 },
});

const code = (text) => new Paragraph({
  children: [new TextRun({ text, font: 'Courier New', size: 18, color: '1565C0' })],
  spacing: { before: 40, after: 40 },
  indent: { left: convertInchesToTwip(0.3) },
  shading: { type: ShadingType.SOLID, color: 'EEF2FF', fill: 'EEF2FF' },
});

const codeBlock = (lines) => lines.map(code);

const spacer = () => new Paragraph({ text: '', spacing: { before: 100, after: 100 } });

const link = (label, url) => new Paragraph({
  children: [
    new TextRun({ text: `${label}: `, bold: true, size: 20 }),
    new TextRun({ text: url, size: 20, color: COLORS.blue }),
  ],
  spacing: { before: 60, after: 60 },
});

// ─── Table builder ────────────────────────────────────────────────────────────
const makeTable = (headers, rows) => {
  const headerRow = new TableRow({
    children: headers.map((h) =>
      new TableCell({
        children: [new Paragraph({
          children: [new TextRun({ text: h, bold: true, size: 18, color: COLORS.white })],
          alignment: AlignmentType.LEFT,
        })],
        shading: { type: ShadingType.SOLID, color: COLORS.navy, fill: COLORS.navy },
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
      })
    ),
    tableHeader: true,
  });

  const dataRows = rows.map((row, i) =>
    new TableRow({
      children: row.map((cell) =>
        new TableCell({
          children: [new Paragraph({
            children: [new TextRun({ text: String(cell), size: 18 })],
          })],
          shading: {
            type: ShadingType.SOLID,
            color: i % 2 === 0 ? COLORS.white : COLORS.lightGrey,
            fill:  i % 2 === 0 ? COLORS.white : COLORS.lightGrey,
          },
          margins: { top: 60, bottom: 60, left: 120, right: 120 },
        })
      ),
    })
  );

  return new Table({
    rows: [headerRow, ...dataRows],
    width: { size: 100, type: WidthType.PERCENTAGE },
  });
};

// ─── Document sections ────────────────────────────────────────────────────────
const titlePage = [
  spacer(), spacer(),
  new Paragraph({
    children: [new TextRun({ text: 'DATA SCIENCE GUIDE', bold: true, size: 56, color: COLORS.navy })],
    alignment: AlignmentType.CENTER,
    spacing: { before: 800, after: 200 },
  }),
  new Paragraph({
    children: [new TextRun({ text: 'GTM Intelligence Platform', size: 36, color: COLORS.blue })],
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 200 },
  }),
  new Paragraph({
    children: [new TextRun({ text: 'From Exploration to Machine Learning', size: 24, color: COLORS.grey })],
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 600 },
  }),
  makeTable(
    ['Property', 'Value'],
    [
      ['GCP Project', 'transporthub-e8f99'],
      ['BigQuery Dataset', 'gtm_intelligence'],
      ['AI Model', 'Gemini 2.5 Flash'],
      ['Stack', 'React + Node.js + BigQuery + Gemini'],
      ['Last Updated', 'May 2026'],
    ]
  ),
  spacer(), spacer(),
];

const section1 = [
  h2('1. What Is This Project About'),
  body('This platform is a Sales Intelligence system that combines:'),
  bullet('Structured CRM data — deals, stages, risk scores stored in BigQuery'),
  bullet('Unstructured Dark Data — conversation transcripts with AI-extracted signals'),
  bullet('Gemini 2.5 Flash AI — for natural language to SQL, signal extraction, and business narratives'),
  spacer(),
  body('As a Data Scientist, your job is to:', { bold: true }),
  bullet('Explore the data to find patterns'),
  bullet('Engineer features from raw columns'),
  bullet('Build models to predict deal outcomes'),
  bullet('Feed predictions back into the app to improve business decisions'),
];

const section2 = [
  h2('2. Data Available in BigQuery'),
  h3('Table 1: opportunities'),
  body('Core CRM data — one row per sales deal.'),
  makeTable(
    ['Column', 'Type', 'Sample Value', 'Description'],
    [
      ['opportunity_id', 'STRING', 'OPP-001', 'Primary key'],
      ['account_name', 'STRING', 'Acme Corp', 'Company name'],
      ['deal_value', 'FLOAT64', '250000', 'Deal size in USD'],
      ['stage', 'STRING', 'Proposal', 'Discovery/Proposal/Negotiation/Closed Won/Lost'],
      ['close_date', 'DATE', '2026-06-15', 'Expected close date'],
      ['last_activity_date', 'DATE', '2026-04-10', 'Last CRM touchpoint'],
      ['forecast_category', 'STRING', 'Commit', 'Pipeline/Best Case/Commit/Closed'],
      ['risk_score', 'FLOAT64', '0.82', '0.0 = safe, 1.0 = high risk'],
    ]
  ),
  spacer(),
  h3('Sample Data'),
  makeTable(
    ['Account', 'Deal Value', 'Stage', 'Risk Score'],
    [
      ['Acme Corp', '$250,000', 'Proposal', '0.82'],
      ['TechGiant Inc', '$500,000', 'Negotiation', '0.45'],
      ['GlobalRetail Ltd', '$180,000', 'Discovery', '0.91'],
      ['FinanceFirst', '$320,000', 'Closed Won', '0.10'],
      ['HealthPlus', '$95,000', 'Proposal', '0.68'],
      ['EduSystems', '$440,000', 'Negotiation', '0.35'],
      ['CloudNative Co', '$670,000', 'Proposal', '0.77'],
      ['RetailMax', '$210,000', 'Closed Lost', '0.95'],
    ]
  ),
  spacer(),
  h3('Table 2: signals'),
  makeTable(
    ['Column', 'Type', 'Description'],
    [
      ['signal_id', 'STRING', 'Primary key'],
      ['opportunity_id', 'STRING', 'FK → opportunities'],
      ['signal_type', 'STRING', 'risk / sentiment / delay / escalation'],
      ['description', 'STRING', 'Human-readable signal text'],
      ['severity', 'STRING', 'high / medium / low'],
      ['extracted_at', 'TIMESTAMP', 'When AI extracted this signal'],
    ]
  ),
  spacer(),
  h3('Table 3: transcripts'),
  makeTable(
    ['Column', 'Type', 'Description'],
    [
      ['transcript_id', 'STRING', 'Primary key'],
      ['opportunity_id', 'STRING', 'FK → opportunities'],
      ['speaker', 'STRING', 'Seller / Customer'],
      ['content', 'STRING', 'Full transcript text'],
      ['sentiment_score', 'FLOAT64', '-1.0 (negative) → +1.0 (positive)'],
      ['risk_flags', 'ARRAY<STRING>', 'List of detected risk keywords'],
      ['created_at', 'TIMESTAMP', 'When conversation was recorded'],
    ]
  ),
];

const section3 = [
  h2('3. Phase 1 — Exploratory Data Analysis (EDA)'),
  body('Run these queries in BigQuery Studio: https://console.cloud.google.com/bigquery?project=transporthub-e8f99'),
  spacer(),

  h3('Query 1: Pipeline Summary by Stage'),
  ...codeBlock([
    'SELECT',
    '  stage,',
    '  COUNT(*) AS deals,',
    '  ROUND(SUM(deal_value), 0) AS total_value,',
    '  ROUND(AVG(deal_value), 0) AS avg_deal_value,',
    '  ROUND(AVG(risk_score), 2) AS avg_risk',
    'FROM gtm_intelligence.opportunities',
    'GROUP BY stage',
    'ORDER BY total_value DESC;',
  ]),
  body('What to look for: Which stage holds the most revenue? Which stage has the highest average risk?'),
  spacer(),

  h3('Query 2: Risk Score Distribution'),
  ...codeBlock([
    'SELECT',
    "  CASE WHEN risk_score >= 0.8 THEN 'Critical (80-100%)'",
    "       WHEN risk_score >= 0.6 THEN 'High (60-80%)'",
    "       WHEN risk_score >= 0.4 THEN 'Medium (40-60%)'",
    "       ELSE 'Low (0-40%)' END AS risk_band,",
    '  COUNT(*) AS deals,',
    '  ROUND(SUM(deal_value), 0) AS revenue_at_risk',
    'FROM gtm_intelligence.opportunities',
    'GROUP BY risk_band ORDER BY MIN(risk_score) DESC;',
  ]),
  spacer(),

  h3('Query 3: Inactivity vs Risk'),
  ...codeBlock([
    'SELECT opportunity_id, account_name, risk_score,',
    '  DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) AS days_inactive,',
    '  DATE_DIFF(close_date, CURRENT_DATE(), DAY) AS days_to_close',
    'FROM gtm_intelligence.opportunities',
    "WHERE stage NOT IN ('Closed Won', 'Closed Lost')",
    'ORDER BY days_inactive DESC;',
  ]),
  spacer(),

  h3('Query 4: Sentiment vs Deal Outcome'),
  ...codeBlock([
    'SELECT o.stage, o.forecast_category,',
    '  ROUND(AVG(t.sentiment_score), 2) AS avg_sentiment,',
    '  COUNT(DISTINCT t.transcript_id) AS transcript_count',
    'FROM gtm_intelligence.opportunities o',
    'JOIN gtm_intelligence.transcripts t ON o.opportunity_id = t.opportunity_id',
    'GROUP BY o.stage, o.forecast_category',
    'ORDER BY avg_sentiment ASC;',
  ]),
];

const section4 = [
  h2('4. Phase 2 — Feature Engineering'),
  body('Create a master feature view that combines all signals into one queryable dataset for ML.'),
  spacer(),
  h3('Engineered Features'),
  makeTable(
    ['Feature', 'Formula', 'Data Science Purpose'],
    [
      ['days_to_close', 'close_date − today', 'Urgency — closer = higher pressure'],
      ['days_inactive', 'today − last_activity', 'Stagnation detector'],
      ['high_signals', 'COUNT where severity=high', 'Risk intensity score'],
      ['avg_sentiment', 'AVG(sentiment_score)', 'Emotional health of deal'],
      ['worst_sentiment', 'MIN(sentiment_score)', 'Captures worst moment'],
      ['weighted_risk_value', 'risk_score × deal_value', 'Dollar-weighted risk'],
      ['value_per_day', 'deal_value ÷ days_to_close', 'Revenue urgency score'],
      ['is_stale', 'days_inactive > 30 → 1', 'Binary stagnation flag'],
      ['closing_soon', 'days_to_close ≤ 14 → 1', 'Binary urgency flag'],
    ]
  ),
  spacer(),
  h3('Create Feature View in BigQuery'),
  ...codeBlock([
    'CREATE OR REPLACE VIEW gtm_intelligence.opportunity_features AS',
    'SELECT',
    '  o.opportunity_id, o.account_name, o.deal_value, o.stage,',
    '  o.risk_score AS original_risk_score,',
    '  DATE_DIFF(o.close_date, CURRENT_DATE(), DAY)           AS days_to_close,',
    '  DATE_DIFF(CURRENT_DATE(), o.last_activity_date, DAY)   AS days_inactive,',
    '  COUNT(DISTINCT s.signal_id)                            AS total_signals,',
    '  COUNTIF(s.severity = "high")                           AS high_signals,',
    '  AVG(t.sentiment_score)                                 AS avg_sentiment,',
    '  ROUND(o.risk_score * o.deal_value, 0)                  AS weighted_risk_value',
    'FROM gtm_intelligence.opportunities o',
    'LEFT JOIN gtm_intelligence.signals s ON o.opportunity_id = s.opportunity_id',
    'LEFT JOIN gtm_intelligence.transcripts t ON o.opportunity_id = t.opportunity_id',
    'GROUP BY o.opportunity_id, o.account_name, o.deal_value, o.stage,',
    '  o.risk_score, o.forecast_category, o.close_date, o.last_activity_date;',
  ]),
];

const section5 = [
  h2('5. Phase 3 — Machine Learning Models'),

  h3('Model 1: Deal Win Probability (BigQuery ML)'),
  body('Predict whether an open deal will be Closed Won or Closed Lost.'),
  ...codeBlock([
    '-- Train the model',
    'CREATE OR REPLACE MODEL gtm_intelligence.deal_win_model',
    "OPTIONS(model_type='logistic_reg', input_label_cols=['won']) AS",
    'SELECT days_inactive, days_to_close, deal_value,',
    '  COALESCE(avg_sentiment, 0) AS avg_sentiment,',
    '  COALESCE(high_signals, 0) AS high_signals,',
    '  original_risk_score,',
    "  IF(stage = 'Closed Won', 1, 0) AS won",
    'FROM gtm_intelligence.opportunity_features',
    "WHERE stage IN ('Closed Won', 'Closed Lost');",
    '',
    '-- Score open deals',
    'SELECT opportunity_id, account_name,',
    '  ROUND(predicted_won_probs[OFFSET(1)].prob * 100, 1) AS win_probability_pct',
    'FROM ML.PREDICT(MODEL gtm_intelligence.deal_win_model,',
    "  (SELECT * FROM gtm_intelligence.opportunity_features",
    "   WHERE stage NOT IN ('Closed Won', 'Closed Lost')))",
    'ORDER BY win_probability_pct DESC;',
  ]),
  spacer(),

  h3('Model 2: Dynamic Risk Score Recalculation'),
  body('Replace the static risk_score with a data-driven calculated score.'),
  ...codeBlock([
    'SELECT opportunity_id, account_name, original_risk_score AS current_risk,',
    '  ROUND(LEAST(1.0, GREATEST(0.0,',
    '    CASE WHEN days_inactive > 45 THEN 0.35',
    '         WHEN days_inactive > 30 THEN 0.25',
    '         WHEN days_inactive > 14 THEN 0.10 ELSE 0.0 END +',
    '    CASE WHEN COALESCE(avg_sentiment,0) < -0.5 THEN 0.25',
    '         WHEN COALESCE(avg_sentiment,0) < -0.2 THEN 0.15 ELSE 0.0 END +',
    '    LEAST(0.30, COALESCE(high_signals,0) * 0.10)',
    '  )), 2) AS calculated_risk_score',
    'FROM gtm_intelligence.opportunity_features',
    'ORDER BY calculated_risk_score DESC;',
  ]),
  spacer(),

  h3('Model 3: Sentiment Trend (Time Series)'),
  body('Is the customer relationship improving or deteriorating over time?'),
  ...codeBlock([
    'SELECT t.opportunity_id, o.account_name, t.created_at,',
    '  t.sentiment_score AS raw_sentiment,',
    '  ROUND(AVG(t.sentiment_score) OVER (',
    '    PARTITION BY t.opportunity_id ORDER BY t.created_at',
    '    ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2) AS rolling_avg_3',
    'FROM gtm_intelligence.transcripts t',
    'JOIN gtm_intelligence.opportunities o ON t.opportunity_id = o.opportunity_id',
    'ORDER BY t.opportunity_id, t.created_at;',
  ]),
];

const section6 = [
  h2('6. Phase 4 — NLP on Dark Data'),
  body('Use text embeddings to cluster signal descriptions by semantic meaning.'),
  spacer(),
  ...codeBlock([
    '# Install: pip install sentence-transformers google-cloud-bigquery',
    'from sentence_transformers import SentenceTransformer',
    'from sklearn.cluster import KMeans',
    '',
    "model = SentenceTransformer('all-MiniLM-L6-v2')",
    'embeddings = model.encode(df["description"].tolist())',
    '',
    'kmeans = KMeans(n_clusters=3, random_state=42)',
    'df["cluster"] = kmeans.fit_predict(embeddings)',
    '# Expected clusters: Budget Risk | Timeline Risk | Relationship Risk',
  ]),
];

const section7 = [
  h2('7. Phase 5 — Connect Python / Colab to BigQuery'),
  ...codeBlock([
    '# Authenticate in Google Colab',
    'from google.colab import auth',
    'auth.authenticate_user()',
    '',
    'from google.cloud import bigquery',
    "client = bigquery.Client(project='transporthub-e8f99')",
    '',
    '# Load feature table into pandas',
    'df = client.query("""',
    '  SELECT * FROM gtm_intelligence.opportunity_features',
    '""").to_dataframe()',
    'df.head()',
  ]),
];

const section8 = [
  h2('8. Tools & Technologies'),
  makeTable(
    ['Tool', 'Purpose', 'Free?'],
    [
      ['BigQuery Studio', 'SQL EDA, Views, BigQuery ML', 'Yes — 1TB/month'],
      ['BigQuery ML', 'Train ML models with SQL only', 'Yes'],
      ['Google Colab', 'Python notebooks + free GPU', 'Yes'],
      ['Looker Studio', 'No-code dashboards on BigQuery', 'Yes'],
      ['pandas', 'DataFrame manipulation in Python', 'Yes'],
      ['scikit-learn', 'ML models, clustering, TF-IDF', 'Yes'],
      ['sentence-transformers', 'Text embeddings for NLP', 'Yes'],
      ['matplotlib / seaborn', 'Data visualization', 'Yes'],
      ['Vertex AI', 'AutoML and model hosting', 'Paid (GCP)'],
    ]
  ),
];

const section9 = [
  h2('9. Data Science Roadmap'),
  makeTable(
    ['Phase', 'Week', 'Tasks'],
    [
      ['Explore', 'Week 1', 'Run EDA queries, create opportunity_features VIEW, connect Colab'],
      ['Visualize', 'Week 2', 'Risk vs Value chart, correlation heatmap, pipeline funnel'],
      ['Model', 'Week 3', 'Win probability model, dynamic risk score, NLP clustering'],
      ['Integrate', 'Week 4', 'Add win_probability to app, replace static risk_score, sentiment trend chart'],
    ]
  ),
];

const section10 = [
  h2('10. Quick Links'),
  link('BigQuery Studio', 'https://console.cloud.google.com/bigquery?project=transporthub-e8f99'),
  link('BigQuery ML Docs', 'https://cloud.google.com/bigquery/docs/bigqueryml-intro'),
  link('Google Colab', 'https://colab.research.google.com'),
  link('Looker Studio', 'https://lookerstudio.google.com'),
  link('Vertex AI', 'https://console.cloud.google.com/vertex-ai?project=transporthub-e8f99'),
  link('Gemini API Docs', 'https://ai.google.dev/gemini-api/docs'),
  link('App Dashboard', 'http://localhost:3000'),
  link('Backend API', 'http://localhost:5000/api'),
];

// ─── Assemble and export ──────────────────────────────────────────────────────
const doc = new Document({
  styles: {
    default: {
      document: {
        run: { font: 'Calibri', size: 20, color: COLORS.black },
      },
    },
  },
  sections: [{
    properties: {
      page: {
        margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
      },
    },
    children: [
      ...titlePage,
      ...section1,
      ...section2,
      ...section3,
      ...section4,
      ...section5,
      ...section6,
      ...section7,
      ...section8,
      ...section9,
      ...section10,
      spacer(),
      new Paragraph({
        children: [new TextRun({
          text: 'GTM Intelligence Platform — Data Science Guide | transporthub-e8f99 | May 2026',
          size: 16, color: COLORS.grey, italics: true,
        })],
        alignment: AlignmentType.CENTER,
        spacing: { before: 400 },
      }),
    ],
  }],
});

Packer.toBuffer(doc).then((buffer) => {
  const outPath = path.join(__dirname, 'DATA-SCIENCE.docx');
  fs.writeFileSync(outPath, buffer);
  console.log(`✅  DATA-SCIENCE.docx created at: ${outPath}`);
});
