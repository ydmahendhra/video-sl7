// One instance per mounted Drive episode. Supply the site's ticket client.
export function bindQuality(video, menu, ticket, notify) {
  let seq = 0;
  let active;
  let renewal;
  let pendingRenewal = false;
  let inFlightAbort = null;
  let cleanup = () => {};

  const onPlayForRenewal = () => {
    if (pendingRenewal && active) {
      pendingRenewal = false;
      change(active);
    }
  };
  video.addEventListener?.('play', onPlayForRenewal);

  async function change(q, start = video.currentTime, play = !video.paused) {
    const id = ++seq;
    clearTimeout(renewal);
    pendingRenewal = false;
    inFlightAbort?.abort();
    inFlightAbort = typeof AbortController === 'function' ? new AbortController() : null;
    cleanup();
    menu.disabled = true;
    const rate = video.playbackRate;
    const failed = () => {
      if (seq !== id) return;
      cleanup();
      clearTimeout(renewal);
      menu.disabled = false;
      menu.value = active || '';
      notify('Stream unavailable. Retry or choose another quality.');
    };
    try {
      const data = await ticket(q, { signal: inFlightAbort?.signal });
      if (seq !== id) return;
      const url = new URL(data.streamUrl, location.href);
      if (
        url.origin !== location.origin ||
        !Array.isArray(data.qualities) ||
        !data.qualities.includes(data.quality) ||
        (q && data.quality !== q)
      ) {
        throw new Error('Invalid stream');
      }
      menu.replaceChildren(...data.qualities.map((k) => new Option(k, k)));
      const ready = () => {
        if (seq !== id) return;
        const label = data.quality;
        if (label !== 'Original' && video.videoHeight !== parseInt(label, 10)) {
          video.pause();
          failed();
          return;
        }
        active = menu.value = label;
        menu.disabled = false;
        video.playbackRate = rate;
        if (start > 0 && Number.isFinite(video.duration) && start < video.duration) {
          video.currentTime = start;
        }
        if (play) {
          video.play().catch(() => notify('Tap Play to continue.'));
        }
        const ms = data.expiresAt * 1000 - Date.now() - 45000;
        if (ms > 0) {
          renewal = setTimeout(() => {
            if (video.paused) {
              pendingRenewal = true;
            } else {
              change(active);
            }
          }, ms);
        }
      };
      video.addEventListener('loadedmetadata', ready, { once: true });
      video.addEventListener('error', failed, { once: true });
      cleanup = () => {
        video.removeEventListener('loadedmetadata', ready);
        video.removeEventListener('error', failed);
      };
      video.src = url.href;
      video.load();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      failed();
    }
  }

  menu.onchange = () => change(menu.value);

  return {
    change,
    dispose() {
      ++seq;
      clearTimeout(renewal);
      pendingRenewal = false;
      inFlightAbort?.abort();
      inFlightAbort = null;
      cleanup();
      video.removeEventListener?.('play', onPlayForRenewal);
      menu.onchange = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
    },
  };
}
