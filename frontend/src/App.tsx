import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import SuperAnalyst from './pages/SuperAnalyst';
import Opportunities from './pages/Opportunities';
import RiskMonitor from './pages/RiskMonitor';
import Transcripts from './pages/Transcripts';
import Meetings from './pages/Meetings';
import Notifications from './pages/Notifications';
import { getNotifications } from './api';

const theme = createTheme({
  palette: {
    primary: { main: '#1a237e' },
    background: { default: '#f5f5f5' },
  },
  typography: {
    fontFamily: '"Inter", "Roboto", "Helvetica", sans-serif',
  },
});

export default function App() {
  const [notificationCount, setNotificationCount] = useState(0);

  const refreshBadge = useCallback(() => {
    getNotifications()
      .then((res) => setNotificationCount(res.data?.count || 0))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshBadge();
    const id = window.setInterval(refreshBadge, 30_000);
    return () => window.clearInterval(id);
  }, [refreshBadge]);

  return (
    <ThemeProvider theme={theme}>
      <BrowserRouter>
        <Layout notificationCount={notificationCount}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/analyst" element={<SuperAnalyst />} />
            <Route path="/opportunities" element={<Opportunities />} />
            <Route path="/risk" element={<RiskMonitor />} />
            <Route path="/transcripts" element={<Transcripts />} />
            <Route path="/meetings" element={<Meetings />} />
            <Route path="/notifications" element={<Notifications />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </ThemeProvider>
  );
}
