import { useEffect, useState } from 'react';
import { MAX_AGE_SEC, OFF_AIR, POLL_MS, STREAM_STATUS_URL, readStreamStatus } from '../../lib/streamStatus';
import type { OnAir } from '../../lib/streamStatus';

/** After the tab comes back, an answer older than this is asked for again. */
const REFRESH_AFTER_MS = 60_000;

/**
 * Is the channel on air on Twitch / YouTube right now? Asks the `stream-status` function (see src/lib/streamStatus.ts).
 *
 * Quiet by design: the first question waits until the browser is idle, so it never competes with the page itself; the next ones are
 * sent every two minutes and only while the tab is visible; the request carries no cookies and no referrer. Whatever goes wrong
 * (offline, function down, odd answer) simply means "no badge": the banner works exactly the same without it.
 */
export function useStreamStatus(): OnAir {
  const [onAir, setOnAir] = useState<OnAir>(OFF_AIR);

  useEffect(() => {
    let alive = true;
    let ctl: AbortController | undefined;
    let timer: number | undefined;
    let answeredAt = 0; // when the last good answer arrived; 0 = none

    const show = (next: OnAir) => setOnAir((prev) => (prev.twitch === next.twitch && prev.youtube === next.youtube ? prev : next));

    const ask = async () => {
      ctl?.abort();
      const mine = new AbortController();
      ctl = mine;
      let next = OFF_AIR;
      let good = false;
      try {
        const res = await fetch(STREAM_STATUS_URL, { signal: mine.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (res.ok) {
          next = readStreamStatus(await res.json());
          good = true;
        }
      } catch {
        if (mine.signal.aborted) return; // replaced by a newer question, or the page is gone: that one decides
      }
      if (!alive || mine !== ctl) return;
      answeredAt = good ? Date.now() : 0;
      show(next);
    };

    const tick = () => {
      if (document.visibilityState === 'visible') void ask();
      timer = window.setTimeout(tick, POLL_MS);
    };

    // Back to a hidden tab (or the back/forward cache): do not keep showing an old "live".
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      const age = answeredAt === 0 ? Infinity : Date.now() - answeredAt;
      if (age > MAX_AGE_SEC * 1000) show(OFF_AIR);
      if (age > REFRESH_AFTER_MS) void ask();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) wake();
    };

    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const first = idle ? idle(tick, { timeout: 4000 }) : window.setTimeout(tick, 2000);

    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      alive = false;
      ctl?.abort();
      window.clearTimeout(timer);
      if (idle) (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback?.(first);
      else window.clearTimeout(first);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  return onAir;
}
