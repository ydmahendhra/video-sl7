export const DRIVE_QUALITY_LABELS = ['Original', '1080p', '720p', '480p', '360p'];

export function extractDriveFileIdStrict(value) {
  const raw = String(value || '').trim();
  const valid = /^[A-Za-z0-9_-]{10,200}$/;
  if (valid.test(raw)) return raw;

  const localMatch = raw.match(/\/api\/media\/(?:stream|file)\/([A-Za-z0-9_-]{10,200})/);
  if (localMatch?.[1] && valid.test(localMatch[1])) return localMatch[1];

  const url = new URL(raw);
  const host = url.hostname.toLowerCase();
  if (
    url.origin !== 'https://drive.google.com' &&
    !host.endsWith('.drive.google.com') &&
    host !== 'docs.google.com'
  ) {
    throw new Error('Bad origin');
  }
  const id =
    url.pathname.match(/^\/(?:file\/)?d\/([^/]+)/)?.[1] ||
    url.searchParams.get('id') ||
    '';
  if (!valid.test(id)) throw new Error('Bad Drive ID');
  return id;
}

/**
 * Merges quality-labeled Google Drive links on an authorized admin create/update.
 * Preserves absent keys from `previous`; requires explicit `null` to remove a resolution.
 */
export function mergeSources(previous, edits) {
  const out = {};
  for (const label of DRIVE_QUALITY_LABELS) {
    const hasEdit = edits && Object.hasOwn(edits, label);
    const value = hasEdit ? edits[label] : previous?.[label];
    if (value !== null && value !== undefined && String(value).trim()) {
      out[label] = extractDriveFileIdStrict(value);
    }
  }
  if (!Object.keys(out).length) {
    throw new Error('At least one source required');
  }
  const ids = Object.entries(out)
    .filter(([k]) => k !== 'Original')
    .map(([, id]) => id);
  if (new Set(ids).size !== ids.length) {
    throw new Error('Duplicate resolution ID');
  }
  return out;
}

/**
 * Selects the requested (or default) resolution from an episode's driveSources map.
 */
export function selectSource(map, requested) {
  const qualities = DRIVE_QUALITY_LABELS.filter((k) => Boolean(map?.[k]));
  if (!qualities.length) {
    throw new Error('Unavailable resolution');
  }
  const quality = requested || (qualities.includes('1080p') ? '1080p' : qualities[0]);
  if (!qualities.includes(quality)) {
    throw new Error('Unavailable resolution');
  }
  return { qualities, quality, fileId: map[quality] };
}
