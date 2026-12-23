const crypto = require('crypto');

const CASHFREE_API_VERSION = '2023-08-01';

function generateCashfreeOrderIdentifiers() {
  const randA = crypto.randomBytes(4).toString('hex').toUpperCase();
  const randB = crypto.randomBytes(4).toString('hex').toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return {
    orderId: `DTCF-${ts}-${randA}`,
    transactionRef: `CFREF-${ts}-${randB}`,
  };
}

function getCashfreeEnvStatus() {
  const clientIdSet = Boolean(process.env.CASHFREE_CLIENT_ID);
  const clientSecretSet = Boolean(process.env.CASHFREE_CLIENT_SECRET);
  return {
    cashfreeConfigured: clientIdSet && clientSecretSet,
    clientIdSet,
    clientSecretSet,
  };
}

function getCashfreeBaseUrl(mode = 'production') {
  const clientId = String(process.env.CASHFREE_CLIENT_ID || '');
  const clientSecret = String(process.env.CASHFREE_CLIENT_SECRET || '');
  const isTestKey = clientId.startsWith('TEST') || clientSecret.startsWith('cfsk_ma_test_');
  const effectiveMode =
    process.env.CASHFREE_ENV === 'sandbox'
      ? 'sandbox'
      : process.env.CASHFREE_ENV === 'production'
        ? 'production'
        : isTestKey
          ? 'sandbox'
          : mode === 'sandbox'
            ? 'sandbox'
            : 'production';
  return effectiveMode === 'sandbox'
    ? 'https://sandbox.cashfree.com/pg'
    : 'https://api.cashfree.com/pg';
}

function getCurrencyMeta(paymentCountry, sriLankaCurrency = 'USD') {
  if (paymentCountry === 'LK') {
    if (sriLankaCurrency === 'LKR') {
      return { countryCode: 'LK', countryName: 'Sri Lanka', currency: 'LKR', currencyCode: '144' };
    }
    return { countryCode: 'LK', countryName: 'Sri Lanka', currency: 'USD', currencyCode: '840' };
  }
  return { countryCode: 'IN', countryName: 'India', currency: 'INR', currencyCode: '356' };
}

/**
 * Creates an official Cashfree PG v2023-08-01 order and returns payment_session_id + cf_order_id.
 */
