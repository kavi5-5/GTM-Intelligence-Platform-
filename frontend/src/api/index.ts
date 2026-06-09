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
export const getNotifications = (params?: { seller_email?: string }) =>
  api.get('/notifications', { params });
export const processSellerAlerts = (email: string) =>
  api.post('/notifications/process-seller-alerts', { email, send: true }, { timeout: 180000 });

// Google Meet agent
export const getGoogleAuthStatus = () => api.get('/auth/google/status');
export const getCalendarMeetEvents = (email: string, pastDays = 7) =>
  api.get('/auth/google/calendar/events', {
    params: { email, past_days: pastDays, limit: 30 },
  });
export const getMeetings = (params?: { meeting_id?: string; limit?: number }) =>
  api.get('/meetings', { params });
export const getLiveTranscripts = (limit = 50) =>
  api.get('/meetings/transcripts/live', { params: { limit } });
export const getMeetingIngest = (ingestId: string) =>
  api.get(`/meetings/ingest/${ingestId}`);
export const getIngestIntelligence = (ingestId: string) =>
  api.get(`/meetings/ingest/${ingestId}/intelligence`);
export const backfillIntelligence = (limit = 10, force = false) =>
  api.post('/meetings/intelligence/backfill', { limit, force }, { timeout: 300000 });
export const processMeeting = (body: {
  email: string;
  meeting_id: string;
  meet_link?: string;
  title?: string;
  meeting_end_at?: string;
  opportunity_id?: string;
  poll?: boolean;
  poll_attempts?: number;
  poll_delay_sec?: number;
  extract_signals?: boolean;
  force?: boolean;
}) =>
  api.post('/meetings/agent/process-meeting', body, { timeout: 600000 });
export const extractSignalsFromIngest = (ingestId: string, force = false) =>
  api.post(
    `/meetings/ingest/${ingestId}/extract`,
    { force },
    { params: force ? { force: 'true' } : {}, timeout: 120000 }
  );
export const notifyHostForIngest = (ingestId: string, email?: string, force = false) =>
  api.post(
    `/meetings/ingest/${ingestId}/notify`,
    { email, force },
    { params: force ? { force: 'true' } : {}, timeout: 120000 }
  );
export const syncMeetAgentJobs = (email: string) =>
  api.post('/meetings/agent/sync', { email });

export interface GeminiArtifactCandidate {
  drive_file_id: string;
  drive_file_name: string;
  drive_link?: string;
  created_at?: string;
  artifact_type: 'gemini_notes' | 'meet_transcript' | 'google_doc';
  recent_enough?: boolean;
}

export interface GeminiArtifactsReport {
  connected: boolean;
  stored_in_drive: boolean;
  gemini_notes_in_drive: boolean;
  meet_transcript_in_drive: boolean;
  meet_api_transcript_ready: boolean;
  gmail_notes_found: boolean;
  recommended_source?: string | null;
  reason?: string | null;
  hint?: string | null;
  sources?: {
    drive?: {
      found?: boolean;
      candidates?: GeminiArtifactCandidate[];
      gemini_notes_count?: number;
    };
    meet_api?: { records_with_transcripts?: number; error?: string };
    gmail?: { found?: boolean };
  };
}

export const probeGeminiArtifacts = (
  email: string,
  params: { meet_link?: string; title?: string; meeting_id?: string; meeting_end_at?: string }
) =>
  api.get<GeminiArtifactsReport>('/meetings/agent/gemini-artifacts', { params: { email, ...params } });

export const getMeetingSession = (meetingId: string) =>
  api.get(`/meetings/agent/session/${encodeURIComponent(meetingId)}`);

export const getMeetingPermission = (meetingId: string, meetLink?: string) =>
  api.get(`/meetings/agent/session/${encodeURIComponent(meetingId)}/permission`, {
    params: meetLink ? { meet_link: meetLink } : {},
  });

export interface PipelineStep {
  step: string;
  label: string;
  status: 'pending' | 'active' | 'done' | 'skipped' | 'error';
  ingest_id?: string;
  alerts?: number;
  created?: number;
  delivered?: number;
  email?: string;
  recipients?: string[];
  reason?: string;
  skipped?: boolean;
}

export interface LiveSessionState {
  meeting_id: string;
  phase: 'idle' | 'listening' | 'finalizing' | 'complete';
  title?: string | null;
  email?: string | null;
  char_count?: number;
  progress?: number;
  pipeline?: PipelineStep[];
  updated_at?: number;
}

export const getLiveAgentStatus = () =>
  api.get<{ sessions: LiveSessionState[] }>('/meetings/agent/live-status');

export const setAgentSessionStatus = (body: {
  meeting_id: string;
  agent_phase: 'listening' | 'idle' | 'finalizing';
  title?: string;
  email?: string;
  char_count?: number;
}) => api.post('/meetings/agent/session/status', body);

export interface CalendarMeetingMetadata {
  found: boolean;
  event_id?: string;
  meeting_id?: string;
  title?: string;
  summary?: string;
  description?: string | null;
  start?: string;
  end?: string;
  duration_minutes?: number | null;
  duration_label?: string | null;
  host_email?: string | null;
  host?: { email: string; name?: string; role?: string } | null;
  participants?: Array<{ email: string; name?: string; role?: string; response?: string | null }>;
  attendees?: string[];
  meet_link?: string | null;
  location?: string | null;
  html_link?: string | null;
}

export const lookupMeetingByCode = (meetCode: string, email: string) =>
  api.get<CalendarMeetingMetadata>('/meetings/agent/lookup', {
    params: { meet_code: meetCode, email },
  });

export const getCalendarMeetingMetadata = (
  email: string,
  params: { event_id?: string; meet_code?: string; meet_link?: string }
) =>
  api.get<CalendarMeetingMetadata>('/meetings/agent/calendar-metadata', {
    params: { email, ...params },
  });

export const syncMeetingSession = (body: {
  meeting_id: string;
  transcript: string;
  title?: string;
  email?: string;
  meet_link?: string;
  organizer_email?: string;
  host?: { email: string; name?: string; role?: string };
  participants?: Array<{ email: string; name?: string; role?: string } | string>;
  new_segment?: boolean;
  segment_label?: string;
  finalize?: boolean;
  extract_signals?: boolean;
  agent_phase?: 'listening';
  new_session?: boolean;
}) => api.post('/meetings/agent/session/sync', body);

export const googleConnectUrl = () =>
  `${process.env.REACT_APP_API_URL?.replace(/\/api$/, '') || 'http://localhost:5000'}/api/auth/google/start`;

export default api;
