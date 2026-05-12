const express = require('express');
const router = express.Router();
const { naturalLanguageToSQL, generateNarrative } = require('../services/gemini');
const { runQuery, getDatasetSchema } = require('../services/bigquery');

/**
 * POST /api/analyst/query
 * Convert natural language to SQL and execute against BigQuery
 */
router.post('/query', async (req, res) => {
  try {
    const { question } = req.body;
    if (!question || question.trim() === '') {
      return res.status(400).json({ error: 'Question is required' });
    }

    // 1. Get schema so Gemini knows available tables
    const schema = await getDatasetSchema();

    // 2. Generate SQL from natural language
    const sql = await naturalLanguageToSQL(question, schema);

    // 3. Execute the generated SQL
    const results = await runQuery(sql);

    // 4. Generate a business narrative from the results
    const narrative = await generateNarrative(question, sql, results);

    res.json({
      question,
      sql,
      results,
      narrative,
      row_count: results.length,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Analyst query error:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/analyst/schema
 * Return available BigQuery tables and columns
 */
router.get('/schema', async (req, res) => {
  try {
    const schema = await getDatasetSchema();
    res.json(schema);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
