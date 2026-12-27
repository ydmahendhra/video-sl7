const crypto = require('crypto');

function getRazorpayEnvStatus() {
  const key = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keyIdSet = Boolean(key);
  const razorpayMode = key.startsWith('rzp_live_') ? 'Live'
    : key.startsWith('rzp_test_') ? 'Test' : 'Unknown';
  const keySecretSet = Boolean(process.env.RAZORPAY_KEY_SECRET?.trim());
  const webhookSecretSet = Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim());
  return {
    razorpayConfigured: keyIdSet && keySecretSet,
    razorpayMode,
    keyIdSet,
    keySecretSet,
    webhookSecretSet,
  };
}

function getRazorpayAuthHeader() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

/**
 * Creates a Razorpay order via Official Orders API (amount in smallest currency unit: paise/cents).
 */
async function createRazorpayOrder({ receipt, amount, currency = 'INR', notes = {} }) {
  const env = getRazorpayEnvStatus();
  if (!env.razorpayConfigured) {
    return { ok: false, error: 'Razorpay credentials are not configured.' };
  }

  const amountSubunits = Math.round(Number(amount) * 100);
  if (!Number.isFinite(amountSubunits) || amountSubunits < 100) {
    return { ok: false, error: 'Invalid payment amount.' };
  }

  try {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: getRazorpayAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountSubunits,
        currency: String(currency || 'INR').toUpperCase(),
        receipt: String(receipt || '').slice(0, 40),
        notes,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.id) {
      return {
        ok: false,
        error: data?.error?.description || data?.error?.reason || 'Razorpay order creation failed.',
      };
    }

    return {
      ok: true,
      rzpOrderId: data.id,
      amountSubunits: Number(data.amount) || amountSubunits,
      currency: data.currency || currency,
    };
  } catch {
    return { ok: false, error: 'Network error connecting to Razorpay.' };
  }
}

/**
 * Verifies Razorpay Checkout payment signature:
 * HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
function verifyRazorpayPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const secret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!secret || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const a = Buffer.from(String(razorpaySignature), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Verifies Razorpay Webhook x-razorpay-signature header against raw request body.
 */
function verifyRazorpayWebhookSignature(rawBody, signature) {
  const secret = String(
    process.env.RAZORPAY_WEBHOOK_SECRET || ''
  ).trim();
  if (!secret || !rawBody || !signature) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const a = Buffer.from(String(signature), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Fetches payments for a Razorpay order to verify captured/failed status server-side.
 */
async function checkRazorpayOrderStatus(order, paymentId) {
  const env = getRazorpayEnvStatus();
  const rzpOrderId = String(order?.gatewayOrderId || '').trim();
  if (!env.razorpayConfigured || !rzpOrderId) {
    return { verified: false, status: order?.status || 'pending' };
  }

  try {
    const res = await fetch(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(rzpOrderId)}/payments`,
      {
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: getRazorpayAuthHeader(),
        },
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { verified: false, status: order.status };
    }

    const items = Array.isArray(data?.items) ? data.items : [];
    const expectedSubunits = Math.round(Number(order.amount) * 100);
    const captured = items.find(
      (p) =>
        p?.status === 'captured' && p.captured === true &&
        p.id && (!paymentId || p.id === paymentId) &&
        p.order_id === rzpOrderId && p.currency === order.currency &&
        p.amount_refunded === 0 &&
        Number(p?.amount) === expectedSubunits
    );

    if (captured) {
      return {
        verified: true,
        status: 'completed',
        gatewayPaymentId: String(captured.id || ''),
        paymentMethod: String(captured.method || 'razorpay_checkout'),
      };
    }

    const failed = items.find((p) => p?.status === 'failed');
    if (failed && !items.some((p) => ['created', 'authorized', 'captured'].includes(p?.status))) {
      return {
        verified: false,
        status: 'failed',
        failureReason: String(failed.error_description || failed.error_reason || 'Payment failed.'),
      };
    }

    return { verified: false, status: order.status };
  } catch {
    return { verified: false, status: order.status };
  }
}

module.exports = {
  getRazorpayEnvStatus,
  createRazorpayOrder,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  checkRazorpayOrderStatus,
};
