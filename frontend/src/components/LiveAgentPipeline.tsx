import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  LinearProgress,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import { getLiveAgentStatus, getMeetingSession, LiveSessionState, PipelineStep } from '../api';

const POLL_MS = 2000;

type StepStatus = PipelineStep['status'];

function stepIcon(status: StepStatus) {
  if (status === 'done' || status === 'skipped') {
    return <CheckCircleIcon sx={{ fontSize: 16 }} color={status === 'done' ? 'success' : 'disabled'} />;
  }
  if (status === 'active') {
    return (
      <AutorenewIcon
        sx={{
          fontSize: 16,
          color: 'primary.main',
          '@keyframes nwSpin': { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },
          animation: 'nwSpin 1s linear infinite',
        }}
      />
    );
  }
  if (status === 'error') {
    return <RadioButtonUncheckedIcon sx={{ fontSize: 16, color: 'error.main' }} />;
  }
  return <RadioButtonUncheckedIcon sx={{ fontSize: 16, color: 'disabled' }} />;
}

function phaseLabel(phase: LiveSessionState['phase']) {
  if (phase === 'listening') return 'Capturing transcript…';
  if (phase === 'finalizing') return 'Processing meeting…';
  if (phase === 'complete') return 'Pipeline complete';
  return 'Waiting for Live Agent';
}

interface LiveAgentPipelineProps {
  meetingIds?: string[];
  onComplete?: () => void;
}

export default function LiveAgentPipeline({ meetingIds = [], onComplete }: LiveAgentPipelineProps) {
  const [session, setSession] = useState<LiveSessionState | null>(null);
  const [liveTranscript, setLiveTranscript] = useState('');
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await getLiveAgentStatus();
        const sessions: LiveSessionState[] = res.data?.sessions || [];
        if (cancelled) return;

        const ids = meetingIds.filter(Boolean);
        let match =
          sessions.find((s) => ids.includes(s.meeting_id)) ||
          sessions[0] ||
          null;

        if (!match && ids.length) {
          const byId = sessions.find((s) =>
            ids.some((id) => s.meeting_id.includes(id) || id.includes(s.meeting_id))
          );
          if (byId) match = byId;
        }

        if (!match && ids.length) {
          for (const id of ids) {
            try {
              const sess = await getMeetingSession(id);
              if (cancelled) break;
              if (sess.data?.live_state) {
                match = sess.data.live_state as LiveSessionState;
                break;
              }
            } catch {
              /* optional */
            }
          }
        }

        setSession(match);

        const idsToFetch = match?.meeting_id ? [match.meeting_id, ...ids] : ids;
        const uniqueIds = Array.from(new Set(idsToFetch.filter(Boolean)));
        for (const id of uniqueIds) {
          try {
            const sess = await getMeetingSession(id);
            if (cancelled) break;
            const t = sess.data?.is_draft
              ? sess.data.transcript
              : match?.phase === 'complete'
                ? sess.data?.archived_transcript || sess.data?.transcript
                : '';
            if (t) {
              setLiveTranscript(t);
              break;
            }
          } catch {
            /* optional */
          }
        }

        if (match?.phase === 'complete' && !completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current?.();
        }
        if (match?.phase !== 'complete') {
          completedRef.current = false;
        }
      } catch {
        /* backend unavailable */
      }
    };

    poll();
    const t = window.setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [meetingIds.join('|')]);

  const showCard = session && session.phase !== 'idle';
  if (!showCard) {
    return (
      <Card elevation={2} sx={{ mb: 3, bgcolor: '#f8f9fa' }}>
        <CardContent>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 0.5 }}>
            Automatic pipeline
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Start the Live Agent in Google Meet (extension). Progress appears here automatically.
          </Typography>
        </CardContent>
      </Card>
    );
  }

  const pipeline = session.pipeline || [];
  const progress = session.progress ?? 0;

  return (
    <Card elevation={2} sx={{ mb: 3 }}>
      <CardContent>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'primary.main' }}>
          Live Agent — automatic flow
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {session.title || session.meeting_id} · {phaseLabel(session.phase)}
        </Typography>

        <LinearProgress
          variant="determinate"
          value={progress}
          sx={{ mb: 2, height: 8, borderRadius: 999 }}
        />

        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
          {pipeline.map((s) => {
            const color =
              s.status === 'done'
                ? 'success.main'
                : s.status === 'active'
                  ? 'primary.main'
                  : s.status === 'error'
                    ? 'error.main'
                    : 'text.secondary';
            return (
              <Box
                component="li"
                key={s.step}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  py: 0.4,
                  fontSize: 13,
                  color,
                  fontWeight: s.status === 'active' ? 600 : 400,
                }}
              >
                {stepIcon(s.status)}
                <Box>
                  {s.label}
                  {s.step === 'notifications' && s.status === 'done' && s.delivered != null && s.delivered > 0 && (
                    <Typography component="span" variant="caption" sx={{ ml: 0.5, opacity: 0.85 }}>
                      — sent to {s.recipients?.length ? `${s.recipients.length} attendee(s)` : (s.email || 'attendees')}
                    </Typography>
                  )}
                  {s.step === 'notifications' && s.status === 'done' && s.reason && (
                    <Typography component="span" variant="caption" sx={{ ml: 0.5, opacity: 0.85 }}>
                      — {s.reason}
                    </Typography>
                  )}
                  {s.reason && s.status === 'skipped' && (
                    <Typography component="span" variant="caption" sx={{ ml: 0.5, opacity: 0.85 }}>
                      ({s.reason})
                    </Typography>
                  )}
                  {s.reason && s.status === 'error' && (
                    <Typography component="span" variant="caption" sx={{ ml: 0.5, opacity: 0.85 }}>
                      — {s.reason}
                    </Typography>
                  )}
                </Box>
              </Box>
            );
          })}
        </Box>

        {liveTranscript && (
          <Typography
            variant="body2"
            sx={{
              mt: 1.5,
              p: 1.5,
              bgcolor: '#f5f5f5',
              borderRadius: 1,
              maxHeight: 120,
              overflow: 'auto',
              fontSize: 12,
              whiteSpace: 'pre-wrap',
            }}
          >
            {liveTranscript.length > 600 ? `…${liveTranscript.slice(-600)}` : liveTranscript}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}
