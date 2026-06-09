import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AppBar, Box, CssBaseline, Drawer, IconButton, List, ListItem,
  ListItemButton, ListItemIcon, ListItemText, Toolbar, Typography, Badge,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import DashboardIcon from '@mui/icons-material/Dashboard';
import PsychologyIcon from '@mui/icons-material/Psychology';
import NotificationsIcon from '@mui/icons-material/Notifications';
import BusinessCenterIcon from '@mui/icons-material/BusinessCenter';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOver';
import VideoCallIcon from '@mui/icons-material/VideoCall';

const DRAWER_WIDTH = 240;

const navItems = [
  { label: 'Dashboard', path: '/', icon: <DashboardIcon /> },
  { label: 'Super Analyst', path: '/analyst', icon: <PsychologyIcon /> },
  { label: 'Meetings', path: '/opportunities', icon: <BusinessCenterIcon /> },
  { label: 'Risk Monitor', path: '/risk', icon: <WarningAmberIcon /> },
  { label: 'Meet Agent', path: '/meetings', icon: <VideoCallIcon /> },
  { label: 'Transcripts', path: '/transcripts', icon: <RecordVoiceOverIcon /> },
  { label: 'Notifications', path: '/notifications', icon: <NotificationsIcon /> },
];

interface LayoutProps {
  children: React.ReactNode;
  notificationCount?: number;
}

export default function Layout({ children, notificationCount = 0 }: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const drawer = (
    <Box>
      <Toolbar sx={{ bgcolor: '#1a237e' }}>
        <Typography variant="h6" sx={{ color: 'white', fontWeight: 'bold', fontSize: 14 }}>
          Next Wave AI Agents
        </Typography>
      </Toolbar>
      <List>
        {navItems.map((item) => {
          const isSelected = location.pathname === item.path;
          return (
            <ListItem key={item.path} disablePadding>
              <ListItemButton
                component={Link as any}
                to={item.path}
                selected={isSelected}
                sx={{
                  '&.Mui-selected': { bgcolor: '#e8eaf6', borderRight: '3px solid #3f51b5' },
                }}
              >
                <ListItemIcon sx={{ color: isSelected ? '#3f51b5' : 'inherit' }}>
                  {item.label === 'Notifications' ? (
                    <Badge badgeContent={notificationCount} color="error">{item.icon}</Badge>
                  ) : item.icon}
                </ListItemIcon>
                <ListItemText
                  primary={item.label}
                  slotProps={{
                    primary: { style: { fontSize: 14, fontWeight: isSelected ? 600 : 400 } },
                  }}
                />
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex' }}>
      <CssBaseline />
      <AppBar
        position="fixed"
        sx={{
          width: { sm: `calc(100% - ${DRAWER_WIDTH}px)` },
          ml: { sm: `${DRAWER_WIDTH}px` },
          bgcolor: '#1a237e',
        }}
      >
        <Toolbar>
          <IconButton
            color="inherit"
            edge="start"
            onClick={() => setMobileOpen(!mobileOpen)}
            sx={{ mr: 2, display: { sm: 'none' } }}
          >
            <MenuIcon />
          </IconButton>
          <Typography variant="h6" noWrap sx={{ fontWeight: 600 }}>
            Value Intelligence Hub
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <Typography variant="caption" sx={{ opacity: 0.7 }}>
            Next Wave of AI Agents · GCP
          </Typography>
        </Toolbar>
      </AppBar>

      <Box component="nav" sx={{ width: { sm: DRAWER_WIDTH }, flexShrink: { sm: 0 } }}>
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{ display: { xs: 'block', sm: 'none' }, '& .MuiDrawer-paper': { width: DRAWER_WIDTH } }}
        >
          {drawer}
        </Drawer>
        <Drawer
          variant="permanent"
          sx={{
            display: { xs: 'none', sm: 'block' },
            '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box' },
          }}
          open
        >
          {drawer}
        </Drawer>
      </Box>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          p: 3,
          width: { sm: `calc(100% - ${DRAWER_WIDTH}px)` },
          mt: 8,
          bgcolor: '#f5f5f5',
          minHeight: '100vh',
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
