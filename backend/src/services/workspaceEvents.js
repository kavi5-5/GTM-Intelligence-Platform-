/**
 * Google Workspace Events API + Cloud Pub/Sub for Meet lifecycle.
 * Events: conference ended, transcript file generated → Drive / Meet API fetch.
 */
const { PubSub } = require('@google-cloud/pubsub');
const { getValidAccessToken } = require('./googleOAuth');
const {
  handleConferenceEnded,
  handleTranscriptFileGenerated,
} = require('./meetWorkspacePipeline');

const WORKSPACE_EVENTS_URL = 'https://workspaceevents.googleapis.com/v1';
const MEET_PUSH_SA = 'meet-api-event-push@system.gserviceaccount.com';

const SUBSCRIBED_EVENT_TYPES = [
  'google.workspace.meet.conference.v2.ended',
  'google.workspace.meet.transcript.v2.fileGenerated',
];

/** People API → Cloud Identity user id (required for user-level Meet subscriptions). */
async function resolveCloudIdentityUserId(accessToken) {
  const res = await fetch(
    'https://people.googleapis.com/v1/people/me?personFields=emailAddresses',
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || 'People API failed — re-run /api/auth/google/start');
  }
  const resourceName = data.resourceName || '';
  if (!resourceName.startsWith('people/')) {
    throw new Error('Could not resolve Cloud Identity user id from People API');
  }
  return resourceName.replace('people/', '');
}

function buildUserTargetResource(cloudIdentityUserId) {
  return `//cloudidentity.googleapis.com/users/${cloudIdentityUserId}`;
}

function buildSpaceTargetResource(spaceName) {
  const id = String(spaceName).replace(/^spaces\//, '');
  return `//meet.googleapis.com/spaces/${id}`;
}

function getTopicName() {
  const project = process.env.GCP_PROJECT_ID;
  const topic = process.env.WORKSPACE_EVENTS_PUBSUB_TOPIC || 'workspace-meet-events';
  if (!project) return null;
  return `projects/${project}/topics/${topic}`;
}

function decodePubSubEnvelope(body) {
  const msg = body?.message;
  if (!msg?.data) return null;

  let payload = {};
  try {
    payload = JSON.parse(Buffer.from(msg.data, 'base64').toString('utf8'));
  } catch {
    payload = { raw: Buffer.from(msg.data, 'base64').toString('utf8') };
  }

  const attrs = msg.attributes || {};
  const eventType =
    attrs['ce-type'] ||
    attrs.ceType ||
    attrs.eventType ||
    payload.type ||
    null;

  return {
    eventType,
    payload,
    attributes: attrs,
    messageId: msg.messageId,
    publishTime: msg.publishTime,
  };
}

function resolveSellerEmail(explicit) {
  return (
    explicit ||
    process.env.DEFAULT_CALENDAR_EMAIL ||
    process.env.SELLER_NOTIFY_EMAIL ||
    null
  );
}

async function createMeetUserSubscription(email, options = {}) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) {
    throw new Error(`No OAuth for ${email}. Run /api/auth/google/start`);
  }

  const topic = options.topicName || getTopicName();
  if (!topic) {
    throw new Error('GCP_PROJECT_ID and WORKSPACE_EVENTS_PUBSUB_TOPIC required');
  }

  let targetResource;
  if (options.space_name || options.space_id) {
    targetResource = buildSpaceTargetResource(options.space_name || `spaces/${options.space_id}`);
  } else {
    const userId = await resolveCloudIdentityUserId(accessToken);
    targetResource = buildUserTargetResource(userId);
  }

  const body = {
    targetResource,
    eventTypes: options.eventTypes || SUBSCRIBED_EVENT_TYPES,
    payloadOptions: { includeResource: false },
    notificationEndpoint: { pubsubTopic: topic },
    ttl: options.ttl || process.env.WORKSPACE_EVENTS_TTL || '604800s',
  };

  const res = await fetch(`${WORKSPACE_EVENTS_URL}/subscriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || JSON.stringify(data) || 'Subscription create failed');
  }
  return { ...data, targetResource };
}

async function listWorkspaceSubscriptions(email) {
  const accessToken = await getValidAccessToken(email);
  if (!accessToken) return { subscriptions: [], error: 'not_connected' };

  const filter = SUBSCRIBED_EVENT_TYPES.map((t) => `event_types:"${t}"`).join(' OR ');
  const params = new URLSearchParams({ filter, pageSize: '50' });
  const res = await fetch(`${WORKSPACE_EVENTS_URL}/subscriptions?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!res.ok) {
    return { subscriptions: [], error: data.error?.message || 'list failed' };
  }
  return { subscriptions: data.subscriptions || [], error: null };
}

