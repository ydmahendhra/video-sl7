const { extractDriveFileIdFromUrl: extract } = require('./googleDrive');
const sizes = ['1080p', '720p', '480p', '360p'];

// Old single-link records were automatically labelled 1080p regardless of size.
function variants(ep) {
  const url = ep.videoUrl || ep.sources?.[0]?.url || ep.embedUrl;
  const id = extract(url) || (ep.videoProvider === 'direct' && /^[\w-]{10,128}$/.test(ep.videoId || '') && ep.videoId);
  if (!id) return [];
  const list = [{ quality: 'Original', id, url }];
  for (const quality of sizes) {
    const source = ep.sources?.find(s => s.quality === quality);
    const next = extract(source?.url);
    if (next && !list.some(s => s.id === next)) list.push({ quality, id: next, url: source.url });
  }
  return list;
}

function selectVariant(ep, url) {
  const q = new URL(url).searchParams.get('quality') || 'Original';
  return variants(ep).find(s => s.quality === q);
}
module.exports = { variants, selectVariant, sizes };
