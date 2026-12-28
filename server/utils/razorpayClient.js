// Lazy loading keeps non-payment pages available if the SDK was not installed.
function getOrders(timeoutMs = 8000) {
  const Razorpay = require('razorpay');
  const client = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID.trim(),
    key_secret: process.env.RAZORPAY_KEY_SECRET.trim(),
  });
  if (!client.orders?.create || !client.orders.fetchPayments) {
    throw new Error('Incompatible Razorpay Orders SDK');
  }
  // Enforce a transport timeout, so a retry does not leave the old HTTP request running.
  // The SDK normalizes errors via response.status even when no response arrived.
  const transport = client.api.rq;
  transport.defaults.timeout = timeoutMs;
  transport.interceptors.response.use(undefined, err => {
    if (err.response) throw err;
    const timeout = ['ETIMEDOUT', 'ECONNABORTED'].includes(err.code);
    throw { response: { status: timeout ? 504 : 503, data: {
      error: { code: 'NETWORK_ERROR', description: 'Payment provider unreachable.' },
    } } };
  });
  return client.orders;
}

module.exports = { getOrders };
