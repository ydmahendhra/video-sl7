const crypto = require('crypto');

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

const CATEGORY_FOLDER_NAMES = {
  video: 'Donghua Videos',
  movie: 'Donghua Movies',
  profile: 'Profile Images',
  poster: 'Posters',
  thumbnail: 'Thumbnails',
  cover: 'Cover Images',
  banner: 'Cover Images',
  logo: 'Other',
  other: 'Other',
};

const CATEGORY_ENV_MAP = {
  video: 'GOOGLE_DRIVE_FOLDER_VIDEOS',
  movie: 'GOOGLE_DRIVE_FOLDER_MOVIES',
  profile: 'GOOGLE_DRIVE_FOLDER_PROFILES',
  poster: 'GOOGLE_DRIVE_FOLDER_POSTERS',
  thumbnail: 'GOOGLE_DRIVE_FOLDER_THUMBNAILS',
  cover: 'GOOGLE_DRIVE_FOLDER_COVERS',
  banner: 'GOOGLE_DRIVE_FOLDER_COVERS',
};

const driveTokenCache =
  globalThis.__aniverseDriveTokenCache ||
  (globalThis.__aniverseDriveTokenCache = {
    token: null,
    expiry: 0,
    inFlight: null,
  });
const folderIdCache = new Map();

function normalizePrivateKey(rawKey) {
  let key = String(rawKey || '').trim();
  if (!key) return '';

  // Strip optional "private_key": prefix and trailing comma if copied from a JSON line
  key = key.replace(/^"private_key"\s*:\s*/i, '').replace(/,\s*$/, '').trim();

  // If base64-encoded JSON was pasted (e.g. from CI/CD secrets)
  if (/^[A-Za-z0-9+/=]{100,}$/.test(key) && !key.includes('BEGIN')) {
    try {
      const decoded = Buffer.from(key, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        key = decoded;
      }
    } catch {
      // ignore
    }
  }

  // If the user pasted the entire Service Account JSON into GOOGLE_DRIVE_PRIVATE_KEY
  if (key.startsWith('{')) {
    try {
      const parsed = JSON.parse(key);
      if (parsed?.private_key) {
        key = String(parsed.private_key).trim();
      }
    } catch {
      // fall through to string normalization
    }
  }

  // Strip surrounding quotes if pasted from JSON into Vercel env UI
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1).trim();
  }

  // Convert escaped newlines (including double-escaped \\n) into real newlines
  key = key.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();

  // Reconstruct clean 64-char PEM lines if header/footer are present
  const pemMatch = key.match(
    /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]+?)-----END \1-----/
  );
  if (pemMatch) {
    const label = pemMatch[1].trim();
    const body = pemMatch[2].replace(/\s+/g, '');
    const wrapped = body.match(/.{1,64}/g)?.join('\n') || body;
    return `-----BEGIN ${label}-----\n${wrapped}\n-----END ${label}-----\n`;
  }

  // If only the raw base64 PKCS#8 body was pasted without BEGIN/END headers
  const compact = key.replace(/\s+/g, '');
  if (/^[A-Za-z0-9+/=]{400,}$/.test(compact)) {
    const wrapped = compact.match(/.{1,64}/g)?.join('\n') || compact;
    return `-----BEGIN PRIVATE KEY-----\n${wrapped}\n-----END PRIVATE KEY-----\n`;
  }

  return key;
}

function normalizeClientEmail(rawEmail) {
  let email = String(rawEmail || '').trim();
  email = email.replace(/^"client_email"\s*:\s*/i, '').replace(/,\s*$/, '').trim();
  if ((email.startsWith('"') && email.endsWith('"')) || (email.startsWith("'") && email.endsWith("'"))) {
    email = email.slice(1, -1).trim();
  }
  return email;
}

function getServiceAccountConfig() {
  if (process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON) {
    try {
      const parsed = JSON.parse(process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON);
      if (parsed?.client_email && parsed?.private_key) {
        return {
          clientEmail: normalizeClientEmail(parsed.client_email),
          privateKey: normalizePrivateKey(parsed.private_key),
        };
      }
    } catch {
      // Ignore malformed JSON and fall back to individual env vars
    }
  }

  let jsonEmail = '';
  const rawPrivateKey = String(process.env.GOOGLE_DRIVE_PRIVATE_KEY || '').trim();
  if (rawPrivateKey.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawPrivateKey);
      if (parsed?.client_email) jsonEmail = normalizeClientEmail(parsed.client_email);
    } catch {
      // ignore
    }
  }

  const clientEmail = jsonEmail || normalizeClientEmail(process.env.GOOGLE_DRIVE_CLIENT_EMAIL);
  const privateKey = normalizePrivateKey(rawPrivateKey);

  if (clientEmail && privateKey) {
    return { clientEmail, privateKey };
  }
  return null;
}

