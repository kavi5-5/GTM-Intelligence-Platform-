/**
 * Runs in Meet page context (MAIN world) — Web Speech API access.
 */
(function () {
  const SOURCE = 'nw-live-agent-speech';
  let recognition = null;
  let listening = false;
  let fullText = '';

  function getRecognition() {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    return Ctor ? new Ctor() : null;
  }

  function post(type, payload) {
    window.postMessage({ source: SOURCE, type, ...payload }, '*');
  }

  function startListening() {
    const rec = getRecognition();
    if (!rec) {
      post('ERROR', { message: 'Web Speech API not available. Use Chrome or Edge.' });
      return;
    }
    if (listening) return;

    recognition = rec;
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        const piece = r[0].transcript;
        if (r.isFinal) {
          fullText += (fullText ? ' ' : '') + piece.trim();
        } else {
          interim += piece;
        }
      }
      post('TRANSCRIPT', {
        full: fullText,
        display: fullText + (interim ? ` ${interim}` : ''),
      });
    };

    rec.onerror = (ev) => {
      if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
        post('ERROR', { message: `Microphone: ${ev.error}` });
      }
    };

    rec.onend = () => {
      if (listening) {
        try {
          rec.start();
        } catch {
          /* throttled */
        }
      }
    };

    try {
      listening = true;
      rec.start();
      post('STATUS', { message: 'Listening… allow mic if prompted.' });
    } catch {
      post('ERROR', { message: 'Could not start microphone.' });
      listening = false;
    }
  }

  function stopListening() {
    listening = false;
    recognition?.stop();
    recognition = null;
    post('TRANSCRIPT', { full: fullText, display: fullText });
    post('STATUS', { message: 'Stopped listening.' });
  }

  function setFullText(text) {
    fullText = text || '';
    post('TRANSCRIPT', { full: fullText, display: fullText });
  }

  function resetForResume() {
    /* keep fullText — resume adds new segment on server */
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.source !== 'nw-live-agent-panel') return;
    const { action, text } = e.data;
    if (action === 'START') startListening();
    if (action === 'STOP') stopListening();
    if (action === 'SET_TEXT') setFullText(text);
    if (action === 'GET_TEXT') post('TRANSCRIPT', { full: fullText, display: fullText });
  });

  post('READY', {});
})();
