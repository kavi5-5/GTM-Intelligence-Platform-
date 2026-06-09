import React, { useCallback, useState } from 'react';
import {
  Box, Card, CardContent, Typography, CircularProgress, Alert, Chip, Divider,
} from '@mui/material';
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOver';
import { getLiveTranscripts } from '../api';
import { LiveTranscript } from '../types';
import { usePolling } from '../hooks/usePolling';
import { normalizeMeetingTitle } from '../utils/meetingTitle';

function sentimentChip(score?: number, label?: string) {
  if (label) {
    const color = label === 'positive' ? 'success' : label === 'negative' ? 'error' : 'warning';
    return <Chip label={label} size="small" color={color as any} />;
  }
  if (score == null) return <Chip label="—" size="small" variant="outlined" />;
  const color = score > 0.2 ? 'success' : score < -0.2 ? 'error' : 'warning';
  return <Chip label={score.toFixed(2)} size="small" color={color as any} />;
}

export default function Transcripts() {
  const [transcripts, setTranscripts] = useState<LiveTranscript[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    getLiveTranscripts(50)
      .then((res) => {
        setTranscripts(res.data.transcripts || []);
        setError('');
      })
      .catch(() => setError('Failed to load transcripts. Ensure the backend is running.'))
      .finally(() => setLoading(false));
  }, []);

  usePolling(load);

  if (loading && transcripts.length === 0) return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 10 }}>
      <CircularProgress />
    </Box>
  );

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
        <RecordVoiceOverIcon sx={{ color: '#3f51b5', fontSize: 32 }} />
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>Meeting Transcripts</Typography>
        <Chip label="Live data" size="small" color="success" variant="outlined" />
      </Box>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Finalized transcripts captured by the Live Agent from Google Meet.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {transcripts.length === 0 && !error ? (
        <Alert severity="info">
          No finalized transcripts yet. Start the Meet extension on a call — transcripts appear here after save and finalize.
        </Alert>
      ) : (
        transcripts.map((t) => (
          <Card key={t.ingest_id} elevation={2} sx={{ mb: 2 }}>
            <CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>
                    {normalizeMeetingTitle(t.title, t.title || t.meeting_id)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t.meeting_id} · {t.source || 'meet'} · {new Date(t.received_at).toLocaleString()}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  {sentimentChip(t.sentiment_score, t.sentiment)}
                  {t.urgency && (
                    <Chip
                      label={t.urgency}
                      size="small"
                      color={t.urgency === 'high' ? 'error' : t.urgency === 'medium' ? 'warning' : 'default'}
                    />
                  )}
                  <Chip label={`${t.char_count?.toLocaleString() ?? 0} chars`} size="small" variant="outlined" />
                </Box>
              </Box>
              {t.summary && (
                <>
                  <Divider sx={{ my: 1.5 }} />
                  <Typography variant="body2" color="text.secondary">{t.summary}</Typography>
                </>
              )}
              {t.organizer_email && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                  Organizer: {t.organizer_email}
                </Typography>
              )}
              {t.email_status === 'delivered' && t.email_sent_to && (
                <Typography variant="caption" color="success.main" sx={{ display: 'block', mt: 0.5 }}>
                  Email sent to {t.email_sent_to}
                  {t.email_sent_at ? ` · ${new Date(t.email_sent_at).toLocaleString()}` : ''}
                </Typography>
              )}
              {t.summary && !t.email_status && (
                <Typography variant="caption" color="warning.main" sx={{ display: 'block', mt: 0.5 }}>
                  Intelligence ready — email not sent yet
                </Typography>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </Box>
  );
}
