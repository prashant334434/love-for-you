import { getStore } from '@netlify/blobs';

const ID_RE = /^[A-Za-z0-9_-]{6,16}$/;

function json(body, status = 200, cache = 'no-store') {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
    },
  });
}

export default async (req, context) => {
  if (req.method !== 'GET') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const id = context.params?.id || '';
  if (!ID_RE.test(id)) {
    return json({ error: 'Invalid gift ID' }, 400);
  }

  const store = getStore({ name: 'gifts', consistency: 'strong' });
  const gift = await store.get(id, { type: 'json' });
  if (!gift || typeof gift.photo !== 'string') {
    return json({ error: 'Gift not found' }, 404);
  }

  return json(
    {
      photo: gift.photo,
      colour: gift.colour === 1 ? 1 : 0,
      words: typeof gift.words === 'string' ? gift.words : '',
    },
    200,
    'public, max-age=31536000, immutable'
  );
};

export const config = {
  path: '/api/gifts/:id',
};
