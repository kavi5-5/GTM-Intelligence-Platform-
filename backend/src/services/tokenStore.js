/**
 * OAuth token storage — Firestore (prod) or local file (dev fallback).
 */
const fs = require('fs');
const path = require('path');
const { Firestore } = require('@google-cloud/firestore');

const COLLECTION = 'calendar_connections';
const LOCAL_FILE = path.join(__dirname, '../../.oauth-tokens.json');

const gcpAuthOptions = process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON
  ? { credentials: JSON.parse(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON) }
  : process.env.GOOGLE_APPLICATION_CREDENTIALS
    ? { keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS }
    : {};

let db = null;
function getFirestore() {
  if (!db) {
    db = new Firestore({
      projectId: process.env.GCP_PROJECT_ID,
      ...gcpAuthOptions,
    });
  }
  return db;
}

function useFileStore() {
  return (
    process.env.OAUTH_TOKEN_STORE === 'file' ||
    process.env.NODE_ENV === 'development'
  );
}

function isFirestoreNotFound(err) {
  const msg = String(err?.message || err?.details || '');
  return err?.code === 5 || msg.includes('NOT_FOUND');
}

function readLocalStore() {
  try {
    if (!fs.existsSync(LOCAL_FILE)) return {};
    return JSON.parse(fs.readFileSync(LOCAL_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeLocalStore(data) {
  fs.writeFileSync(LOCAL_FILE, JSON.stringify(data, null, 2), 'utf8');
}

async function saveConnection(doc) {
  const email = doc.email;

  if (!useFileStore()) {
    try {
      const existing = await getFirestore().collection(COLLECTION).doc(email).get();
      if (existing.exists && !doc.refresh_token) {
        doc.refresh_token = existing.data().refresh_token;
      }
      await getFirestore().collection(COLLECTION).doc(email).set(doc, { merge: true });
      return { storage: 'firestore', email };
    } catch (err) {
      if (!isFirestoreNotFound(err)) throw err;
      console.warn('[tokenStore] Firestore NOT_FOUND — falling back to local file');
    }
  }

  const all = readLocalStore();
  if (all[email] && !doc.refresh_token) {
    doc.refresh_token = all[email].refresh_token;
  }
  all[email] = doc;
  writeLocalStore(all);
  return { storage: 'file', email, path: LOCAL_FILE };
}

async function getConnection(email) {
  if (!useFileStore()) {
    try {
      const snap = await getFirestore().collection(COLLECTION).doc(email).get();
      if (!snap.exists) return null;
      return snap.data();
    } catch (err) {
      if (!isFirestoreNotFound(err)) throw err;
    }
  }

  const all = readLocalStore();
  return all[email] || null;
}

async function listConnectedUsers() {
  if (!useFileStore()) {
    try {
      const snap = await getFirestore().collection(COLLECTION).get();
      return snap.docs.map((d) => ({
        email: d.id,
        updated_at: d.data().updated_at,
        has_refresh_token: Boolean(d.data().refresh_token),
        storage: 'firestore',
      }));
    } catch (err) {
      if (!isFirestoreNotFound(err)) throw err;
    }
  }

  const all = readLocalStore();
  return Object.keys(all).map((email) => ({
    email,
    updated_at: all[email].updated_at,
    has_refresh_token: Boolean(all[email].refresh_token),
    storage: 'file',
  }));
}

module.exports = { saveConnection, getConnection, listConnectedUsers };
