const crypto = require('crypto');

function validAdUrl(value) {
  try {
    const raw = String(value || '').trim();
    if (!/^https?:\/\//i.test(raw)) return false;
    const url = new URL(raw);
    return ['https:', 'http:'].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function providerEnvName(name) {
  const key = String(name || '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return key ? key + '_API_KEY' : '';
}

// Slot credentials take priority over provider-wide credentials. The slug is an
// immutable record identity, not a provider name (Ad 3 can also be AroLinks).
function resolveProviderKey(provider, index, env = process.env) {
  return String(provider.apiKey || env['AD_SLOT_' + index + '_API_KEY'] ||
    env[providerEnvName(provider.name)] || '').trim();
}

function resolveLaunchMode(provider, index, key) {
  if (provider.launchMode === 'direct' || provider.launchMode === 'api') return provider.launchMode;
  // Preserve existing API-based slots and direct-link slots on upgrade.
  return index <= 2 && key ? 'api' : 'direct';
}

function hasLaunchTarget(provider) {
  return validAdUrl(provider.shortUrl) ||
    (provider.launchMode === 'api' && Boolean(provider.apiKey) && validAdUrl(provider.apiEndpoint));
}

function launchVersion(provider) {
  return crypto.createHash('sha256').update(JSON.stringify([
    provider.id || '', provider.shortUrl || '', provider.launchMode,
    provider.launchMode === 'api' ? provider.apiEndpoint || '' : '',
    provider.launchMode === 'api' ? provider.apiKey || '' : '',
  ])).digest('hex');
}

function sessionMatchesProvider(session, provider) {
  if (session.status === 'verified') return true;
  if (!provider?.enabled || !hasLaunchTarget(provider)) return false;
  if (session.launchVersion) return session.launchVersion === launchVersion(provider);
  // Pre-upgrade sessions stored the original URL instead of the generated URL.
  return provider.launchMode === 'direct' && session.steps?.[0]?.shortUrl === provider.shortUrl;
}

// Destination keys are generated as 32 hexadecimal characters. Normalize only
// that representation; never turn an unknown/empty key into an accepted key.
function destinationKeysEqual(candidate, stored) {
  const left = String(candidate || '').trim();
  const right = String(stored || '').trim();
  if (!left || !right) return false;
  if (/^[0-9a-f]{32}$/i.test(left) && /^[0-9a-f]{32}$/i.test(right)) {
    return left.toLowerCase() === right.toLowerCase();
  }
  return left === right;
}

function parseLegacyReturnUrl(raw, env = process.env) {
  try {
    const url = new URL(String(raw || '').trim());
    const configuredOrigins = String(env.CLIENT_ORIGIN || '').split(',')
      .map(value => { try { return new URL(value.trim()).origin; } catch { return ''; } });
    const allowed = ['https://donghuatamil.site', 'https://www.donghuatamil.site', ...configuredOrigins];
    if (url.protocol !== 'https:' || url.username || url.password || !allowed.includes(url.origin)) return '';
    const match = url.pathname.match(/^\/watch-ad-complete\/([0-9a-f]{32})\/?$/i);
    return match ? match[1].toLowerCase() : '';
  } catch { return ''; }
}

function isKnownDestinationKey(key, config) {
  return destinationKeysEqual(key, config.watchAdDestinationKey) ||
    (config.watchAdPreviousDestinationKeys || []).some(previous => destinationKeysEqual(key, previous));
}

function matchesApprovedProviderReturn(key, session, provider) {
  return Boolean(provider?.id && session?.providerId &&
    String(session.providerId) === String(provider.id) &&
    Number(session.providerIndex) === Number(provider.providerIndex) &&
    provider.enabled && provider.launchMode === 'direct' &&
    destinationKeysEqual(key, provider.legacyReturnKey) &&
    sessionMatchesProvider(session, provider));
}

// Compare-and-set on the database: concurrent cold starts, admin reads and
// seeding cannot publish different keys or overwrite the persisted winner.
async function ensureRewardDestination(PaymentConfig, doc) {
  if (String(doc?.watchAdDestinationKey || '').trim()) return doc;
  const candidate = crypto.randomBytes(16).toString('hex');
  if (!doc) {
    try {
      doc = await PaymentConfig.findOneAndUpdate(
        { key: 'default' }, { $setOnInsert: { key: 'default', watchAdDestinationKey: candidate } },
        { upsert: true, new: true }
      ).lean();
    } catch (err) {
      if (err.code !== 11000) throw err;
      doc = await PaymentConfig.findOne({ key: 'default' }).lean();
    }
    if (String(doc?.watchAdDestinationKey || '').trim()) return doc;
  }
  const updated = await PaymentConfig.findOneAndUpdate(
    { key: 'default', $or: [
      { watchAdDestinationKey: { $exists: false } },
      { watchAdDestinationKey: null },
      { watchAdDestinationKey: '' },
    ] },
    { $set: { watchAdDestinationKey: candidate } },
    { new: true }
  ).lean();
  const saved = updated || await PaymentConfig.findOne({ key: 'default' }).lean();
  if (!String(saved?.watchAdDestinationKey || '').trim()) throw new Error('Unable to persist reward destination key');
  return saved;
}

// Slot defaults take effect for older configured ads immediately, without
// overwriting their link, reward amount or any future administrator override.
const AD_COOLDOWN_DEFAULTS = [720, 1440, 1440, 1440, 1440, 720, 720, 720];
function defaultRewardCooldownMinutes(slot) {
  return AD_COOLDOWN_DEFAULTS[Number(slot) - 1] ?? 720;
}
function validRewardCooldownMinutes(value) {
  if (value === '' || value === null || value === undefined ||
      !['number', 'string'].includes(typeof value)) return false;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 10080;
}
function resolveRewardCooldownMinutes(provider, slot) {
  // Existing records predate the eight-slot timing schedule. Only deliberate
  // admin timing edits under the new schedule override the new defaults.
  if ((provider?.cooldownScheduleVersion === 1 || Number(slot) > AD_COOLDOWN_DEFAULTS.length) &&
      validRewardCooldownMinutes(provider?.cooldownMinutes)) return Number(provider.cooldownMinutes);
  return defaultRewardCooldownMinutes(slot);
}

module.exports = { validAdUrl, providerEnvName, resolveProviderKey, resolveLaunchMode,
  hasLaunchTarget, launchVersion, sessionMatchesProvider, destinationKeysEqual, parseLegacyReturnUrl,
  isKnownDestinationKey, matchesApprovedProviderReturn, ensureRewardDestination,
  defaultRewardCooldownMinutes, validRewardCooldownMinutes, resolveRewardCooldownMinutes };
