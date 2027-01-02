// Canonical ₹99 Plus Combo benefits are shared by hosted and regular checkout.
// Amount alone does not identify a plan: unrelated ₹99 packages remain configurable.
const PLUS_COMBO = Object.freeze({ amount: 99, gold: 100, silver: 220, bonusGold: 5, bonusSilver: 10, days: 30, planId: 'plus_combo', name: 'Plus Combo' });
const count = value => Math.round(Math.max(0, Number(value) || 0) * 100) / 100;

function resolvePackageBenefits(pkg) {
  const key = String(pkg?.planKey || '').trim().toLowerCase();
  const legacyName = !key && String(pkg?.name || '').trim().toLowerCase() === 'plus combo';
  if ((key === PLUS_COMBO.planId || legacyName) && Number(pkg?.priceInr) === PLUS_COMBO.amount) {
    const p = PLUS_COMBO;
    return { goldCoins: p.gold, baseGoldCoins: p.gold - p.bonusGold, bonusGoldCoins: p.bonusGold,
      silverCoins: p.silver, baseSilverCoins: p.silver - p.bonusSilver, bonusSilverCoins: p.bonusSilver,
      adFree: true, adFreeDays: p.days };
  }
  const bonusGoldCoins = count(pkg?.bonusCoins);
  const bonusSilverCoins = count(pkg?.bonusSilverCoins);
  const goldCoins = count(pkg?.coins) || count(count(pkg?.baseCoins) + bonusGoldCoins);
  const silverCoins = count(pkg?.silverCoins) || count(count(pkg?.baseSilverCoins) + bonusSilverCoins);
  const adFree = Boolean(pkg?.adFree);
  return { goldCoins, baseGoldCoins: count(pkg?.baseCoins) || count(goldCoins - bonusGoldCoins), bonusGoldCoins,
    silverCoins, baseSilverCoins: count(pkg?.baseSilverCoins) || count(silverCoins - bonusSilverCoins), bonusSilverCoins,
    adFree, adFreeDays: adFree ? Math.max(1, Math.floor(Number(pkg?.adFreeDays) || 30)) : 0 };
}
module.exports = { PLUS_COMBO, resolvePackageBenefits };
