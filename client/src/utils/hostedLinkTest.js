// Dashboard-created sandbox links are used directly by Profile Buy Gold Coins.
const links = new Map([
  [29, 'https://rzp.io/rzp/sABDzHpp'],
  [69, 'https://rzp.io/rzp/LJZTL9Re'],
  [99, 'https://rzp.io/rzp/LNjW9pKB'],
]);

export function getProfilePaymentLink(priceInr) {
  return links.get(Number(priceInr)) || null;
}
