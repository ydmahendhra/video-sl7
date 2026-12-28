const test = require('node:test');
const assert = require('node:assert/strict');
const dashboardWeek = require('../utils/dashboardWeek');

test('weekly charts use IST midnight, fill missing days and respect resets', async () => {
  const end = new Date('2026-12-27T18:31:00Z');
  let lower;
  const empty = { aggregate: () => [] };
  const models = {
    User: empty, EpisodeUnlock: empty, WatchAnalyticsSession: empty,
    CoinPurchase: { aggregate(pipeline) {
      lower = pipeline[0].$match.createdAt.$gte;
      assert.equal(pipeline[0].$match.status, 'completed');
      assert.equal(pipeline[1].$group._id.$dateToString.timezone, 'Asia/Kolkata');
      return [{ _id: '2026-12-28', count: 1, revenue: 69, coins: 65 }];
    } },
  };
  const result = await dashboardWeek(models, end, null);
  assert.equal(lower.toISOString(), '2026-12-14T18:30:00.000Z');
  assert.equal(result.activityTrend.length, 7);
  assert.equal(result.previousWeek.length, 7);
  assert.equal(result.activityTrend[5].revenue, 0);
  assert.equal(result.activityTrend[6].revenue, 69);
  assert.equal(result.activityTrend[6].label, 'Mon');
  const reset = new Date('2026-12-25T02:00:00Z');
  assert.deepEqual((await dashboardWeek(models, end, reset)).previousWeek, []);
  assert.equal(lower.valueOf(), reset.valueOf());
});
