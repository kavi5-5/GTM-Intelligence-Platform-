import React, { useEffect, useState } from 'react';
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
              {n.deal_value > 0 && (
                <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>
                  ${n.deal_value?.toLocaleString()}
                </Typography>
              )}
            </Box>
          }
          secondary={
            <Typography sx={{ fontSize: 13, mt: 0.5 }}>{n.message}</Typography>
          }
        />
      </ListItem>
    </Card>
  );
}

export default function Notifications() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getNotifications()
      .then((res) => setNotifications(res.data.notifications || []))
      .catch(() => setError('Failed to load notifications.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 10 }}>
      <CircularProgress />
    </Box>
  );

  const high = notifications.filter((n) => n.priority === 'high');
  const medium = notifications.filter((n) => n.priority === 'medium');

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <NotificationsActiveIcon sx={{ color: '#f44336', fontSize: 32 }} />
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>Proactive Notifications</Typography>
        <Chip label={`${notifications.length} alerts`} color="error" size="small" sx={{ ml: 1 }} />
      </Box>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        AI-generated alerts based on deal inactivity, risk signals, and closing deadlines.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {notifications.length === 0 && !error && (
        <Alert severity="success">No active alerts. All deals are on track!</Alert>
      )}

      {high.length > 0 && (
        <Box sx={{ mb: 3 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'error.main', mb: 1 }}>
            High Priority ({high.length})
          </Typography>
          {high.map((n) => <NotificationCard key={n.id} n={n} />)}
        </Box>
      )}

      {medium.length > 0 && (
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'warning.dark', mb: 1 }}>
            Medium Priority ({medium.length})
          </Typography>
          {medium.map((n) => <NotificationCard key={n.id} n={n} />)}
        </Box>
      )}
    </Box>
  );
}
