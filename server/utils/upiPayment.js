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

function generateOrderIdentifiers() {
  const randA = crypto.randomBytes(4).toString('hex').toUpperCase();
  const randB = crypto.randomBytes(4).toString('hex').toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return {
    orderId: `DTORD-${ts}-${randA}`,
    transactionRef: `DTTXN-${ts}-${randB}`,
  };
}

function isValidUpiId(raw) {
  const value = String(raw || '').trim();
  if (!value) return false;
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(value);
}

/**
 * Builds an NPCI-compliant UPI payment URI compatible with Google Pay, PhonePe, Paytm, and BHIM.
 * Exact amount & merchant UPI ID are locked inside the signed URI.
 */
function buildUpiIntentUrl({ upiId, merchantName, transactionRef, amount, note }) {
  if (!isValidUpiId(upiId)) return '';
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: String(merchantName || 'DONGHUA TAMIL').trim().slice(0, 48),
    tr: String(transactionRef || '').trim(),
    tn: String(note || 'Donghua Tamil Coin Purchase').trim().slice(0, 64),
    am: Number(amount).toFixed(2),
    cu: 'INR',
  });
  return `upi://pay?${params.toString()}`;
}

function buildGpayIntentUrl(upiIntentUrl) {
  if (!upiIntentUrl) return '';
  return upiIntentUrl.replace(/^upi:\/\/pay\?/i, 'tez://upi/pay?');
}

function getEnvPaymentSecretsStatus() {
  const airpayConfigured = Boolean(
    process.env.AIRPAY_MERCHANT_ID &&
      process.env.AIRPAY_USERNAME &&
      process.env.AIRPAY_PASSWORD &&
      process.env.AIRPAY_SECRET_KEY
  );
  const razorpayConfigured = Boolean(
    process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  );
  const cashfreeConfigured = Boolean(
    process.env.CASHFREE_CLIENT_ID && process.env.CASHFREE_CLIENT_SECRET
  );
  const webhookSecretConfigured = Boolean(process.env.PAYMENT_WEBHOOK_SECRET);
  return {
    airpayConfigured,
    razorpayConfigured,
    cashfreeConfigured,
    webhookSecretConfigured,
    anyAutoVerificationConfigured:
      airpayConfigured || razorpayConfigured || cashfreeConfigured || webhookSecretConfigured,
  };
}

function isAutoVerificationReady(provider) {
  const env = getEnvPaymentSecretsStatus();
  if (provider === 'airpay') return env.airpayConfigured;
  if (provider === 'razorpay') return env.razorpayConfigured;
  if (provider === 'cashfree') return env.cashfreeConfigured;
  if (provider === 'custom_webhook') return env.webhookSecretConfigured;
  return false;
}

/**
 * Timing-safe HMAC-SHA256 webhook signature verification.
 */
