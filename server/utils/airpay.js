const crypto = require('crypto');
const zlib = require('zlib');

function computeCrc32(str) {
  const buf = Buffer.from(String(str || ''), 'utf8');
  if (typeof zlib.crc32 === 'function') {
    return (zlib.crc32(buf) >>> 0).toString(10);
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(10);
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || '').trim(), 'utf8');
  const bufB = Buffer.from(String(b || '').trim(), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateAirpayOrderIdentifiers() {
  const randA = crypto.randomBytes(4).toString('hex').toUpperCase();
  const randB = crypto.randomBytes(4).toString('hex').toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  // Airpay orderid must stay <= 30 chars alphanumeric/dash
  return {
    orderId: `DTAP${ts}${randA}`.slice(0, 28),
    transactionRef: `APREF-${ts}-${randB}`,
  };
}

function getAirpayEnvStatus() {
  const merchantId = Boolean(process.env.AIRPAY_MERCHANT_ID);
  const username = Boolean(process.env.AIRPAY_USERNAME);
  const password = Boolean(process.env.AIRPAY_PASSWORD);
  const secretKey = Boolean(process.env.AIRPAY_SECRET_KEY);
  const v4OAuthConfigured = Boolean(
    process.env.AIRPAY_CLIENT_ID && process.env.AIRPAY_CLIENT_SECRET
  );
  return {
    airpayConfigured: merchantId && username && password && secretKey,
    merchantIdSet: merchantId,
    usernameSet: username,
    passwordSet: password,
    secretKeySet: secretKey,
    v4OAuthConfigured,
  };
}

function getAirpayPrivateKey() {
  const secret = process.env.AIRPAY_SECRET_KEY || '';
  const username = process.env.AIRPAY_USERNAME || '';
  const password = process.env.AIRPAY_PASSWORD || '';
  return crypto.createHash('sha256').update(`${secret}@${username}:|:${password}`).digest('hex');
}

function encryptAirpayData(rawJson, secretKey) {
  const key = crypto.createHash('sha256').update(String(secretKey)).digest();
  const iv = key.subarray(0, 16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  let encrypted = cipher.update(rawJson, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return encrypted;
}

function formatIstDate() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function getCurrencyMeta(paymentCountry, sriLankaCurrency = 'LKR') {
  if (paymentCountry === 'LK') {
    if (sriLankaCurrency === 'USD') {
      return { countryCode: 'LK', countryName: 'Sri Lanka', currency: 'USD', currencyCode: '840' };
    }
    return { countryCode: 'LK', countryName: 'Sri Lanka', currency: 'LKR', currencyCode: '144' };
  }
  return { countryCode: 'IN', countryName: 'India', currency: 'INR', currencyCode: '356' };
}

/**
 * Builds official Airpay Hosted Checkout POST form fields & checksum.
 */
function buildAirpayHostedCheckout({
  orderId,
  amount,
  currency = 'INR',
  currencyCode = '356',
  paymentCountry = 'IN',
  buyerEmail = '',
  buyerPhone = '',
  buyerFirstName = 'Donghua',
  buyerLastName = 'User',
}) {
  const env = getAirpayEnvStatus();
  if (!env.airpayConfigured) return null;

  const merchantId = process.env.AIRPAY_MERCHANT_ID.trim();
  const username = process.env.AIRPAY_USERNAME.trim();
  const password = process.env.AIRPAY_PASSWORD.trim();

  const email = String(buyerEmail || 'member@donghuatamil.com').trim().slice(0, 50);
  const phone = String(buyerPhone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999';
  const firstName = String(buyerFirstName || 'Donghua').replace(/[^a-zA-Z0-9 ]/g, '').trim().slice(0, 30) || 'Donghua';
  const lastName = String(buyerLastName || 'User').replace(/[^a-zA-Z0-9 ]/g, '').trim().slice(0, 30) || 'User';
  const address = paymentCountry === 'LK' ? 'Colombo' : 'Chennai';
  const city = paymentCountry === 'LK' ? 'Colombo' : 'Chennai';
  const state = paymentCountry === 'LK' ? 'Western' : 'Tamil Nadu';
  const country = paymentCountry === 'LK' ? 'Sri Lanka' : 'India';
  const pinCode = paymentCountry === 'LK' ? '00100' : '600001';
  const amountStr = Number(amount).toFixed(2);
  const dateStr = formatIstDate();

  const alldata = `${email}${firstName}${lastName}${address}${city}${state}${country}${amountStr}${orderId}`;
  const key = crypto.createHash('sha256').update(`${username}~:~${password}`).digest('hex');
  const checksum = crypto.createHash('sha256').update(`${key}@${alldata}${dateStr}`).digest('hex');

  return {
    actionUrl:
      process.env.AIRPAY_PAY_URL || 'https://payments.airpay.co.in/pay/index.php',
    fields: {
      mercid: merchantId,
      orderid: orderId,
      amount: amountStr,
      currency: currencyCode,
      isocurrency: currency,
      buyerEmail: email,
      buyerPhone: phone,
      buyerFirstName: firstName,
      buyerLastName: lastName,
      buyerAddress: address,
      buyerCity: city,
      buyerState: state,
      buyerCountry: country,
      buyerPinCode: pinCode,
      checksum,
      privatekey: getAirpayPrivateKey(),
      chmod: '',
    },
  };
}

async function getAirpayV4Token() {
  const clientId = process.env.AIRPAY_CLIENT_ID || '';
  const clientSecret = process.env.AIRPAY_CLIENT_SECRET || '';
  const merchantId = process.env.AIRPAY_MERCHANT_ID || '';
  const secretKey = process.env.AIRPAY_SECRET_KEY || '';
  if (!clientId || !clientSecret || !merchantId || !secretKey) return '';

  const payloadData = {
    client_id: clientId,
    client_secret: clientSecret,
    merchant_id: merchantId,
    grant_type: 'client_credentials',
  };
  const encdata = encryptAirpayData(JSON.stringify(payloadData), secretKey);
  const checksum = crypto
    .createHash('sha256')
    .update(`${clientId}${merchantId}${clientSecret}`)
    .digest('hex');

  const params = new URLSearchParams({
    merchant_id: merchantId,
    encdata,
    checksum,
  });

  const res = await fetch('https://kraken.airpay.co.in/airpay/pay/v4/api/oauth2/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return '';
  const data = await res.json().catch(() => ({}));
  return data?.access_token || data?.data?.access_token || '';
}

async function createAirpayV4Order({
  orderId,
  amount,
  currency = 'INR',
  currencyCode = '356',
  buyerEmail,
  buyerPhone,
}) {
  try {
    const token = await getAirpayV4Token();
    if (!token) return null;
    const merchantId = process.env.AIRPAY_MERCHANT_ID || '';
    const secretKey = process.env.AIRPAY_SECRET_KEY || '';
    const privatekey = getAirpayPrivateKey();

    const orderData = {
      orderid: String(orderId).slice(0, 30),
      amount: Number(amount).toFixed(2),
      currency_code: currencyCode,
      iso_currency: currency,
      buyer_email: buyerEmail || 'member@donghuatamil.com',
      buyer_phone:
        String(buyerPhone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999',
      customer_consent: 'Y',
    };
    const encdata = encryptAirpayData(JSON.stringify(orderData), secretKey);
    const checksum = crypto
      .createHash('sha256')
      .update(`${orderData.orderid}${orderData.amount}${merchantId}${privatekey}`)
      .digest('hex');

    const res = await fetch(
      `https://kraken.airpay.co.in/airpay/pay/v4/api/generateorder/?token=${encodeURIComponent(token)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchant_id: merchantId, encdata, checksum, privatekey }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return null;
    const json = await res.json().catch(() => ({}));
    return {
      checkoutUrl: String(json?.data?.payment_url || json?.payment_url || ''),
      gatewayOrderId: String(json?.data?.ap_transactionid || json?.ap_transactionid || ''),
    };
  } catch {
    return null;
  }
}

/**
 * Verifies Airpay's ap_SecureHash (CRC32 over response fields + MID + USERNAME, with optional UPI VPA).
 */
function verifyAirpaySecureHash(payload = {}) {
  const received = String(payload.ap_SecureHash || payload.AP_SECUREHASH || '').trim();
  const mid = process.env.AIRPAY_MERCHANT_ID || '';
  const username = process.env.AIRPAY_USERNAME || '';
  if (!received || !mid || !username) return false;

  const txnId = String(payload.TRANSACTIONID ?? payload.orderid ?? '');
  const apTxnId = String(payload.APTRANSACTIONID ?? payload.ap_transactionid ?? '');
  const amount = String(payload.AMOUNT ?? payload.amount ?? '');
  const status = String(payload.TRANSACTIONSTATUS ?? payload.status ?? '');
  const message = String(payload.MESSAGE ?? payload.message ?? '');
  const customerVpa = String(payload.CUSTOMERVPA ?? payload.customer_vpa ?? '');

  const baseStr = `${txnId}:${apTxnId}:${amount}:${status}:${message}:${mid}:${username}`;
  const candidates = [computeCrc32(baseStr)];
  if (customerVpa) {
    candidates.push(computeCrc32(`${baseStr}:${customerVpa}`));
  }

  return candidates.some((expected) => timingSafeEqualStr(expected, received));
}

/**
 * Queries Airpay's server-side transaction verification endpoint (verify.php).
 */
async function checkAirpayTransactionStatus(order) {
  const env = getAirpayEnvStatus();
  if (!env.airpayConfigured) {
    return { verified: false, providerConfigured: false, status: order.status };
  }

  try {
    const form = new URLSearchParams({
      merchant_id: process.env.AIRPAY_MERCHANT_ID,
      merchant_txn_id: order.orderId,
      privatekey: getAirpayPrivateKey(),
    });
    if (order.gatewayOrderId) {
      form.set('airpay_txn_id', order.gatewayOrderId);
    }

    const res = await fetch(
      process.env.AIRPAY_VERIFY_URL || 'https://kraken.airpay.co.in/airpay/order/verify.php',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) return { verified: false, providerConfigured: true, status: order.status };

    const rawText = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const tag = (name) => {
        const m = rawText.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i'));
        return m ? m[1].trim() : '';
      };
      parsed = {
        TRANSACTIONID: tag('TRANSACTIONID'),
        APTRANSACTIONID: tag('APTRANSACTIONID'),
        AMOUNT: tag('AMOUNT'),
        TRANSACTIONSTATUS: tag('TRANSACTIONSTATUS'),
        MESSAGE: tag('MESSAGE'),
        CHMOD: tag('CHMOD'),
      };
    }

    const txStatus = String(parsed?.TRANSACTIONSTATUS || parsed?.data?.status || '').trim();
    const paidAmt = Number(parsed?.AMOUNT || parsed?.data?.amount);
    if (
      txStatus === '200' &&
      Number.isFinite(paidAmt) &&
      Math.round(paidAmt * 100) === Math.round(Number(order.amount) * 100)
    ) {
      return {
        verified: true,
        providerConfigured: true,
        status: 'completed',
        gatewayPaymentId: String(
          parsed?.APTRANSACTIONID || parsed?.data?.ap_transactionid || order.gatewayOrderId || ''
        ),
        paymentMethod: String(parsed?.CHMOD || 'airpay_checkout'),
      };
    }

    if (['400', '401', '402', '403', '502'].includes(txStatus)) {
      return {
        verified: false,
        providerConfigured: true,
        status: 'failed',
        failureReason: String(parsed?.MESSAGE || 'Payment failed or cancelled at Airpay.'),
      };
    }
  } catch {
    return { verified: false, providerConfigured: true, status: order.status };
  }

  return { verified: false, providerConfigured: true, status: order.status };
}

module.exports = {
  generateAirpayOrderIdentifiers,
  getAirpayEnvStatus,
  getAirpayPrivateKey,
  getCurrencyMeta,
  buildAirpayHostedCheckout,
  createAirpayV4Order,
  verifyAirpaySecureHash,
  checkAirpayTransactionStatus,
};
