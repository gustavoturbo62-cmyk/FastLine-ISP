import type { ApiResponse } from '@fastline/shared';

let memoryAccessToken: string | null = null;

export function setAccessToken(token: string | null) {
  memoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

let sseSupportPromise: Promise<boolean> | null = null;

/**
 * Checks whether the backend supports long-lived SSE streams.
 * cPanel / LiteSpeed hosting runs over HTTP/1.1 with limited proxy worker slots,
 * so SSE connections are disabled there to avoid starving normal API requests.
 */
export function isSseSupported(): Promise<boolean> {
  if (!sseSupportPromise) {
    sseSupportPromise = fetch('/admin/api/health', { credentials: 'include' })
      .then((res) => res.json())
      .then((json: { ok?: boolean; data?: { hostingMode?: string } }) => {
        return json?.data?.hostingMode !== 'cpanel';
      })
      .catch(() => false);
  }
  return sseSupportPromise;
}

const DEFAULT_TIMEOUT_MS = 25_000;
const pendingPageControllers = new Set<AbortController>();

function shouldAbortOnNavigation(path: string, init: RequestInit): boolean {
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET') return false;
  if (
    path.includes('/auth/') ||
    path.includes('/health') ||
    path.includes('/settings/public') ||
    path.includes('/settings/company') ||
    path.includes('/settings/appearance')
  ) {
    return false;
  }
  return true;
}

/**
 * Cancels all in-flight module GET requests when the user navigates away,
 * immediately freeing HTTP/1.1 connection slots and stopping background work.
 */
export function abortPendingPageRequests(): void {
  for (const controller of pendingPageControllers) {
    controller.abort();
  }
  pendingPageControllers.clear();
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiResponse<T>> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAccessToken) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }

  const controller = init.signal ? null : new AbortController();
  const trackForNavigation = controller !== null && shouldAbortOnNavigation(path, init);
  if (trackForNavigation) pendingPageControllers.add(controller);

  let timedOut = false;
  const timeoutId = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, DEFAULT_TIMEOUT_MS)
    : null;

  try {
    const res = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
      signal: init.signal ?? controller?.signal,
    });

    const json = (await res.json().catch(() => null)) as ApiResponse<T> | null;
    if (!json) {
      return {
        ok: false,
        error: { code: 'NETWORK_ERROR', message: `Error HTTP ${res.status}` },
      };
    }
    return json;
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    if (isAbort && !timedOut) {
      return {
        ok: false,
        error: { code: 'ABORTED', message: '' },
      };
    }
    return {
      ok: false,
      error: {
        code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'La solicitud tardó demasiado. Intenta nuevamente.'
          : 'Error de red al conectar con el servidor.',
      },
    };
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    if (trackForNavigation && controller) pendingPageControllers.delete(controller);
  }
}
