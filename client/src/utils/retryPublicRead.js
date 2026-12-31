// Only the anonymous homepage GET uses this. Never retry login, payment,
// unlock, or other mutating requests implicitly.
export async function retryPublicRead(read, {
  delay = ms => new Promise(resolve => setTimeout(resolve, ms)),
  random = Math.random,
} = {}) {
  try {
    return await read();
  } catch (err) {
    const temporary = [500, 502, 503, 504].includes(err?.status) ||
      (err instanceof TypeError && err?.status == null);
    if (!temporary) throw err;
    const retrySec = Number(err?.retryAfterSec);
    const base = Number.isFinite(retrySec) && retrySec > 0
      ? Math.min(5000, Math.max(1000, retrySec * 1000))
      : 1500;
    await delay(base + Math.floor(random() * 500));
    return read();
  }
}
