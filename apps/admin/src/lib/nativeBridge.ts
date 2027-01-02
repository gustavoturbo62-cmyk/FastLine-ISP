export interface FastlineNativeBridge {
  isNativeApp: () => boolean;
  getAppInfo: () => string;
  onAuthStateChanged: (accessToken: string | null, hasSession: boolean) => void;
  onRouteChanged: (path: string) => void;
  setThemeMode: (mode: 'dark' | 'light') => void;
  haptic: (type: 'light' | 'medium' | 'heavy' | 'success' | 'error') => void;
  share: (title: string, text: string, url: string) => void;
  showNotification: (
    channel: 'messages' | 'network' | 'backpack',
    title: string,
    body: string,
    deepLinkPath?: string,
  ) => void;
  requestNotificationPermission: () => void;
  setPullToRefreshEnabled: (enabled: boolean) => void;
  reconnectSse: () => void;
  openNativeSettings: () => void;
  retryLoad: () => void;
}

declare global {
  interface Window {
    FastlineNative?: FastlineNativeBridge;
  }
}

export function isNativeApp(): boolean {
  try {
    return Boolean(window.FastlineNative?.isNativeApp?.());
  } catch {
    return false;
  }
}

export function notifyNativeAuth(accessToken: string | null, hasSession: boolean): void {
  try {
    window.FastlineNative?.onAuthStateChanged(accessToken, hasSession);
  } catch {
    // ignore outside native shell
  }
}

export function notifyNativeRoute(path: string): void {
  try {
    window.FastlineNative?.onRouteChanged(path);
  } catch {
    // ignore outside native shell
  }
}

export function syncNativeTheme(isDark: boolean): void {
  try {
    window.FastlineNative?.setThemeMode(isDark ? 'dark' : 'light');
  } catch {
    // ignore outside native shell
  }
}

export function triggerNativeHaptic(
  type: 'light' | 'medium' | 'heavy' | 'success' | 'error' = 'light',
): void {
  try {
    window.FastlineNative?.haptic(type);
  } catch {
    // ignore outside native shell
  }
}

export function openNativeSettings(): void {
  try {
    window.FastlineNative?.openNativeSettings();
  } catch {
    // ignore outside native shell
  }
}

export function setNativePullToRefresh(enabled: boolean): void {
  try {
    window.FastlineNative?.setPullToRefreshEnabled?.(enabled);
  } catch {
    // ignore outside native shell
  }
  try {
    const legacy = (
      window as unknown as { FastlineApp?: { setPullToRefreshEnabled?: (e: boolean) => void } }
    ).FastlineApp;
    legacy?.setPullToRefreshEnabled?.(enabled);
  } catch {
    // ignore
  }
}

