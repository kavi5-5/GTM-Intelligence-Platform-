/**
 * In-memory Live Agent pipeline state for the web UI (polled by Meetings page).
 */
const TTL_MS = 30 * 60 * 1000;

const STEP_DEFS = [
  { step: 'receiving', label: 'Receiving transcript' },
  { step: 'transcript_saved', label: 'Saving transcript' },
  { step: 'gemini_extraction', label: 'Gemini extraction' },
  { step: 'notifications', label: 'Sending emails to attendees' },
  { step: 'complete', label: 'Complete' },
];

const store = new Map();

function defaultPipeline() {
  return STEP_DEFS.map((s) => ({ ...s, status: 'pending' }));
}

function calcProgress(pipeline) {
  if (!pipeline?.length) return 0;
  const weights = { receiving: 20, transcript_saved: 20, gemini_extraction: 25, notifications: 25, complete: 10 };
  let total = 0;
  let earned = 0;
  for (const s of pipeline) {
    const w = weights[s.step] || 10;
    total += w;
    if (s.status === 'done') earned += w;
    else if (s.status === 'active') earned += w * 0.5;
    else if (s.status === 'skipped') earned += w;
  }
  return total ? Math.round((earned / total) * 100) : 0;
}

function touch(meetingId, patch) {
  const now = Date.now();
  const prev = store.get(meetingId) || {
    meeting_id: meetingId,
    phase: 'idle',
    title: null,
    email: null,
    char_count: 0,
    pipeline: defaultPipeline(),
    progress: 0,
    updated_at: now,
  };
  const next = { ...prev, ...patch, updated_at: now };
  if (patch.pipeline) {
    next.progress = calcProgress(patch.pipeline);
  } else if (typeof patch.progress === 'number') {
    next.progress = patch.progress;
  }
  store.set(meetingId, next);
  return next;
}

function setStepStatus(pipeline, step, status, extra = {}) {
  return pipeline.map((s) =>
    s.step === step ? { ...s, status, ...extra } : s
  );
}

function setListening(meetingId, { title, email, char_count = 0 } = {}) {
  let pipeline = defaultPipeline();
  pipeline = setStepStatus(pipeline, 'receiving', 'active');
  return touch(meetingId, {
    phase: 'listening',
    title: title || null,
    email: email || null,
    char_count,
    pipeline,
    progress: calcProgress(pipeline),
  });
}

function updateListening(meetingId, { char_count, title } = {}) {
  const prev = store.get(meetingId);
  if (!prev || prev.phase !== 'listening') {
    return setListening(meetingId, { title, char_count });
  }
  let pipeline = setStepStatus(prev.pipeline, 'receiving', 'active');
  return touch(meetingId, {
    char_count: char_count ?? prev.char_count,
    title: title || prev.title,
    pipeline,
  });
}

function setIdle(meetingId) {
  if (!store.has(meetingId)) return null;
  store.delete(meetingId);
  return null;
}

function beginFinalize(meetingId, { title, email } = {}) {
  const prev = store.get(meetingId);
  let pipeline = prev?.pipeline || defaultPipeline();
  pipeline = setStepStatus(pipeline, 'receiving', 'done');
  pipeline = setStepStatus(pipeline, 'transcript_saved', 'active');
  return touch(meetingId, {
    phase: 'finalizing',
    title: title || prev?.title || null,
    email: email || prev?.email || null,
    pipeline,
  });
}

function applyPipelineStep(meetingId, step, status, extra = {}) {
  const prev = store.get(meetingId) || touch(meetingId, { phase: 'finalizing', pipeline: defaultPipeline() });
  let pipeline = setStepStatus(prev.pipeline, step, status, extra);
  if (status === 'done' && step !== 'complete') {
    const order = STEP_DEFS.map((s) => s.step);
    const idx = order.indexOf(step);
    const nextStep = order[idx + 1];
    if (nextStep && nextStep !== 'complete') {
      pipeline = setStepStatus(pipeline, nextStep, 'active');
    }
  }
  const phase = step === 'complete' && status === 'done' ? 'complete' : prev.phase;
  return touch(meetingId, { phase, pipeline });
}

function getState(meetingId) {
  prune();
  const s = store.get(meetingId);
  if (!s) return null;
  return { ...s, pipeline: s.pipeline.map((p) => ({ ...p })) };
}

function listActive() {
  prune();
  return [...store.values()]
    .filter((s) => s.phase !== 'idle')
    .sort((a, b) => b.updated_at - a.updated_at)
    .map((s) => ({ ...s, pipeline: s.pipeline.map((p) => ({ ...p })) }));
}

function hydrateFromPersistedStatus(meetingId, status) {
  if (!status) return null;

  let pipeline = defaultPipeline();
  pipeline = setStepStatus(pipeline, 'receiving', 'done');
  pipeline = setStepStatus(pipeline, 'transcript_saved', 'done');

  if (status.has_intelligence) {
    pipeline = setStepStatus(pipeline, 'gemini_extraction', 'done', {
      source: 'gemini',
    });
  } else {
    pipeline = setStepStatus(pipeline, 'gemini_extraction', 'pending');
  }

  if (status.delivery_status === 'delivered') {
    pipeline = setStepStatus(pipeline, 'notifications', 'done', {
      delivered: 1,
      email: status.recipient_email,
    });
  } else if (status.has_intelligence && !status.delivery_status) {
    pipeline = setStepStatus(pipeline, 'notifications', 'skipped', {
      reason: 'email not sent yet',
    });
  } else if (status.delivery_status === 'failed') {
    pipeline = setStepStatus(pipeline, 'notifications', 'error', {
      reason: 'email delivery failed',
    });
  } else if (status.has_intelligence) {
    pipeline = setStepStatus(pipeline, 'notifications', 'done', {
      reason: status.delivery_status || 'stored',
      delivered: 0,
    });
  }

  pipeline = setStepStatus(pipeline, 'complete', 'done');

  return touch(meetingId, {
    phase: 'complete',
    title: status.title || null,
    pipeline,
    progress: calcProgress(pipeline),
  });
}

function prune() {
  const cutoff = Date.now() - TTL_MS;
  for (const [id, s] of store.entries()) {
    if (s.updated_at < cutoff) store.delete(id);
  }
}

module.exports = {
  setListening,
  updateListening,
  setIdle,
  beginFinalize,
  applyPipelineStep,
  getState,
  listActive,
  calcProgress,
  hydrateFromPersistedStatus,
};
