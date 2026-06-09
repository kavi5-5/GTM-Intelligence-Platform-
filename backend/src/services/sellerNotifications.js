/**
 * Seller notifications — persist, dedupe, deliver via Gmail + Pub/Sub (GCP).
 */
const { v4: uuidv4 } = require('uuid');
const { runQuery, insertRows, DATASET } = require('./bigquery');
const { getValidAccessToken, getConnection, listConnectedUsers } = require('./googleOAuth');
const {
  renderMeetIntelligenceEmailHtml,
  renderMeetIntelligenceEmailText,
  buildEmailSubject,
  normalizeMeetingTitle,
} = require('../templates/meetIntelligenceEmail');

const TOPIC = process.env.PUBSUB_SELLER_TOPIC || 'seller-notifications';

async function wasNotifiedForIngest(ingestId) {
  if (!ingestId) return false;
  const rows = await runQuery(
    `SELECT notification_id FROM ${DATASET}.seller_notifications
     WHERE ingest_id = @ingest_id LIMIT 1`,
    { ingest_id: ingestId }
  );
  return rows.length > 0;
}

async function getDeliveredRecipientsForIngest(ingestId) {
  if (!ingestId) return [];
  const rows = await runQuery(
    `SELECT DISTINCT recipient_email FROM ${DATASET}.seller_notifications
     WHERE ingest_id = @ingest_id AND delivery_status = 'delivered'`,
    { ingest_id: ingestId }
  );
  return rows.map((r) => r.recipient_email).filter(Boolean);
}

async function wasRecentlyNotified(meetingId, category, recipientEmail, hours = 24) {
  const params = { meeting_id: meetingId, category, hours };
  let sql = `SELECT notification_id FROM ${DATASET}.seller_notifications
     WHERE meeting_id = @meeting_id AND category = @category
     AND created_at > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @hours HOUR)`;
  if (recipientEmail) {
    sql += ` AND LOWER(recipient_email) = LOWER(@recipient_email)`;
    params.recipient_email = recipientEmail;
  }
  sql += ` LIMIT 1`;

  const rows = await runQuery(sql, params);
  return rows.length > 0;
}

async function persistNotification(row) {
  await insertRows('seller_notifications', [row]);
  return row;
}

function buildEmailHtml(recipientEmail, notifications, meetingTitle, templateContext = {}) {
  const summaryAlert = notifications.find((n) => n.category === 'meeting_summary');
  const signals = {
    ...(templateContext.signals || {}),
    summary: templateContext.signals?.summary || summaryAlert?.message,
  };
  return renderMeetIntelligenceEmailHtml({
    hostEmail: templateContext.hostEmail || recipientEmail,
    recipientEmail,
    meetingTitle: meetingTitle || templateContext.meetingTitle,
    meetingId: templateContext.meetingId,
    receivedAt: templateContext.receivedAt,
    ingestId: templateContext.ingestId,
    signals,
    alerts: notifications,
    appUrl: templateContext.appUrl,
    traceId: templateContext.traceId || notifications[0]?.trace_id,
  });
}

function buildEmailText(recipientEmail, notifications, meetingTitle, templateContext = {}) {
  return renderMeetIntelligenceEmailText({
    hostEmail: templateContext.hostEmail || recipientEmail,
    recipientEmail,
    meetingTitle,
    meetingId: templateContext.meetingId,
    receivedAt: templateContext.receivedAt,
    signals: templateContext.signals || {},
    alerts: notifications,
    appUrl: templateContext.appUrl,
  });
}

async function sendViaGmail(fromEmail, toEmail, subject, htmlBody, textBody) {
  const accessToken = await getValidAccessToken(fromEmail);
  if (!accessToken) {
    throw new Error(`No OAuth token for ${fromEmail}. Re-run /api/auth/google/start with gmail.send scope.`);
  }

  const boundary = `nw_${Date.now()}`;
  const parts = textBody
    ? [
        `--${boundary}`,
        'Content-Type: text/plain; charset=utf-8',
        '',
        textBody,
        `--${boundary}`,
        'Content-Type: text/html; charset=utf-8',
        '',
        htmlBody,
        `--${boundary}--`,
      ]
    : [htmlBody];

  const raw = [
    `To: ${toEmail}`,
    `From: ${fromEmail}`,
    `Subject: ${subject}`,
    textBody
      ? `Content-Type: multipart/alternative; boundary="${boundary}"`
      : 'Content-Type: text/html; charset=utf-8',
    '',
    ...parts,
  ].join('\r\n');

  const encoded = Buffer.from(raw)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encoded }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || 'Gmail send failed');
  }
  return data;
}