function getOAuthConfig() {
  const clientId = String(process.env.GOOGLE_DRIVE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GOOGLE_DRIVE_CLIENT_SECRET || '').trim();
  const refreshToken = String(process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();
  if (clientId && clientSecret && refreshToken) {
    return { clientId, clientSecret, refreshToken };
  }
  return null;
}

function isGoogleDriveConfigured() {
  return Boolean(getServiceAccountConfig() || getOAuthConfig());
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function fetchAccessTokenFromServiceAccount(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: sa.clientEmail,
      scope: DRIVE_SCOPE,
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  );

  const signInput = `${header}.${claimSet}`;
  let keyObject;
  try {
    keyObject = crypto.createPrivateKey({ key: sa.privateKey, format: 'pem' });
  } catch (err) {
    const hasBegin = sa.privateKey.includes('BEGIN');
    const hasEnd = sa.privateKey.includes('END');
    throw new Error(
      `Invalid GOOGLE_DRIVE_PRIVATE_KEY format (len=${sa.privateKey.length}, hasBegin=${hasBegin}, hasEnd=${hasEnd}). Paste the full private_key from your Google Service Account JSON and redeploy Vercel.`
    );
  }
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(keyObject));
  const assertion = `${signInput}.${signature}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const desc = String(data.error_description || data.error || '');
    if (desc.toLowerCase().includes('account not found')) {
      throw new Error(
        `Google Service Account "${sa.clientEmail}" was not found. Verify GOOGLE_DRIVE_CLIENT_EMAIL in Vercel matches the exact client_email of an active Google Cloud Service Account.`
      );
    }
    throw new Error(desc || 'Google Drive service account auth failed');
  }
  return {
    token: data.access_token,
    expiresIn: Number(data.expires_in) || 3500,
  };
}

async function fetchAccessTokenFromOAuth(oauth) {
  const body = new URLSearchParams({
    client_id: oauth.clientId,
    client_secret: oauth.clientSecret,
    refresh_token: oauth.refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Google Drive OAuth token refresh failed');
  }
  return {
    token: data.access_token,
    expiresIn: Number(data.expires_in) || 3500,
  };
}

async function getDriveAccessToken() {
  if (driveTokenCache.token && Date.now() < driveTokenCache.expiry - 60000) {
    return driveTokenCache.token;
  }

  if (driveTokenCache.inFlight) {
    return driveTokenCache.inFlight;
  }

  const oauth = getOAuthConfig();
  const sa = getServiceAccountConfig();
  if (!oauth && !sa) {
    throw new Error(
      'Google Drive is not configured. Set GOOGLE_DRIVE_CLIENT_EMAIL + GOOGLE_DRIVE_PRIVATE_KEY (or OAuth credentials) in environment variables.'
    );
  }

  driveTokenCache.inFlight = (oauth
    ? fetchAccessTokenFromOAuth(oauth)
    : fetchAccessTokenFromServiceAccount(sa)
  )
    .then((result) => {
      driveTokenCache.token = result.token;
      driveTokenCache.expiry = Date.now() + result.expiresIn * 1000;
      return driveTokenCache.token;
    })
    .finally(() => {
      driveTokenCache.inFlight = null;
    });

  return driveTokenCache.inFlight;
}

function normalizeFolderId(rawValue) {
  const val = String(rawValue || '').trim();
  if (!val) return '';
  const match = val.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (match?.[1]) return match[1];
  return val;
}

async function ensureCategoryFolder(kind = 'other') {
  const normalizedKind = CATEGORY_FOLDER_NAMES[kind] ? kind : 'other';
  const explicitEnvKey = CATEGORY_ENV_MAP[normalizedKind];
  const explicitFolderId = explicitEnvKey ? normalizeFolderId(process.env[explicitEnvKey]) : '';
  if (explicitFolderId) {
    return explicitFolderId;
  }

  const rootFolderId = normalizeFolderId(
    process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || process.env.GOOGLE_DRIVE_FOLDER_ID
  );
  const folderName = CATEGORY_FOLDER_NAMES[normalizedKind];
  const cacheKey = `${rootFolderId || 'root'}:${folderName}`;
  if (folderIdCache.has(cacheKey)) {
    return folderIdCache.get(cacheKey);
  }

  const token = await getDriveAccessToken();
  const escapedName = folderName.replace(/'/g, "\\'");
  const parentFilter = rootFolderId ? `'${rootFolderId}' in parents and ` : '';
  const query = `${parentFilter}name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;

  const searchUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
  });
  const searchData = await searchRes.json().catch(() => ({}));
  if (searchRes.ok && Array.isArray(searchData.files) && searchData.files[0]?.id) {
    folderIdCache.set(cacheKey, searchData.files[0].id);
    return searchData.files[0].id;
  }

  const createPayload = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
    ...(rootFolderId ? { parents: [rootFolderId] } : {}),
  };
  const createRes = await fetch(`${DRIVE_API_BASE}/files?supportsAllDrives=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(createPayload),
    signal: AbortSignal.timeout(15000),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created?.id) {
    if (rootFolderId) return rootFolderId;
    throw new Error(created?.error?.message || `Failed to create Google Drive folder: ${folderName}`);
  }

  folderIdCache.set(cacheKey, created.id);
  return created.id;
}

async function makeFileReadableByAnyone(fileId, token) {
  if (String(process.env.GOOGLE_DRIVE_PUBLIC_READ || 'true').toLowerCase() === 'false') {
    return;
  }
  await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => {});
}

async function uploadBufferToDrive(buffer, { mimeType, originalName, kind = 'other' } = {}) {
  const token = await getDriveAccessToken();
  const folderId = await ensureCategoryFolder(kind);
  const safeName = String(originalName || `${kind}-${Date.now()}`).trim();
  const metadata = {
    name: safeName,
    ...(folderId ? { parents: [folderId] } : {}),
  };

  const boundary = `----DonghuaDriveBoundary${crypto.randomBytes(12).toString('hex')}`;
  const metaPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    'utf8'
  );
  const fileHeader = Buffer.from(
    `--${boundary}\r\nContent-Type: ${mimeType || 'application/octet-stream'}\r\n\r\n`,
    'utf8'
  );
  const endPart = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([metaPart, fileHeader, buffer, endPart]);

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,parents&supportsAllDrives=true`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(body.length),
      },
      body,
      signal: AbortSignal.timeout(120000),
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    throw new Error(data?.error?.message || 'Google Drive upload failed');
  }

  await makeFileReadableByAnyone(data.id, token);

  return {
    fileId: data.id,
    folderId: folderId || '',
    name: data.name || safeName,
    mimeType: data.mimeType || mimeType || '',
    sizeBytes: Number(data.size) || buffer.length,
  };
}

