import React, { useState } from 'react';
import {
  Box, Card, CardContent, Typography, TextField, Button,
  CircularProgress, Alert, Chip, Divider, LinearProgress,
} from '@mui/material';
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOver';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import { extractSignals } from '../api';

export default function Transcripts() {
  const [transcript, setTranscript] = useState('');
  const [opportunityId, setOpportunityId] = useState('');
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleExtract = async () => {
    if (!transcript.trim()) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await extractSignals(transcript, opportunityId || undefined);
      setResult(res.data);
    } catch (err: any) {
      const msg: string = err.response?.data?.error || err.message || '';
      if (msg.includes('quota') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        const seconds = msg.match(/retry[^0-9]*([0-9]+)/i)?.[1];
        setError(`Gemini AI rate limit reached. ${seconds ? `Please wait ${seconds}s and try again.` : 'Please wait a moment and try again.'}`);
      } else {
        setError(msg || 'Extraction failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const sentimentColor = (score: number) =>
    score > 0.2 ? '#4caf50' : score < -0.2 ? '#f44336' : '#ff9800';

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <RecordVoiceOverIcon sx={{ color: '#3f51b5', fontSize: 32 }} />
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>Dark Data Analyzer</Typography>
      </Box>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Paste a seller-customer conversation transcript. AI extracts sentiment, risks, and action items.
      </Typography>

      <Card elevation={2} sx={{ mb: 3 }}>
        <CardContent>
          <TextField
            fullWidth
            size="small"
            label="Opportunity ID (optional)"
            value={opportunityId}
            onChange={(e) => setOpportunityId(e.target.value)}
            placeholder="e.g. OPP-001"
            sx={{ mb: 2 }}
          />
          <TextField
            fullWidth
            multiline
            rows={6}
            label="Conversation Transcript"
            placeholder={`Example:\n"Customer mentioned that the migration timeline is being pushed to Q3 due to internal budget approvals. They expressed concern about pricing and asked if we could provide a discount."`}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            sx={{ mb: 2 }}
          />
          <Button
            variant="contained"
            startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <AutoFixHighIcon />}
            onClick={handleExtract}
            disabled={loading || !transcript.trim()}
            sx={{ bgcolor: '#1a237e' }}
          >
            {loading ? 'Extracting signals...' : 'Extract AI Signals'}
          </Button>
        </CardContent>
      </Card>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {result && (
        <Card elevation={2}>
          <CardContent>
            <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>Extracted Signals</Typography>

            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 3 }}>
              <Box>
                <Typography variant="caption" color="text.secondary">Sentiment</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                  <Chip
                    label={result.sentiment?.toUpperCase()}
                    size="small"
                    sx={{ bgcolor: sentimentColor(result.sentiment_score), color: 'white', fontWeight: 700 }}
                  />
                  <Typography variant="body2" color="text.secondary">
                    Score: {result.sentiment_score?.toFixed(2)}
                  </Typography>
                </Box>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">Customer Intent</Typography>
                <Box sx={{ mt: 0.5 }}>
                  <Chip label={result.intent?.toUpperCase()} size="small" color="primary" variant="outlined" />
                </Box>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">Urgency</Typography>
                <Box sx={{ mt: 0.5 }}>
                  <Chip
                    label={result.urgency?.toUpperCase()}
                    size="small"
                    color={result.urgency === 'high' ? 'error' : result.urgency === 'medium' ? 'warning' : 'success'}
                  />
                </Box>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">Forecast Impact</Typography>
                <Box sx={{ mt: 0.5 }}>
                  <Chip
                    label={result.forecast_impact?.toUpperCase()}
                    size="small"
                    color={result.forecast_impact === 'positive' ? 'success' : result.forecast_impact === 'negative' ? 'error' : 'default'}
                  />
                </Box>
              </Box>
            </Box>

            <Box sx={{ mb: 2 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                SENTIMENT METER
              </Typography>
              <LinearProgress
                variant="determinate"
                value={(result.sentiment_score + 1) * 50}
                sx={{
                  mt: 1, height: 8, borderRadius: 4,
                  bgcolor: '#ffcdd2',
                  '& .MuiLinearProgress-bar': { bgcolor: sentimentColor(result.sentiment_score) },
                }}
              />
            </Box>

            <Divider sx={{ my: 2 }} />

            <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>Summary</Typography>
            <Typography variant="body2" sx={{ mb: 2, p: 1.5, bgcolor: '#f5f7ff', borderRadius: 1 }}>
              {result.summary}
            </Typography>

            {result.risk_flags?.length > 0 && (
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>Risk Flags</Typography>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  {result.risk_flags.map((flag: string, i: number) => (
                    <Chip key={i} label={flag} size="small" color="error" variant="outlined" />
                  ))}
                </Box>
              </Box>
            )}

            {result.key_concerns?.length > 0 && (
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>Key Concerns</Typography>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  {result.key_concerns.map((c: string, i: number) => (
                    <Chip key={i} label={c} size="small" color="warning" variant="outlined" />
                  ))}
                </Box>
              </Box>
            )}

            {result.action_items?.length > 0 && (
              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>Recommended Actions</Typography>
                <Box component="ul" sx={{ pl: 2, m: 0 }}>
                  {result.action_items.map((item: string, i: number) => (
                    <li key={i}>
                      <Typography variant="body2">{item}</Typography>
                    </li>
                  ))}
                </Box>
              </Box>
            )}
          </CardContent>
        </Card>
      )}
    </Box>
  );
}
