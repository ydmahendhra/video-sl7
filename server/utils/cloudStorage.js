const crypto = require('crypto');

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

/**
 * Uploads an image buffer directly to Cloudinary using signed HTTPS upload.
 * Works identically in local Node.js and Vercel serverless functions (no local disk writes).
 */
async function uploadImageToCloud(buffer, mimetype, originalName = 'image') {
  if (!isCloudinaryConfigured()) {
    throw new Error(
      'Cloud image storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in environment variables, or paste an External Image URL.'
    );
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET.trim();
  const folder = (process.env.CLOUDINARY_UPLOAD_FOLDER || 'donghua-tamil').trim();
  const timestamp = Math.floor(Date.now() / 1000);

  const signPayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signPayload).digest('hex');

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimetype || 'image/jpeg' }), originalName);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20000),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.secure_url) {
    throw new Error(data?.error?.message || 'Cloudinary upload failed');
  }

  return {
    url: data.secure_url,
    publicId: data.public_id || '',
    provider: 'cloudinary',
  };
}

/**
 * Validates a user-supplied external image URL (no scraping or downloading).
 */
function isValidExternalImageUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return false;
  try {
    const parsed = new URL(input);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

module.exports = {
  isCloudinaryConfigured,
  uploadImageToCloud,
  isValidExternalImageUrl,
};