async function publishPubSub(notification) {
  try {
    const { PubSub } = require('@google-cloud/pubsub');
    const pubsub = new PubSub({ projectId: process.env.GCP_PROJECT_ID });
    const messageId = await pubsub.topic(TOPIC).publishMessage({
      json: notification,
    });
    return { ok: true, messageId };
  } catch (err) {
    console.warn('[sellerNotify] Pub/Sub publish skipped:', err.message);
    return { ok: false, error: err.message };
  }
}

function deliveryChannels() {
  const raw = process.env.SELLER_NOTIFY_VIA || 'stored,pubsub,gmail';
  return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

async function resolveGmailSender(preferredEmails = []) {
  const candidates = [
    ...preferredEmails,
    process.env.DEFAULT_CALENDAR_EMAIL,
    process.env.SELLER_NOTIFY_EMAIL,
  ].filter(Boolean);

  for (const email of [...new Set(candidates)]) {
    const conn = await getConnection(email);
    if (conn && String(conn.scope || '').includes('gmail.send')) return email;
  }

  const users = await listConnectedUsers();
  for (const u of users) {
    const conn = await getConnection(u.email);
    if (conn && String(conn.scope || '').includes('gmail.send')) return u.email;
  }
  return null;
}

async function deliverNotificationsToRecipient({
  recipient,
  hostEmail,
  meetingId,
  ingestId,
  alerts,
  traceId,
  send = true,
  force = false,
  meetingTitle,
  templateContext = {},
  senderEmail,
  channels,
}) {
  const rows = [];

  for (const alert of alerts) {
    if (
      !force &&
      alert.category !== 'meeting_summary' &&
      await wasRecentlyNotified(meetingId, alert.category, recipient)
    ) {
      continue;
    }

    rows.push({
      notification_id: uuidv4(),
      seller_email: hostEmail || recipient,
      recipient_email: recipient,
      meeting_id: meetingId,
      ingest_id: ingestId,
      opportunity_id: alert.opportunity_id || null,
      category: alert.category,
      type: alert.type || 'warning',
      priority: alert.priority || 'medium',
      title: alert.title,
      message: alert.message,
      sentiment_score: alert.sentiment_score ?? null,
      sentiment_delta: alert.sentiment_delta ?? null,
      gap_days: alert.gap_days ?? null,
      delivery_channel: channels.join(','),
      delivery_status: 'pending',
      delivered_at: null,
      created_at: new Date().toISOString(),
      trace_id: traceId,
    });
  }

  if (!rows.length) {
    return { created: 0, delivered: 0, rows: [], reason: 'all_alerts_suppressed' };
  }

  if (send) {
    if (channels.includes('pubsub')) {
      for (const n of rows) {
        await publishPubSub(n);
      }
    }

    if (channels.includes('gmail') && recipient) {
      if (!senderEmail) {
        console.error('[sellerNotify] Gmail failed: no OAuth account with gmail.send scope');
        for (const n of rows) {
          n.delivery_status = 'failed';
        }
      } else {
        try {
          const title = normalizeMeetingTitle(meetingTitle || meetingId || 'Meet call');
          const ctx = {
            hostEmail: hostEmail || templateContext.hostEmail || recipient,
            meetingTitle: title,
            meetingId,
            ingestId,
            receivedAt: templateContext.receivedAt,
            signals: templateContext.signals,
            appUrl: templateContext.appUrl || process.env.FRONTEND_URL,
            traceId: traceId || templateContext.traceId,
          };
          const subject = buildEmailSubject(title, templateContext.signals);
          const html = buildEmailHtml(recipient, rows, title, ctx);
          const text = buildEmailText(recipient, rows, title, ctx);
          await sendViaGmail(senderEmail, recipient, subject, html, text);
          for (const n of rows) {
            n.delivery_status = 'delivered';
            n.delivered_at = new Date().toISOString();
          }
          console.info(`[sellerNotify] Email sent from ${senderEmail} to ${recipient} for ${meetingId} (${rows.length} alert(s))`);
        } catch (err) {
          console.error(`[sellerNotify] Gmail failed for ${recipient} (${meetingId}):`, err.message);
          for (const n of rows) {
            n.delivery_status = 'failed';
          }
        }
      }
    } else if (channels.includes('stored')) {
      for (const n of rows) {
        n.delivery_status = 'stored';
      }
    }
  }

  for (const row of rows) {
    await persistNotification(row);
  }

  const delivered = rows.filter(
    (r) => r.delivery_status === 'delivered' || r.delivery_status === 'stored'
  ).length;
  return { created: rows.length, delivered, rows };
}

async function createAndDeliverSellerNotifications({
  sellerEmail,
  recipientEmails,
  meetingId,
  ingestId,
  alerts,
  traceId,
  send = true,
  force = false,
  meetingTitle,
  templateContext = {},
}) {
  if (!alerts?.length) return { created: 0, delivered: 0, rows: [], reason: 'no_alerts' };

  const recipients = (recipientEmails?.length ? recipientEmails : [sellerEmail])
    .filter(Boolean)
    .filter((email, idx, arr) => arr.findIndex((e) => e.toLowerCase() === email.toLowerCase()) === idx);

  if (!recipients.length) {
    return { created: 0, delivered: 0, rows: [], reason: 'no_recipients' };
  }

  const hostEmail = templateContext.hostEmail || sellerEmail || recipients[0];
  const senderEmail = await resolveGmailSender([
    hostEmail,
    ...recipients,
    templateContext.organizerEmail,
    process.env.DEFAULT_CALENDAR_EMAIL,
  ]);
  const channels = deliveryChannels();

  const allRows = [];
  let totalCreated = 0;
  let failedRecipients = 0;

  for (const recipient of recipients) {
    const result = await deliverNotificationsToRecipient({
      recipient,
      hostEmail,
      meetingId,
      ingestId,
      alerts,
      traceId,
      send,
      force,
      meetingTitle,
      templateContext,
      senderEmail,
      channels,
    });
    totalCreated += result.created;
    allRows.push(...result.rows);
    if (send && result.created > 0 && result.delivered === 0) failedRecipients += 1;
  }

  const deliveredRecipients = [
    ...new Set(
      allRows
        .filter((r) => r.delivery_status === 'delivered' || r.delivery_status === 'stored')
        .map((r) => r.recipient_email)
        .filter(Boolean)
    ),
  ];

  if (send && deliveredRecipients.length === 0 && failedRecipients > 0) {
    return {
      created: totalCreated,
      delivered: 0,
      rows: allRows,
      recipient_emails: recipients,
      reason: 'gmail_failed',
    };
  }

  return {
    created: totalCreated,
    delivered: deliveredRecipients.length,
    rows: allRows,
    recipient_emails: deliveredRecipients.length ? deliveredRecipients : recipients,
  };
}

/**
 * Email meeting host + participants after Gemini extraction.
 * Idempotent per ingest_id + recipient (skips already-delivered addresses unless force).
 */
async function notifyHostAfterIntelligence({ ingest, intel, email: explicitRecipient, traceId, send = true, force = false }) {
  if (intel.skipped || !intel.alerts?.length) {
    return { created: 0, delivered: 0, reason: intel.skipped ? intel.reason : 'no_alerts' };
  }

  const { resolveNotificationRecipientsAsync } = require('./intelligencePipeline');
  const { resolveRosterForIngest } = require('./calendarRoster');

  const allRecipients = await resolveNotificationRecipientsAsync(ingest, explicitRecipient);
  if (!allRecipients.length) {
    return { created: 0, delivered: 0, reason: 'no_host_email' };
  }

  let pendingRecipients = allRecipients;
  if (!force && ingest.ingest_id) {
    const delivered = await getDeliveredRecipientsForIngest(ingest.ingest_id);
    const deliveredSet = new Set(delivered.map((e) => e.toLowerCase()));
    pendingRecipients = allRecipients.filter((e) => !deliveredSet.has(e.toLowerCase()));
    if (!pendingRecipients.length) {
      return {
        created: 0,
        delivered: 0,
        reason: 'already_notified',
        recipient_emails: allRecipients,
      };
    }
  }

  const roster = await resolveRosterForIngest(ingest);
  const hostEmail = roster.host?.email || allRecipients[0];

  return createAndDeliverSellerNotifications({
    sellerEmail: hostEmail,
    recipientEmails: pendingRecipients,
    meetingId: ingest.meeting_id,
    ingestId: ingest.ingest_id,
    alerts: intel.alerts,
    traceId,
    send,
    force,
    meetingTitle: normalizeMeetingTitle(ingest.title || ingest.meeting_id),
    templateContext: {
      hostEmail,
      meetingId: ingest.meeting_id,
      organizerEmail: hostEmail,
      receivedAt: ingest.received_at,
      signals: intel.signals || {},
      appUrl: process.env.FRONTEND_URL,
      traceId,
    },
  });
}

/**
 * Send host email for an ingest that already has intelligence but no notification yet.
 */
async function notifyHostForIngestIfMissing({ ingest, email: explicitRecipient, traceId, send = true, force = false }) {
  if (!ingest?.ingest_id) {
    return { created: 0, delivered: 0, reason: 'no_ingest' };
  }
  if (!force) {
    const { resolveNotificationRecipientsAsync } = require('./intelligencePipeline');
    const allRecipients = await resolveNotificationRecipientsAsync(ingest, explicitRecipient);
    const delivered = await getDeliveredRecipientsForIngest(ingest.ingest_id);
    const deliveredSet = new Set(delivered.map((e) => e.toLowerCase()));
    const pending = allRecipients.filter((e) => !deliveredSet.has(e.toLowerCase()));
    if (!pending.length && allRecipients.length) {
      return { created: 0, delivered: 0, reason: 'already_notified', recipient_emails: allRecipients };
    }
  }

  const rows = await runQuery(
    `SELECT * FROM ${DATASET}.meeting_intelligence WHERE ingest_id = @ingest_id ORDER BY processed_at DESC LIMIT 1`,
    { ingest_id: ingest.ingest_id }
  );
  const intelRow = rows[0];
  if (!intelRow) {
    return { created: 0, delivered: 0, reason: 'no_intelligence' };
  }

  let alerts = [];
  try {
    const { parseAlertsJson } = require('./calendarRoster');
    alerts = parseAlertsJson(intelRow.alerts_json).alerts;
  } catch {
    alerts = [];
  }

  const signals = {
    sentiment: intelRow.sentiment,
    sentiment_score: intelRow.sentiment_score,
    urgency: intelRow.urgency,
    intent: intelRow.intent,
    summary: intelRow.summary,
    risk_flags: intelRow.risk_flags || [],
    action_items: [],
    extraction_source: 'gemini',
  };

  const { buildAlertsFromSignals } = require('./intelligencePipeline');
  if (!alerts.length || !alerts.some((a) => a.category === 'meeting_summary')) {
    alerts = buildAlertsFromSignals(signals, {
      sentimentDelta: intelRow.sentiment_delta,
      gap: null,
      ingest,
    });
  }

  return notifyHostAfterIntelligence({
    ingest,
    intel: { skipped: false, alerts, signals },
    email: explicitRecipient,
    traceId,
    send,
    force,
  });
}

async function listSellerNotifications({ seller_email, limit = 50 } = {}) {
  let sql = `SELECT * FROM ${DATASET}.seller_notifications`;
  const params = { limit: Math.min(limit, 200) };

  if (seller_email) {
    sql += ` WHERE seller_email = @seller_email`;
    params.seller_email = seller_email;
  }
  sql += ` ORDER BY created_at DESC LIMIT @limit`;

  return runQuery(sql, params);
}

module.exports = {
  createAndDeliverSellerNotifications,
  notifyHostAfterIntelligence,
  notifyHostForIngestIfMissing,
  listSellerNotifications,
  sendViaGmail,
  publishPubSub,
  wasNotifiedForIngest,
  resolveGmailSender,
};
