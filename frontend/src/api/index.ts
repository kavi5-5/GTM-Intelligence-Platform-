import axios from 'axios';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
});

// Dashboard
export const getDashboardSummary = () => api.get('/dashboard/summary');
export const getForecast = () => api.get('/dashboard/forecast');

// Super Analyst
export const queryAnalyst = (question: string) =>
  api.post('/analyst/query', { question });
export const getSchema = () => api.get('/analyst/schema');

// Opportunities
export const getOpportunities = (params?: object) =>
  api.get('/opportunities', { params });
export const getOpportunityById = (id: string) => api.get(`/opportunities/${id}`);
export const getHighRiskOpportunities = () => api.get('/opportunities/risk/high');

// Signals
export const getSignals = (params?: object) => api.get('/signals', { params });
export const extractSignals = (transcript: string, opportunity_id?: string) =>
  api.post('/signals/extract', { transcript, opportunity_id });

// Notifications
export const getNotifications = () => api.get('/notifications');

export default api;
