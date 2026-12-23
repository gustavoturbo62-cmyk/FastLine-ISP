type GtagFn = (command: string, eventName: string, params?: Record<string, unknown>) => void;

export function trackEvent(eventName: string, params?: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  const w = window as typeof window & { gtag?: GtagFn };
  if (typeof w.gtag === 'function') {
    w.gtag('event', eventName, params ?? {});
  }
}
