/**
 * Auto-fetch Meet / Gemini notes from Google (no manual copy).
 * Tries: Calendar attachments → Drive (Gemini notes) → Meet API transcript → Gmail
 */
const { getValidAccessToken } = require('./googleOAuth');
const { extractMeetCode, exportDriveFileAsText, driveSearch } = require('./googleNativeMeet');
const { resolveHostDriveFetchPlan } = require('./calendarRoster');

const GEMINI_DOC_NAME_PATTERNS = [
  'notes by gemini',
  'gemini notes',
  'take notes for me',
  'meeting notes',
  'meet notes',
];

function classifyDriveArtifact(name = '') {
  const n = String(name).toLowerCase();
  if (GEMINI_DOC_NAME_PATTERNS.some((p) => n.includes(p)) || n.includes('gemini')) {
    return 'gemini_notes';
  }
  if (n.includes('transcript') || n.includes('meet recording')) {
    return 'meet_transcript';
  }
  return 'google_doc';
}

function buildDriveSearchQueries({ meetCode, title }) {
  const safeTitle = title ? title.replace(/'/g, "\\'") : '';
  const queries = [];
  if (meetCode) {
    queries.push(
      `mimeType='application/vnd.google-apps.document' and fullText contains '${meetCode}' and trashed=false`
    );
  }
  if (safeTitle) {
    queries.push(
      `mimeType='application/vnd.google-apps.document' and name contains '${safeTitle}' and trashed=false`
    );
    queries.push(
      `(mimeType='application/vnd.google-apps.document') and (name contains 'Notes' or name contains 'Gemini') and name contains '${safeTitle}' and trashed=false`
    );
  }
  if (meetCode) {
    queries.push(
      `(mimeType='application/vnd.google-apps.document') and (name contains 'Gemini' or name contains 'Meet notes' or name contains 'Notes by Gemini' or name contains 'Meeting notes' or name contains 'Take notes') and fullText contains '${meetCode}' and trashed=false`
    );
  }
  queries.push(
    `mimeType='application/vnd.google-apps.document' and (name contains 'Gemini' or name contains 'Meet notes' or name contains 'Notes by Gemini' or name contains 'Meeting notes' or name contains 'Take notes') and trashed=false`
  );
  return queries;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function extractDocIdsFromText(text = '') {
  const ids = new Set();
  const patterns = [
    /docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/g,
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(text)) !== null) ids.add(m[1]);
  }
  return [...ids];
}

async function fetchCalendarEvent(accessToken, eventId) {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Calendar event fetch failed');
  return data;
}

async function tryExportDoc(accessToken, fileId, meta) {
  try {
    const transcript = await exportDriveFileAsText(accessToken, fileId);
    if (transcript && transcript.trim().length >= 50) {
      return { found: true, transcript: transcript.trim(), ...meta };
    }
  } catch (_) {
    /* try next */
  }
  return null;
}

/** Calendar event attachments + links in description */
async function fetchFromCalendarEvent(accessToken, eventId) {
  const event = await fetchCalendarEvent(accessToken, eventId);
  const candidates = [];

  for (const att of event.attachments || []) {
    if (att.fileId) candidates.push({ fileId: att.fileId, name: att.title, source: 'calendar-attachment' });
  }

  const docIds = extractDocIdsFromText(event.description || '');
  for (const id of docIds) {
    candidates.push({ fileId: id, name: 'from-description', source: 'calendar-description-link' });
  }

  for (const c of candidates) {
    const hit = await tryExportDoc(accessToken, c.fileId, {
      source: `google-${c.source}`,
      drive_file_name: c.name,
    });
    if (hit) return hit;
  }
  return { found: false, step: 'calendar' };
}

/** List Drive docs that may be Gemini notes / Meet transcripts (no export). */
async function listDriveGeminiCandidates(accessToken, { meetLink, title, afterISO, limit = 15 }) {
  const meetCode = extractMeetCode(meetLink);
  const afterMs = afterISO ? new Date(afterISO).getTime() - 3600000 : Date.now() - 7 * 86400000;
  const seen = new Set();
  const candidates = [];

  for (const q of buildDriveSearchQueries({ meetCode, title })) {
    const files = await driveSearch(accessToken, q);
    for (const f of files) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      const createdMs = new Date(f.createdTime).getTime();
      const recentEnough = createdMs >= afterMs;
      candidates.push({
        drive_file_id: f.id,
        drive_file_name: f.name,
        drive_link: f.webViewLink,
        created_at: f.createdTime,
        artifact_type: classifyDriveArtifact(f.name),
        recent_enough: recentEnough,
        meet_code: meetCode,
      });
      if (candidates.length >= limit) break;
    }
    if (candidates.length >= limit) break;
  }

  return {
    found: candidates.some((c) => c.recent_enough),
    candidates,
    gemini_notes: candidates.filter((c) => c.artifact_type === 'gemini_notes'),
    meet_transcripts: candidates.filter((c) => c.artifact_type === 'meet_transcript'),
  };
}

