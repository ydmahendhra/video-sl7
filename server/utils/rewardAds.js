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

module.exports = { validAdUrl, providerEnvName, resolveProviderKey, resolveLaunchMode,
  hasLaunchTarget, launchVersion, sessionMatchesProvider };
