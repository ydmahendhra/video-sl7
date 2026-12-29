import { Coins, CreditCard, ShieldCheck } from 'lucide-react';

// Dashboard-created sandbox links have no wallet order or user binding.
const packages = [
  { amount: 29, name: 'Gold Coin Pack', url: 'https://rzp.io/rzp/sABDzHpp' },
  { amount: 69, name: 'Base Combo', url: 'https://rzp.io/rzp/LJZTL9Re' },
  { amount: 99, name: 'Plus Combo', url: 'https://rzp.io/rzp/LNjW9pKB' },
];

export default function RazorpayTestLinks() {
  return (
    <section aria-label="Coin packages (sandbox)" className="space-y-5">
      <div className="rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] p-5 text-white">
        <h2 className="font-display text-2xl font-extrabold">Buy Gold Coins</h2>
        <p className="mt-2 flex items-start gap-2 text-xs text-amber-200">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          Sandbox checkout. No real payment or wallet credit. Each link can be paid once.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {packages.map(({ amount, name, url }) => (
          <article key={amount} className="flex flex-col gap-4 rounded-2xl border border-amber-400/30 bg-[#111624] p-5 text-white">
            <Coins className="h-8 w-8 text-amber-300" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold">{name}</h3>
              <p className="mt-2 font-display text-3xl font-extrabold text-amber-300">₹{amount}</p>
              <p className="mt-1 text-xs text-slate-300">INR</p>
            </div>
            <a href={url} rel="noreferrer"
              aria-label={`Buy Now — ₹${amount}`}
              className="mt-auto flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 py-3 text-sm font-extrabold text-[#030407] hover:brightness-95 focus-visible:outline focus-visible:outline-offset-4">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
              Buy Now
            </a>
          </article>
        ))}
      </div>
      <p className="text-xs text-slate-400">Check the transaction in Razorpay Dashboard under Test Mode → Payment Links.</p>
    </section>
  );
}
