// Presentation only: keep package IDs, amounts and payment routing unchanged.
const priority = new Map([[69, 0], [99, 1], [29, 2]]);

export function orderPlans(plans) {
  return [...plans].sort((a, b) =>
    (priority.get(Number(a.priceInr)) ?? 3) - (priority.get(Number(b.priceInr)) ?? 3)
  );
}

export function planCardClass(plan) {
  const price = Number(plan.priceInr);
  return price === 69 || price === 99 ? 'dt-plan-card--combo' :
    price === 29 ? 'dt-plan-card--topup' : '';
}

export function planIncludesAdFree(plan) {
  // The API's explicit Boolean is authoritative; never infer entitlement
  // from a stale duration or from a coin package's price.
  return plan.adFree === true || (plan.adFree == null && plan.adFreeEnabled === true);
}
