/**
 * Google-only fallback when Meet "Transcribe" is not available on the account.
 * Upload audio → GCS → Cloud Speech-to-Text → transcript text
 */
const path = require('path');
const { Storage } = require('@google-cloud/storage');
const speech = require('@google-cloud/speech').v1;

const BUCKET = process.env.GCS_MEET_AUDIO_BUCKET || 'gtm-raw-meetings';

const gcpAuthOptions = process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON
  ? { credentials: JSON.parse(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON) }
  : process.env.GOOGLE_APPLICATION_CREDENTIALS
    ? { keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS }
    : {};

const storage = new Storage({
  projectId: process.env.GCP_PROJECT_ID,
  ...gcpAuthOptions,
});

const speechClient = new speech.SpeechClient({
  projectId: process.env.GCP_PROJECT_ID,
  ...gcpAuthOptions,
});

function encodingFromMime(mime = '') {
  const m = mime.toLowerCase();
  if (m.includes('webm')) return 'WEBM_OPUS';
  if (m.includes('ogg')) return 'OGG_OPUS';
  if (m.includes('mp3') || m.includes('mpeg')) return 'MP3';
  if (m.includes('wav')) return 'LINEAR16';
  if (m.includes('flac')) return 'FLAC';
  return 'ENCODING_UNSPECIFIED';
}

async function ensureBucket() {
  const [exists] = await storage.bucket(BUCKET).exists();
  if (!exists) {
    await storage.createBucket(BUCKET, {
      location: process.env.BIGQUERY_LOCATION || 'US',
    });
  }
}

async function uploadToGcs(meetingId, buffer, originalName) {
  await ensureBucket();
  const ext = path.extname(originalName || '') || '.webm';
  const objectName = `meetings/${meetingId}/audio_${Date.now()}${ext}`;
  const file = storage.bucket(BUCKET).file(objectName);
  await file.save(buffer, { resumable: false });
  return `gs://${BUCKET}/${objectName}`;
}

/**
 * Transcribe audio (sync, best for clips under ~60 seconds).
 * For longer files uses longRunningRecognize with GCS URI.
 */
async function transcribeAudio(
  buffer,
  { meetingId = 'unknown', mimeType = 'audio/webm', languageCode = 'en-US' } = {}
) {
  const encoding = encodingFromMime(mimeType);
  const ext = mimeType.includes('wav') ? '.wav' : mimeType.includes('mp3') ? '.mp3' : '.webm';
  const gcsUri = await uploadToGcs(meetingId, buffer, `recording${ext}`);

  const config = {
    languageCode,
    enableAutomaticPunctuation: true,
    model: 'latest_long',
  };

  if (encoding !== 'ENCODING_UNSPECIFIED') {
    config.encoding = encoding;
  }
  if (encoding === 'LINEAR16') {
    config.sampleRateHertz = 16000;
  }

  const useLong = buffer.length > 500_000;
  let transcript = '';

  if (useLong) {
    const [operation] = await speechClient.longRunningRecognize({
      audio: { uri: gcsUri },
      config,
    });
    const [response] = await operation.promise();
    transcript = (response.results || [])
      .map((r) => r.alternatives?.[0]?.transcript || '')
      .join('\n');
  } else {
    const [response] = await speechClient.recognize({
      audio: { content: buffer.toString('base64') },
      config,
    });
    transcript = (response.results || [])
      .map((r) => r.alternatives?.[0]?.transcript || '')
      .join('\n');
  }

  if (!transcript.trim()) {
    throw new Error(
      'Speech-to-Text returned empty transcript. Try WAV/MP3, speak louder, or use a longer recording.'
    );
  }

  return { transcript: transcript.trim(), gcs_uri: gcsUri, source: 'google-cloud-speech-to-text' };
}

module.exports = { transcribeAudio, BUCKET };