/** Drive: Gemini notes, Meet notes, meet code, title */
async function fetchFromDriveSearch(accessToken, { meetLink, title, afterISO }) {
  const meetCode = extractMeetCode(meetLink);
  const listed = await listDriveGeminiCandidates(accessToken, { meetLink, title, afterISO });
  const afterMs = afterISO ? new Date(afterISO).getTime() - 3600000 : Date.now() - 172800000;

  const ordered = [
    ...listed.gemini_notes,
    ...listed.meet_transcripts,
    ...listed.candidates,
  ].filter((c, i, arr) => arr.findIndex((x) => x.drive_file_id === c.drive_file_id) === i);

  for (const c of ordered) {
    if (new Date(c.created_at).getTime() < afterMs) continue;
    const hit = await tryExportDoc(accessToken, c.drive_file_id, {
      source: c.artifact_type === 'gemini_notes'
        ? 'google-drive-gemini-notes'
        : c.artifact_type === 'meet_transcript'
          ? 'google-drive-meet-transcript'
          : 'google-drive-gemini-or-meet-notes',
      artifact_type: c.artifact_type,
      drive_file_name: c.drive_file_name,
      drive_link: c.drive_link,
      meet_code: meetCode,
    });
    if (hit) return hit;
  }
  return { found: false, step: 'drive', drive_candidates: listed.candidates };
}

