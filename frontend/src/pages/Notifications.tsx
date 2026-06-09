import React, { useCallback, useState } from 'react';
import {
  Box, Card, Typography, Chip, CircularProgress, Alert,
  ListItem, ListItemIcon, ListItemText,
} from '@mui/material';
import ErrorIcon from '@mui/icons-material/Error';
import WarningIcon from '@mui/icons-material/Warning';
import InfoIcon from '@mui/icons-material/Info';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import { getNotifications } from '../api';
import { Notification } from '../types';
import { usePolling } from '../hooks/usePolling';

const typeConfig: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  error: { icon: <ErrorIcon sx={{ color: '#f44336' }} />, color: '#f44336', bg: '#ffebee' },
  warning: { icon: <WarningIcon sx={{ color: '#ff9800' }} />, color: '#ff9800', bg: '#fff3e0' },
  info: { icon: <InfoIcon sx={{ color: '#2196f3' }} />, color: '#2196f3', bg: '#e3f2fd' },
};

function NotificationCard({ n }: { n: Notification }) {
  const cfg = typeConfig[n.type] || typeConfig.info;
  return (
    <Card
      elevation={2}
      sx={{ mb: 1.5, borderLeft: `4px solid ${cfg.color}`, bgcolor: cfg.bg }}
    >
      <ListItem alignItems="flex-start">
        <ListItemIcon sx={{ minWidth: 40, mt: 0.5 }}>{cfg.icon}</ListItemIcon>
        <ListItemText
          primary={
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{n.title}</Typography>
              <Chip label={n.category} size="small" variant="outlined" sx={{ fontSize: 11 }} />
              {n.opportunity_id && (
                <Typography variant="caption" color="text.secondary">
                  {n.opportunity_id}
                </Typography>
              )}
            </Box>
          }
          secondary={
            <>
              <Typography sx={{ fontSize: 13, mt: 0.5 }}>{n.message}</Typography>
              {n.created_at && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                  {new Date(n.created_at).toLocaleString()}
                </Typography>
              )}
            </>
          }
        />
      </ListItem>
    </Card>
  );
}

function PrioritySection({ title, color, items }: {
  title: string;
  color: 'error.main' | 'warning.dark' | 'text.secondary';
  items: Notification[];
}) {
  if (items.length === 0) return null;
  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, color, mb: 1 }}>
        {title} ({items.length})
      </Typography>
      {items.map((n) => <NotificationCard key={n.id} n={n} />)}
    </Box>
  );
}

export default function Notifications() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    getNotifications()
      .then((res) => {
        setNotifications(res.data.notifications || []);
        setError('');
      })
      .catch(() => setError('Failed to load notifications.'))
      .finally(() => setLoading(false));
  }, []);

  usePolling(load);

  if (loading && notifications.length === 0) return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 10 }}>
      <CircularProgress />
    </Box>
  );

  const high = notifications.filter((n) => n.priority === 'high');
  const medium = notifications.filter((n) => n.priority === 'medium');
  const low = notifications.filter((n) => n.priority === 'low');

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
        <NotificationsActiveIcon sx={{ color: '#f44336', fontSize: 32 }} />
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>Seller Notifications</Typography>
        <Chip label={`${notifications.length} alerts`} color="error" size="small" />
        <Chip label="Live data" size="small" color="success" variant="outlined" />
      </Box>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Alerts generated from Live Agent meeting intelligence — no seeded CRM rules.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {notifications.length === 0 && !error && (
        <Alert severity="info">No seller alerts yet. Notifications appear after a Meet session is finalized and processed.</Alert>
      )}

      <PrioritySection title="High Priority" color="error.main" items={high} />
      <PrioritySection title="Medium Priority" color="warning.dark" items={medium} />
      <PrioritySection title="Low Priority" color="text.secondary" items={low} />
    </Box>
  );
}
