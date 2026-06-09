import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  LinearProgress,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import VideoCallIcon from '@mui/icons-material/VideoCall';
import LinkIcon from '@mui/icons-material/Link';
import RefreshIcon from '@mui/icons-material/Refresh';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import MeetLiveAgent from '../components/MeetLiveAgent';
import LiveAgentPipeline from '../components/LiveAgentPipeline';
import {
  backfillIntelligence,
  extractSignalsFromIngest,
  getCalendarMeetEvents,
  getGoogleAuthStatus,
  getIngestIntelligence,
  getMeetingIngest,
  getMeetings,
  googleConnectUrl,
  notifyHostForIngest,
  getMeetingPermission,
  processMeeting,
  probeGeminiArtifacts,
  type GeminiArtifactsReport,
} from '../api';
import { normalizeMeetingTitle } from '../utils/meetingTitle';

interface SpeakerTurn {
  speaker: string;
  role?: string;
  summary?: string;
  sentiment?: string;
}

interface MeetingParticipant {
  email: string;
  name?: string;
  role?: string;
}

interface IntelligenceResult {
  sentiment?: string;
  sentiment_score?: number;
  urgency?: string;
  intent?: string;
  summary?: string;
  risk_flags?: string[];
  action_items?: string[];
  key_concerns?: string[];
  extraction_source?: string;
  status?: string;
  reason?: string;
  host?: MeetingParticipant | null;
  host_name?: string;
  participants?: MeetingParticipant[];
  speaker_analysis?: SpeakerTurn[];
  active_participants?: string[];
  roster_source?: string;
}

function IntelligencePanel({
  data,
  loading,
  emailStatus,
  onRunGemini,
  onSendEmail,
}: {
  data: IntelligenceResult | null;
  loading: boolean;
  emailStatus?: string;
  onRunGemini: (force?: boolean) => void;
  onSendEmail: () => void;
}) {
  if (loading) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 2 }}>
        <CircularProgress size={20} />
        <Typography variant="body2" color="text.secondary">Running Gemini extraction…</Typography>
      </Box>
    );
  }

  if (!data || data.status === 'skipped') {
    return (
      <Box sx={{ mt: 2 }}>
        <Alert severity="info" sx={{ mb: 1 }}>
          Transcript saved but Gemini has not extracted signals yet.
          {data?.reason ? ` (${data.reason})` : ''}
        </Alert>
        <Button variant="contained" size="small" startIcon={<AutoFixHighIcon />} onClick={() => onRunGemini(true)}>
          Run Gemini extraction
        </Button>
      </Box>
    );
  }

  const sentimentColor =
    (data.sentiment_score ?? 0) > 0.2 ? 'success' :
    (data.sentiment_score ?? 0) < -0.2 ? 'error' : 'warning';

  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
        Gemini intelligence
        {data.extraction_source && (
          <Chip label={data.extraction_source} size="small" sx={{ ml: 1 }} variant="outlined" />
        )}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
        {data.sentiment && <Chip label={data.sentiment} size="small" color={sentimentColor as 'success' | 'error' | 'warning'} />}
        {data.urgency && (
          <Chip
            label={`urgency: ${data.urgency}`}
            size="small"
            color={data.urgency === 'high' ? 'error' : data.urgency === 'medium' ? 'warning' : 'default'}
          />
        )}
        {data.intent && <Chip label={`intent: ${data.intent}`} size="small" variant="outlined" />}
        {data.sentiment_score != null && (
          <Chip label={`score: ${data.sentiment_score.toFixed(2)}`} size="small" variant="outlined" />
        )}
      </Box>
      {data.summary && (
        <Typography variant="body2" sx={{ p: 1.5, bgcolor: '#f5f7ff', borderRadius: 1, mb: 1.5 }}>
          {data.summary}
        </Typography>
      )}
      {(data.host || (data.participants && data.participants.length > 0)) && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
            Meeting roster {data.roster_source ? `(${data.roster_source})` : ''}
          </Typography>
          {data.host && (
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              Host: {data.host.name || data.host.email}
              {data.host.email ? ` · ${data.host.email}` : ''}
            </Typography>
          )}
          {data.participants && data.participants.filter((p) => p.role !== 'host').length > 0 && (
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.5 }}>
              {data.participants
                .filter((p) => p.role !== 'host')
                .map((p) => (
                  <Chip
                    key={p.email}
                    label={formatParticipantLabel(p)}
                    size="small"
                    variant="outlined"
                  />
                ))}
            </Box>
          )}
        </Box>
      )}
      {data.speaker_analysis && data.speaker_analysis.length > 0 && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
            Who said what
          </Typography>
          {data.speaker_analysis.map((turn) => (
            <Box
              key={`${turn.speaker}-${turn.summary?.slice(0, 24)}`}
              sx={{ mt: 1, p: 1.25, bgcolor: '#fafafa', borderRadius: 1, border: '1px solid #eee' }}
            >
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {turn.speaker}
                {turn.role ? ` (${turn.role})` : ''}
                {turn.sentiment ? (
                  <Chip label={turn.sentiment} size="small" sx={{ ml: 1 }} variant="outlined" />
                ) : null}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {turn.summary}
              </Typography>
            </Box>
          ))}
        </Box>
      )}
      {data.risk_flags && data.risk_flags.length > 0 && (
        <Box sx={{ mb: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Risk flags</Typography>
          <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.5 }}>
            {data.risk_flags.map((f) => (
              <Chip key={f} label={f} size="small" color="error" variant="outlined" />
            ))}
          </Box>
        </Box>
      )}
      <Button size="small" startIcon={<AutoFixHighIcon />} onClick={() => onRunGemini(true)}>
        Re-run Gemini
      </Button>
      <Button size="small" variant="outlined" sx={{ ml: 1 }} onClick={onSendEmail}>
        Send email to host + participants
      </Button>
      {emailStatus && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          {emailStatus}
        </Typography>
      )}
    </Box>
  );
}

