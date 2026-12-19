const crypto = require('crypto');
const { isGoogleDriveConfigured, uploadBufferToDrive } = require('./googleDrive');

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function isCloudStorageConfigured() {
  return isGoogleDriveConfigured() || isCloudinaryConfigured();
}

/**
 * Uploads an image or media buffer to Google Drive (primary) into its category folder,
 * or falls back to Cloudinary if Google Drive is not configured.
 */
async function uploadImageToCloud(buffer, mimetype, originalName = 'image', kind = 'poster') {
  if (isGoogleDriveConfigured()) {
    const driveFile = await uploadBufferToDrive(buffer, {
      mimeType: mimetype || 'image/jpeg',
      originalName,
      kind,
    });
    return {
      url: `/api/media/file/${driveFile.fileId}`,
      publicId: driveFile.fileId,
      driveFileId: driveFile.fileId,
      driveFolderId: driveFile.folderId,
      mimeType: driveFile.mimeType,
      sizeBytes: driveFile.sizeBytes,
      provider: 'gdrive',
    };
  }

  if (!isCloudinaryConfigured()) {
    throw new Error(
      'Google Drive cloud storage is not configured. Set GOOGLE_DRIVE_CLIENT_EMAIL + GOOGLE_DRIVE_PRIVATE_KEY (or OAuth credentials) in environment variables.'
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
  isGoogleDriveConfigured,
  isCloudinaryConfigured,
  isCloudStorageConfigured,
  uploadImageToCloud,
  isValidExternalImageUrl,
};
