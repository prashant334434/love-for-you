import { randomBytes } from 'node:crypto';
import { put } from '@vercel/blob';

const DEFAULT_WORDS = 'until it became you';
const PHOTO_RE = /^[wj][A-Za-z0-9_-]{100,80000}$/;
const MAX_BODY_BYTES = 120000;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req) {
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY_BYTES) return json({ error: 'Request too large' }, 413);

  let body;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: 'Request too large' }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const photo = typeof body?.photo === 'string' ? body.photo : '';
  if (!PHOTO_RE.test(photo)) return json({ error: 'Invalid photo data' }, 400);
  const words = ((typeof body.words === 'string' && body.words.trim()) || DEFAULT_WORDS).slice(0, 40);
  const colour = body.colour === 1 || body.colour === true ? 1 : 0;

  // When payments are switched on later, verify the payment here before saving the gift.
  const id = randomBytes(6).toString('base64url');         // 8 characters; put() refuses to overwrite, so a clash can't replace a gift
  try {
    await put(`gifts/${id}.json`, JSON.stringify({ photo, colour, words, createdAt: new Date().toISOString() }),
      { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: false });
  } catch (e) {
    console.error('Saving the gift failed. Is a private Vercel Blob store connected to this project?', e);
    return json({ error: 'The link couldn’t be saved. Try again in a moment.' }, 503);
  }
  return json({ id, url: `${new URL(req.url).origin}/g/${id}` }, 201);
}
