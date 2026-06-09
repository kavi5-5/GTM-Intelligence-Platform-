/**
 * Movable Live Agent on meet.google.com — host grants per-meeting consent before capture.
 */
(function () {
  if (document.getElementById('nw-live-agent-root')) return;

  const SPEECH_PAGE = 'nw-live-agent-speech';
  const SPEECH_PANEL = 'nw-live-agent-panel';
  const SYNC_MS = 8000;
  const DEBOUNCE_MS = 2500;

  let meetingId = getMeetCode();
  let meetingTitle = meetingId;
  let sellerEmail = '';
  let fullText = '';
  let listening = false;
  let syncTimer = null;
  let debounceTimer = null;
  let speechReady = false;
  let autoFinalizing = false;
  let pipelineRunning = false;
  let freshSession = false;
  let lastSavedText = '';
  let calendarMeta = null;
  let hostConsent = false;

  function getMeetCode() {
    const m = location.pathname.match(/\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/i);
    if (m) return m[1].toLowerCase();
    const part = location.pathname.split('/').filter(Boolean).pop();
    return part || 'unknown-meet';
  }

  function scrapeMeetDomTitle() {
    const selectors = [
      '[data-meeting-title]',
      '[data-call-title]',
      'div[jsname="r4nke"]',
      '[role="heading"][aria-level="1"]',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const t = el?.textContent?.trim();
      if (t && !/^google meet$/i.test(t) && t.length > 1) return t;
    }
    const og = document.querySelector('meta[property="og:title"]')?.content;
    if (og && !/^google meet$/i.test(og)) {
      return og.replace(/\s*[-–—]\s*Google Meet.*/i, '').trim();
    }
    const title = document.title.replace(/\s*[-–—]\s*Google Meet\s*$/i, '').trim();
    if (title && !/^google meet$/i.test(title)) return title;
    return null;
  }

  function updateMeetingNameUI() {
    const el = document.getElementById('nw-meeting-name');
    if (el) el.textContent = meetingTitle || meetingId;
  }

  function applyCalendarLookup(data) {
    if (!data?.found) return false;
    calendarMeta = data;
    if (data.title && !/^google meet$/i.test(data.title)) {
      meetingTitle = data.title;
    } else if (data.summary && !/^google meet$/i.test(data.summary)) {
      meetingTitle = data.summary;
    }
    updateMeetingNameUI();
    return !!meetingTitle && meetingTitle !== meetingId;
  }

  async function resolveMeetingTitle() {
    const dom = scrapeMeetDomTitle();
    if (dom) {
      meetingTitle = dom;
      updateMeetingNameUI();
    }
    if (sellerEmail && meetingId !== 'unknown-meet') {
      try {
        const data = await api(
          'GET',
          `/meetings/agent/lookup?meet_code=${encodeURIComponent(meetingId)}&email=${encodeURIComponent(sellerEmail)}`
        );
        if (applyCalendarLookup(data)) return;
      } catch {
        /* optional */
      }
    }
    if (!dom) {
      meetingTitle = meetingId;
      updateMeetingNameUI();
    }
  }

  function api(method, path, body) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'NW_API', method, path, body }, (res) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (res?.ok) resolve(res.data);
        else reject(new Error(res?.error || 'API error'));
      });
    });
  }

  function postToSpeech(action, extra) {
    window.postMessage({ source: SPEECH_PANEL, action, ...extra }, '*');
  }

  function injectSpeechBridge() {
    const s = document.createElement('script');
    s.src = chrome.runtime.getURL('speech-bridge.js');
    s.onload = () => s.remove();
    (document.head || document.documentElement).appendChild(s);
  }

  function showError(msg) {
    const err = document.getElementById('nw-error');
    if (!err) return;
    if (msg) {
      err.textContent = /CORS|chrome-extension/i.test(msg)
        ? 'Backend offline — run npm run dev, reload Meet tab.'
        : msg.length > 120
          ? `${msg.slice(0, 120)}…`
          : msg;
      err.hidden = false;
    } else {
      err.textContent = '';
      err.hidden = true;
    }
  }

  function setTranscript(text) {
    fullText = text;
    const ta = document.getElementById('nw-transcript');
    if (ta) ta.value = text;
  }

  function updateConsentUI() {
    const consentBlock = document.getElementById('nw-consent');
    const captureBlock = document.getElementById('nw-capture');
    if (!consentBlock || !captureBlock) return;

    if (hostConsent) {
      consentBlock.hidden = true;
      captureBlock.hidden = false;
    } else {
      consentBlock.hidden = false;
      captureBlock.hidden = true;
    }
  }

  async function loadPermission() {
    try {
      const data = await api(
        'GET',
        `/meetings/agent/session/${encodeURIComponent(meetingId)}/permission?meet_link=${encodeURIComponent(`https://meet.google.com/${meetingId}`)}`
      );
      hostConsent = !!data.granted;
    } catch {
      hostConsent = false;
    }
    updateConsentUI();
  }

  async function grantConsent() {
    if (!sellerEmail) {
      showError('Set your email in extension options first.');
      return;
    }
    showError('');
    try {
      await api('POST', `/meetings/agent/session/${encodeURIComponent(meetingId)}/permission`, {
        action: 'grant',
        email: sellerEmail,
        meet_link: calendarMeta?.meet_link || `https://meet.google.com/${meetingId}`,
        calendar_event_id: calendarMeta?.event_id || undefined,
        host_email: calendarMeta?.host_email || calendarMeta?.host?.email || sellerEmail,
      });
      hostConsent = true;
      updateConsentUI();
    } catch (e) {
      showError(e.message);
    }
  }

  async function denyConsent() {
    try {
      await api('POST', `/meetings/agent/session/${encodeURIComponent(meetingId)}/permission`, {
        action: 'deny',
        email: sellerEmail || 'unknown',
      });
      hostConsent = false;
      updateConsentUI();
    } catch (e) {
      showError(e.message);
    }
  }

  async function setPhase(agent_phase) {
    return api('POST', '/meetings/agent/session/status', {
      meeting_id: meetingId,
      agent_phase,
      title: meetingTitle,
      email: sellerEmail || undefined,
      char_count: fullText.length,
    });
  }

  async function loadConfig() {
    const stored = await chrome.storage.sync.get({ sellerEmail: '' });
    sellerEmail = stored.sellerEmail || '';
  }

  async function loadAuth() {
    try {
      const status = await api('GET', '/auth/google/status');
      const users = status.connected_users || [];
      if (!sellerEmail && users.length) {
        const u = users[0];
        sellerEmail = typeof u === 'string' ? u : u.email || '';
      }
    } catch {
      /* optional */
    }
  }

  async function loadSession() {
    meetingId = getMeetCode();
    await resolveMeetingTitle();
    await loadPermission();
    try {
      const data = await api('GET', `/meetings/agent/session/${encodeURIComponent(meetingId)}`);
      if (data.permission?.granted) {
        hostConsent = true;
        updateConsentUI();
      }
      if (data.is_draft && data.transcript && listening) {
        fullText = data.transcript;
        setTranscript(fullText);
        postToSpeech('SET_TEXT', { text: fullText });
        lastSavedText = fullText;
      }
    } catch {
      /* new session */
    }
  }

  async function pushToServer(opts) {
    const text = fullText.trim();
    const useNewSession = !!opts.newSession;

    if (!text && !opts.finalize && !useNewSession) return null;
    if (!opts.finalize && text === lastSavedText && !useNewSession) return null;

    const data = await api('POST', '/meetings/agent/session/sync', {
      meeting_id: meetingId,
      transcript: text,
      title: meetingTitle,
      email: sellerEmail || undefined,
      meet_link: calendarMeta?.meet_link || `https://meet.google.com/${meetingId}`,
      organizer_email: calendarMeta?.host_email || calendarMeta?.host?.email || undefined,
      host: calendarMeta?.host || undefined,
      participants: calendarMeta?.participants || undefined,
      finalize: opts.finalize || false,
      extract_signals: opts.finalize || false,
      new_session: useNewSession,
    });

    if (useNewSession) freshSession = false;
    if (data?.status !== 'skipped') {
      lastSavedText = text;
    }
    return data;
  }

  function scheduleSave() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (!listening) return;
      pushToServer({ newSession: freshSession }).catch((e) => showError(e.message));
    }, DEBOUNCE_MS);
  }

  function startSyncTimer() {
    stopSyncTimer();
    syncTimer = setInterval(() => {
      pushToServer({ newSession: freshSession }).catch((e) => showError(e.message));
    }, SYNC_MS);
  }

  function stopSyncTimer() {
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = null;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  function setListeningUi(on) {
    listening = on;
    document.getElementById('nw-btn-start').hidden = on;
    document.getElementById('nw-btn-stop').hidden = !on;
  }

  async function runAutoPipeline() {
    if (pipelineRunning) return;
    if (!listening && !fullText.trim()) return;
    pipelineRunning = true;
    setListeningUi(false);
    stopSyncTimer();
    postToSpeech('STOP');

    try {
      await setPhase('finalizing');
      await pushToServer({ finalize: true, newSession: freshSession });
      freshSession = false;
      showError('');
    } catch (e) {
      showError(e.message);
    } finally {
      pipelineRunning = false;
      autoFinalizing = false;
    }
  }

  async function fetchFromDrive() {
    if (!hostConsent) {
      showError('Click Allow GDrive transcript first.');
      return;
    }
    if (!sellerEmail) {
      showError('Set your email in extension options.');
      return;
    }
    if (pipelineRunning) return;
    pipelineRunning = true;
    showError('');
    const statusEl = document.getElementById('nw-fetch-status');
    if (statusEl) statusEl.textContent = 'Fetching from Google Drive…';

    try {
      const meetingEnd = calendarMeta?.end || new Date().toISOString();
      const data = await api('POST', '/meetings/agent/process-meeting', {
        email: sellerEmail,
        meeting_id: calendarMeta?.event_id || meetingId,
        meet_link: calendarMeta?.meet_link || `https://meet.google.com/${meetingId}`,
        title: meetingTitle,
        meeting_end_at: meetingEnd,
        poll: true,
        poll_attempts: 4,
        poll_delay_sec: 45,
        extract_signals: true,
      });
      if (data.found) {
        if (statusEl) statusEl.textContent = 'Fetched from Drive — check Meetings app for analysis.';
        showError('');
      } else {
        if (statusEl) statusEl.textContent = data.reason || 'Not in Drive yet — wait 5–15 min after call.';
      }
    } catch (e) {
      showError(e.message);
      if (statusEl) statusEl.textContent = '';
    } finally {
      pipelineRunning = false;
    }
  }

  async function onStart() {
    if (!speechReady) {
      showError('Loading…');
      return;
    }
    showError('');
    autoFinalizing = false;
    freshSession = true;
    lastSavedText = '';
    fullText = '';
    setTranscript('');
    postToSpeech('SET_TEXT', { text: '' });
    setListeningUi(true);

    try {
      await setPhase('listening');
      await pushToServer({ newSession: true });
    } catch (e) {
      showError(e.message);
      setListeningUi(false);
      return;
    }

    postToSpeech('START');
    startSyncTimer();
  }

  async function onStop() {
    await runAutoPipeline();
  }

  function makeDraggable(root, handle) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;

    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = root.getBoundingClientRect();
      root.style.bottom = 'auto';
      root.style.right = 'auto';
      root.style.left = `${rect.left}px`;
      root.style.top = `${rect.top}px`;
      startX = e.clientX;
      startY = e.clientY;
      startLeft = rect.left;
      startTop = rect.top;
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      root.style.left = `${Math.max(8, startLeft + dx)}px`;
      root.style.top = `${Math.max(8, startTop + dy)}px`;
    });

    document.addEventListener('mouseup', () => {
      dragging = false;
    });
  }

  function buildPanel() {
    const root = document.createElement('div');
    root.id = 'nw-live-agent-root';
    root.innerHTML = `
      <div id="nw-panel" class="nw-panel">
        <header class="nw-header" id="nw-drag-handle">
          <div class="nw-header-text">
            <div class="nw-brand">Live Agent</div>
            <div id="nw-meeting-name" class="nw-meeting-sub">${meetingTitle}</div>
          </div>
          <button type="button" id="nw-minimize" title="Minimize">−</button>
        </header>
        <div id="nw-body" class="nw-body">
          <div id="nw-consent" class="nw-consent">
            <p class="nw-consent-title">Allow <strong>Google Drive transcript</strong> for this meeting?</p>
            <p class="nw-hint">Host approval required. We fetch Gemini notes from Drive for <em>this call only</em> — not your whole Drive.</p>
            <div class="nw-actions">
              <button type="button" id="nw-btn-allow" class="nw-btn primary">Allow GDrive fetch</button>
              <button type="button" id="nw-btn-deny" class="nw-btn secondary">Not now</button>
            </div>
          </div>
          <div id="nw-capture" class="nw-capture" hidden>
            <p id="nw-consent-granted" class="nw-consent-ok">✓ GDrive fetch allowed — this meeting only</p>
            <div class="nw-actions">
              <button type="button" id="nw-btn-fetch" class="nw-btn primary">Fetch from Google Drive</button>
            </div>
            <p id="nw-fetch-status" class="nw-hint"></p>
            <details class="nw-optional">
              <summary>Optional: live speech capture</summary>
              <p class="nw-hint">Use only if you want real-time capture instead of Gemini notes in Drive.</p>
              <div class="nw-actions">
                <button type="button" id="nw-btn-start" class="nw-btn secondary">Start live agent</button>
                <button type="button" id="nw-btn-stop" class="nw-btn danger" hidden>Stop live & analyze</button>
              </div>
              <textarea id="nw-transcript" class="nw-transcript" rows="4" placeholder="Live transcript (optional)…"></textarea>
            </details>
            <p id="nw-error" class="nw-error" hidden></p>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    makeDraggable(root, document.getElementById('nw-drag-handle'));

    document.getElementById('nw-minimize').onclick = () => {
      document.getElementById('nw-body').classList.toggle('collapsed');
    };
    document.getElementById('nw-btn-allow').onclick = grantConsent;
    document.getElementById('nw-btn-deny').onclick = denyConsent;
    document.getElementById('nw-btn-fetch').onclick = fetchFromDrive;
    document.getElementById('nw-btn-start').onclick = onStart;
    document.getElementById('nw-btn-stop').onclick = onStop;
    document.getElementById('nw-transcript').oninput = (e) => {
      fullText = e.target.value;
      postToSpeech('SET_TEXT', { text: fullText });
      scheduleSave();
    };
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.source !== SPEECH_PAGE) return;
    if (e.data.type === 'READY') speechReady = true;
    if (e.data.type === 'TRANSCRIPT') {
      fullText = e.data.full || '';
      const ta = document.getElementById('nw-transcript');
      if (ta && document.activeElement !== ta) {
        ta.value = e.data.display || fullText;
      }
      if (listening) scheduleSave();
    }
    if (e.data.type === 'ERROR') showError(e.data.message);
  });

  window.addEventListener('pagehide', () => {
    if (listening && (fullText.trim()) && !autoFinalizing && !pipelineRunning) {
      autoFinalizing = true;
      runAutoPipeline();
    }
  });

  buildPanel();
  injectSpeechBridge();
  loadConfig().then(async () => {
    await loadAuth();
    await loadSession();
  });

  setInterval(() => {
    const code = getMeetCode();
    if (code !== meetingId) {
      hostConsent = false;
      if (listening && !pipelineRunning) {
        autoFinalizing = true;
        runAutoPipeline().then(() => {
          meetingId = code;
          fullText = '';
          lastSavedText = '';
          setTranscript('');
          freshSession = false;
          loadSession();
        });
      } else {
        meetingId = code;
        loadSession();
      }
    } else {
      resolveMeetingTitle();
    }
  }, 5000);
})();
