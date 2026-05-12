import React, { useEffect, useState } from 'react';
import Grid from '@mui/material/Grid';
import {
  Card, CardContent, Typography, Box, Chip, CircularProgress, Alert,
} from '@mui/material';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line,
} from 'recharts';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import WarningIcon from '@mui/icons-material/Warning';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import BusinessIcon from '@mui/icons-material/Business';
import { getDashboardSummary } from '../api';
import { DashboardKPIs } from '../types';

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

export default function Dashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getDashboardSummary()
      .then((res) => setData(res.data))
      .catch(() => setError('Failed to load dashboard. Ensure the backend is running.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 10 }}>
      <CircularProgress />
    </Box>
  );
  if (error) return <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>;

  const kpis: DashboardKPIs = data?.kpis || {};
  const stageData = data?.stage_breakdown || [];
  const sentimentData = [...(data?.sentiment_trend || [])].reverse();
  const topRisk = data?.top_risk_opportunities || [];

  return (
    <Box>
      <Typography variant="h5" sx={{ fontWeight: 'bold', mb: 3 }}>Executive Dashboard</Typography>

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KPICard
            title="Total Pipeline Value"
            value={`$${((kpis.total_pipeline_value || 0) / 1_000_000).toFixed(2)}M`}
            subtitle={`${kpis.total_opportunities || 0} opportunities`}
            icon={<TrendingUpIcon sx={{ color: '#3f51b5' }} />}
            color="#3f51b5"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KPICard
            title="Closed Won"
            value={`$${((kpis.closed_won_value || 0) / 1000).toFixed(0)}K`}
            subtitle={`${kpis.closed_won_count || 0} deals closed`}
            icon={<CheckCircleIcon sx={{ color: '#4caf50' }} />}
            color="#4caf50"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KPICard
            title="High Risk Deals"
            value={kpis.high_risk_count || 0}
            subtitle="Risk score ≥ 70%"
            icon={<WarningIcon sx={{ color: '#f44336' }} />}
            color="#f44336"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <KPICard
            title="Avg Risk Score"
            value={`${((kpis.avg_risk_score || 0) * 100).toFixed(0)}%`}
            subtitle="Across all open deals"
            icon={<BusinessIcon sx={{ color: '#ff9800' }} />}
            color="#ff9800"
          />
        </Grid>
      </Grid>

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Card elevation={2}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>Pipeline Value by Stage</Typography>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={stageData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="stage" tick={{ fontSize: 12 }} />
                  <YAxis tickFormatter={(v) => `$${(v / 1000).toFixed(0)}K`} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v: any) => [`$${(v / 1000).toFixed(0)}K`, 'Value']} />
                  <Bar dataKey="value" fill="#3f51b5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <Card elevation={2}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>Sentiment Trend (Weekly)</Typography>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={sentimentData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                  <YAxis domain={[-1, 1]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="avg_sentiment" stroke="#3f51b5" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card elevation={2}>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>Top Risk Opportunities</Typography>
          <Box sx={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e0e0e0' }}>
                  {['Account', 'Deal Value', 'Stage', 'Risk Score'].map((h) => (
                    <th key={h} style={{ textAlign: 'left', padding: '8px 12px', color: '#666' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {topRisk.map((opp: any) => (
                  <tr key={opp.opportunity_id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                    <td style={{ padding: '10px 12px', fontWeight: 500 }}>{opp.account_name}</td>
                    <td style={{ padding: '10px 12px' }}>${opp.deal_value?.toLocaleString()}</td>
                    <td style={{ padding: '10px 12px' }}>{opp.stage}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <Chip
                        label={`${(opp.risk_score * 100).toFixed(0)}%`}
                        size="small"
                        color={opp.risk_score >= 0.75 ? 'error' : opp.risk_score >= 0.5 ? 'warning' : 'success'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
