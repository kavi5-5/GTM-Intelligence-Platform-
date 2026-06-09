/**
 * Per-meeting host consent — transcript fetch/capture only after grant in Meet agent.
 * In-memory (per server process); keyed by meet code and optional calendar event_id.
 */
const { extractMeetCode } = require('./googleNativeMeet');

const store = new Map();
const TTL_MS = 24 * 60 * 60 * 1000;

function isConsentRequired() {
  return process.env.MEET_REQUIRE_HOST_CONSENT !== 'false';
}

function normalizeKey(id) {
  return String(id || '').trim().toLowerCase();
}

function prune() {
  const cutoff = Date.now() - TTL_MS;
  for (const [key, row] of store.entries()) {
    if (new Date(row.updated_at).getTime() < cutoff) store.delete(key);
  }
}

function setPermission(meetingId, data) {
  prune();
  const key = normalizeKey(meetingId);
  if (!key) return null;
  const row = {
    meeting_id: key,
    status: data.status || 'granted',
    granted_by: data.granted_by || null,
    host_email: data.host_email || null,
    meet_link: data.meet_link || null,
    calendar_event_id: data.calendar_event_id || null,
    consent_type: data.consent_type || 'gdrive_transcript',
    updated_at: new Date().toISOString(),
    granted_at: data.granted_at || new Date().toISOString(),
  };
  store.set(key, row);
  return row;
}

function grantPermission({
  meeting_id,
  meet_link,
  calendar_event_id,
  granted_by,
  host_email,
}) {
  const meetCode = extractMeetCode(meet_link) || normalizeKey(meeting_id);
  const payload = {
    status: 'granted',
    granted_by,
    host_email: host_email || granted_by || null,
    meet_link,
    calendar_event_id: calendar_event_id || null,
  };

  const rows = [];
  if (meetCode) rows.push(setPermission(meetCode, payload));
  if (calendar_event_id && normalizeKey(calendar_event_id) !== meetCode) {
    rows.push(setPermission(calendar_event_id, payload));
  }
  if (meeting_id && normalizeKey(meeting_id) !== meetCode) {
    rows.push(setPermission(meeting_id, payload));
  }
  return rows.filter(Boolean)[0] || null;
}

function denyPermission(meeting_id) {
  return setPermission(meeting_id, { status: 'denied', granted_by: null });
}

function getPermission(meeting_id) {
  prune();
  return store.get(normalizeKey(meeting_id)) || null;
}

function isTranscriptAllowed(meeting_id) {
  if (!isConsentRequired()) return true;
  const row = getPermission(meeting_id);
  return row?.status === 'granted';
}

function isAllowedForMeeting({ meeting_id, meet_link } = {}) {
  if (!isConsentRequired()) return true;
  if (meeting_id && isTranscriptAllowed(meeting_id)) return true;
  const code = extractMeetCode(meet_link);
  if (code && isTranscriptAllowed(code)) return true;
  return false;
}

function assertTranscriptAllowed({ meeting_id, meet_link } = {}) {
  if (isAllowedForMeeting({ meeting_id, meet_link })) return true;
  const err = new Error(
    'Host must grant GDrive transcript permission in the Meet agent for this call before fetch.'
  );
  err.status = 403;
  err.code = 'HOST_CONSENT_REQUIRED';
  throw err;
}

function getPermissionStatus({ meeting_id, meet_link } = {}) {
  const code = extractMeetCode(meet_link) || normalizeKey(meeting_id);
  const byCode = code ? getPermission(code) : null;
  const byId = meeting_id ? getPermission(meeting_id) : null;
  const row = byCode || byId;
  return {
    required: isConsentRequired(),
    status: row?.status || 'pending',
    granted: row?.status === 'granted',
    granted_by: row?.granted_by || null,
    host_email: row?.host_email || null,
    granted_at: row?.granted_at || null,
    meet_link: row?.meet_link || meet_link || null,
  };
}

module.exports = {
  isConsentRequired,
  grantPermission,
  denyPermission,
  getPermission,
  isTranscriptAllowed,
  isAllowedForMeeting,
  assertTranscriptAllowed,
  getPermissionStatus,
};
