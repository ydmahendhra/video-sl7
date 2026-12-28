const DAY = 86400000;
const OFFSET = 330 * 60000;
const dateKey = time => new Date(time + OFFSET).toISOString().slice(0, 10);

// Compare seven IST calendar days with the same weekdays one week earlier.
async function dashboardWeek(models, end, resetAt) {
  const last = Math.floor((end.getTime() + OFFSET) / DAY) * DAY - OFFSET;
  const first = last - 13 * DAY;
  const since = new Date(Math.max(first, resetAt?.getTime() || 0));
  const daily = (model, field, match = {}, totals = {}) => model.aggregate([
    { $match: { ...match, [field]: { $gte: since, $lte: end } } },
    { $group: {
      _id: { $dateToString: { date: '$' + field, format: '%Y-%m-%d', timezone: 'Asia/Kolkata' } },
      count: { $sum: 1 }, ...totals,
    } },
  ]);
  const { User, EpisodeUnlock, CoinPurchase, WatchAnalyticsSession } = models;
  const [users, unlocks, sales, plays] = await Promise.all([
    daily(User, 'createdAt'),
    daily(EpisodeUnlock, 'unlockedAt'),
    daily(CoinPurchase, 'createdAt', { status: 'completed' }, {
      revenue: { $sum: { $cond: [{ $eq: ['$currency', 'INR'] }, '$amount', 0] } },
      coins: { $sum: '$coins' },
    }),
    daily(WatchAnalyticsSession, 'startedAt'),
  ]);
  const days = Array.from({ length: 14 }, (_, index) => {
    const time = first + index * DAY;
    const key = dateKey(time);
    const row = rows => rows.find(r => r._id === key);
    const sale = row(sales);
    return {
      key, label: new Date(time + OFFSET).toLocaleDateString('en-US', {weekday:'short',timeZone:'UTC'}),
      registrations: row(users)?.count || 0, unlocks: row(unlocks)?.count || 0,
      purchases: sale?.count || 0, revenue: sale?.revenue || 0,
      coins: sale?.coins || 0, plays: row(plays)?.count || 0,
    };
  });
  return { activityTrend: days.slice(7), previousWeek: since.getTime() === first ? days.slice(0,7) : [] };
}

module.exports = dashboardWeek;
