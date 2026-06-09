/**
 * Meet intelligence notification — HTML + plain-text email templates.
 * Table-based layout for Gmail/Outlook compatibility.
 */

function escapeHtml(value) {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

function sentimentStyle(sentiment, score) {
  const s = (sentiment || '').toLowerCase();
  if (s === 'positive' || (score != null && score > 0.2)) {
    return { bg: '#E8F5E9', border: '#2E7D32', text: '#1B5E20', label: 'Positive' };
  }
  if (s === 'negative' || (score != null && score < -0.2)) {
    return { bg: '#FFEBEE', border: '#C62828', text: '#B71C1C', label: 'Negative' };
  }
  return { bg: '#FFF8E1', border: '#F9A825', text: '#F57F17', label: 'Neutral' };
}

function priorityStyle(priority) {
  if (priority === 'high') return { bg: '#FFEBEE', color: '#C62828' };
  if (priority === 'medium') return { bg: '#FFF3E0', color: '#E65100' };
  return { bg: '#E3F2FD', color: '#1565C0' };
}

function categoryLabel(category) {
  const labels = {
    meeting_summary: 'Call summary',
    sentiment: 'Sentiment alert',
    sentiment_drop: 'Sentiment drop',
    urgency: 'High urgency',
    intent: 'Customer intent',
    risk: 'Risk flag',
    activity_gap: 'Activity gap',
    crm_link: 'CRM link',
  };
  return labels[category] || category;
}

function listSection(title, items, bulletColor = '#1a237e') {
  if (!items?.length) return '';
  const lis = items
    .map(
      (item) =>
        `<tr><td style="padding:6px 0 6px 20px;font-size:14px;line-height:1.5;color:#333;vertical-align:top;">
          <span style="color:${bulletColor};font-weight:bold;margin-left:-14px;margin-right:8px;">•</span>${escapeHtml(item)}
        </td></tr>`
    )
    .join('');
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0;">
      <tr><td style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#666;padding-bottom:8px;">${escapeHtml(title)}</td></tr>
      ${lis}
    </table>`;
}

function alertRows(alerts) {
  const extra = (alerts || []).filter((a) => a.category !== 'meeting_summary');
  if (!extra.length) return '';

  const rows = extra
    .map((a) => {
      const p = priorityStyle(a.priority);
      return `
        <tr>
          <td style="padding:12px 16px;border-bottom:1px solid #eee;vertical-align:top;">
            <span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600;background:${p.bg};color:${p.color};margin-bottom:6px;">
              ${escapeHtml(categoryLabel(a.category))} · ${escapeHtml(a.priority || 'medium')}
            </span>
            <div style="font-size:14px;font-weight:600;color:#1a237e;margin-bottom:4px;">${escapeHtml(a.title)}</div>
            <div style="font-size:13px;line-height:1.5;color:#444;">${escapeHtml(a.message)}</div>
          </td>
        </tr>`;
    })
    .join('');

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;">
      <tr><td style="background:#f5f7ff;padding:12px 16px;font-size:13px;font-weight:700;color:#1a237e;">Additional alerts</td></tr>
      ${rows}
    </table>`;
}

/**
 * @param {object} params
 * @param {string} params.hostEmail
 * @param {string} params.meetingTitle
 * @param {string} params.meetingId
 * @param {string} [params.receivedAt]
 * @param {string} [params.ingestId]
 * @param {object} [params.signals] - Gemini extraction
 * @param {object[]} [params.alerts]
 * @param {string} [params.appUrl]
 * @param {string} [params.traceId]
 */
function renderMeetIntelligenceEmailHtml({
  hostEmail,
  recipientEmail,
  meetingTitle,
  meetingId,
  receivedAt,
  ingestId,
  signals = {},
  alerts = [],
  appUrl,
  traceId,
}) {
  const greetEmail = recipientEmail || hostEmail || 'there';
  const title = normalizeMeetingTitle(meetingTitle || meetingId || 'Your Meet call');
  const sent = sentimentStyle(signals.sentiment, signals.sentiment_score);
  const scoreText =
    signals.sentiment_score != null ? signals.sentiment_score.toFixed(2) : '—';
  const summary =
    signals.summary ||
    alerts.find((a) => a.category === 'meeting_summary')?.message ||
    'Gemini finished analyzing your meeting transcript.';
  const dashboardUrl = appUrl || process.env.FRONTEND_URL || 'http://localhost:3000';

  const metaRows = [
    ['Meeting', title],
    ['Meet code / ID', meetingId || '—'],
    ['Captured', formatDate(receivedAt)],
    ...(signals.intent ? [['Customer intent', signals.intent]] : []),
    ...(signals.urgency ? [['Urgency', signals.urgency]] : []),
    ...(signals.extraction_source ? [['AI source', signals.extraction_source]] : []),
  ]
    .map(
      ([label, value]) => `
      <tr>
        <td style="padding:8px 12px;font-size:12px;color:#666;width:140px;vertical-align:top;">${escapeHtml(label)}</td>
        <td style="padding:8px 12px;font-size:13px;color:#222;font-weight:500;">${escapeHtml(value)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Meet Intelligence — ${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f0f2f5;font-family:Inter,Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0f2f5;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#1a237e 0%,#283593 100%);padding:28px 32px;">
              <div style="font-size:12px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:rgba(255,255,255,0.75);margin-bottom:8px;">GTM Intelligence</div>
              <div style="font-size:22px;font-weight:700;color:#ffffff;line-height:1.3;">Meet call intelligence ready</div>
              <div style="font-size:14px;color:rgba(255,255,255,0.85);margin-top:8px;">Hi ${escapeHtml(greetEmail)}, this meeting transcript was analyzed by Gemini.</div>
            </td>
          </tr>

          <!-- Sentiment banner -->
          <tr>
            <td style="padding:24px 32px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${sent.bg};border:1px solid ${sent.border};border-radius:8px;">
                <tr>
                  <td style="padding:16px 20px;">
                    <div style="font-size:12px;font-weight:600;text-transform:uppercase;color:${sent.text};opacity:0.85;">Sentiment</div>
                    <div style="font-size:20px;font-weight:700;color:${sent.text};margin-top:4px;">${escapeHtml(sent.label)} <span style="font-size:14px;font-weight:500;">(score ${scoreText})</span></div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Meeting meta -->
          <tr>
            <td style="padding:24px 32px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e8eaf6;border-radius:8px;">
                ${metaRows}
              </table>
            </td>
          </tr>

          <!-- Summary -->
          <tr>
            <td style="padding:24px 32px 0;">
              <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#666;margin-bottom:8px;">Executive summary</div>
              <div style="font-size:15px;line-height:1.6;color:#333;background:#f8f9ff;border-left:4px solid #1a237e;padding:16px 20px;border-radius:0 8px 8px 0;">
                ${escapeHtml(summary)}
              </div>
            </td>
          </tr>

          <!-- Lists -->
          <tr>
            <td style="padding:0 32px 8px;">
              ${listSection('Risk flags', signals.risk_flags, '#C62828')}
              ${listSection('Key concerns', signals.key_concerns, '#E65100')}
              ${listSection('Recommended actions', signals.action_items, '#1a237e')}
            </td>
          </tr>

          <!-- Extra alerts -->
          <tr>
            <td style="padding:0 32px 24px;">
              ${alertRows(alerts)}
            </td>
          </tr>

          <!-- CTA -->
          <tr>
            <td style="padding:0 32px 32px;" align="center">
              <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#1a237e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 28px;border-radius:6px;">Open dashboard</a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#fafafa;padding:16px 32px;border-top:1px solid #eee;">
              <div style="font-size:11px;color:#888;line-height:1.5;">
                Automated by Live Agent pipeline · Gemini Project llm<br/>
                ${ingestId ? `Ingest: ${escapeHtml(ingestId.slice(0, 8))}… · ` : ''}${traceId ? `Trace: ${escapeHtml(traceId)}` : ''}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderMeetIntelligenceEmailText({
  hostEmail,
  recipientEmail,
  meetingTitle,
  meetingId,
  receivedAt,
  signals = {},
  alerts = [],
  appUrl,
}) {
  const title = normalizeMeetingTitle(meetingTitle || meetingId || 'Your Meet call');
  const summary = signals.summary || 'See dashboard for details.';
  const greetEmail = recipientEmail || hostEmail || 'there';
  const lines = [
    'GTM Intelligence — Meet call intelligence',
    '',
    `Hi ${greetEmail},`,
    '',
    `Meeting: ${title}`,
    `ID: ${meetingId || '—'}`,
    `Captured: ${formatDate(receivedAt)}`,
    '',
    `Sentiment: ${signals.sentiment || '—'} (${signals.sentiment_score ?? 'n/a'})`,
    `Urgency: ${signals.urgency || '—'}`,
    `Intent: ${signals.intent || '—'}`,
    '',
    'SUMMARY',
    summary,
    '',
  ];

  if (signals.risk_flags?.length) {
    lines.push('RISK FLAGS', ...signals.risk_flags.map((f) => `- ${f}`), '');
  }
  if (signals.action_items?.length) {
    lines.push('ACTIONS', ...signals.action_items.map((a) => `- ${a}`), '');
  }

  const extra = (alerts || []).filter((a) => a.category !== 'meeting_summary');
  if (extra.length) {
    lines.push('ALERTS');
    for (const a of extra) {
      lines.push(`- [${a.priority}] ${a.title}: ${a.message}`);
    }
    lines.push('');
  }

  lines.push(`Dashboard: ${appUrl || process.env.FRONTEND_URL || 'http://localhost:3000'}`);
  return lines.join('\n');
}

/**
 * Meet titles from Google Meet tabs are often duplicated back-to-back.
 * e.g. "Escalation on Project delayEscalation on Project delay"
 */
function normalizeMeetingTitle(title) {
  if (!title || typeof title !== 'string') return 'Meet call';
  let t = title.trim().replace(/\s+/g, ' ');
  if (!t) return 'Meet call';

  const half = Math.floor(t.length / 2);
  if (half >= 4 && t.slice(0, half) === t.slice(half)) {
    t = t.slice(0, half).trim();
  }

  for (let len = Math.floor(t.length / 2); len >= 4; len--) {
    const head = t.slice(0, len);
    if (t.startsWith(head + head)) {
      t = head.trim();
      break;
    }
  }

  return t || 'Meet call';
}

function buildEmailSubject(meetingTitle, signals) {
  const title = normalizeMeetingTitle(meetingTitle);
  const sentiment = signals?.sentiment ? ` - ${signals.sentiment}` : '';
  return `[Meet Intelligence] ${title}${sentiment}`;
}

module.exports = {
  escapeHtml,
  normalizeMeetingTitle,
  renderMeetIntelligenceEmailHtml,
  renderMeetIntelligenceEmailText,
  buildEmailSubject,
};