/** Meet API v2 transcripts (Workspace) */
async function fetchFromMeetApi(accessToken, { meetLink, afterISO }) {
  const meetCode = extractMeetCode(meetLink);
  if (!meetCode) return { found: false, step: 'meet-api' };

  const res = await fetch(
    'https://meet.googleapis.com/v2/conferenceRecords?pageSize=25',
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = await res.json();
  if (!res.ok) return { found: false, step: 'meet-api', error: data.error?.message };

  const records = data.conferenceRecords || [];
  const afterMs = afterISO ? new Date(afterISO).getTime() - 7200000 : 0;

  for (const rec of records) {
    const start = rec.startTime ? new Date(rec.startTime).getTime() : 0;
    if (afterMs && start < afterMs) continue;

    const tRes = await fetch(
      `https://meet.googleapis.com/v2/${rec.name}/transcripts`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const tData = await tRes.json();
    if (!tRes.ok) continue;

    for (const tr of tData.transcripts || []) {
      const eRes = await fetch(
        `https://meet.googleapis.com/v2/${tr.name}/entries?pageSize=100`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const eData = await eRes.json();
      if (!eRes.ok) continue;

      const lines = (eData.transcriptEntries || [])
        .map((e) => e.text || '')
        .filter(Boolean);
      const transcript = lines.join('\n').trim();
      if (transcript.length >= 50) {
        return {
          found: true,
          transcript,
          source: 'google-meet-api-transcript',
          conference_record: rec.name,
        };
      }
    }
  }
  return { found: false, step: 'meet-api' };
}

/** Gmail: "Gemini notes" / meeting summary emails */
async function fetchFromGmail(accessToken, { title, afterISO }) {
  const afterSec = Math.floor(
    (afterISO ? new Date(afterISO).getTime() : Date.now() - 86400000) / 1000
  );
  const q = [
    'newer_than:2d',
    title ? `subject:(${title})` : '',
    '(gemini OR "meeting notes" OR transcript OR "Google Meet")',
  ]
    .filter(Boolean)
    .join(' ');

  const params = new URLSearchParams({ q, maxResults: '5' });
  const listRes = await fetch(
    `https://www.googleapis.com/gmail/v1/users/me/messages?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const listData = await listRes.json();
  if (!listRes.ok) {
    return { found: false, step: 'gmail', error: listData.error?.message };
  }

  for (const msg of listData.messages || []) {
    const msgRes = await fetch(
      `https://www.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const msgData = await msgRes.json();
    if (!msgRes.ok) continue;

    const parts = msgData.payload?.parts || [msgData.payload];
    for (const part of flattenParts(parts)) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        const text = Buffer.from(part.body.data, 'base64').toString('utf8');
        if (text.length >= 50) {
          return {
            found: true,
            transcript: text.trim(),
            source: 'google-gmail-gemini-notes',
            gmail_message_id: msg.id,
          };
        }
      }
    }

    const docIds = extractDocIdsFromText(JSON.stringify(msgData));
    for (const fileId of docIds) {
      const hit = await tryExportDoc(accessToken, fileId, {
        source: 'google-gmail-doc-link',
      });
      if (hit) return hit;
    }
  }
  return { found: false, step: 'gmail' };
}

function flattenParts(parts, out = []) {
  if (!parts) return out;
  for (const p of parts) {
    if (p.parts) flattenParts(p.parts, out);
    else out.push(p);
  }
  return out;
}

/**
 * Try all Google sources in order (no manual copy).
 */
async function autoFetchTranscript(email, opts = {}) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) {
    return {
      found: false,
      reason: 'Calendar not connected. Run /api/auth/google/start',
    };
  }

  const { meeting_id, meet_link, title, meeting_end_at, meeting_only = false } = opts;
  const steps = [];

  // Host-consented path: this meeting only — Calendar attachment → Drive (scoped) → Meet API.
  // Skips broad Gmail scan. Used after host clicks Allow in the Meet agent.
  if (meeting_only) {
    if (meeting_id) {
      const cal = await fetchFromCalendarEvent(accessToken, meeting_id);
      steps.push({ step: 'calendar', found: cal.found });
      if (cal.found) return { ...cal, steps_tried: steps, meeting_only: true };
    }

    const drive = await fetchFromDriveSearch(accessToken, {
      meetLink: meet_link,
      title,
      afterISO: meeting_end_at,
    });
    steps.push({ step: 'drive', found: drive.found });
    if (drive.found) return { ...drive, steps_tried: steps, meeting_only: true };

    const meet = await fetchFromMeetApi(accessToken, {
      meetLink: meet_link,
      afterISO: meeting_end_at,
    });
    steps.push({ step: 'meet-api', found: meet.found, error: meet.error });
    if (meet.found) return { ...meet, steps_tried: steps, meeting_only: true };

    return {
      found: false,
      steps_tried: steps,
      meeting_only: true,
      reason:
        'Gemini notes / transcript not in Google Drive yet for this meeting. ' +
        'Enable Take notes for me in Meet, end the call, wait 5–15 min, then fetch again.',
    };
  }

  if (meeting_id) {
    const cal = await fetchFromCalendarEvent(accessToken, meeting_id);
    steps.push({ step: 'calendar', found: cal.found });
    if (cal.found) return { ...cal, steps_tried: steps };
  }

  const drive = await fetchFromDriveSearch(accessToken, {
    meetLink: meet_link,
    title,
    afterISO: meeting_end_at,
  });
  steps.push({ step: 'drive', found: drive.found });
  if (drive.found) return { ...drive, steps_tried: steps };

  const meet = await fetchFromMeetApi(accessToken, {
    meetLink: meet_link,
    afterISO: meeting_end_at,
  });
  steps.push({ step: 'meet-api', found: meet.found, error: meet.error });
  if (meet.found) return { ...meet, steps_tried: steps };

  const gmail = await fetchFromGmail(accessToken, { title, afterISO: meeting_end_at });
  steps.push({ step: 'gmail', found: gmail.found, error: gmail.error });
  if (gmail.found) return { ...gmail, steps_tried: steps };

  return {
    found: false,
    steps_tried: steps,
    reason:
      'No notes found yet. Use Gemini notes in Meet, wait 5–15 min after call, then call auto-ingest again. ' +
      'Ensure Gmail API scope: re-run /api/auth/google/start',
  };
}

async function autoFetchWithRetry(email, opts, { attempts = 6, delayMs = 60000 } = {}) {
  let last = null;
  for (let i = 0; i < attempts; i++) {
    last = await autoFetchTranscript(email, opts);
    if (last.found) {
      return { ...last, attempt: i + 1, polled: true };
    }
    if (i < attempts - 1) await sleep(delayMs);
  }
  return { ...last, attempt: attempts, polled: true };
}

/**
 * Fetch transcript from the meeting host's Drive first (whoever created the Meet),
 * then fall back to other connected OAuth accounts.
 */
