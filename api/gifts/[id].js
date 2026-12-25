import { get } from '@vercel/blob';

const json = (body, status = 200, cache = 'no-store') => Response.json(body, { status, headers: { 'Cache-Control': cache } });

export async function GET(req) {
  const id = new URL(req.url).pathname.split('/')[3] || '';
  if (!/^[A-Za-z0-9_-]{6,16}$/.test(id)) return json({ error: 'Invalid gift ID' }, 400);

  try {
    const found = await get(`gifts/${id}.json`, { access: 'private' });
    if (!found?.stream) return json({ error: 'Gift not found' }, 404);
    const { photo, colour, words } = await new Response(found.stream).json();
    return json({ photo, colour, words }, 200, 'public, max-age=31536000, immutable');
  } catch (e) {
    console.error('Loading the gift failed. Is a private Vercel Blob store connected to this project?', e);
    return json({ error: 'The gift couldn’t be loaded' }, 503);
  }
}
