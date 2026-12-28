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

const gateway = require('./razorpayClient');

function providerConfigured() {
  const missing = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'].filter(name => !process.env[name]?.trim());
  if (missing.length) console.error('Missing payment configuration:', missing.join(', '));
  return !missing.length;
}

function failure(httpStatus, error) {
  return { ok: false, verified: false, httpStatus, error };
}

async function requestOrders(operation, { retries = 2, timeoutMs = 8000 } = {}) {
  if (!providerConfigured()) return failure(500, 'payment provider misconfigured');
  let orders;
  try {
    orders = gateway.getOrders(timeoutMs);
  } catch {
    console.error('Cannot initialize Razorpay Orders SDK. Check the server dependency and credentials.');
    return failure(500, 'payment provider misconfigured');
  }
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const data = await operation(orders, attempt);
      return { ok: true, data };
    } catch (err) {
      const status = Number(err?.statusCode || err?.response?.status);
      const code = err?.error?.code || err?.code;
      if (status === 401) {
        console.error('Razorpay authentication rejected. Check server payment configuration.');
        return failure(500, 'payment provider misconfigured');
      }
      const description = String(err?.error?.description || 'Razorpay request failed.')
        .replace(/Basic\s+[^\s]+/gi, '[redacted]')
        .replaceAll(process.env.RAZORPAY_KEY_SECRET.trim(), '[redacted]')
        .replaceAll(process.env.RAZORPAY_KEY_ID.trim(), '[redacted]')
        .slice(0, 300);
      console.error('Razorpay request failed', status, /^[A-Z_]+$/.test(code) ? code : 'UNKNOWN', description);
      if (status === 400) return failure(400, description);
      const transient = status >= 500 || status === 408 ||
        (!status && ['ETIMEDOUT', 'ECONNABORTED', 'ECONNRESET', 'EAI_AGAIN'].includes(code));
      if (!transient) return failure(502, 'Payment provider rejected the request.');
      if (attempt === retries) return failure(503, 'Payment provider temporarily unavailable.');
    }
    await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
  }
}

async function createRazorpayOrder({ receipt, amount, currency = 'INR', notes = {} }) {
  const amountSubunits = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(amountSubunits) || amountSubunits < 100) {
    return failure(400, 'Invalid amount. Minimum is 100 paise.');
  }
  if (currency !== 'INR') return failure(400, 'Invalid currency. Expected INR.');
  const payload = { amount: amountSubunits, currency, receipt: String(receipt).slice(0, 40), notes };
  const response = await requestOrders(async (orders, attempt) => {
    // A timeout can occur after Razorpay has accepted the original receipt.
    if (attempt) {
      const prior = await orders.all({ receipt: payload.receipt });
      if (!Array.isArray(prior?.items)) return null;
      const existing = prior.items.find(item => item.receipt === payload.receipt);
      if (existing) return existing;
    }
    return orders.create(payload);
  });
  if (!response.ok) return response;
  const data = response.data;
  if (!data?.id || typeof data.id !== 'string' || !data.id.trim() ||
      Number(data.amount) !== amountSubunits || data.currency !== currency) {
    console.error('Razorpay order response missing ID or mismatched amount/currency.');
    return failure(502, 'Invalid payment provider order response.');
  }
  return { ok: true, rzpOrderId: data.id, amountSubunits, currency };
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
async function checkRazorpayOrderStatus(order, paymentId, options) {
  const id = String(order?.gatewayOrderId || '').trim();
  if (!id) return { verified: false, status: order?.status || 'pending' };
  const response = await requestOrders(orders => orders.fetchPayments(id), options);
  if (!response.ok) return response;
  const items = response.data?.items;
  if (!Array.isArray(items)) return failure(502, 'Invalid payment provider status response.');
  const payments = items.filter(p => p?.order_id === id)
    .map(p => ({ id: p.id, status: p.status, amount: p.amount, currency: p.currency }));
  const expectedSubunits = Math.round(Number(order.amount) * 100);
  const captured = items.find(
    (p) =>
      p?.status === 'captured' && p.captured === true &&
      p.id && (!paymentId || p.id === paymentId) &&
      p.order_id === id && p.currency === order.currency &&
      p.amount_refunded === 0 &&
      Number(p?.amount) === expectedSubunits
  );

  if (captured) {
    return {
      verified: true, payments,
      status: 'completed',
      gatewayPaymentId: String(captured.id || ''),
      paymentMethod: String(captured.method || 'razorpay_checkout'),
    };
  }

  const failed = items.find((p) => p?.status === 'failed');
  if (failed && !items.some((p) => ['created', 'authorized', 'captured'].includes(p?.status))) {
    return {
      verified: false, payments,
      status: 'failed',
      failureReason: String(failed.error_description || failed.error_reason || 'Payment failed.'),
    };
  }

  return { verified: false, status: order.status, payments };
}

module.exports = {
  providerConfigured,
  getRazorpayEnvStatus,
  createRazorpayOrder,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  checkRazorpayOrderStatus,
};