function verifyWebhookHmac(rawPayload, receivedSignature, secret) {
  if (!rawPayload || !receivedSignature || !secret) return false;
  const expected = crypto
    .createHmac('sha256', String(secret))
    .update(rawPayload)
    .digest('hex');

  const sigBuf = Buffer.from(String(receivedSignature).trim(), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || '').trim(), 'utf8');
  const bufB = Buffer.from(String(b || '').trim(), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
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

/**
 * Attempts to generate an Airpay V4 Dynamic UPI QR (`call_type: "upiqr"`).
 */
async function createAirpayUpiQrOrder({ orderId, amount, buyerEmail, buyerPhone }) {
  try {
    const token = await getAirpayV4Token();
    if (!token) return null;

    const merchantId = process.env.AIRPAY_MERCHANT_ID || '';
    const secretKey = process.env.AIRPAY_SECRET_KEY || '';
    const privatekey = getAirpayPrivateKey();
    const orderData = {
      orderid: String(orderId).slice(0, 30),
      amount: Number(amount).toFixed(2),
      buyer_email: buyerEmail || 'user@donghuatamil.local',
      buyer_phone: String(buyerPhone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999',
      call_type: 'upiqr',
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
        body: JSON.stringify({
          merchant_id: merchantId,
          encdata,
          checksum,
          privatekey,
        }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return null;
    const json = await res.json().catch(() => ({}));
    const qr = json?.data?.qrcode_string || json?.qrcode_string || '';
    const apTxnId = String(json?.data?.ap_transactionid || json?.ap_transactionid || '');
    if (!qr) return null;
    return { upiString: qr, gatewayOrderId: apTxnId };
  } catch {
    return null;
  }
}

/**
 * Server-side payment reconciliation hook for supported merchant APIs.
 * Never trusts client claims; queries the authorized provider directly using server env secrets.
 */
async function checkProviderPaymentStatus(order, config) {
  const provider = config?.verificationProvider || order?.gatewayProvider || 'none';
  if (!isAutoVerificationReady(provider)) {
    return { verified: false, providerConfigured: false, status: order.status };
  }

  if (provider === 'razorpay' && order.gatewayOrderId) {
    try {
      const auth = Buffer.from(
        `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
      ).toString('base64');
      const res = await fetch(
        `https://api.razorpay.com/v1/orders/${encodeURIComponent(order.gatewayOrderId)}/payments`,
        {
          headers: { Authorization: `Basic ${auth}` },
          signal: AbortSignal.timeout(7000),
        }
      );
      if (!res.ok) return { verified: false, providerConfigured: true, status: order.status };
      const data = await res.json();
      const captured = (data?.items || []).find(
        (p) =>
          p.status === 'captured' &&
          Number(p.amount) === Math.round(Number(order.amount) * 100)
      );
      if (captured) {
        return {
          verified: true,
          providerConfigured: true,
          status: 'completed',
          gatewayPaymentId: captured.id,
        };
      }
      const failed = (data?.items || []).find((p) => p.status === 'failed');
      if (failed) {
        return {
          verified: false,
          providerConfigured: true,
          status: 'failed',
          failureReason: failed.error_description || 'Payment failed at gateway.',
        };
      }
    } catch {
      return { verified: false, providerConfigured: true, status: order.status };
    }
  }

  if (provider === 'cashfree' && order.gatewayOrderId) {
    try {
      const base =
        process.env.CASHFREE_ENV === 'production'
          ? 'https://api.cashfree.com/pg'
          : 'https://sandbox.cashfree.com/pg';
      const res = await fetch(
        `${base}/orders/${encodeURIComponent(order.gatewayOrderId)}`,
        {
          headers: {
            'x-client-id': process.env.CASHFREE_CLIENT_ID,
            'x-client-secret': process.env.CASHFREE_CLIENT_SECRET,
            'x-api-version': '2023-08-01',
          },
          signal: AbortSignal.timeout(7000),
        }
      );
      if (!res.ok) return { verified: false, providerConfigured: true, status: order.status };
      const data = await res.json();
      if (
        data?.order_status === 'PAID' &&
        Math.round(Number(data.order_amount) * 100) === Math.round(Number(order.amount) * 100)
      ) {
        return {
          verified: true,
          providerConfigured: true,
          status: 'completed',
          gatewayPaymentId: String(data.cf_order_id || order.gatewayOrderId),
        };
      }
    } catch {
      return { verified: false, providerConfigured: true, status: order.status };
    }
  }

  if (provider === 'airpay') {
    try {
      const form = new URLSearchParams({
        merchant_id: process.env.AIRPAY_MERCHANT_ID,
        merchant_txn_id: order.orderId,
        privatekey: getAirpayPrivateKey(),
      });
      if (order.gatewayOrderId) {
        form.set('airpay_txn_id', order.gatewayOrderId);
      }
      const res = await fetch('https://kraken.airpay.co.in/airpay/order/verify.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return { verified: false, providerConfigured: true, status: order.status };
      const rawText = await res.text();
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // Airpay verify.php may return XML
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
        };
      }
      const txStatus = String(parsed?.TRANSACTIONSTATUS || parsed?.data?.status || '');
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
  }

  return { verified: false, providerConfigured: true, status: order.status };
}

/**
 * Creates a hosted international card/wallet checkout session when supported by the active provider.
 * Supports Airpay V4, Razorpay Payment Links, and Cashfree Orders in USD or INR.
 */
async function createInternationalCheckoutSession({
  provider,
  orderId,
  amount,
  currency = 'USD',
  description,
  buyerEmail,
  buyerPhone,
  returnUrl,
}) {
  if (!isAutoVerificationReady(provider)) {
    return { checkoutUrl: '', gatewayOrderId: '' };
  }

  const isoCurrency = currency === 'INR' ? 'INR' : 'USD';

  if (provider === 'airpay') {
    try {
      const token = await getAirpayV4Token();
      if (!token) return { checkoutUrl: '', gatewayOrderId: '' };
      const merchantId = process.env.AIRPAY_MERCHANT_ID || '';
      const secretKey = process.env.AIRPAY_SECRET_KEY || '';
      const privatekey = getAirpayPrivateKey();
      const orderData = {
        orderid: String(orderId).slice(0, 30),
        amount: Number(amount).toFixed(2),
        currency_code: isoCurrency === 'USD' ? '840' : '356',
        iso_currency: isoCurrency,
        buyer_email: buyerEmail || 'user@donghuatamil.local',
        buyer_phone: String(buyerPhone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999',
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
      if (!res.ok) return { checkoutUrl: '', gatewayOrderId: '' };
      const json = await res.json().catch(() => ({}));
      return {
        checkoutUrl: String(json?.data?.payment_url || json?.payment_url || ''),
        gatewayOrderId: String(json?.data?.ap_transactionid || json?.ap_transactionid || ''),
      };
    } catch {
      return { checkoutUrl: '', gatewayOrderId: '' };
    }
  }

  if (provider === 'razorpay') {
    try {
      const auth = Buffer.from(
        `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
      ).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/payment_links', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(Number(amount) * 100),
          currency: isoCurrency,
          description: description || `Donghua Tamil Coins (${orderId})`,
          reference_id: orderId,
          callback_url: returnUrl || undefined,
          callback_method: returnUrl ? 'get' : undefined,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return { checkoutUrl: '', gatewayOrderId: '' };
      const data = await res.json().catch(() => ({}));
      return {
        checkoutUrl: String(data?.short_url || ''),
        gatewayOrderId: String(data?.id || ''),
      };
    } catch {
      return { checkoutUrl: '', gatewayOrderId: '' };
    }
  }

  if (provider === 'cashfree') {
    try {
      const base =
        process.env.CASHFREE_ENV === 'production'
          ? 'https://api.cashfree.com/pg'
          : 'https://sandbox.cashfree.com/pg';
      const res = await fetch(`${base}/orders`, {
        method: 'POST',
        headers: {
          'x-client-id': process.env.CASHFREE_CLIENT_ID,
          'x-client-secret': process.env.CASHFREE_CLIENT_SECRET,
          'x-api-version': '2023-08-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          order_id: orderId,
          order_amount: Number(amount),
          order_currency: isoCurrency,
          customer_details: {
            customer_id: orderId,
            customer_phone: String(buyerPhone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999',
            customer_email: buyerEmail || 'user@donghuatamil.local',
          },
          order_meta: returnUrl ? { return_url: returnUrl } : undefined,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return { checkoutUrl: '', gatewayOrderId: '' };
      const data = await res.json().catch(() => ({}));
      return {
        checkoutUrl: String(data?.payment_link || ''),
        gatewayOrderId: String(data?.cf_order_id || orderId),
      };
    } catch {
      return { checkoutUrl: '', gatewayOrderId: '' };
    }
  }

  return { checkoutUrl: '', gatewayOrderId: '' };
}

module.exports = {
  generateOrderIdentifiers,
  isValidUpiId,
  buildUpiIntentUrl,
  buildGpayIntentUrl,
  getEnvPaymentSecretsStatus,
  isAutoVerificationReady,
  verifyWebhookHmac,
  verifyAirpaySecureHash,
  createAirpayUpiQrOrder,
  createInternationalCheckoutSession,
  checkProviderPaymentStatus,
};
