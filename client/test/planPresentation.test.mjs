import test from 'node:test';
import assert from 'node:assert/strict';
import { orderPlans, planCardClass, planIncludesAdFree } from '../src/utils/planPresentation.js';

test('plan display order preserves package objects and IDs and puts the top-up last', () => {
  const original = [{id:'gold',priceInr:29},{id:'plus',priceInr:99},{id:'base',priceInr:69}];
  assert.deepEqual(orderPlans(original).map(p=>p.id), ['base','plus','gold']);
  assert.deepEqual(original.map(p=>p.id), ['gold','plus','base']);
  assert.equal(orderPlans(original)[0],original[2]);
  assert.equal(planCardClass(original[2]),'dt-plan-card--combo');
  assert.equal(planCardClass(original[1]),'dt-plan-card--combo');
  assert.equal(planCardClass(original[0]),'dt-plan-card--topup');
  assert.equal(planIncludesAdFree({adFree:false,adFreeDays:30}),false);
  assert.equal(planIncludesAdFree({adFree:true,adFreeDays:30}),true);
});
