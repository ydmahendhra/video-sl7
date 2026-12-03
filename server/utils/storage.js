/**
 * Converts a title into a URL-friendly slug ID.
 */
function slugify(text) {
  return (
    String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `donghua-${Date.now()}`
  );
}

module.exports = { slugify };
