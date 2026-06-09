# Data Science Guide — GTM Intelligence Platform

> **Project:** Enterprise GTM Intelligence Platform  
> **GCP Project:** `transporthub-e8f99`  
> **BigQuery Dataset:** `gtm_intelligence`  
> **Author:** Data Science Team  
> **Last Updated:** May 2026

---

## Table of Contents

1. [What is This Project About](#1-what-is-this-project-about)
2. [Data Available in BigQuery](#2-data-available-in-bigquery)
3. [Phase 1 — Exploratory Data Analysis (EDA)](#3-phase-1--exploratory-data-analysis-eda)
4. [Phase 2 — Feature Engineering](#4-phase-2--feature-engineering)
5. [Phase 3 — Machine Learning Models](#5-phase-3--machine-learning-models)
6. [Phase 4 — NLP on Dark Data](#6-phase-4--nlp-on-dark-data)
7. [Phase 5 — Connect Python / Google Colab to BigQuery](#7-phase-5--connect-python--google-colab-to-bigquery)
8. [Tools & Technologies](#8-tools--technologies)
9. [Data Science Roadmap](#9-data-science-roadmap)
10. [Quick Links](#10-quick-links)

---

## 1. What is This Project About

This platform is a **Sales Intelligence system** that combines:
- **Structured CRM data** (deals, stages, risk scores) stored in BigQuery
- **Unstructured Dark Data** (conversation transcripts, AI-extracted signals)
- **Gemini 2.5 Flash AI** for natural language to SQL, signal extraction, and business narratives

As a Data Scientist, your job is to:
1. **Explore** the data to find patterns
2. **Engineer features** from raw columns
3. **Build models** to predict deal outcomes
4. **Feed predictions back** into the app to improve business decisions

---

## 2. Data Available in BigQuery

### BigQuery Console
🔗 https://console.cloud.google.com/bigquery?project=transporthub-e8f99

### Table 1: `gtm_intelligence.opportunities`

Core CRM data — one row per sales deal.

| Column | Type | Sample Values | Description |
|--------|------|---------------|-------------|
| `opportunity_id` | STRING | OPP-001 | Primary key |
| `account_name` | STRING | Acme Corp | Company name |
| `deal_value` | FLOAT64 | 250000 | Deal size in USD |
| `stage` | STRING | Proposal | Discovery / Proposal / Negotiation / Closed Won / Closed Lost |
| `close_date` | DATE | 2026-06-15 | Expected close date |
| `last_activity_date` | DATE | 2026-04-10 | Last CRM touchpoint |
| `forecast_category` | STRING | Commit | Pipeline / Best Case / Commit / Closed |
| `risk_score` | FLOAT64 | 0.82 | 0.0 = safe, 1.0 = high risk |

**Sample data:**

| Account | Value | Stage | Risk Score |
|---------|-------|-------|------------|
| Acme Corp | $250,000 | Proposal | 0.82 |
| TechGiant Inc | $500,000 | Negotiation | 0.45 |
| GlobalRetail Ltd | $180,000 | Discovery | 0.91 |
| FinanceFirst | $320,000 | Closed Won | 0.10 |
| HealthPlus | $95,000 | Proposal | 0.68 |
| EduSystems | $440,000 | Negotiation | 0.35 |
| CloudNative Co | $670,000 | Proposal | 0.77 |
| RetailMax | $210,000 | Closed Lost | 0.95 |

---

### Table 2: `gtm_intelligence.signals`

AI-extracted risk signals per deal — one row per signal.

| Column | Type | Sample Values | Description |
|--------|------|---------------|-------------|
| `signal_id` | STRING | SIG-001 | Primary key |
| `opportunity_id` | STRING | OPP-001 | Foreign key → opportunities |
| `signal_type` | STRING | risk | risk / sentiment / delay / escalation |
| `description` | STRING | Budget freeze in Q2 | Human-readable signal text |
| `severity` | STRING | high | high / medium / low |
| `extracted_at` | TIMESTAMP | 2026-04-10T10:00:00Z | When AI extracted this |

---

### Table 3: `gtm_intelligence.transcripts`

Saved conversation transcripts with sentiment analysis.

| Column | Type | Sample Values | Description |
|--------|------|---------------|-------------|
| `transcript_id` | STRING | TXN-001 | Primary key |
| `opportunity_id` | STRING | OPP-001 | Foreign key → opportunities |
| `speaker` | STRING | Seller | Who is speaking |
| `content` | STRING | Customer said budget... | Full transcript text |
| `sentiment_score` | FLOAT64 | -0.6 | -1.0 negative → 1.0 positive |
| `risk_flags` | ARRAY\<STRING\> | [budget delay] | List of detected risks |
| `created_at` | TIMESTAMP | 2026-04-10T10:00:00Z | When recorded |

---

### How Tables Relate

```
opportunities (1)
    │
    ├──── signals (many)        one deal → many risk signals
    └──── transcripts (many)    one deal → many conversation records
```

---

## 3. Phase 1 — Exploratory Data Analysis (EDA)

Run these queries in BigQuery Studio:
🔗 https://console.cloud.google.com/bigquery?project=transporthub-e8f99

---

### Query 1: Pipeline Summary by Stage

```sql
SELECT
  stage,
  COUNT(*) AS deals,
  ROUND(SUM(deal_value), 0) AS total_value,
  ROUND(AVG(deal_value), 0) AS avg_deal_value,
  ROUND(AVG(risk_score), 2) AS avg_risk,
  ROUND(MIN(risk_score), 2) AS min_risk,
  ROUND(MAX(risk_score), 2) AS max_risk
FROM gtm_intelligence.opportunities
GROUP BY stage
ORDER BY total_value DESC;
```

**What to look for:**
- Which stage holds the most revenue?
- Which stage has the highest average risk?

---

### Query 2: Risk Score Distribution

```sql
SELECT
  CASE
    WHEN risk_score >= 0.8 THEN '🔴 Critical (80-100%)'
    WHEN risk_score >= 0.6 THEN '🟠 High (60-80%)'
    WHEN risk_score >= 0.4 THEN '🟡 Medium (40-60%)'
    ELSE '🟢 Low (0-40%)'
  END AS risk_band,
  COUNT(*) AS deals,
  ROUND(SUM(deal_value), 0) AS revenue_at_risk,
  ROUND(AVG(deal_value), 0) AS avg_deal_size
FROM gtm_intelligence.opportunities
GROUP BY risk_band
ORDER BY MIN(risk_score) DESC;
```

**What to look for:**
- How much revenue is in the critical zone?
- What is the average deal size per risk band?

---

### Query 3: Inactivity Analysis

```sql
SELECT
  opportunity_id,
  account_name,
  stage,
  deal_value,
  risk_score,
  DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) AS days_inactive,
  close_date,
  DATE_DIFF(close_date, CURRENT_DATE(), DAY) AS days_to_close
FROM gtm_intelligence.opportunities
WHERE stage NOT IN ('Closed Won', 'Closed Lost')
ORDER BY days_inactive DESC;
```

**What to look for:**
- Is there a correlation between `days_inactive` and `risk_score`?
- Which open deals are about to close but haven't had recent activity?

---

### Query 4: Sentiment vs Deal Outcome

```sql
SELECT
  o.stage,
  o.forecast_category,
  ROUND(AVG(t.sentiment_score), 2) AS avg_sentiment,
  ROUND(MIN(t.sentiment_score), 2) AS worst_sentiment,
  COUNT(DISTINCT t.transcript_id) AS transcript_count,
  ROUND(AVG(o.risk_score), 2) AS avg_risk_score
FROM gtm_intelligence.opportunities o
JOIN gtm_intelligence.transcripts t
  ON o.opportunity_id = t.opportunity_id
GROUP BY o.stage, o.forecast_category
ORDER BY avg_sentiment ASC;
```

**What to look for:**
- Do Closed Lost deals have lower sentiment scores?
- Does Commit category have higher sentiment than Pipeline?

---

### Query 5: Signal Analysis

```sql
SELECT
  signal_type,
  severity,
  COUNT(*) AS signal_count,
  COUNT(DISTINCT opportunity_id) AS deals_affected,
  ARRAY_AGG(DISTINCT description LIMIT 3) AS example_descriptions
FROM gtm_intelligence.signals
GROUP BY signal_type, severity
ORDER BY signal_count DESC;
```

**What to look for:**
- Which signal types appear most frequently?
- How many unique deals are affected by each risk type?

---

### Query 6: Deal-Level Full View (Join All 3 Tables)

```sql
SELECT
  o.opportunity_id,
  o.account_name,
  o.deal_value,
  o.stage,
  o.risk_score,
  o.forecast_category,
  COUNT(DISTINCT s.signal_id)             AS total_signals,
  COUNTIF(s.severity = 'high')            AS high_severity_signals,
  AVG(t.sentiment_score)                  AS avg_sentiment,
  COUNT(DISTINCT t.transcript_id)         AS transcript_count,
  DATE_DIFF(CURRENT_DATE(), o.last_activity_date, DAY) AS days_inactive
FROM gtm_intelligence.opportunities o
LEFT JOIN gtm_intelligence.signals s     ON o.opportunity_id = s.opportunity_id
LEFT JOIN gtm_intelligence.transcripts t ON o.opportunity_id = t.opportunity_id
GROUP BY
  o.opportunity_id, o.account_name, o.deal_value,
  o.stage, o.risk_score, o.forecast_category,
  o.last_activity_date
ORDER BY o.risk_score DESC;
```

---

## 4. Phase 2 — Feature Engineering

**Goal:** Create a master feature table that combines all signals into one queryable view for ML.

### Create the Master Feature View in BigQuery

```sql
CREATE OR REPLACE VIEW gtm_intelligence.opportunity_features AS
SELECT
  o.opportunity_id,
  o.account_name,
  o.deal_value,
  o.stage,
  o.risk_score                                                        AS original_risk_score,
  o.forecast_category,

  -- Time features
  DATE_DIFF(o.close_date, CURRENT_DATE(), DAY)                        AS days_to_close,
  DATE_DIFF(CURRENT_DATE(), o.last_activity_date, DAY)                AS days_inactive,

  -- Signal features
  COUNT(DISTINCT s.signal_id)                                         AS total_signals,
  COUNTIF(s.severity = 'high')                                        AS high_signals,
  COUNTIF(s.severity = 'medium')                                      AS medium_signals,
  COUNTIF(s.signal_type = 'risk')                                     AS risk_type_signals,
  COUNTIF(s.signal_type = 'delay')                                    AS delay_signals,
  COUNTIF(s.signal_type = 'sentiment')                                AS sentiment_signals,

  -- Transcript / sentiment features
  AVG(t.sentiment_score)                                              AS avg_sentiment,
  MIN(t.sentiment_score)                                              AS worst_sentiment,
  MAX(t.sentiment_score)                                              AS best_sentiment,
  COUNT(DISTINCT t.transcript_id)                                     AS transcript_count,

  -- Derived / engineered features
  ROUND(o.risk_score * o.deal_value, 0)                               AS weighted_risk_value,
  SAFE_DIVIDE(o.deal_value,
    NULLIF(DATE_DIFF(o.close_date, CURRENT_DATE(), DAY), 0))          AS value_per_day,
  CASE
    WHEN DATE_DIFF(CURRENT_DATE(), o.last_activity_date, DAY) > 30
      THEN 1 ELSE 0
  END                                                                 AS is_stale,
  CASE
    WHEN DATE_DIFF(o.close_date, CURRENT_DATE(), DAY) <= 14
      THEN 1 ELSE 0
  END                                                                 AS closing_soon

FROM gtm_intelligence.opportunities o
LEFT JOIN gtm_intelligence.signals s     ON o.opportunity_id = s.opportunity_id
LEFT JOIN gtm_intelligence.transcripts t ON o.opportunity_id = t.opportunity_id
GROUP BY
  o.opportunity_id, o.account_name, o.deal_value, o.stage,
  o.risk_score, o.forecast_category, o.close_date, o.last_activity_date;
```

### Engineered Features Explained

| Feature | Formula | Data Science Purpose |
|---------|---------|----------------------|
| `days_to_close` | close_date − today | Urgency — closer deadline = higher pressure |
| `days_inactive` | today − last_activity | Stagnation detector |
| `high_signals` | COUNT where severity=high | Risk intensity score |
| `avg_sentiment` | AVG(sentiment_score) | Emotional health of relationship |
| `worst_sentiment` | MIN(sentiment_score) | Captures worst conversation moment |
| `weighted_risk_value` | risk_score × deal_value | Dollar-weighted risk exposure |
| `value_per_day` | deal_value ÷ days_to_close | Revenue urgency score |
| `is_stale` | days_inactive > 30 → 1 | Binary flag for stagnant deals |
| `closing_soon` | days_to_close ≤ 14 → 1 | Binary flag for imminent close |

---

## 5. Phase 3 — Machine Learning Models

### Model 1: Deal Win Probability (Classification)

**Problem:** Predict whether an open deal will be "Closed Won" or "Closed Lost".

**Input features:** `days_inactive`, `days_to_close`, `deal_value`, `avg_sentiment`, `high_signals`, `original_risk_score`

**Target label:** `1 = Won`, `0 = Lost`

**Algorithm:** Logistic Regression (start simple, upgrade to XGBoost)

#### Train with BigQuery ML (no Python needed)

```sql
-- Step 1: Train the model
CREATE OR REPLACE MODEL gtm_intelligence.deal_win_model
OPTIONS(
  model_type = 'logistic_reg',
  input_label_cols = ['won'],
  data_split_method = 'random',
  data_split_eval_fraction = 0.2
) AS
SELECT
  days_inactive,
  days_to_close,
  deal_value,
  COALESCE(avg_sentiment, 0)     AS avg_sentiment,
  COALESCE(high_signals, 0)      AS high_signals,
  total_signals,
  original_risk_score,
  IF(stage = 'Closed Won', 1, 0) AS won
FROM gtm_intelligence.opportunity_features
WHERE stage IN ('Closed Won', 'Closed Lost');

-- Step 2: Evaluate accuracy
SELECT * FROM ML.EVALUATE(MODEL gtm_intelligence.deal_win_model);

-- Step 3: Score all open deals
SELECT
  opportunity_id,
  account_name,
  deal_value,
  ROUND(predicted_won_probs[OFFSET(1)].prob * 100, 1) AS win_probability_pct
FROM ML.PREDICT(
  MODEL gtm_intelligence.deal_win_model,
  (
    SELECT * FROM gtm_intelligence.opportunity_features
    WHERE stage NOT IN ('Closed Won', 'Closed Lost')
  )
)
ORDER BY win_probability_pct DESC;
```

---

### Model 2: Dynamic Risk Score (Regression)

**Problem:** Replace the static manually-set `risk_score` with a data-driven calculated score.

**Rule-Based Version (good starting point):**

```sql
-- Calculate risk score dynamically from signals and behavior
SELECT
  opportunity_id,
  account_name,
  original_risk_score AS current_risk,

  ROUND(LEAST(1.0, GREATEST(0.0,
    -- Inactivity penalty (max 0.35)
    CASE
      WHEN days_inactive > 45 THEN 0.35
      WHEN days_inactive > 30 THEN 0.25
      WHEN days_inactive > 14 THEN 0.10
      ELSE 0.0
    END +
    -- Negative sentiment penalty (max 0.25)
    CASE
      WHEN COALESCE(avg_sentiment, 0) < -0.5 THEN 0.25
      WHEN COALESCE(avg_sentiment, 0) < -0.2 THEN 0.15
      ELSE 0.0
    END +
    -- High severity signals penalty (max 0.30)
    LEAST(0.30, COALESCE(high_signals, 0) * 0.10) +
    -- Closing pressure bonus (reduces risk if strong commitment)
    CASE
      WHEN closing_soon = 1
       AND COALESCE(avg_sentiment, 0) > 0.3 THEN -0.10
      ELSE 0.0
    END
  ), 2) AS calculated_risk_score

FROM gtm_intelligence.opportunity_features
ORDER BY calculated_risk_score DESC;
```

---

### Model 3: Sentiment Trend (Time Series)

**Problem:** Is the customer relationship improving or deteriorating over time?

```sql
-- Sentiment over time per deal with rolling average
SELECT
  t.opportunity_id,
  o.account_name,
  t.created_at,
  t.sentiment_score                                             AS raw_sentiment,
  ROUND(AVG(t.sentiment_score) OVER (
    PARTITION BY t.opportunity_id
    ORDER BY t.created_at
    ROWS BETWEEN 2 PRECEDING AND CURRENT ROW
  ), 2)                                                         AS rolling_avg_3,
  FIRST_VALUE(t.sentiment_score) OVER (
    PARTITION BY t.opportunity_id
    ORDER BY t.created_at
  )                                                             AS first_sentiment,
  LAST_VALUE(t.sentiment_score) OVER (
    PARTITION BY t.opportunity_id
    ORDER BY t.created_at
    ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
  )                                                             AS latest_sentiment
FROM gtm_intelligence.transcripts t
JOIN gtm_intelligence.opportunities o ON t.opportunity_id = o.opportunity_id
ORDER BY t.opportunity_id, t.created_at;
```

**Interpretation:**
- `latest_sentiment` > `first_sentiment` → relationship improving ↑
- `latest_sentiment` < `first_sentiment` → relationship deteriorating ↓

---

### Model 4: Revenue at Risk Forecasting

**Problem:** Which deals are most likely to slip out of this quarter?

```sql
SELECT
  opportunity_id,
  account_name,
  deal_value,
  stage,
  close_date,
  days_to_close,
  COALESCE(avg_sentiment, 0)  AS avg_sentiment,
  original_risk_score,

  -- Combined slip probability score
  ROUND(LEAST(1.0,
    (original_risk_score * 0.4) +
    (CASE WHEN days_inactive > 20 THEN 0.3 ELSE days_inactive / 70.0 END) +
    (CASE WHEN COALESCE(avg_sentiment, 0) < -0.3 THEN 0.2 ELSE 0.0 END) +
    (CASE WHEN days_to_close < 0 THEN 0.3 ELSE 0.0 END)
  ), 2)                       AS slip_probability,

  -- Revenue at risk this quarter
  ROUND(deal_value * LEAST(1.0,
    (original_risk_score * 0.4) +
    (CASE WHEN days_inactive > 20 THEN 0.3 ELSE days_inactive / 70.0 END)
  ), 0)                       AS revenue_at_risk_usd

FROM gtm_intelligence.opportunity_features
WHERE stage NOT IN ('Closed Won', 'Closed Lost')
ORDER BY revenue_at_risk_usd DESC;
```

---

## 6. Phase 4 — NLP on Dark Data

### Concept: Text Embeddings for Signal Clustering

Group signal descriptions by semantic meaning without labels.

```python
# Run in Google Colab
# Install: !pip install sentence-transformers google-cloud-bigquery

from google.cloud import bigquery
from sentence_transformers import SentenceTransformer
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
import pandas as pd
import matplotlib.pyplot as plt

# Load signals from BigQuery
client = bigquery.Client(project='transporthub-e8f99')
df = client.query("""
  SELECT signal_id, description, severity, signal_type
  FROM gtm_intelligence.signals
""").to_dataframe()

# Generate embeddings
model = SentenceTransformer('all-MiniLM-L6-v2')
embeddings = model.encode(df['description'].tolist())

# Cluster into 3 groups
kmeans = KMeans(n_clusters=3, random_state=42)
df['cluster'] = kmeans.fit_predict(embeddings)

# Visualize in 2D
pca = PCA(n_components=2)
coords = pca.fit_transform(embeddings)
df['x'], df['y'] = coords[:, 0], coords[:, 1]

plt.figure(figsize=(10, 6))
for cluster in df['cluster'].unique():
    mask = df['cluster'] == cluster
    plt.scatter(df[mask]['x'], df[mask]['y'], label=f'Cluster {cluster}', s=100)
    for _, row in df[mask].iterrows():
        plt.annotate(row['description'][:30], (row['x'], row['y']), fontsize=7)

plt.title('Signal Description Clusters')
plt.legend()
plt.tight_layout()
plt.show()

# Print cluster summaries
for c in df['cluster'].unique():
    print(f"\nCluster {c}:")
    print(df[df['cluster'] == c]['description'].values)
```

**Expected clusters:**
- **Cluster 0:** Budget / financial risk signals
- **Cluster 1:** Timeline / delay signals
- **Cluster 2:** Relationship / sentiment signals

---

### Keyword Extraction (TF-IDF)

```python
from sklearn.feature_extraction.text import TfidfVectorizer
import pandas as pd

texts = df['description'].tolist()
tfidf = TfidfVectorizer(max_features=20, stop_words='english')
matrix = tfidf.fit_transform(texts)

keywords = pd.DataFrame(
  matrix.toarray(),
  columns=tfidf.get_feature_names_out(),
  index=df['signal_id']
)
print("Top keywords across all signals:")
print(keywords.sum().sort_values(ascending=False).head(10))
```

---

## 7. Phase 5 — Connect Python / Google Colab to BigQuery

### Setup in Google Colab

```python
# Step 1: Authenticate
from google.colab import auth
auth.authenticate_user()

# Step 2: Connect to BigQuery
from google.cloud import bigquery
import pandas as pd

client = bigquery.Client(project='transporthub-e8f99')

# Step 3: Load your feature table
df = client.query("""
  SELECT * FROM gtm_intelligence.opportunity_features
""").to_dataframe()

print(df.shape)
df.head()
```

### Key Visualizations in Python

```python
import matplotlib.pyplot as plt
import seaborn as sns

# 1. Risk Score vs Deal Value (bubble chart sized by inactivity)
plt.figure(figsize=(10, 6))
scatter = plt.scatter(
  df['original_risk_score'],
  df['deal_value'],
  c=df['days_inactive'],
  s=df['total_signals'].fillna(0) * 100 + 50,
  cmap='RdYlGn_r',
  alpha=0.8
)
plt.colorbar(scatter, label='Days Inactive')
for _, row in df.iterrows():
    plt.annotate(row['account_name'], (row['original_risk_score'], row['deal_value']), fontsize=8)
plt.xlabel('Risk Score')
plt.ylabel('Deal Value ($)')
plt.title('Deal Portfolio: Risk vs Value\n(bubble size = signal count, color = inactivity)')
plt.tight_layout()
plt.show()

# 2. Correlation heatmap of all numeric features
numeric_cols = ['deal_value', 'original_risk_score', 'days_to_close',
                'days_inactive', 'total_signals', 'high_signals',
                'avg_sentiment', 'weighted_risk_value']
corr_df = df[numeric_cols].fillna(0).corr()

plt.figure(figsize=(10, 8))
sns.heatmap(corr_df, annot=True, fmt='.2f', cmap='coolwarm', center=0)
plt.title('Feature Correlation Matrix')
plt.tight_layout()
plt.show()

# 3. Stage funnel
stage_order = ['Discovery', 'Proposal', 'Negotiation', 'Closed Won', 'Closed Lost']
stage_summary = df.groupby('stage')['deal_value'].sum().reindex(stage_order).fillna(0)

plt.figure(figsize=(10, 5))
bars = plt.bar(stage_summary.index, stage_summary.values / 1000,
               color=['#3f51b5', '#7986cb', '#9fa8da', '#4caf50', '#f44336'])
plt.xlabel('Stage')
plt.ylabel('Total Pipeline Value ($K)')
plt.title('Pipeline Funnel by Stage')
for bar, val in zip(bars, stage_summary.values):
    plt.text(bar.get_x() + bar.get_width()/2, bar.get_height() + 5,
             f'${val/1000:.0f}K', ha='center', fontsize=10)
plt.tight_layout()
plt.show()
```

---

## 8. Tools & Technologies

| Tool | Purpose | Access |
|------|---------|--------|
| **BigQuery Studio** | SQL EDA, Views, BigQuery ML | https://console.cloud.google.com/bigquery?project=transporthub-e8f99 |
| **BigQuery ML** | Train ML models with SQL | Same console |
| **Google Colab** | Python notebooks + free GPU | https://colab.research.google.com |
| **Looker Studio** | No-code dashboards on BigQuery | https://lookerstudio.google.com |
| **pandas** | DataFrame manipulation in Python | `pip install pandas` |
| **scikit-learn** | ML models, clustering, TF-IDF | `pip install scikit-learn` |
| **sentence-transformers** | Text embeddings for NLP | `pip install sentence-transformers` |
| **matplotlib / seaborn** | Data visualization | `pip install matplotlib seaborn` |
| **Vertex AI** | AutoML, advanced model hosting | https://console.cloud.google.com/vertex-ai?project=transporthub-e8f99 |

---

## 9. Data Science Roadmap

### Week 1 — Explore
- [ ] Run all 6 EDA queries in BigQuery Studio
- [ ] Create the `opportunity_features` VIEW
- [ ] Connect Google Colab → BigQuery
- [ ] Load data into pandas, print `.describe()` and `.corr()`

### Week 2 — Visualize
- [ ] Build Risk vs Value bubble chart
- [ ] Build correlation heatmap
- [ ] Plot pipeline funnel
- [ ] Plot sentiment distribution by stage

### Week 3 — Model
- [ ] Train deal win probability model (BigQuery ML)
- [ ] Evaluate model accuracy (`ML.EVALUATE`)
- [ ] Score all open deals with win probability
- [ ] Build dynamic risk score recalculation query
- [ ] NLP clustering of signal descriptions

### Week 4 — Integrate into App
- [ ] Add `win_probability` column to Opportunities page
- [ ] Replace static `risk_score` with calculated score
- [ ] Show sentiment trend chart in Dark Data page
- [ ] Auto-trigger notifications from ML model output

---

## 10. Quick Links

| Resource | Link |
|----------|------|
| BigQuery Studio | https://console.cloud.google.com/bigquery?project=transporthub-e8f99 |
| BigQuery ML Docs | https://cloud.google.com/bigquery/docs/bigqueryml-intro |
| Google Colab | https://colab.research.google.com |
| Looker Studio | https://lookerstudio.google.com |
| Vertex AI | https://console.cloud.google.com/vertex-ai?project=transporthub-e8f99 |
| Gemini API Docs | https://ai.google.dev/gemini-api/docs |
| App Dashboard | http://localhost:3000 |
| Backend API | http://localhost:5000/api |

---

*GTM Intelligence Platform — Data Science Guide | transporthub-e8f99 | May 2026*
