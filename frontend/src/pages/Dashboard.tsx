import React, { useCallback, useState } from 'react';
import Grid from '@mui/material/Grid';
import {
  Card, CardContent, Typography, Box, Chip, CircularProgress, Alert,
} from '@mui/material';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line,
} from 'recharts';
import VideoCallIcon from '@mui/icons-material/VideoCall';
import PsychologyIcon from '@mui/icons-material/Psychology';
import WarningIcon from '@mui/icons-material/Warning';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import { getDashboardSummary } from '../api';
import { DashboardKPIs } from '../types';
import { usePolling } from '../hooks/usePolling';

function KPICard({ title, value, subtitle, icon, color }: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  color: string;
}) {
  return (
    <Card elevation={2} sx={{ height: '100%' }}>
      <CardContent>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Box>
            <Typography color="text.secondary" sx={{ fontSize: 13 }} gutterBottom>{title}</Typography>
            <Typography variant="h4" sx={{ fontWeight: 'bold', color }}>{value}</Typography>
            {subtitle && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{subtitle}</Typography>
            )}
          </Box>
          <Box sx={{ p: 1, borderRadius: 2, bgcolor: `${color}18` }}>{icon}</Box>
        </Box>
      </CardContent>
    </Card>
  );
}

function formatWeek(v: unknown): string {
  if (!v) return '';
  const d = typeof v === 'object' && v !== null && 'value' in v
    ? new Date(String((v as { value: string }).value))
    : new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function sentimentLabel(score: number | null | undefined): string {
  if (score == null) return '—';
  if (score > 0.2) return 'Positive';
  if (score < -0.2) return 'Negative';
  return 'Neutral';
}

export default function Dashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    getDashboardSummary()
      .then((res) => {
        setData(res.data);
        setError('');
      })
      .catch(() => setError('Failed to load dashboard. Ensure the backend is running.'))
      .finally(() => setLoading(false));
  }, []);

  usePolling(load);

  if (loading && !data) return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 10 }}>
      <CircularProgress />
    </Box>
  );
  if (error && !data) return <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>;

  const kpis: DashboardKPIs = data?.kpis || {};
  const stageData = (data?.stage_breakdown || []).map((r: any) => ({
    stage: r.stage || 'unknown',
    count: r.count,
  }));
  const sentimentData = [...(data?.sentiment_trend || [])]
    .reverse()
    .map((r: any) => ({
      ...r,
      week: formatWeek(r.week),
    }));
  const topRisk = data?.top_risk_opportunities || [];

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3, flexWrap: 'wrap' }}>
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>Live Pipeline Dashboard</Typography>
        <Chip label="Live data" size="small" color="success" variant="outlined" />
        {data?.generated_at && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>
            Updated {new Date(data.generated_at).toLocaleTimeString()}
          </Typography>
        )}
      </Box>

      {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KPICard
            title="Meetings Captured"
            value={kpis.meetings_captured ?? 0}
            subtitle={`${kpis.transcripts_saved ?? 0} transcripts saved`}
            icon={<VideoCallIcon sx={{ color: '#3f51b5' }} />}
            color="#3f51b5"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KPICard
            title="Intelligence Processed"
            value={kpis.intelligence_processed ?? 0}
            subtitle="Gemini extractions complete"
            icon={<PsychologyIcon sx={{ color: '#4caf50' }} />}
            color="#4caf50"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KPICard
            title="High Priority"
            value={kpis.high_priority_count ?? 0}
            subtitle="High urgency or negative sentiment"
            icon={<WarningIcon sx={{ color: '#f44336' }} />}
            color="#f44336"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KPICard
            title="Seller Alerts"
            value={kpis.notifications_total ?? 0}
            subtitle={`${kpis.notifications_delivered ?? 0} delivered`}
            icon={<NotificationsActiveIcon sx={{ color: '#ff9800' }} />}
            color="#ff9800"
          />
        </Grid>
      </Grid>

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Card elevation={2}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>Transcripts by Source</Typography>
              {stageData.length === 0 ? (
                <Typography color="text.secondary">No finalized meetings yet. Use the Live Agent on a Meet call.</Typography>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={stageData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="stage" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(v: any) => [v, 'Transcripts']} />
                    <Bar dataKey="count" fill="#3f51b5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <Card elevation={2}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>Sentiment Trend (Weekly)</Typography>
              {sentimentData.length === 0 ? (
                <Typography color="text.secondary">Sentiment trend appears after intelligence is processed.</Typography>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={sentimentData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                    <YAxis domain={[-1, 1]} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="avg_sentiment" stroke="#3f51b5" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card elevation={2}>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>Meetings Needing Attention</Typography>
          {topRisk.length === 0 ? (
            <Typography color="text.secondary">No high-priority meetings from live intelligence yet.</Typography>
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #e0e0e0' }}>
                    {['Meeting', 'Urgency', 'Sentiment', 'Summary'].map((h) => (
                      <th key={h} style={{ textAlign: 'left', padding: '8px 12px', color: '#666' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {topRisk.map((opp: any) => (
                    <tr key={opp.opportunity_id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 500 }}>{opp.account_name}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <Chip label={opp.stage || 'medium'} size="small" color={opp.stage === 'high' ? 'error' : 'warning'} />
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <Chip
                          label={sentimentLabel(opp.risk_score != null ? -opp.risk_score : null)}
                          size="small"
                          color={opp.risk_score >= 0.3 ? 'error' : opp.risk_score >= 0.15 ? 'warning' : 'success'}
                        />
                      </td>
                      <td style={{ padding: '10px 12px', maxWidth: 360 }}>
                        <Typography variant="body2" noWrap title={opp.summary}>{opp.summary || '—'}</Typography>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Box>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
