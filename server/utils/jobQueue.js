/**
 * Lightweight bounded background job queue with:
 * - Deduplication via dedupeKey
 * - Concurrency limits (prevents DB write storms under traffic spikes)
 * - Controlled retries with exponential backoff
 * - Real-time status reporting for Admin Monitoring
 */
const MAX_QUEUE_SIZE = 2000;
const CONCURRENCY_LIMIT = 10;

const queue = [];
const pendingDedupeKeys = new Set();
let activeCount = 0;
let completedCount = 0;
let failedCount = 0;
let retriedCount = 0;
let droppedCount = 0;

async function processNext() {
  if (activeCount >= CONCURRENCY_LIMIT || queue.length === 0) return;

  const job = queue.shift();
  if (!job) return;

  activeCount += 1;
  try {
    await job.handler();
    completedCount += 1;
    if (job.dedupeKey) pendingDedupeKeys.delete(job.dedupeKey);
  } catch (err) {
    if (job.attempts < job.maxRetries) {
      job.attempts += 1;
      retriedCount += 1;
      const delayMs = Math.min(5000, 250 * Math.pow(2, job.attempts - 1));
      setTimeout(() => {
        queue.push(job);
        void processNext();
      }, delayMs);
    } else {
      failedCount += 1;
      if (job.dedupeKey) pendingDedupeKeys.delete(job.dedupeKey);
      console.error(`[JobQueue] Job "${job.name}" failed after ${job.attempts} attempts:`, err?.message || err);
    }
  } finally {
    activeCount -= 1;
    if (queue.length > 0) {
      setImmediate(() => void processNext());
    }
  }
}

function enqueueJob(name, handler, { dedupeKey = '', maxRetries = 2 } = {}) {
  if (dedupeKey && pendingDedupeKeys.has(dedupeKey)) {
    return false;
  }
  if (queue.length >= MAX_QUEUE_SIZE) {
    droppedCount += 1;
    return false;
  }
  if (dedupeKey) {
    pendingDedupeKeys.add(dedupeKey);
  }
  queue.push({
    name,
    handler,
    dedupeKey,
    maxRetries,
    attempts: 0,
    enqueuedAt: Date.now(),
  });
  void processNext();
  return true;
}

function getQueueStats() {
  return {
    queued: queue.length,
    active: activeCount,
    concurrencyLimit: CONCURRENCY_LIMIT,
    completed: completedCount,
    failed: failedCount,
    retried: retriedCount,
    dropped: droppedCount,
  };
}

module.exports = {
  enqueueJob,
  getQueueStats,
};
