import React, { useCallback, useEffect, useRef, useState } from 'react';

import { Alert, Box, Button, TextField, Typography } from '@mui/material';

import MicIcon from '@mui/icons-material/Mic';

import StopIcon from '@mui/icons-material/Stop';

import { getMeetingSession, setAgentSessionStatus, syncMeetingSession } from '../api';



interface MeetLiveAgentProps {
  meetingId: string;
  title?: string;
  email?: string;
  meetLink?: string;
  host?: { email: string; name?: string; role?: string };
  participants?: Array<{ email: string; name?: string; role?: string }>;
  organizerEmail?: string;
  onSynced?: () => void;
  onFinalized?: (ingestId: string) => void;
}



type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;



interface SpeechRecognitionInstance extends EventTarget {

  continuous: boolean;

  interimResults: boolean;

  lang: string;

  start: () => void;

  stop: () => void;

  onresult: ((ev: SpeechRecognitionEvent) => void) | null;

  onerror: ((ev: { error: string }) => void) | null;

  onend: (() => void) | null;

}



interface SpeechRecognitionEvent {

  resultIndex: number;

  results: { length: number; [i: number]: { isFinal: boolean; 0: { transcript: string } } };

}



function getSpeechRecognition(): SpeechRecognitionCtor | null {

  const w = window as unknown as {

    SpeechRecognition?: SpeechRecognitionCtor;

    webkitSpeechRecognition?: SpeechRecognitionCtor;

  };

  return w.SpeechRecognition || w.webkitSpeechRecognition || null;

}



const SYNC_INTERVAL_MS = 8000;

const DEBOUNCE_MS = 2500;



