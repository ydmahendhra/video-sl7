import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

// Only opted-in browser tabs use these sandbox links. No order is created.
const STORAGE_KEY = 'dt_hosted_link_test';
export const hostedTestPackages = [
  { id: 'test-29', name: 'Gold Coin Pack', priceInr: 29, coins: 50, baseCoins: 48, bonusCoins: 2, silverCoins: 0, badge: 'INSTANT TOP-UP', adFree: false, adFreeDays: 0, url: 'https://rzp.io/rzp/sABDzHpp' },
  { id: 'test-69', name: 'Base Combo', priceInr: 69, coins: 65, baseCoins: 65, bonusCoins: 0, silverCoins: 150, baseSilverCoins: 150, bonusSilverCoins: 0, badge: 'TOP PICK', adFree: true, adFreeDays: 30, url: 'https://rzp.io/rzp/LJZTL9Re' },
  { id: 'test-99', name: 'Plus Combo', priceInr: 99, coins: 100, baseCoins: 95, bonusCoins: 5, silverCoins: 220, baseSilverCoins: 210, bonusSilverCoins: 10, badge: '30-DAY AD-FREE', adFree: true, adFreeDays: 30, url: 'https://rzp.io/rzp/LNjW9pKB' },
];

export function getHostedTestLink(price) {
  return hostedTestPackages.find(pkg => pkg.priceInr === Number(price))?.url || null;
}

export function useHostedLinkTestMode() {
  const [params] = useSearchParams();
  const value = params.get('testLinks');
  let stored = false;
  try { stored = sessionStorage.getItem(STORAGE_KEY) === '1'; } catch {}
  const active = value === '1' || (value !== '0' && stored);
  useEffect(() => {
    try {
      if (value === '1') sessionStorage.setItem(STORAGE_KEY, '1');
      if (value === '0') sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
  }, [value]);
  return active;
}
