import React, { useCallback, useState } from 'react';
import Grid from '@mui/material/Grid';
import {
  Box, Card, CardContent, Typography, Chip, CircularProgress, Alert, LinearProgress,
} from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { getSignals, getHighRiskOpportunities } from '../api';
import { Signal, Opportunity } from '../types';
import { usePolling } from '../hooks/usePolling';

export default function RiskMonitor() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [highRisk, setHighRisk] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    Promise.all([getSignals({ limit: 20 }), getHighRiskOpportunities()])
      .then(([sigRes, riskRes]) => {
        setSignals(sigRes.data);
        setHighRisk(riskRes.data);
        setError('');
      })
      .catch(() => setError('Failed to load risk data.'))
      .finally(() => setLoading(false));
  }, []);

  usePolling(load);

  if (loading && signals.length === 0 && highRisk.length === 0) return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 10 }}>
      <CircularProgress />
    </Box>
  );

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
        <WarningAmberIcon sx={{ color: '#f44336', fontSize: 32 }} />
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>Risk Monitor</Typography>
        <Chip label="Live data" size="small" color="success" variant="outlined" />
      </Box>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        High-priority meetings and AI-extracted risk flags from live Meet intelligence.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card elevation={2}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2, color: 'error.main' }}>
                High Priority Meetings
              </Typography>
              {highRisk.map((opp) => (
                <Box
                  key={opp.opportunity_id}
                  sx={{ mb: 2, p: 2, border: '1px solid #ffcdd2', borderRadius: 1, bgcolor: '#fff8f8' }}
                >
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                    <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{opp.account_name}</Typography>
                    <Chip label={`${(opp.risk_score * 100).toFixed(0)}% risk`} size="small" color="error" />
                  </Box>
                  <LinearProgress
                    variant="determinate"
                    value={opp.risk_score * 100}
                    sx={{
                      height: 6, borderRadius: 3, mb: 1,
                      bgcolor: '#ffcdd2',
                      '& .MuiLinearProgress-bar': { bgcolor: '#f44336' },
                    }}
                  />
                  {(opp as any).summary && (
                    <Typography variant="body2" sx={{ mb: 1, fontSize: 13 }}>{(opp as any).summary}</Typography>
                  )}
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    <Chip label={opp.stage} size="small" variant="outlined" />
                    <Chip label={opp.opportunity_id} size="small" variant="outlined" />
                  </Box>
                </Box>
              ))}
              {highRisk.length === 0 && (
                <Typography color="text.secondary">No high-priority meetings from live intelligence.</Typography>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card elevation={2}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>Recent AI Signals</Typography>
              {signals.map((signal) => {
                const borderColor =
                  signal.severity === 'high' ? '#f44336' :
                  signal.severity === 'medium' ? '#ff9800' : '#4caf50';
                return (
                  <Box
                    key={signal.signal_id}
                    sx={{
                      mb: 1.5, p: 1.5,
                      borderLeft: `3px solid ${borderColor}`,
                      bgcolor: '#fafafa',
                      borderRadius: '0 4px 4px 0',
                    }}
                  >
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                      <Chip label={signal.signal_type} size="small" variant="outlined" sx={{ fontSize: 11 }} />
                      <Chip
                        label={signal.severity}
                        size="small"
                        color={signal.severity === 'high' ? 'error' : signal.severity === 'medium' ? 'warning' : 'success'}
                      />
                    </Box>
                    <Typography sx={{ fontSize: 13 }}>{signal.description}</Typography>
                    <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.5 }}>
                      {signal.opportunity_id} · {new Date(signal.extracted_at).toLocaleString()}
                    </Typography>
                  </Box>
                );
              })}
              {signals.length === 0 && (
                <Typography color="text.secondary">No signals yet. Finalize a Meet session to run intelligence.</Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
