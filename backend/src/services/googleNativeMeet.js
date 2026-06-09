/**
 * Google-only passive Meet transcript (no Recall / third parties).
 *
 * How it works:
 * 1. You enable transcript in Meet (Workspace) OR use captions and save notes
 * 2. Workspace saves transcript → Google Drive ("Meet Recordings" folder)
 * 3. This service searches Drive and exports the doc as plain text
 *
 * Consumer @gmail.com: Drive transcript often NOT available — use manual webhook
 * or: record → upload audio to GCS → Cloud Speech-to-Text (also Google-only)
 */
const { getValidAccessToken } = require('./googleOAuth');

function extractMeetCode(meetLink) {
  if (!meetLink) return null;
  const m = meetLink.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  return m ? m[1].toLowerCase() : null;
}

async function driveSearch(accessToken, query) {
  const params = new URLSearchParams({
    q: query,
    pageSize: '20',
    fields: 'files(id,name,createdTime,webViewLink,mimeType)',
  });

  // Drive API: orderBy is invalid when query uses fullText contains
  if (!query.includes('fullText')) {
    params.set('orderBy', 'createdTime desc');
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Drive API search failed');

  const files = data.files || [];
  return files.sort(
    (a, b) => new Date(b.createdTime || 0).getTime() - new Date(a.createdTime || 0).getTime()
  );
}

async function exportDriveFileAsText(accessToken, fileId) {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/plain`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Drive export failed');
  }
  return res.text();
}

/**
 * Find Meet transcript Google Doc in Drive (Workspace meetings with transcript on).
 */
async function fetchTranscriptFromDrive(email, { meetLink, title, afterISO }) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) {
    return {
      found: false,
      reason: 'Calendar not connected. Run /api/auth/google/start (includes Drive scope).',
    };
  }

  const meetCode = extractMeetCode(meetLink);
  const queries = [];

  if (meetCode) {
    queries.push(
      `mimeType='application/vnd.google-apps.document' and fullText contains '${meetCode}' and trashed=false`
    );
  }
  if (title) {
    const safeTitle = title.replace(/'/g, "\\'");
    queries.push(
      `mimeType='application/vnd.google-apps.document' and name contains '${safeTitle}' and trashed=false`
    );
  }
  queries.push(
    `mimeType='application/vnd.google-apps.document' and fullText contains 'transcript' and trashed=false`
  );

  let bestFile = null;
  for (const q of queries) {
    const files = await driveSearch(accessToken, q);
    const docs = files.filter((f) => f.mimeType === 'application/vnd.google-apps.document');
    if (!docs.length) continue;

    if (afterISO) {
      const after = new Date(afterISO).getTime();
      const recent = docs.find((f) => new Date(f.createdTime).getTime() >= after - 3600000);
      if (recent) {
        bestFile = recent;
        break;
      }
    }
    bestFile = docs[0];
    break;
  }

  if (!bestFile) {
    return {
      found: false,
      agent_joined_visible_in_meet: false,
      reason:
        'No Meet transcript document found in Google Drive. ' +
        'For Workspace: host must enable Transcript in Meet during the call. ' +
        'For personal Gmail: Google does not auto-save transcripts to Drive — use manual ingest or Speech-to-Text on a recording.',
      meet_code: meetCode,
    };
  }

  const transcript = await exportDriveFileAsText(accessToken, bestFile.id);
  return {
    found: true,
    agent_joined_visible_in_meet: false,
    note: 'Google-only mode: no bot joins Meet. Transcript came from your Google Drive (Meet transcript doc).',
    source: 'google-drive-meet-transcript',
    drive_file_id: bestFile.id,
    drive_file_name: bestFile.name,
    drive_link: bestFile.webViewLink,
    meet_code: meetCode,
    transcript,
  };
}

/**
 * List recent Meet conference records (Workspace + Meet API).
 */
async function listMeetConferenceRecords(email, { pageSize = 10 } = {}) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) return { records: [], error: 'Not connected' };

  const params = new URLSearchParams({
    pageSize: String(pageSize),
    filter: `start_time>="${new Date(Date.now() - 7 * 86400000).toISOString()}"`,
  });

  const res = await fetch(
    `https://meet.googleapis.com/v2/conferenceRecords?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = await res.json();
  if (!res.ok) {
    return {
      records: [],
      error: data.error?.message || 'Meet API unavailable (Workspace may be required)',
    };
  }
  return { records: data.conferenceRecords || [], error: null };
}

module.exports = {
  extractMeetCode,
  driveSearch,
  exportDriveFileAsText,
  fetchTranscriptFromDrive,
  listMeetConferenceRecords,
};
