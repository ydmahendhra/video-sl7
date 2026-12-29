// Existing Profile Buy Gold Coins links: ₹29 redirect demo; ₹69/₹99 sandbox.
const links = new Map([
  [29, 'https://rzp.io/rzp/donghuatamil-50-gold-coins'],
  [69, 'https://rzp.io/rzp/LJZTL9Re'],
  [99, 'https://rzp.io/rzp/LNjW9pKB'],
]);

export function getProfilePaymentLink(priceInr) {
  return links.get(Number(priceInr)) || null;
}