const EMAIL_KEY = 'gtm_meet_email';
const POLL_MS = 45000;

function extractMeetCode(link?: string): string | null {
  if (!link) return null;
  const m = link.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  return m ? m[1].toLowerCase() : null;
}

interface ConnectedUser {
  email: string;
  updated_at?: string;
  has_refresh_token?: boolean;
}

/** connected_users entries are objects; guard against [object Object] in localStorage */
function resolveUserEmail(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s || s === '[object Object]') return '';
    return s;
  }
  if (typeof value === 'object' && value !== null && 'email' in value) {
    return resolveUserEmail((value as ConnectedUser).email);
  }
  return '';
}

function formatApiError(e: unknown): string {
  const err = e as { response?: { data?: { error?: unknown } }; message?: string };
  const dataErr = err.response?.data?.error;
  if (typeof dataErr === 'string') return dataErr;
  if (dataErr != null) return String(dataErr);
  return err.message || 'Request failed';
}

interface CalendarEvent {
  event_id: string;
  meeting_id?: string | null;
  summary: string;
  description?: string | null;
  start: string;
  end: string;
  duration_minutes?: number | null;
  duration_label?: string | null;
  meet_link: string;
  organizer?: string;
  organizer_name?: string;
  host_email?: string | null;
  host?: MeetingParticipant | null;
  attendees?: string[];
  participants?: MeetingParticipant[];
  location?: string | null;
  html_link?: string | null;
}

function hostEmailForEvent(ev: CalendarEvent, viewerEmail: string): string {
  return ev.host_email || ev.host?.email || ev.organizer || viewerEmail;
}

function formatParticipantLabel(p: MeetingParticipant): string {
  if (p.name && p.email && p.name.toLowerCase() !== p.email.split('@')[0].toLowerCase()) {
    return `${p.name} (${p.email})`;
  }
  return p.email || p.name || 'Unknown';
}

function participantEmailsForEvent(ev: CalendarEvent): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of ev.participants || []) {
    if (!p.email || p.role === 'host') continue;
    const lower = p.email.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(p.email);
    }
  }
  return out;
}

interface MeetingIngest {
  ingest_id: string;
  meeting_id: string;
  title?: string;
  source: string;
  received_at: string;
  trace_id?: string;
  organizer_email?: string | null;
  participants?: string[];
}

function viewerCanSeeIngest(ingest: MeetingIngest, viewerEmail: string): boolean {
  if (!viewerEmail) return true;
  const viewer = viewerEmail.toLowerCase();
  if (ingest.organizer_email?.toLowerCase() === viewer) return true;
  if (Array.isArray(ingest.participants) && ingest.participants.some((p) => String(p).toLowerCase() === viewer)) {
    return true;
  }
  return false;
}

interface MeetingDetail extends MeetingIngest {
  transcript?: string;
}

type RowStatus =
  | 'upcoming'
  | 'live'
  | 'ended'
  | 'fetching'
  | 'ingested'
  | 'waiting_notes'
  | 'error';