export default function MeetLiveAgent({
  meetingId,
  title,
  email,
  meetLink,
  host,
  participants,
  organizerEmail,
  onSynced,
  onFinalized,
}: MeetLiveAgentProps) {

  const [listening, setListening] = useState(false);

  const [transcript, setTranscript] = useState('');

  const [error, setError] = useState('');



  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const fullTextRef = useRef('');

  const listeningRef = useRef(false);

  const syncTimerRef = useRef<number | null>(null);

  const debounceRef = useRef<number | null>(null);

  const freshSessionRef = useRef(false);

  const lastSavedRef = useRef('');



  const meetingName = title || meetingId || 'Meeting';



  const loadExisting = useCallback(async () => {

    if (!meetingId) return;

    try {

      const res = await getMeetingSession(meetingId);

      if (res.data?.is_draft && res.data?.transcript && listeningRef.current) {

        fullTextRef.current = res.data.transcript;

        setTranscript(res.data.transcript);

        lastSavedRef.current = res.data.transcript;

      }

    } catch {

      /* no prior session */

    }

  }, [meetingId]);



  useEffect(() => {

    loadExisting();

  }, [loadExisting]);



  const pushToServer = useCallback(

    async (opts: { finalize?: boolean; listening?: boolean; newSession?: boolean }) => {

      if (!meetingId) return;

      const text = fullTextRef.current.trim();

      const useNewSession = !!opts.newSession;



      if (!text && !opts.finalize && !opts.listening && !useNewSession) return;

      if (!opts.finalize && text === lastSavedRef.current && !useNewSession) return;



      const res = await syncMeetingSession({
        meeting_id: meetingId,
        transcript: text,
        title,
        email,
        meet_link: meetLink,
        host,
        participants,
        organizer_email: organizerEmail || host?.email,
        finalize: opts.finalize,
        extract_signals: opts.finalize,
        agent_phase: opts.listening ? 'listening' : undefined,
        new_session: useNewSession,
      });



      if (useNewSession) freshSessionRef.current = false;

      if (res.data?.status !== 'skipped') {

        lastSavedRef.current = text;

      }



      onSynced?.();

      if (opts.finalize && res.data?.ingest_id) {

        onFinalized?.(res.data.ingest_id);

      }

      return res.data;

    },

    [meetingId, title, email, meetLink, host, participants, organizerEmail, onSynced, onFinalized]

  );



  const scheduleSave = useCallback(() => {

    if (debounceRef.current) window.clearTimeout(debounceRef.current);

    debounceRef.current = window.setTimeout(() => {

      if (!listeningRef.current) return;

      pushToServer({ newSession: freshSessionRef.current }).catch((e) => setError(String(e.message)));

    }, DEBOUNCE_MS);

  }, [pushToServer]);



  const startSyncTimer = useCallback(() => {

    if (syncTimerRef.current) window.clearInterval(syncTimerRef.current);

    syncTimerRef.current = window.setInterval(() => {

      pushToServer({ newSession: freshSessionRef.current }).catch((e) => setError(String(e.message)));

    }, SYNC_INTERVAL_MS);

  }, [pushToServer]);



  const stopSyncTimer = useCallback(() => {

    if (syncTimerRef.current) {

      window.clearInterval(syncTimerRef.current);

      syncTimerRef.current = null;

    }

    if (debounceRef.current) {

      window.clearTimeout(debounceRef.current);

      debounceRef.current = null;

    }

  }, []);



  const runFinalizePipeline = useCallback(async () => {

    try {

      await setAgentSessionStatus({

        meeting_id: meetingId,

        agent_phase: 'finalizing',

        title,

        email,

      });

      await pushToServer({ finalize: true, newSession: freshSessionRef.current });

      freshSessionRef.current = false;

      setError('');

    } catch (e) {

      setError(String(e));

    }

  }, [meetingId, title, email, pushToServer]);



  const startRecognition = useCallback(() => {

    const Ctor = getSpeechRecognition();

    if (!Ctor) {

      setError('Use Chrome or Edge.');

      return;

    }



    freshSessionRef.current = true;

    lastSavedRef.current = '';

    fullTextRef.current = '';

    setTranscript('');



    const rec = new Ctor();

    rec.continuous = true;

    rec.interimResults = true;

    rec.lang = 'en-US';



    rec.onresult = (event: SpeechRecognitionEvent) => {

      let interim = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {

        const r = event.results[i];

        const piece = r[0].transcript;

        if (r.isFinal) {

          fullTextRef.current += (fullTextRef.current ? ' ' : '') + piece.trim();

        } else {

          interim += piece;

        }

      }

      setTranscript(fullTextRef.current + (interim ? ` ${interim}` : ''));

      scheduleSave();

    };



    rec.onerror = (ev) => {

      if (ev.error !== 'aborted' && ev.error !== 'no-speech') {

        setError(`Microphone: ${ev.error}`);

      }

    };



    rec.onend = () => {

      if (listeningRef.current) {

        try {

          rec.start();

        } catch {

          /* restart throttled */

        }

      }

    };



    recognitionRef.current = rec;

    try {

      rec.start();

      listeningRef.current = true;

      setListening(true);

      setError('');

      setAgentSessionStatus({

        meeting_id: meetingId,

        agent_phase: 'listening',

        title,

        email,

      }).catch(() => {});

      pushToServer({ listening: true, newSession: true }).catch(() => {});

      startSyncTimer();

    } catch {

      setError('Allow microphone access.');

    }

  }, [meetingId, title, email, pushToServer, startSyncTimer, scheduleSave]);



  const handleStart = () => {

    if (!meetingId) {

      setError('Select a meeting first.');

      return;

    }

    startRecognition();

  };



  const handleStop = async () => {

    listeningRef.current = false;

    setListening(false);

    stopSyncTimer();

    recognitionRef.current?.stop();

    recognitionRef.current = null;

    setTranscript(fullTextRef.current);

    await runFinalizePipeline();

  };



  useEffect(() => {

    return () => {

      listeningRef.current = false;

      stopSyncTimer();

      recognitionRef.current?.stop();

    };

  }, [stopSyncTimer]);



  if (!getSpeechRecognition()) {

    return <Alert severity="warning">Use Chrome or Edge for live capture.</Alert>;

  }



  return (

  <></>

  );

}


