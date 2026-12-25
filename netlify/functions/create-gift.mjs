import { randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ID_LEN = 7;
const DEFAULT_WORDS = 'until it became you';
const PHOTO_RE = /^[wj][A-Za-z0-9_-]{100,80000}$/;
const MAX_BODY_BYTES = 120000;

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

function makeId() {
  const maxByte = 256 - (256 % ID_ALPHABET.length);
  let id = '';
  while (id.length < ID_LEN) {
    for (const byte of randomBytes(ID_LEN * 2)) {
      if (byte < maxByte && id.length < ID_LEN) {
        id += ID_ALPHABET[byte % ID_ALPHABET.length];
      }
    }
  }
  return id;
}

export default async (req) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY_BYTES) {
    return json({ error: 'Request too large' }, 413);
  }

  let raw;
  try {
    raw = await req.text();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }
  if (raw.length > MAX_BODY_BYTES) {
    return json({ error: 'Request too large' }, 413);
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const photo = typeof body?.photo === 'string' ? body.photo : '';
  if (!PHOTO_RE.test(photo)) {
    return json({ error: 'Invalid photo data' }, 400);
  }

  const rawWords = typeof body?.words === 'string' ? body.words.trim() : '';
  const words = (rawWords || DEFAULT_WORDS).slice(0, 40);
  const colour = body?.colour === 1 || body?.colour === true ? 1 : 0;

  // When payments are switched on later, verify the payment here before saving the gift.
  const store = getStore({ name: 'gifts', consistency: 'strong' });

  let id = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = makeId();
    const existing = await store.getMetadata(candidate);
    if (!existing) {
      id = candidate;
      break;
    }
  }
  if (!id) {
    return json({ error: 'Could not allocate link ID' }, 503);
  }

  await store.setJSON(id, {
    photo,
    colour,
    words,
    createdAt: new Date().toISOString(),
  });

  const origin = new URL(req.url).origin;
  return json({ id, url: `${origin}/g/${id}` }, 201);
};

export const config = {
  path: '/api/gifts',
};
