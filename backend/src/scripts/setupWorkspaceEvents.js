#!/usr/bin/env node
/**
 * One-time GCP setup for Workspace Events → Pub/Sub → transcript from Drive.
 *
 * Usage:
 *   node src/scripts/setupWorkspaceEvents.js
 *   node src/scripts/setupWorkspaceEvents.js --subscribe muttikavi@gmail.com
 */
require('dotenv').config();
const { getSetupInstructions, createMeetUserSubscription } = require('../services/workspaceEvents');

async function main() {
  const instructions = getSetupInstructions();
  console.log('\n=== Workspace Events + Pub/Sub setup ===\n');
  console.log('1. Create topic:');
  console.log(`   ${instructions.create_topic}\n`);
  console.log('2. Grant Meet push SA publisher on topic:');
  console.log(`   ${instructions.grant_publisher}\n`);
  console.log('3. Create pull subscription (local dev) or push (Cloud Run):');
  console.log(`   ${instructions.create_sub}\n`);
  console.log('   Push (production):');
  console.log(`   gcloud pubsub subscriptions create workspace-meet-events-push --topic=${process.env.WORKSPACE_EVENTS_PUBSUB_TOPIC || 'workspace-meet-events'} --push-endpoint=https://YOUR_CLOUD_RUN_URL/api/meetings/workspace/pubsub\n`);
  console.log('4. Enable APIs:');
  console.log('   gcloud services enable meet.googleapis.com workspaceevents.googleapis.com pubsub.googleapis.com\n');
  console.log('5. OAuth: re-connect seller account at /api/auth/google/start\n');
  console.log('6. Set env: WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION=workspace-meet-events-sub\n');
  console.log('Event types:', instructions.event_types.join(', '));
  console.log('Topic:', instructions.topic);

  const emailArg = process.argv.find((a) => a.startsWith('--subscribe'));
  const email = emailArg
    ? process.argv[process.argv.indexOf(emailArg) + 1] || process.env.DEFAULT_CALENDAR_EMAIL
    : process.argv.includes('--subscribe')
      ? process.env.DEFAULT_CALENDAR_EMAIL
      : null;

  if (email) {
    console.log(`\nCreating subscription for ${email}...`);
    const sub = await createMeetUserSubscription(email);
    console.log('Created:', JSON.stringify(sub, null, 2));
  } else {
    console.log('\nTo create Workspace Events subscription:');
    console.log('  node src/scripts/setupWorkspaceEvents.js --subscribe your@email.com');
    console.log('  or POST /api/meetings/workspace/subscribe { "email": "your@email.com" }');
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