async function createCashfreeOrder({
  orderId,
  amount,
  currency = 'INR',
  mode = 'production',
  customerId,
  customerName,
  customerEmail,
  customerPhone,
  returnUrl,
  notifyUrl,
}) {
  const env = getCashfreeEnvStatus();
  if (!env.cashfreeConfigured) {
    return { ok: false, error: 'Cashfree credentials are not configured.' };
  }

  const base = getCashfreeBaseUrl(mode);
  const phone =
    String(customerPhone || '9999999999')
      .replace(/\D/g, '')
      .slice(-10) || '9999999999';

  const payload = {
    order_id: orderId,
    order_amount: Number(Number(amount).toFixed(2)),
    order_currency: currency,
    customer_details: {
      customer_id: String(customerId || orderId).slice(0, 45),
      customer_name: String(customerName || 'Donghua Member').trim().slice(0, 80) || 'Donghua Member',
      customer_email: String(customerEmail || 'member@donghuatamil.com').trim().slice(0, 80),
      customer_phone: phone,
    },
    order_meta: {
      ...(returnUrl ? { return_url: returnUrl } : {}),
      ...(notifyUrl ? { notify_url: notifyUrl } : {}),
    },
  };

  try {
    const res = await fetch(`${base}/orders`, {
      method: 'POST',
      headers: {
        'x-client-id': process.env.CASHFREE_CLIENT_ID.trim(),
        'x-client-secret': process.env.CASHFREE_CLIENT_SECRET.trim(),
        'x-api-version': CASHFREE_API_VERSION,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(9000),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: data?.message || 'Cashfree rejected order creation.',
      };
    }

    return {
      ok: true,
      cfOrderId: String(data.cf_order_id || ''),
      paymentSessionId: String(data.payment_session_id || ''),
      orderStatus: String(data.order_status || 'ACTIVE'),
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Unable to connect to Cashfree API.',
    };
  }
}

/**
 * Verifies Cashfree's x-webhook-signature using Base64(HMAC-SHA256(timestamp + rawBody, CLIENT_SECRET)).
 */
function verifyCashfreeWebhookSignature(rawBody, signature, timestamp) {
  const secret = process.env.CASHFREE_CLIENT_SECRET || '';
  if (!secret || !rawBody || !signature || !timestamp) return false;

  // Reject webhooks older than 10 minutes
  const tsNum = Number(timestamp);
  if (Number.isFinite(tsNum) && Math.abs(Date.now() - tsNum) > 10 * 60 * 1000) {
    return false;
  }

  const signedPayload = `${String(timestamp)}${String(rawBody)}`;
  const expected = crypto
    .createHmac('sha256', secret.trim())
    .update(signedPayload)
    .digest('base64');

  const sigBuf = Buffer.from(String(signature).trim(), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Queries Cashfree Order Fetch & Payments APIs (v2023-08-01) for server-side verification.
 */
async function checkCashfreeOrderStatus(order, mode = 'production') {
  const env = getCashfreeEnvStatus();
  if (!env.cashfreeConfigured) {
    return { verified: false, providerConfigured: false, status: order.status };
  }

  const base = getCashfreeBaseUrl(mode);
  const headers = {
    'x-client-id': process.env.CASHFREE_CLIENT_ID.trim(),
    'x-client-secret': process.env.CASHFREE_CLIENT_SECRET.trim(),
    'x-api-version': CASHFREE_API_VERSION,
  };

  try {
    const orderRes = await fetch(
      `${base}/orders/${encodeURIComponent(order.orderId)}`,
      { headers, signal: AbortSignal.timeout(7000) }
    );
    if (!orderRes.ok) {
      return { verified: false, providerConfigured: true, status: order.status };
    }
    const orderData = await orderRes.json().catch(() => ({}));
    const orderStatus = String(orderData?.order_status || '').toUpperCase();

    if (
      orderStatus === 'PAID' &&
      Math.round(Number(orderData?.order_amount) * 100) === Math.round(Number(order.amount) * 100)
    ) {
      let gatewayPaymentId = String(orderData?.cf_order_id || order.gatewayOrderId || '');
      let paymentMethod = 'cashfree_checkout';

      // Fetch payment details to record exact cf_payment_id and method
      try {
        const payRes = await fetch(
          `${base}/orders/${encodeURIComponent(order.orderId)}/payments`,
          { headers, signal: AbortSignal.timeout(6000) }
        );
        if (payRes.ok) {
          const payments = await payRes.json().catch(() => []);
          const successPay = Array.isArray(payments)
            ? payments.find((p) => String(p.payment_status).toUpperCase() === 'SUCCESS')
            : null;
          if (successPay) {
            if (successPay.cf_payment_id) gatewayPaymentId = String(successPay.cf_payment_id);
            if (successPay.payment_group) paymentMethod = String(successPay.payment_group);
          }
        }
      } catch {
        // Non-fatal: order is already verified PAID
      }

      return {
        verified: true,
        providerConfigured: true,
        status: 'completed',
        gatewayPaymentId,
        paymentMethod,
      };
    }

    if (orderStatus === 'EXPIRED') {
      return {
        verified: false,
        providerConfigured: true,
        status: 'expired',
        failureReason: 'Payment session expired at Cashfree.',
      };
    }

    if (['TERMINATED', 'CANCELLED'].includes(orderStatus)) {
      return {
        verified: false,
        providerConfigured: true,
        status: 'failed',
        failureReason: 'Payment was cancelled or terminated.',
      };
    }
  } catch {
    return { verified: false, providerConfigured: true, status: order.status };
  }

  return { verified: false, providerConfigured: true, status: order.status };
}

module.exports = {
  CASHFREE_API_VERSION,
  generateCashfreeOrderIdentifiers,
  getCashfreeEnvStatus,
  getCashfreeBaseUrl,
  getCurrencyMeta,
  createCashfreeOrder,
  verifyCashfreeWebhookSignature,
  checkCashfreeOrderStatus,
};
