import { ExternalLink } from 'lucide-react';

// Dashboard-created sandbox links have no wallet order or user binding.
export const testLinks = [
  [29, 'https://rzp.io/rzp/sABDzHpp'],
  [69, 'https://rzp.io/rzp/LJZTL9Re'],
  [99, 'https://rzp.io/rzp/LNjW9pKB'],
];

export function getRazorpayTestLink(priceInr, country = 'IN') {
  if (country !== 'IN') return null;
  return testLinks.find(([amount]) => amount === Number(priceInr))?.[1] || null;
}

export default function RazorpayTestLinks() {
  return (
    <section aria-label="Razorpay test links" className="rounded-2xl border border-amber-400/30 bg-[#0b1120] p-5 text-white">
      <h2 className="text-lg font-extrabold">Razorpay test links</h2>
      <p className="mt-1 text-sm text-amber-200">
        Test checkout only. No money will be collected and no coins will be credited.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {testLinks.map(([amount, url]) => (
          <a key={amount} href={url} rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-300 px-3 py-3 text-sm font-bold text-slate-950 hover:bg-amber-200 focus-visible:outline focus-visible:outline-offset-4">
            Test ₹{amount} <ExternalLink aria-hidden="true" size={16} />
          </a>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-300">
        Each link can be paid once. Check the result in Razorpay Dashboard under Test Mode → Payment Links.
      </p>
    </section>
  );
}
