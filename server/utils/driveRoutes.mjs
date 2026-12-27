import { selectSource } from './sources.mjs';

export function driveQualityRoutes({ authorize, issue, verify, accessToken, send = fetch }) {
  const baseHeaders = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  const fail = (status) => new Response(null, { status, headers: baseHeaders });

  return {
    async ticket(req, episodeId, quality) {
      const item = await authorize(req, episodeId);
      if (!item) return fail(403);
      let pick;
      try {
        pick = selectSource(item.driveSources, quality);
      } catch {
        return fail(422);
      }
      const expiresAt = Math.floor(Date.now() / 1000) + 600;
      const token = await issue(req, { episodeId, quality: pick.quality, expiresAt });
      return Response.json(
        {
          ok: true,
          quality: pick.quality,
          qualities: pick.qualities,
          expiresAt,
          streamUrl: '/api/stream/' + encodeURIComponent(token),
        },
        { headers: baseHeaders }
      );
    },

    async stream(req, token) {
      const t = await verify(req, token);
      if (!t || !(t.expiresAt > Date.now() / 1000)) return fail(403);
      const item = await authorize(req, t.episodeId);
      if (!item) return fail(403);
      let pick;
      try {
        pick = selectSource(item.driveSources, t.quality);
      } catch {
        return fail(404);
      }
      const range = req.headers.get('range');
      if (range !== null && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
        return fail(416);
      }
      const key = await accessToken();
      if (!key) return fail(503);

      const url =
        'https://www.googleapis.com/drive/v3/files/' +
        encodeURIComponent(pick.fileId) +
        '?alt=media&supportsAllDrives=true';
      const r = await send(url, {
        signal: req.signal,
        redirect: 'follow',
        headers: {
          Authorization: 'Bearer ' + key,
          'Accept-Encoding': 'identity',
          ...(range ? { Range: range } : {}),
        },
      });
      const h = new Headers(baseHeaders);
      const cr = r.headers.get('content-range') || '';
      const rawType = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const isPlayableVideoType =
        /^video\/(mp4|webm|x-matroska|quicktime|ogg)$/.test(rawType) ||
        rawType === 'application/octet-stream';

      if (r.status === 416) {
        await r.body?.cancel();
        if (/^bytes \*\/\d+$/.test(cr)) h.set('Content-Range', cr);
        return new Response(null, { status: 416, headers: h });
      }
      if (
        r.status !== (range ? 206 : 200) ||
        (range && !/^bytes \d+-\d+\/\d+$/.test(cr)) ||
        !isPlayableVideoType
      ) {
        await r.body?.cancel();
        return fail([404, 429].includes(r.status) ? r.status : 502);
      }
      h.set('Content-Type', rawType.startsWith('video/') ? rawType : 'video/mp4');
      h.set('Accept-Ranges', 'bytes');
      if (range) h.set('Content-Range', cr);
      const len = r.headers.get('content-length');
      if (len) h.set('Content-Length', len);
      return new Response(r.body, { status: r.status, headers: h });
    },
  };
}
