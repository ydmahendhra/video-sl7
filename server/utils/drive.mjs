// Server only. Bind this factory once in the target app.
export function driveHandler(resolveEpisode, getToken, send = fetch) {
  return async function stream(request, episodeId) {
    const headers = new Headers({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    const fail = (status) => new Response(null, { status, headers });
    if (request.method !== 'GET') return fail(405);
    try {
      const item = await resolveEpisode(request, episodeId);
      if (!item || item.provider !== 'gdrive') return fail(404);
      if (item.allowed !== true) return fail(403);
      if (!/^[\w-]+$/.test(item.fileId || '')) return fail(422);
      const range = request.headers.get('range');
      if (range !== null && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return fail(416);
      const token = await getToken();
      if (!token) return fail(503);
      const url =
        'https://www.googleapis.com/drive/v3/files/' +
        item.fileId +
        '?alt=media&supportsAllDrives=true';
      const src = await send(url, {
        headers: {
          Authorization: 'Bearer ' + token,
          'Accept-Encoding': 'identity',
          ...(item.resourceKey && /^[\w-]+$/.test(item.resourceKey)
            ? { 'X-Goog-Drive-Resource-Keys': item.fileId + '/' + item.resourceKey } : {}),
          ...(range ? { Range: range } : {}),
        },
        signal: request.signal,
        redirect: 'follow',
      });
      const reject = async (code) => {
        await src.body?.cancel();
        return fail(code);
      };
      const cr = src.headers.get('content-range') || '';
      const rawType = (src.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const isPlayableVideoType =
        /^video\/(mp4|webm|x-matroska|quicktime|ogg)$/.test(rawType) ||
        rawType === 'application/octet-stream';
      if (src.status === 416) {
        if (/^bytes \*\/\d+$/.test(cr)) headers.set('Content-Range', cr);
        return reject(416);
      }
      if (src.status === 429) return reject(429);
      if (src.status === 404) return reject(404);
      if (
        src.status !== (range ? 206 : 200) ||
        (range && !/^bytes \d+-\d+\/\d+$/.test(cr)) ||
        !isPlayableVideoType
      ) {
        return reject(502);
      }
      headers.set('Content-Type', rawType.startsWith('video/') ? rawType : 'video/mp4');
      headers.set('Accept-Ranges', 'bytes');
      if (range) headers.set('Content-Range', cr);
      const length = src.headers.get('content-length');
      if (length) headers.set('Content-Length', length);
      return new Response(src.body, { status: src.status, headers });
    } catch {
      return fail(502);
    }
  };
}
