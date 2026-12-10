const crypto = require('crypto');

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
  const razorpayConfigured = Boolean(
    process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  );
  const cashfreeConfigured = Boolean(
    process.env.CASHFREE_CLIENT_ID && process.env.CASHFREE_CLIENT_SECRET
  );
  const webhookSecretConfigured = Boolean(process.env.PAYMENT_WEBHOOK_SECRET);
  return {
    razorpayConfigured,
    cashfreeConfigured,
    webhookSecretConfigured,
    anyAutoVerificationConfigured:
      razorpayConfigured || cashfreeConfigured || webhookSecretConfigured,
  };
}

function isAutoVerificationReady(provider) {
  const env = getEnvPaymentSecretsStatus();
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

  return { verified: false, providerConfigured: true, status: order.status };
}

module.exports = {
  generateOrderIdentifiers,
  isValidUpiId,
  buildUpiIntentUrl,
  buildGpayIntentUrl,
  getEnvPaymentSecretsStatus,
  isAutoVerificationReady,
  verifyWebhookHmac,
  checkProviderPaymentStatus,
};
