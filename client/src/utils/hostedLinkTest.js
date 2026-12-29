// Static sandbox links only. ₹29 must create an authenticated backend order.
const links = new Map([
  [69, 'https://rzp.io/rzp/LJZTL9Re'],
  [99, 'https://rzp.io/rzp/LNjW9pKB'],
]);

export function getProfilePaymentLink(priceInr) {
  return links.get(Number(priceInr)) || null;
}
