/**
 * Input Validation Middleware — L0 Gate
 * Validates transcript before it enters the pipeline.
 * Prevents wasted DLP API calls on bad input.
 */

const VALIDATION_RULES = {
  MIN_LENGTH:   50,      // characters — too short to be a real transcript
  MAX_LENGTH:   50000,   // characters — ~10,000 words
  MIN_WORDS:    10,      // must have at least 10 words
};

/**
 * Validate a transcript string before it enters the pipeline.
 * Returns { valid: true } or { valid: false, error: '...' }
 */
function validateTranscript(transcript) {
  if (!transcript || typeof transcript !== 'string') {
    return { valid: false, error: 'Transcript is required and must be a text string.' };
  }

  const trimmed = transcript.trim();

  if (trimmed.length === 0) {
    return { valid: false, error: 'Transcript cannot be empty.' };
  }

  if (trimmed.length < VALIDATION_RULES.MIN_LENGTH) {
    return {
      valid: false,
      error: `Transcript is too short (${trimmed.length} characters). Minimum is ${VALIDATION_RULES.MIN_LENGTH} characters.`,
    };
  }

  if (trimmed.length > VALIDATION_RULES.MAX_LENGTH) {
    return {
      valid: false,
      error: `Transcript is too long (${trimmed.length} characters). Maximum is ${VALIDATION_RULES.MAX_LENGTH} characters.`,
    };
  }

  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  if (wordCount < VALIDATION_RULES.MIN_WORDS) {
    return {
      valid: false,
      error: `Transcript has too few words (${wordCount} words). Minimum is ${VALIDATION_RULES.MIN_WORDS} words.`,
    };
  }

  return { valid: true };
}

/**
 * Express middleware — validates transcript in request body.
 * Attach to any route that receives a transcript.
 */
function transcriptValidationMiddleware(req, res, next) {
  const { transcript } = req.body;
  const result = validateTranscript(transcript);

  if (!result.valid) {
    return res.status(400).json({
      error: result.error,
      validation_failed: true,
      trace_id: req.traceId,
    });
  }

  next();
}

/**
 * Validate passive meeting ingest payload (L0 only).
 * Required fields:
 *  - meeting_id (string)
 *  - transcript (string)
 * Optional metadata fields are validated when provided.
 */
function validateMeetingIngestPayload(payload = {}) {
  const { meeting_id, transcript, metadata } = payload;

  if (!meeting_id || typeof meeting_id !== 'string' || meeting_id.trim() === '') {
    return { valid: false, error: 'meeting_id is required and must be a non-empty string.' };
  }

  const transcriptResult = validateTranscript(transcript);
  if (!transcriptResult.valid) return transcriptResult;

  if (metadata !== undefined && (typeof metadata !== 'object' || Array.isArray(metadata))) {
    return { valid: false, error: 'metadata must be an object when provided.' };
  }

  if (metadata?.participants && !Array.isArray(metadata.participants)) {
    return { valid: false, error: 'metadata.participants must be an array of strings.' };
  }

  if (Array.isArray(metadata?.participants)) {
    const invalidParticipant = metadata.participants.find(
      (p) => typeof p !== 'string' || p.trim() === ''
    );
    if (invalidParticipant) {
      return { valid: false, error: 'metadata.participants must contain non-empty strings only.' };
    }
  }

  return { valid: true };
}

function meetingIngestValidationMiddleware(req, res, next) {
  const result = validateMeetingIngestPayload(req.body);

  if (!result.valid) {
    return res.status(400).json({
      error: result.error,
      validation_failed: true,
      trace_id: req.traceId,
    });
  }

  next();
}

module.exports = {
  validateTranscript,
  transcriptValidationMiddleware,
  validateMeetingIngestPayload,
  meetingIngestValidationMiddleware,
};