function parseTime(iso?: string) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

function statusForEvent(
  ev: CalendarEvent,
  ingest: MeetingIngest | undefined,
  processing: boolean,
  failed: boolean
): RowStatus {
  const start = parseTime(ev.start);
  const end = parseTime(ev.end);
  const now = Date.now();
  if (processing) return 'fetching';
  if (ingest && ingest.source !== 'diagnostic-script') return 'ingested';
  if (failed && end && end < now) return 'waiting_notes';
  if (start && end) {
    if (now < start) return 'upcoming';
    if (now >= start && now <= end) return 'live';
    return 'ended';
  }
  return 'upcoming';
}

const statusChip: Record<RowStatus, { label: string; color: 'default' | 'primary' | 'success' | 'warning' | 'error' | 'info' }> = {
  upcoming: { label: 'Upcoming', color: 'default' },
  live: { label: 'Live now', color: 'primary' },
  ended: { label: 'Ended — checking…', color: 'warning' },
  fetching: { label: 'Fetching transcript…', color: 'info' },
  ingested: { label: 'Ingested', color: 'success' },
  waiting_notes: { label: 'No auto transcript — use Agent', color: 'warning' },
  error: { label: 'Error', color: 'error' },
};

export default function Meetings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [email, setEmail] = useState(() => resolveUserEmail(localStorage.getItem(EMAIL_KEY)));
  const [connectedUsers, setConnectedUsers] = useState<ConnectedUser[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [ingests, setIngests] = useState<MeetingIngest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MeetingDetail | null>(null);
  const [signals, setSignals] = useState<IntelligenceResult | null>(null);
  const [signalsLoading, setSignalsLoading] = useState(false);
  const [emailStatus, setEmailStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [monitorOn, setMonitorOn] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [geminiProbe, setGeminiProbe] = useState<GeminiArtifactsReport | null>(null);
  const [geminiProbeLoading, setGeminiProbeLoading] = useState(false);

  const processingRef = useRef<Set<string>>(new Set());
  const failedRef = useRef<Set<string>>(new Set());
  const signalsCacheRef = useRef<Record<string, IntelligenceResult>>({});
  const backfillRanRef = useRef(false);

  const ingestByMeeting = useCallback(
    (meetingId: string) => {
      const ok = (i: MeetingIngest) => i.source !== 'diagnostic-script';
      const direct = ingests.find((i) => i.meeting_id === meetingId && ok(i));
      if (direct) return direct;

      const ev = events.find((e) => e.event_id === meetingId);
      const meetCode = extractMeetCode(ev?.meet_link);
      if (meetCode) {
        return ingests.find((i) => i.meeting_id === meetCode && ok(i));
      }
      return undefined;
    },
    [ingests, events]
  );

  const loadIngests = useCallback(async () => {
    const res = await getMeetings({ limit: 100 });
    setIngests(
      (res.data || []).map((i: MeetingIngest) => ({
        ...i,
        title: i.title ? normalizeMeetingTitle(i.title, i.title) : i.title,
      }))
    );
  }, []);

  const sendHostEmail = useCallback(async (ingestId: string, force = true) => {
    setEmailStatus('Sending email…');
    try {
      const res = await notifyHostForIngest(ingestId, undefined, force);
      const d = res.data;
      if (d.delivered > 0) {
        const sentTo =
          d.recipient_emails?.join(', ') ||
          d.rows?.map((r: { recipient_email?: string }) => r.recipient_email).filter(Boolean).join(', ') ||
          'host and participants';
        setEmailStatus(`Email sent to ${sentTo}`);
      } else if (d.reason === 'already_notified') {
        setEmailStatus('Email was already sent. Click again to resend.');
      } else if (d.reason === 'gmail_failed') {
        setEmailStatus('Gmail send failed — reconnect Google OAuth with gmail.send scope.');
      } else if (d.reason === 'no_host_email') {
        setEmailStatus('No host email found for this meeting.');
      } else if (d.reason === 'all_alerts_suppressed') {
        setEmailStatus('Alerts suppressed — click again to force resend.');
      } else {
        setEmailStatus(d.reason || 'Email not sent');
      }
    } catch (e: unknown) {
      setEmailStatus(formatApiError(e));
    }
  }, []);

  const loadSignalsForIngest = useCallback(async (ingestId: string, meetingId: string, force = false) => {
    setSignalsLoading(true);
    setError('');
    try {
      if (!force) {
        try {
          const stored = await getIngestIntelligence(ingestId);
          const intel = stored.data as IntelligenceResult;
          setSignals(intel);
          signalsCacheRef.current[meetingId] = intel;
          await sendHostEmail(ingestId, false);
          return;
        } catch {
          /* no stored intelligence — run extract below */
        }
      }

      const ext = await extractSignalsFromIngest(ingestId, force);
      const payload = ext.data as IntelligenceResult;
      if (payload.status === 'skipped' && !force) {
        try {
          const stored = await getIngestIntelligence(ingestId);
          setSignals(stored.data as IntelligenceResult);
          signalsCacheRef.current[meetingId] = stored.data as IntelligenceResult;
          return;
        } catch {
          setSignals(payload);
          return;
        }
      }
      if (payload.status === 'ok' || payload.sentiment) {
        setSignals(payload);
        signalsCacheRef.current[meetingId] = payload;
      } else {
        setSignals(payload);
      }
      if ((payload as { email_delivered?: number }).email_delivered) {
        setEmailStatus('Email sent to host and participants.');
      } else if ((payload as { email_reason?: string }).email_reason === 'already_notified') {
        setEmailStatus('Email was already sent.');
      }
    } catch (e: unknown) {
      setError(formatApiError(e));
      setSignals(null);
    } finally {
      setSignalsLoading(false);
    }
  }, [sendHostEmail]);

  const loadCalendar = useCallback(async (userEmail: string) => {
    const res = await getCalendarMeetEvents(userEmail, 7);
    setEvents(
      (res.data?.events || []).map((ev: CalendarEvent) => ({
        ...ev,
        summary: normalizeMeetingTitle(ev.summary, ev.summary || 'Untitled'),
      }))
    );
  }, []);

  const setActiveEmail = useCallback((raw: unknown) => {
    const resolved = resolveUserEmail(raw);
    if (resolved) {
      setEmail(resolved);
      localStorage.setItem(EMAIL_KEY, resolved);
    } else {
      setEmail('');
      localStorage.removeItem(EMAIL_KEY);
    }
    return resolved;
  }, []);

  const loadAll = useCallback(async (userEmail: string) => {
    const resolved = resolveUserEmail(userEmail);
    if (!resolved) return;
    setError('');
    try {
      await Promise.all([loadCalendar(resolved), loadIngests()]);
      setLastRefresh(new Date());
    } catch (e: unknown) {
      setError(formatApiError(e));
    }
  }, [loadCalendar, loadIngests]);

  const runProcess = useCallback(
    async (ev: CalendarEvent, force = false) => {
      const viewerEmail = resolveUserEmail(email);
      const driveEmail = hostEmailForEvent(ev, viewerEmail);
      if (!viewerEmail || processingRef.current.has(ev.event_id)) return;
      processingRef.current.add(ev.event_id);
      setEvents((prev) => [...prev]);

      try {
        const res = await processMeeting({
          email: driveEmail,
          meeting_id: ev.event_id,
          meet_link: ev.meet_link,
          title: ev.summary,
          meeting_end_at: ev.end,
          poll: true,
          poll_attempts: 4,
          poll_delay_sec: 30,
          extract_signals: true,
          force,
        });

        const data = res.data;
        if (data.found && data.ingest) {
          failedRef.current.delete(ev.event_id);
          await loadIngests();
          if (data.signals) {
            signalsCacheRef.current[ev.event_id] = data.signals;
          }
          if (selectedId === ev.event_id || !selectedId) {
            setSelectedId(ev.event_id);
            setDetail(data.ingest);
            setSignals(data.signals || null);
          }
        } else if (!data.found) {
          failedRef.current.add(ev.event_id);
        }
      } catch (e: unknown) {
        const err = e as { response?: { data?: { code?: string; hint?: string; error?: string } } };
        if (err.response?.data?.code === 'HOST_CONSENT_REQUIRED') {
          setError(
            err.response?.data?.hint ||
              'Host must open the Meet Live Agent and click Allow transcript for this meeting.'
          );
        } else {
          setError(formatApiError(e));
        }
        failedRef.current.add(ev.event_id);
      } finally {
        processingRef.current.delete(ev.event_id);
        setEvents((prev) => [...prev]);
      }
    },
    [email, loadIngests, selectedId]
  );

  const checkGeminiInDrive = useCallback(async (eventId: string) => {
    const userEmail = resolveUserEmail(email);
    const ev = events.find((e) => e.event_id === eventId);
    const driveEmail = ev ? hostEmailForEvent(ev, userEmail) : userEmail;
    if (!driveEmail || !ev) return;
    setGeminiProbeLoading(true);
    setGeminiProbe(null);
    setError('');
    try {
      const res = await probeGeminiArtifacts(driveEmail, {
        meeting_id: ev.event_id,
        meet_link: ev.meet_link,
        title: ev.summary,
        meeting_end_at: ev.end,
      });
      setGeminiProbe(res.data);
      const ready =
        res.data?.meet_api_transcript_ready ||
        res.data?.gemini_notes_in_drive ||
        res.data?.stored_in_drive;
      if (ready) {
        const meetCode = ev.meet_link?.match(/([a-z]{3}-[a-z]{4}-[a-z]{3})/i)?.[1]?.toLowerCase();
        const permId = meetCode || ev.event_id;
        try {
          const perm = await getMeetingPermission(permId, ev.meet_link);
          if (!perm.data?.granted) {
            setError(
              'Transcript may be in Drive, but host has not allowed GDrive fetch in the Meet agent yet. Open Meet, drag the agent panel, and click Allow GDrive fetch.'
            );
            return;
          }
        } catch {
          setError('Could not verify host permission. Use the Meet Live Agent to Allow transcript first.');
          return;
        }
        const existing = ingestByMeeting(eventId);
        if (existing) {
          setSelectedId(eventId);
          await loadSignalsForIngest(existing.ingest_id, eventId);
        } else {
          await runProcess(ev, false);
        }
      }
    } catch (e: unknown) {
      setError(formatApiError(e));
    } finally {
      setGeminiProbeLoading(false);
    }
  }, [email, events, ingestByMeeting, loadSignalsForIngest, runProcess]);

  const autoProcessEnded = useCallback(() => {
    if (!email || !monitorOn) return;
    const now = Date.now();
    for (const ev of events) {
      const end = parseTime(ev.end);
      if (!end || end > now) continue;
      if (!ev.meet_link) continue;
      if (ingestByMeeting(ev.event_id)) continue;
      if (processingRef.current.has(ev.event_id)) continue;
      if (failedRef.current.has(ev.event_id)) continue;
      runProcess(ev);
    }
  }, [email, events, ingestByMeeting, monitorOn, runProcess]);

  useEffect(() => {
    const connected = searchParams.get('connected');
    const paramEmail = searchParams.get('email');
    if (paramEmail) {
      setActiveEmail(paramEmail);
    }
    if (connected) {
      searchParams.delete('connected');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, setActiveEmail]);

  useEffect(() => {
    if (resolveUserEmail(email) || connectedUsers.length !== 1) return;
    setActiveEmail(connectedUsers[0]);
  }, [connectedUsers, email, setActiveEmail]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const status = await getGoogleAuthStatus();
        const users: ConnectedUser[] = status.data?.connected_users || [];
        setConnectedUsers(users);

        const fromStorage = resolveUserEmail(localStorage.getItem(EMAIL_KEY));
        const fromParam = resolveUserEmail(searchParams.get('email'));
        const fromState = resolveUserEmail(email);
        const connectedEmails = users.map((u) => u.email.toLowerCase());

        let active = fromParam || fromState || fromStorage;
        if (active && !connectedEmails.includes(active.toLowerCase())) {
          active = '';
        }
        if (!active && users.length === 1) {
          active = resolveUserEmail(users[0]);
        }

        if (active) {
          setActiveEmail(active);
          await loadAll(active);
        } else if (fromStorage === '' && localStorage.getItem(EMAIL_KEY)) {
          localStorage.removeItem(EMAIL_KEY);
        }
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const resolved = resolveUserEmail(email);
    if (!resolved) return;
    loadAll(resolved);
    const id = window.setInterval(() => loadAll(resolved), POLL_MS);
    return () => window.clearInterval(id);
  }, [email, loadAll]);

  useEffect(() => {
    autoProcessEnded();
  }, [events, ingests, autoProcessEnded]);

  useEffect(() => {
    if (backfillRanRef.current) return;
    backfillRanRef.current = true;
    backfillIntelligence(15, false)
      .then(() => loadIngests())
      .catch(() => {});
  }, [loadIngests]);

  const selectMeeting = async (meetingId: string) => {
    setSelectedId(meetingId);
    setGeminiProbe(null);
    setSignals(signalsCacheRef.current[meetingId] || null);
    const ing = ingestByMeeting(meetingId);
    if (!ing) {
      setDetail(null);
      setSignals(null);
      return;
    }
    try {
      const res = await getMeetingIngest(ing.ingest_id);
      setDetail(res.data);
      await loadSignalsForIngest(ing.ingest_id, meetingId);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string } } };
      setError(err.response?.data?.error || 'Could not load transcript');
    }
  };

  const connectGoogle = () => {
    window.location.href = googleConnectUrl();
  };

  if (loading && !resolveUserEmail(email) && connectedUsers.length === 0) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
        <VideoCallIcon sx={{ color: '#1a237e', fontSize: 32 }} />
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>
          Meet Agent
        </Typography>
        <Chip
          size="small"
          label={monitorOn ? 'Auto-fetch ON (needs host Allow in Meet)' : 'Auto-fetch OFF'}
          color={monitorOn ? 'success' : 'default'}
          onClick={() => setMonitorOn((v) => !v)}
          sx={{ ml: 1 }}
        />
      </Box>

      {!resolveUserEmail(email) && connectedUsers.length === 0 ? (
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography sx={{ mb: 2 }}>
              Connect your Google account once (Calendar + Drive + Gmail). Tokens are saved on
              the server — you should not need to sign in on every visit.
            </Typography>
            <Button variant="contained" startIcon={<LinkIcon />} onClick={connectGoogle}>
              Connect Google Calendar
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2, alignItems: 'center' }}>
          {connectedUsers.length > 0 ? (
            <FormControl size="small" sx={{ minWidth: 280 }}>
              <InputLabel id="meet-account-label">Google account (calendar)</InputLabel>
              <Select
                labelId="meet-account-label"
                label="Google account (calendar)"
                value={
                  connectedUsers.some((u) => u.email === resolveUserEmail(email))
                    ? resolveUserEmail(email)
                    : ''
                }
                onChange={(e) => {
                  const next = String(e.target.value);
                  setActiveEmail(next);
                  loadAll(next);
                }}
              >
                {connectedUsers.map((u) => (
                  <MenuItem key={u.email} value={u.email}>
                    {u.email}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : (
            <Chip
              label={resolveUserEmail(email) || 'Connected'}
              variant="outlined"
              color="success"
            />
          )}
          <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>
            Meetings list loads from this account&apos;s Calendar
          </Typography>
          <Button
            size="small"
            startIcon={<RefreshIcon />}
            onClick={() => loadAll(resolveUserEmail(email))}
            disabled={!resolveUserEmail(email)}
          >
            Refresh
          </Button>
          <Button size="small" onClick={connectGoogle}>
            Add / refresh Google access
          </Button>
          {lastRefresh && (
            <Typography variant="caption" color="text.secondary">
              Last sync {lastRefresh.toLocaleTimeString()}
            </Typography>
          )}
        </Box>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <LiveAgentPipeline
        meetingIds={[
          selectedId || '',
          extractMeetCode(events.find((e) => e.event_id === selectedId)?.meet_link) || '',
        ].filter(Boolean)}
        onComplete={() => {
          loadIngests();
          if (selectedId) selectMeeting(selectedId);
        }}
      />

      <Card elevation={2} sx={{ mb: 3 }}>
        <CardContent>
          <MeetLiveAgent
            meetingId={selectedId || ''}
            title={events.find((e) => e.event_id === selectedId)?.summary}
            email={resolveUserEmail(email)}
            meetLink={events.find((e) => e.event_id === selectedId)?.meet_link}
            host={events.find((e) => e.event_id === selectedId)?.host || undefined}
            participants={events.find((e) => e.event_id === selectedId)?.participants}
            organizerEmail={
              events.find((e) => e.event_id === selectedId)?.host?.email ||
              events.find((e) => e.event_id === selectedId)?.organizer
            }
            onSynced={() => loadIngests()}
            onFinalized={() => {
              loadIngests();
              if (selectedId) selectMeeting(selectedId);
            }}
          />
        </CardContent>
      </Card>

      <Box sx={{ display: 'flex', gap: 3, flexDirection: { xs: 'column', md: 'row' }, alignItems: { md: 'stretch' } }}>
        <Card sx={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }} elevation={2}>
          <CardContent sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, pb: 1 }}>
            <Typography variant="h6" sx={{ fontWeight: 600, mb: 2, flexShrink: 0 }}>
              Meetings
            </Typography>
            {!events.length && resolveUserEmail(email) && (
              <Typography color="text.secondary">
                No Meet events in calendar for {resolveUserEmail(email)}.
              </Typography>
            )}
            {!resolveUserEmail(email) && connectedUsers.length > 1 && (
              <Alert severity="info" sx={{ mb: 2 }}>
                Select your Google account above to load your meetings.
              </Alert>
            )}
            <Box
              sx={{
                flex: 1,
                maxHeight: { xs: 420, sm: 520, md: 'calc(100vh - 320px)' },
                minHeight: { xs: 320, sm: 400, md: 480 },
                overflowY: 'auto',
                pr: 0.5,
                '&::-webkit-scrollbar': { width: 8 },
                '&::-webkit-scrollbar-thumb': { bgcolor: 'action.disabled', borderRadius: 4 },
              }}
            >
              <List dense disablePadding>
              {events.map((ev) => {
                const ing = ingestByMeeting(ev.event_id);
                const processing = processingRef.current.has(ev.event_id);
                const failed = failedRef.current.has(ev.event_id);
                const st = statusForEvent(ev, ing, processing, failed);
                const chip = statusChip[st];
                return (
                  <ListItem
                    key={ev.event_id}
                    sx={{
                      borderRadius: 1,
                      mb: 0.5,
                      bgcolor: selectedId === ev.event_id ? '#e8eaf6' : 'transparent',
                      cursor: 'pointer',
                    }}
                    onClick={() => selectMeeting(ev.event_id)}
                  >
                    <ListItemText
                      primary={normalizeMeetingTitle(ev.summary, 'Untitled')}
                      secondary={
                        <>
                          {new Date(ev.start).toLocaleString()} —{' '}
                          {new Date(ev.end).toLocaleString()}
                        </>
                      }
                    />
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5 }}>
                      <Chip size="small" label={chip.label} color={chip.color} />
                      {st === 'fetching' && <LinearProgress sx={{ width: 80 }} />}
                      {(st === 'ended' || st === 'waiting_notes') && (
                        <Button
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            runProcess(ev, true);
                          }}
                        >
                          Retry fetch
                        </Button>
                      )}
                    </Box>
                  </ListItem>
                );
              })}
              </List>
            </Box>
          </CardContent>
        </Card>

        <Card sx={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }} elevation={2}>
          <CardContent sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, pb: 1 }}>
            <Box
              sx={{
                flex: 1,
                maxHeight: { xs: 420, sm: 520, md: 'calc(100vh - 320px)' },
                minHeight: { xs: 320, sm: 400, md: 480 },
                overflowY: 'auto',
                pr: 0.5,
                '&::-webkit-scrollbar': { width: 8 },
                '&::-webkit-scrollbar-thumb': { bgcolor: 'action.disabled', borderRadius: 4 },
              }}
            >
            {!selectedId && (
              <Typography color="text.secondary">Select a meeting.</Typography>
            )}
            {selectedId && !detail && (
              <Typography color="text.secondary">No transcript yet.</Typography>
            )}
            {selectedId && (() => {
              const ev = events.find((e) => e.event_id === selectedId);
              if (!ev) return null;
              return (
                <Box sx={{ mb: 2, p: 1.5, bgcolor: '#f8f9fc', borderRadius: 1 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    Calendar metadata
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    <strong>Event ID:</strong> {ev.event_id}
                  </Typography>
                  {ev.meeting_id && (
                    <Typography variant="body2" color="text.secondary">
                      <strong>Meet code:</strong> {ev.meeting_id}
                    </Typography>
                  )}
                  {(ev.host_email || ev.host?.email) && (
                    <Typography variant="body2" color="text.secondary">
                      <strong>Host:</strong> {ev.host?.name || ev.host_email || ev.host?.email}
                      {' · '}{ev.host_email || ev.host?.email}
                    </Typography>
                  )}
                  {ev.participants && ev.participants.length > 0 && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      <strong>Participants (email alerts):</strong>{' '}
                      {ev.participants
                        .filter((p) => p.role !== 'host')
                        .map((p) => formatParticipantLabel(p))
                        .join(', ') || ev.participants.map((p) => formatParticipantLabel(p)).join(', ')}
                    </Typography>
                  )}
                  {ev.duration_label && (
                    <Typography variant="body2" color="text.secondary">
                      <strong>Duration:</strong> {ev.duration_label}
                    </Typography>
                  )}
                  {ev.description && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>
                      <strong>Description:</strong> {ev.description}
                    </Typography>
                  )}
                  <Box sx={{ mt: 1.5, display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={geminiProbeLoading || processingRef.current.has(ev.event_id)}
                      onClick={() => checkGeminiInDrive(ev.event_id)}
                    >
                      {geminiProbeLoading || processingRef.current.has(ev.event_id)
                        ? 'Fetching & analyzing…'
                        : 'Fetch from Google Drive (host must Allow in Meet)'}
                    </Button>
                  </Box>
                  {geminiProbe && (
                    <Box sx={{ mt: 1.5 }}>
                      {geminiProbe.gemini_notes_in_drive ? (
                        <Alert severity="success" sx={{ py: 0.5 }}>
                          Gemini notes found in Google Drive
                          {geminiProbe.sources?.drive?.gemini_notes_count
                            ? ` (${geminiProbe.sources.drive.gemini_notes_count} doc(s))`
                            : ''}
                        </Alert>
                      ) : geminiProbe.meet_api_transcript_ready ? (
                        <Alert severity="success" sx={{ py: 0.5 }}>
                          Meet transcript in Drive — host must Allow in the Meet agent, then fetch this meeting only.
                        </Alert>
                      ) : geminiProbe.stored_in_drive ? (
                        <Alert severity="info" sx={{ py: 0.5 }}>
                          Drive doc found (check type below)
                        </Alert>
                      ) : (
                        <Alert severity="warning" sx={{ py: 0.5 }}>
                          {geminiProbe.reason || 'Not in Drive yet — enable Take notes for me, wait 5–15 min'}
                        </Alert>
                      )}
                      {geminiProbe.sources?.drive?.candidates?.slice(0, 3).map((c) => (
                        <Typography key={c.drive_file_id} variant="caption" sx={{ display: 'block', mt: 0.5 }}>
                          {c.artifact_type}: {c.drive_file_name}
                          {c.drive_link ? (
                            <>
                              {' · '}
                              <a href={c.drive_link} target="_blank" rel="noreferrer">Open in Drive</a>
                            </>
                          ) : null}
                        </Typography>
                      ))}
                      {geminiProbe.hint && !geminiProbe.meet_api_transcript_ready && !geminiProbe.gemini_notes_in_drive && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                          {geminiProbe.hint}
                        </Typography>
                      )}
                    </Box>
                  )}
                </Box>
              );
            })()}
            {detail && (
              <>
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
                  {normalizeMeetingTitle(detail.title, detail.title || selectedId || '')}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    maxHeight: 360,
                    overflow: 'auto',
                    p: 1.5,
                    bgcolor: '#f5f7ff',
                    borderRadius: 1,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {detail.transcript || '(empty)'}
                </Typography>
                <IntelligencePanel
                  data={signals}
                  loading={signalsLoading}
                  emailStatus={emailStatus}
                  onRunGemini={(force) => {
                    if (!selectedId) return;
                    const ing = ingestByMeeting(selectedId);
                    if (ing) loadSignalsForIngest(ing.ingest_id, selectedId, force);
                  }}
                  onSendEmail={() => {
                    if (!selectedId) return;
                    const ing = ingestByMeeting(selectedId);
                    if (ing) sendHostEmail(ing.ingest_id, true);
                  }}
                />
              </>
            )}
            </Box>
          </CardContent>
        </Card>
      </Box>

      <Card elevation={1} sx={{ mt: 3 }}>
        <CardContent sx={{ pb: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
            Recent ingests (BigQuery L0)
          </Typography>
          <Box
            sx={{
              maxHeight: { xs: 200, sm: 240 },
              overflowY: 'auto',
              pr: 0.5,
              '&::-webkit-scrollbar': { width: 8 },
              '&::-webkit-scrollbar-thumb': { bgcolor: 'action.disabled', borderRadius: 4 },
            }}
          >
          <List dense disablePadding>
            {ingests
              .filter((i) => i.source !== 'diagnostic-script')
              .filter((i) => viewerCanSeeIngest(i, resolveUserEmail(email)))
              .slice(0, 20)
              .map((i) => (
                <ListItem key={i.ingest_id} disablePadding>
                  <ListItemButton onClick={() => selectMeeting(i.meeting_id)}>
                    <ListItemText
                      primary={normalizeMeetingTitle(i.title, i.title || i.meeting_id)}
                      secondary={`${i.source} · ${new Date(i.received_at).toLocaleString()}`}
                    />
                  </ListItemButton>
                </ListItem>
              ))}
          </List>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