async function createResumableUploadSession({ fileName, mimeType, kind = 'video', origin = '' } = {}) {
  const token = await getDriveAccessToken();
  const folderId = await ensureCategoryFolder(kind);
  const safeName = String(fileName || `${kind}-${Date.now()}.mp4`).trim();

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mimeType || 'video/mp4',
  };
  if (origin) {
    headers.Origin = origin;
  }

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,mimeType,size&supportsAllDrives=true`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: safeName,
        ...(folderId ? { parents: [folderId] } : {}),
      }),
      signal: AbortSignal.timeout(20000),
    }
  );

  const uploadUrl = res.headers.get('location');
  if (!res.ok || !uploadUrl) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || 'Failed to initialize Google Drive upload session');
  }

  return {
    uploadUrl,
    folderId: folderId || '',
  };
}

async function getDriveFileMetadata(fileId) {
  const token = await getDriveAccessToken();
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,parents&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    throw new Error(data?.error?.message || 'Google Drive file not found');
  }
  await makeFileReadableByAnyone(data.id, token);
  return {
    fileId: data.id,
    name: data.name || '',
    mimeType: data.mimeType || '',
    sizeBytes: Number(data.size) || 0,
    folderId: Array.isArray(data.parents) ? data.parents[0] || '' : '',
  };
}

async function deleteDriveFile(fileId) {
  if (!fileId || !isGoogleDriveConfigured()) return false;
  try {
    const token = await getDriveAccessToken();
    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15000),
      }
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

async function fetchDriveMediaStream(fileId, rangeHeader = '', resourceKey = '') {
  const token = await getDriveAccessToken();
  const headers = {
    Authorization: `Bearer ${token}`,
  };
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }
  if (resourceKey) {
    headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
  }

  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(30000),
    }
  );

  return res;
}

function extractDriveFileIdFromUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return null;

  const localStreamMatch = input.match(/\/api\/media\/(?:stream|file)\/([a-zA-Z0-9_-]+)/);
  if (localStreamMatch?.[1]) return localStreamMatch[1];

  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const idParam = parsed.searchParams.get('id');
      if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) return idParam;
      const pathMatch = parsed.pathname.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]+)/);
      if (pathMatch?.[1]) return pathMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

module.exports = {
  CATEGORY_FOLDER_NAMES,
  isGoogleDriveConfigured,
  getDriveAccessToken,
  ensureCategoryFolder,
  uploadBufferToDrive,
  createResumableUploadSession,
  getDriveFileMetadata,
  deleteDriveFile,
  fetchDriveMediaStream,
  extractDriveFileIdFromUrl,
};
