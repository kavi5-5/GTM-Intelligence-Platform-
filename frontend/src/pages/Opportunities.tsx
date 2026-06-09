import React, { useCallback, useState } from 'react';
import {
  Box, Card, CardContent, Typography, Chip, CircularProgress,
  Alert, TextField, MenuItem, Select, FormControl, InputLabel,
} from '@mui/material';
import { getOpportunities } from '../api';
import { Opportunity } from '../types';
import { usePolling } from '../hooks/usePolling';

const STAGES = ['All', 'Processed', 'Ingested'];

function RiskBadge({ score }: { score: number }) {
  const pct = (score * 100).toFixed(0);
  const color = score >= 0.75 ? 'error' : score >= 0.5 ? 'warning' : 'success';
  return <Chip label={`${pct}% risk`} size="small" color={color as any} />;
}

export default function Opportunities() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('All');

  const load = useCallback(() => {
    getOpportunities()
      .then((res) => {
        setOpportunities(res.data);
        setError('');
      })
      .catch(() => setError('Failed to load meeting pipeline.'))
      .finally(() => setLoading(false));
  }, []);

  usePolling(load);

  const filtered = opportunities.filter((o) => {
    const q = search.toLowerCase();
    const matchSearch =
      o.account_name.toLowerCase().includes(q) ||
      o.opportunity_id.toLowerCase().includes(q);
    const matchStage = stageFilter === 'All' || o.stage === stageFilter;
    return matchSearch && matchStage;
  });

  if (loading && opportunities.length === 0) return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 10 }}>
      <CircularProgress />
    </Box>
  );

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>Meeting Pipeline</Typography>
        <Chip label="Live data" size="small" color="success" variant="outlined" />
      </Box>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Finalized Meet transcripts and intelligence from the Live Agent pipeline.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
        <TextField
          size="small"
          placeholder="Search meetings..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ width: 240 }}
        />
        <FormControl size="small" sx={{ width: 180 }}>
          <InputLabel>Status</InputLabel>
          <Select value={stageFilter} label="Status" onChange={(e) => setStageFilter(e.target.value)}>
            {STAGES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </Select>
        </FormControl>
        <Chip label={`${filtered.length} meetings`} variant="outlined" sx={{ alignSelf: 'center' }} />
      </Box>

      {filtered.length === 0 ? (
        <Alert severity="info">No meetings in the pipeline yet. Capture a Meet call with the Live Agent extension.</Alert>
      ) : (
        <Card elevation={2}>
          <CardContent sx={{ p: 0 }}>
            <Box sx={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr style={{ backgroundColor: '#f5f7ff', borderBottom: '2px solid #e0e0e0' }}>
                    {['Meeting', 'Status', 'Intent', 'Captured', 'Last Activity', 'Risk'].map((h) => (
                      <th key={h} style={{ textAlign: 'left', padding: '12px 16px', color: '#555', fontWeight: 600 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((opp) => (
                    <tr
                      key={opp.opportunity_id}
                      style={{ borderBottom: '1px solid #f0f0f0' }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f9f9ff')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '')}
                    >
                      <td style={{ padding: '12px 16px' }}>
                        <Typography sx={{ fontWeight: 500, fontSize: 14 }}>{opp.account_name}</Typography>
                        <Typography variant="caption" color="text.secondary">{opp.opportunity_id}</Typography>
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <Chip
                          label={opp.stage}
                          size="small"
                          variant="outlined"
                          color={opp.stage === 'Processed' ? 'success' : 'default'}
                        />
                      </td>
                      <td style={{ padding: '12px 16px' }}>{opp.forecast_category || '—'}</td>
                      <td style={{ padding: '12px 16px' }}>{opp.close_date}</td>
                      <td style={{ padding: '12px 16px' }}>{opp.last_activity_date}</td>
                      <td style={{ padding: '12px 16px' }}><RiskBadge score={opp.risk_score} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Box>
          </CardContent>
        </Card>
      )}
    </Box>
  );
}