async function autoFetchTranscriptForMeeting(calendarEmail, opts = {}) {
  const { meeting_id, meet_link, title, meeting_only = false } = opts;
  const plan = await resolveHostDriveFetchPlan({
    calendarEmail,
    eventId: meeting_id,
    meetLink: meet_link,
    title,
  });
  const emails = plan.tryOrder.length ? plan.tryOrder : [calendarEmail].filter(Boolean);

  let last = null;
  for (const driveEmail of emails) {
    const result = await autoFetchTranscript(driveEmail, { ...opts, meeting_only });
    last = result;
    if (result.found) {
      return {
        ...result,
        drive_account: driveEmail,
        host_email: plan.hostEmail,
        drive_accounts_tried: emails,
      };
    }
  }

  return {
    ...(last || { found: false, reason: 'no_connected_drive_account' }),
    host_email: plan.hostEmail,
    drive_accounts_tried: emails,
  };
}

async function autoFetchWithRetryForMeeting(calendarEmail, opts, { attempts = 6, delayMs = 60000 } = {}) {
  let last = null;
  for (let i = 0; i < attempts; i++) {
    last = await autoFetchTranscriptForMeeting(calendarEmail, opts);
    if (last.found) {
      return { ...last, attempt: i + 1, polled: true };
    }
    if (i < attempts - 1) await sleep(delayMs);
  }
  return { ...last, attempt: attempts, polled: true };
}

/** Probe all Google sources — detect Gemini notes / transcripts without ingesting. */
async function probeGeminiArtifacts(email, opts = {}) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) {
    return {
      connected: false,
      stored_in_drive: false,
      reason: 'Calendar/Drive not connected. Run /api/auth/google/start',
    };
  }

  const { meeting_id, meet_link, title, meeting_end_at } = opts;
  const report = {
    connected: true,
    email,
    meeting_id: meeting_id || null,
    meet_link: meet_link || null,
    meet_code: extractMeetCode(meet_link) || null,
    title: title || null,
    stored_in_drive: false,
    gemini_notes_in_drive: false,
    meet_transcript_in_drive: false,
    meet_api_transcript_ready: false,
    gmail_notes_found: false,
    calendar_attachment_found: false,
    recommended_source: null,
    sources: {},
  };

  if (meeting_id) {
    try {
      const cal = await fetchFromCalendarEvent(accessToken, meeting_id);
      report.sources.calendar = {
        found: cal.found,
        source: cal.source || null,
        drive_file_name: cal.drive_file_name || null,
        drive_link: cal.drive_link || null,
      };
      if (cal.found) {
        report.calendar_attachment_found = true;
        report.stored_in_drive = true;
        report.recommended_source = cal.source;
      }
    } catch (err) {
      report.sources.calendar = { found: false, error: err.message };
    }
  }

  const drive = await listDriveGeminiCandidates(accessToken, {
    meetLink: meet_link,
    title,
    afterISO: meeting_end_at,
  });
  report.sources.drive = {
    found: drive.found,
    total_candidates: drive.candidates.length,
    gemini_notes_count: drive.gemini_notes.length,
    meet_transcript_count: drive.meet_transcripts.length,
    candidates: drive.candidates,
  };
  if (drive.gemini_notes.length) {
    report.gemini_notes_in_drive = true;
    report.stored_in_drive = true;
    if (!report.recommended_source) {
      report.recommended_source = 'google-drive-gemini-notes';
    }
  }
  if (drive.meet_transcripts.length) {
    report.meet_transcript_in_drive = true;
    report.stored_in_drive = true;
  }

  const meetCode = extractMeetCode(meet_link);
  if (meetCode) {
    const meetRes = await fetch(
      'https://meet.googleapis.com/v2/conferenceRecords?pageSize=25',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const meetData = await meetRes.json();
    const records = meetRes.ok ? (meetData.conferenceRecords || []) : [];
    const afterMs = meeting_end_at ? new Date(meeting_end_at).getTime() - 7200000 : 0;
    const transcriptRecords = [];

    for (const rec of records) {
      const start = rec.startTime ? new Date(rec.startTime).getTime() : 0;
      if (afterMs && start < afterMs) continue;
      const tRes = await fetch(
        `https://meet.googleapis.com/v2/${rec.name}/transcripts`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const tData = await tRes.json();
      const transcripts = tRes.ok ? (tData.transcripts || []) : [];
      if (transcripts.length) {
        transcriptRecords.push({
          conference_record: rec.name,
          start_time: rec.startTime,
          end_time: rec.endTime,
          transcript_count: transcripts.length,
        });
      }
    }

    report.sources.meet_api = {
      available: meetRes.ok,
      error: meetRes.ok ? null : meetData.error?.message,
      conference_records: records.length,
      records_with_transcripts: transcriptRecords.length,
      transcripts: transcriptRecords,
    };
    if (transcriptRecords.length) {
      report.meet_api_transcript_ready = true;
      if (!report.recommended_source) {
        report.recommended_source = 'google-meet-api-transcript';
      }
    }
  } else {
    report.sources.meet_api = { available: false, error: 'meet_link required for Meet API probe' };
  }

  const gmail = await fetchFromGmail(accessToken, { title, afterISO: meeting_end_at });
  report.sources.gmail = {
    found: gmail.found,
    source: gmail.source || null,
    error: gmail.error || null,
  };
  if (gmail.found) {
    report.gmail_notes_found = true;
    if (!report.recommended_source) report.recommended_source = gmail.source;
  }

  if (!report.stored_in_drive && !report.meet_api_transcript_ready && !report.gmail_notes_found) {
    report.reason =
      'No Gemini notes or transcript found yet. Host must enable "Take notes for me" during the call, then wait 5–15 min after end.';
    report.hint =
      'Re-run this check with poll, or use POST /api/meetings/agent/auto-ingest with poll:true';
  } else {
    report.reason = null;
    report.hint = report.recommended_source
      ? 'Host must Allow GDrive fetch in the Meet agent, then click Fetch from Drive for this meeting only.'
      : null;
  }

  return report;
}

function formatMeetCode(code) {
  if (!code) return null;
  const raw = String(code).toLowerCase();
  if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(raw)) return raw;
  const c = raw.replace(/[^a-z]/g, '');
  if (c.length === 10) return `${c.slice(0, 3)}-${c.slice(3, 7)}-${c.slice(7, 10)}`;
  return raw;
}

