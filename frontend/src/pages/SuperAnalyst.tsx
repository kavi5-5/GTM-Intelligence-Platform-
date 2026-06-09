import React, { useState } from 'react';
import {
  Box, Card, CardContent, Typography, TextField, Button, CircularProgress,
  Alert, Chip, Paper,
} from '@mui/material';
import PsychologyIcon from '@mui/icons-material/Psychology';
import CodeIcon from '@mui/icons-material/Code';
import SendIcon from '@mui/icons-material/Send';
import { queryAnalyst } from '../api';
import { AnalystResult } from '../types';

const EXAMPLE_QUESTIONS = [
  'How many meetings were captured this week?',
  'Show meetings with high urgency intelligence',
  'What is the average sentiment score from meeting intelligence?',
  'List recent seller notifications by priority',
  'Which meetings have the most risk flags?',
];

export default function SuperAnalyst() {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<AnalystResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleQuery = async () => {
    if (!question.trim()) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await queryAnalyst(question);
      setResult(res.data);
    } catch (err: any) {
      const msg: string = err.response?.data?.error || err.message || '';
      if (msg.includes('quota') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        const seconds = msg.match(/retry[^0-9]*([0-9]+)/i)?.[1];
        setError(`Gemini AI rate limit reached. ${seconds ? `Please wait ${seconds}s and try again.` : 'Please wait a moment and try again.'}`);
      } else {
        setError(msg || 'Query failed. Check your backend connection.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <PsychologyIcon sx={{ color: '#3f51b5', fontSize: 32 }} />
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>Super Analyst</Typography>
      </Box>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Ask any business question in plain English — AI generates SQL and queries BigQuery automatically.
      </Typography>

      <Card elevation={2} sx={{ mb: 3 }}>
        <CardContent>
          <TextField
            fullWidth
            multiline
            rows={2}
            variant="outlined"
            placeholder="e.g. Show accounts with declining engagement and delayed follow-ups..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleQuery();
              }
            }}
            sx={{ mb: 2 }}
          />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {EXAMPLE_QUESTIONS.map((q) => (
                <Chip
                  key={q}
                  label={q}
                  size="small"
                  clickable
                  onClick={() => setQuestion(q)}
                  variant="outlined"
                  sx={{ fontSize: 12 }}
                />
              ))}
            </Box>
            <Button
              variant="contained"
              endIcon={loading ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
              onClick={handleQuery}
              disabled={loading || !question.trim()}
              sx={{ bgcolor: '#1a237e' }}
            >
              {loading ? 'Analyzing...' : 'Ask AI'}
            </Button>
          </Box>
        </CardContent>
      </Card>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {result && (
        <>
          <Card elevation={2} sx={{ mb: 2, borderLeft: '4px solid #3f51b5' }}>
            <CardContent>
              <Typography variant="subtitle2" color="primary" sx={{ fontWeight: 600 }} gutterBottom>
                AI Business Insight
              </Typography>
              <Typography variant="body1">{result.narrative}</Typography>
            </CardContent>
          </Card>

          <Card elevation={2} sx={{ mb: 2 }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                <CodeIcon fontSize="small" color="action" />
                <Typography variant="subtitle2" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                  Generated SQL
                </Typography>
                <Chip
                  label={`${result.row_count} rows`}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ ml: 'auto' }}
                />
              </Box>
              <Paper sx={{ p: 2, bgcolor: '#1e1e1e', borderRadius: 1 }}>
                <Typography
                  component="pre"
                  sx={{ color: '#dcdcdc', fontSize: 13, overflow: 'auto', m: 0, fontFamily: 'monospace' }}
                >
                  {result.sql}
                </Typography>
              </Paper>
            </CardContent>
          </Card>

          {result.results.length > 0 && (
            <Card elevation={2}>
              <CardContent>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, color: 'text.secondary', mb: 2 }}>
                  Query Results
                </Typography>
                <Box sx={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #e0e0e0' }}>
                        {Object.keys(result.results[0]).map((col) => (
                          <th key={col} style={{ textAlign: 'left', padding: '8px 12px', color: '#666', whiteSpace: 'nowrap' }}>
                            {col.replace(/_/g, ' ').toUpperCase()}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.results.slice(0, 50).map((row, i) => (
                        <tr
                          key={i}
                          style={{
                            borderBottom: '1px solid #f0f0f0',
                            backgroundColor: i % 2 === 0 ? '#fff' : '#fafafa',
                          }}
                        >
                          {Object.values(row).map((val: any, j) => (
                            <td key={j} style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                              {typeof val === 'number' ? val.toLocaleString() : String(val ?? '-')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {result.results.length > 50 && (
                    <Typography variant="caption" color="text.secondary" sx={{ p: 1, display: 'block' }}>
                      Showing 50 of {result.results.length} rows
                    </Typography>
                  )}
                </Box>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </Box>
  );
}
