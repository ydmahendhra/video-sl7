import { api } from '../api/client';

/**
 * Modular Payment Gateway Adapter (Placeholder for Razorpay / Stripe integration).
 * Prepares a verified pending order on the backend without crediting coins upfront.
 * When integrating a real payment provider later, initialize the SDK checkout modal here
 * using the returned `order` details and verify the payment signature on the backend.
 */
export async function initiateCoinCheckoutOrder(selectedPackage) {
  if (!selectedPackage?.id) {
    throw new Error('Please choose a valid coin package.');
  }

  const orderResponse = await api.createCoinOrder({ packageId: selectedPackage.id });

  return {
    gatewayReady: Boolean(orderResponse?.gatewayReady),
    status: orderResponse?.order?.status || 'pending',
    order: orderResponse?.order || null,
    message:
      orderResponse?.message ||
      'Order prepared. Payment gateway integration will be enabled to complete this purchase.',
  };
}