/** Fetch a single conference record and resolve meet code from its space. */
async function fetchConferenceRecord(accessToken, conferenceRecordName) {
  const res = await fetch(`https://meet.googleapis.com/v2/${conferenceRecordName}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!res.ok) {
    return {
      name: conferenceRecordName,
      meet_code: null,
      space: null,
      start_time: null,
      end_time: null,
      error: data.error?.message,
    };
  }

  let meet_code = null;
  if (data.space) {
    const spaceRes = await fetch(`https://meet.googleapis.com/v2/${data.space}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const spaceData = await spaceRes.json();
    if (spaceRes.ok) {
      meet_code = formatMeetCode(spaceData.meetingCode);
    }
  }

  return {
    name: conferenceRecordName,
    meet_code,
    space: data.space || null,
    start_time: data.startTime || null,
    end_time: data.endTime || null,
  };
}

/** Pull transcript text from Meet API transcript resource (entries or Docs export). */
async function fetchTranscriptByResourceName(accessToken, transcriptResourceName) {
  const res = await fetch(`https://meet.googleapis.com/v2/${transcriptResourceName}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!res.ok) {
    return { found: false, error: data.error?.message };
  }

  const docRef = data.docsDestination?.document || data.docsDestination?.exportUri;
  if (docRef) {
    const docId = String(docRef).match(/[a-zA-Z0-9_-]{20,}/)?.[0];
    if (docId) {
      const hit = await tryExportDoc(accessToken, docId, {
        source: 'google-meet-api-docs-destination',
        drive_file_name: 'meet-transcript-doc',
      });
      if (hit) return { found: true, transcript: hit.transcript, source: hit.source };
    }
  }

  const lines = [];
  let pageToken = null;
  do {
    const params = new URLSearchParams({ pageSize: '200' });
    if (pageToken) params.set('pageToken', pageToken);
    const eRes = await fetch(
      `https://meet.googleapis.com/v2/${transcriptResourceName}/entries?${params}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const eData = await eRes.json();
    if (!eRes.ok) break;
    for (const e of eData.transcriptEntries || []) {
      if (e.text) lines.push(e.text);
    }
    pageToken = eData.nextPageToken || null;
  } while (pageToken);

  const transcript = lines.join('\n').trim();
  if (transcript.length >= 50) {
    return { found: true, transcript, source: 'google-meet-api-transcript' };
  }

  return { found: false, error: 'transcript_entries_empty' };
}

module.exports = {
  autoFetchTranscript,
  autoFetchWithRetry,
  autoFetchTranscriptForMeeting,
  autoFetchWithRetryForMeeting,
  probeGeminiArtifacts,
  listDriveGeminiCandidates,
  classifyDriveArtifact,
  fetchConferenceRecord,
  fetchTranscriptByResourceName,
  extractMeetCode,
};
