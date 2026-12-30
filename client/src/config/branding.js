export const DEFAULT_BRAND_NAME = 'DONGHUA TAMIL';
export const DEFAULT_LOGO_URL = '/assets/donghua-brand-v2.webp';
export function resolveBrandLogo(url) {
  if (!url || /(?:^|\/)logo\.png(?:[?#].*)?$/i.test(url) || url === import.meta.env.VITE_BRAND_LOGO_URL) return DEFAULT_LOGO_URL;
  return url;
}
