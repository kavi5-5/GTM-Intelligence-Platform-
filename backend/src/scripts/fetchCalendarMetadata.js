/**
 * Print Google Calendar metadata for a meeting.
 * Usage:
 *   node src/scripts/fetchCalendarMetadata.js --email user@gmail.com --event-id abc123
 *   node src/scripts/fetchCalendarMetadata.js --email user@gmail.com --meet-code abc-defg-hij
 */
require('dotenv').config();
const { getCalendarMeetingMetadata } = require('../services/calendarRoster');

function readArg(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
}

async function main() {
  const email = readArg('--email') || process.env.DEFAULT_CALENDAR_EMAIL;
  const eventId = readArg('--event-id');
  const meetCode = readArg('--meet-code');
  const meetLink = readArg('--meet-link');

  if (!email) {
    console.error('Missing --email or DEFAULT_CALENDAR_EMAIL in .env');
    process.exit(1);
  }
  if (!eventId && !meetCode && !meetLink) {
    console.error('Provide --event-id, --meet-code, or --meet-link');
    process.exit(1);
  }

  const metadata = await getCalendarMeetingMetadata({
    calendarEmail: email,
    eventId,
    meetCode,
    meetLink,
  });

  console.log(JSON.stringify(metadata, null, 2));
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
