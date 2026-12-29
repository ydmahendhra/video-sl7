// Standard Payment Links for an isolated Razorpay sandbox. Never accept a URL
// or payment result supplied by the browser as evidence of a purchase.
function enabled() {
  return process.env.RAZORPAY_PAYMENT_LINKS === 'test';
}

function sandboxReady(db) {
  return enabled() && process.env.VERCEL_ENV !== 'production' &&
    process.env.RAZORPAY_KEY_ID?.trim().startsWith('rzp_test_') &&
    Boolean(process.env.RAZORPAY_KEY_SECRET?.trim()) &&
    Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim()) &&
    /_test$/.test(db?.name || '');
}

async function request(path, signal, body) {
  const auth = Buffer.from(process.env.RAZORPAY_KEY_ID.trim() + ':' +
    process.env.RAZORPAY_KEY_SECRET.trim()).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET', signal, redirect: 'error',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Payment Link API returned ' + response.status);
  return response.json();
}

async function create(db, { orderId, amount, expiresAt }) {
  const paise = Math.round(amount * 100);
  if (!sandboxReady(db) || !Number.isSafeInteger(paise) || paise < 100) {
    return { httpStatus: 503, error: 'Check Payment Link test keys, webhook secret, test database and amount.' };
  }
  try {
    const origin = new URL(process.env.RAZORPAY_RETURN_ORIGIN);
    if (origin.protocol !== 'https:') throw new Error('HTTPS return URL required');
    const callback = new URL('/wallet', origin);
    callback.searchParams.set('order_id', orderId);
    const link = await request('payment_links', AbortSignal.timeout(8000), {
      amount: paise, currency: 'INR', reference_id: orderId,
      accept_partial: false, description: 'Donghua Tamil coin package (test)',
      expire_by: Math.floor(expiresAt.getTime() / 1000),
      callback_url: callback.href, callback_method: 'get',
    });
    const url = new URL(link.short_url);
    if (!/^plink_[a-zA-Z0-9]+$/.test(link.id) || link.reference_id !== orderId ||
        link.amount !== paise || link.currency !== 'INR' || link.status !== 'created' ||
        url.protocol !== 'https:' || !['rzp.io', 'rzp.in', 'razorpay.com'].includes(url.hostname)) {
      throw new Error('Invalid link');
    }
    return { ok: true, rzpOrderId: link.id, amountSubunits: paise, checkoutUrl: url.href };
  } catch (err) {
    console.warn('Test payment link creation failed', err.name);
    return { httpStatus: 502, error: 'Could not create test payment link. Check return origin and Razorpay settings.' };
  }
}

async function check(db, order, expectedPaymentId) {
  const id = order.gatewayOrderId;
  if (!sandboxReady(db) || !/^plink_[a-zA-Z0-9]+$/.test(id)) {
    return { httpStatus: 503, error: 'Payment Link sandbox unavailable.' };
  }
  try {
    const signal = AbortSignal.timeout(expectedPaymentId ? 2600 : 6000);
    const link = await request('payment_links/' + id, signal);
    const amount = Math.round(order.amount * 100);
    if (link.id !== id || link.reference_id !== order.orderId ||
        link.currency !== 'INR' || order.currency !== link.currency || link.amount !== amount) {
      return { httpStatus: 409, error: 'Payment link does not match purchase.' };
    }
    if (link.status !== 'paid' || link.amount_paid !== amount) {
      return { verified: false, status: link.status };
    }
    const paymentId = link.payments?.find(p => p.amount === amount && p.status === 'captured')?.payment_id;
    if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId) || (expectedPaymentId && expectedPaymentId !== paymentId)) {
      return { verified: false };
    }
    const p = await request('payments/' + paymentId, signal);
    if (p.id !== paymentId || p.amount !== amount || p.currency !== order.currency ||
        p.status !== 'captured' || p.captured !== true || p.amount_refunded !== 0 ||
        (link.order_id && p.order_id !== link.order_id)) return { verified: false };
    return { verified: true, gatewayPaymentId: paymentId, paymentMethod: 'razorpay_link_test' };
  } catch {
    return { httpStatus: 503, error: 'Could not verify payment. Please check again.' };
  }
}

module.exports = { enabled, sandboxReady, create, check };