async function processWorkspaceEvent({ eventType, payload, email, traceId }) {
  const sellerEmail = resolveSellerEmail(email);
  if (!sellerEmail) {
    return { ok: false, reason: 'no_seller_email_configured' };
  }

  console.info(`[workspaceEvents] ${eventType} seller=${sellerEmail} trace=${traceId}`);

  if (eventType === 'google.workspace.meet.transcript.v2.fileGenerated') {
    const name = payload?.transcript?.name;
    if (!name) return { ok: false, reason: 'missing_transcript_resource' };
    return handleTranscriptFileGenerated(sellerEmail, name, traceId);
  }

  if (eventType === 'google.workspace.meet.conference.v2.ended') {
    const name = payload?.conferenceRecord?.name;
    if (!name) return { ok: false, reason: 'missing_conference_record' };
    return handleConferenceEnded(sellerEmail, name, traceId);
  }

  return { ok: false, reason: 'ignored_event_type', eventType };
}

async function handlePubSubPush(body, { email, traceId } = {}) {
  const decoded = decodePubSubEnvelope(body);
  if (!decoded) {
    return { ok: false, reason: 'invalid_pubsub_envelope' };
  }

  return processWorkspaceEvent({
    eventType: decoded.eventType,
    payload: decoded.payload,
    email,
    traceId: traceId || `WS-${Date.now()}`,
  });
}

let pullSubscriber = null;

function startWorkspaceEventsPullListener() {
  const subName = process.env.WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION;
  if (!subName || pullSubscriber) return null;

  const pubsub = new PubSub({ projectId: process.env.GCP_PROJECT_ID });
  pullSubscriber = pubsub.subscription(subName, { flowControl: { maxMessages: 5 } });

  pullSubscriber.on('message', async (message) => {
    const traceId = `WS-PULL-${message.id}`;
    try {
      const body = {
        message: {
          data: message.data.toString('base64'),
          attributes: message.attributes,
          messageId: message.id,
          publishTime: message.publishTime,
        },
      };
      const result = await handlePubSubPush(body, { traceId });
      console.info('[workspaceEvents] pull processed', traceId, result.ok ? 'ok' : result.reason);
      message.ack();
    } catch (err) {
      console.error('[workspaceEvents] pull error', err.message);
      message.nack();
    }
  });

  pullSubscriber.on('error', (err) => {
    console.error('[workspaceEvents] subscription error', err.message);
  });

  console.info(`[workspaceEvents] Pull listener on subscription: ${subName}`);
  return pullSubscriber;
}

function getSetupInstructions() {
  const project = process.env.GCP_PROJECT_ID || 'YOUR_PROJECT';
  const topic = process.env.WORKSPACE_EVENTS_PUBSUB_TOPIC || 'workspace-meet-events';
  return {
    topic: `projects/${project}/topics/${topic}`,
    subscription_pull: process.env.WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION || 'workspace-meet-events-sub',
    meet_push_service_account: MEET_PUSH_SA,
    grant_publisher: `gcloud pubsub topics add-iam-policy-binding ${topic} --project=${project} --member=serviceAccount:${MEET_PUSH_SA} --role=roles/pubsub.publisher`,
    create_topic: `gcloud pubsub topics create ${topic} --project=${project}`,
    create_sub: `gcloud pubsub subscriptions create workspace-meet-events-sub --topic=${topic} --project=${project}`,
    push_endpoint: 'POST /api/meetings/workspace/pubsub (Cloud Run URL for production)',
    oauth: 'Re-run /api/auth/google/start after enabling Workspace Events',
    event_types: SUBSCRIBED_EVENT_TYPES,
  };
}

module.exports = {
  SUBSCRIBED_EVENT_TYPES,
  MEET_PUSH_SA,
  getTopicName,
  getSetupInstructions,
  decodePubSubEnvelope,
  resolveCloudIdentityUserId,
  buildUserTargetResource,
  buildSpaceTargetResource,
  createMeetUserSubscription,
  listWorkspaceSubscriptions,
  processWorkspaceEvent,
  handlePubSubPush,
  startWorkspaceEventsPullListener,
};
