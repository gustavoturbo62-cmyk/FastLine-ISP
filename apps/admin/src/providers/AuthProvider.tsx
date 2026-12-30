import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch, setAccessToken } from '../lib/api.js';

export interface AuthUser {
  id: string;
  accountType?: 'staff' | 'customer';
  email: string;
  fullName: string;
  avatarUrl: string | null;
  hasPin?: boolean;
  documentType?: string;
  documentNumber?: string;
  role: { slug: string; name: string; permissions: string[] };
  activeTenant: { id: string; slug: string; name: string; planCode: string } | null;
  tenants: Array<{ id: string; slug: string; name: string; roleSlug: string; planCode: string }>;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  needsSetup: boolean;
  login: (
    email: string,
    password: string,
    rememberMe: boolean,
  ) => Promise<{ ok: boolean; message?: string; user?: AuthUser }>;
  loginWithPin: (
    pin: string,
    rememberMe: boolean,
  ) => Promise<{ ok: boolean; message?: string; user?: AuthUser }>;
  loginAsCustomer: (
    dni: string,
    verificationCode: string,
    rememberMe: boolean,
  ) => Promise<{ ok: boolean; message?: string; user?: AuthUser }>;
  logout: () => Promise<void>;
  switchTenant: (tenantId: string) => Promise<void>;
  updateActiveTenantName: (name: string) => void;
  hasPermission: (perm: string) => boolean;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const SESSION_HINT_KEY = 'fastline_has_session';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const setupRes = await apiFetch<{ needsSetup: boolean; dbConnected: boolean }>(
        '/admin/api/v1/public/setup/status',
      );
      if (setupRes.ok && setupRes.data.needsSetup) {
        setNeedsSetup(true);
        setUser(null);
        return;
      }
      setNeedsSetup(false);

      if (localStorage.getItem(SESSION_HINT_KEY) !== '1') {
        setAccessToken(null);
        setUser(null);
        return;
      }

      const refreshRes = await apiFetch<{ accessToken: string; user: AuthUser }>(
        '/admin/api/v1/auth/refresh',
        { method: 'POST' },
      );
      if (refreshRes.ok) {
        setAccessToken(refreshRes.data.accessToken);
        setUser(refreshRes.data.user);
      } else {
        localStorage.removeItem(SESSION_HINT_KEY);
        setAccessToken(null);
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (email: string, password: string, rememberMe: boolean) => {
    const res = await apiFetch<{ accessToken: string; user: AuthUser }>(
      '/admin/api/v1/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password, rememberMe }),
      },
    );
    if (!res.ok) {
      return { ok: false, message: res.error.message };
    }
    localStorage.setItem(SESSION_HINT_KEY, '1');
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
    setNeedsSetup(false);
    return { ok: true, user: res.data.user };
  }, []);

  const loginWithPin = useCallback(async (pin: string, rememberMe: boolean) => {
    const res = await apiFetch<{ accessToken: string; user: AuthUser }>(
      '/admin/api/v1/auth/login-pin',
      {
        method: 'POST',
        body: JSON.stringify({ pin, rememberMe }),
      },
    );
    if (!res.ok) {
      return { ok: false, message: res.error.message };
    }
    localStorage.setItem(SESSION_HINT_KEY, '1');
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
    setNeedsSetup(false);
    return { ok: true, user: res.data.user };
  }, []);

  const loginAsCustomer = useCallback(
    async (dni: string, verificationCode: string, rememberMe: boolean) => {
      const res = await apiFetch<{ accessToken: string; user: AuthUser }>(
        '/admin/api/v1/auth/login-customer',
        {
          method: 'POST',
          body: JSON.stringify({ dni, verificationCode, rememberMe }),
        },
      );
    if (!res.ok) {
      return { ok: false, message: res.error.message };
    }
    localStorage.setItem(SESSION_HINT_KEY, '1');
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
    setNeedsSetup(false);
    return { ok: true, user: res.data.user };
  }, []);

  const logout = useCallback(async () => {
    await apiFetch('/admin/api/v1/auth/logout', { method: 'POST' });
    localStorage.removeItem(SESSION_HINT_KEY);
    setAccessToken(null);
    setUser(null);
  }, []);

  const switchTenant = useCallback(async (tenantId: string) => {
    const res = await apiFetch<{ accessToken: string; user: AuthUser }>(
      '/admin/api/v1/auth/switch-tenant',
      { method: 'POST', body: JSON.stringify({ tenantId }) },
    );
    if (res.ok) {
      setAccessToken(res.data.accessToken);
      setUser(res.data.user);
    }
  }, []);

  const updateActiveTenantName = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setUser((prev) => {
      if (!prev || !prev.activeTenant) return prev;
      const activeId = prev.activeTenant.id;
      return {
        ...prev,
        activeTenant: { ...prev.activeTenant, name: trimmed },
        tenants: prev.tenants.map((t) =>
          t.id === activeId ? { ...t, name: trimmed } : t,
        ),
      };
    });
  }, []);

  const hasPermission = useCallback(
    (perm: string) => {
      if (!user) return false;
      if (user.role.slug === 'superadmin') return true;
      return user.role.permissions.includes(perm);
    },
    [user],
  );

  const authContextValue = useMemo(
    () => ({
      user,
      loading,
      needsSetup,
      login,
      loginWithPin,
      loginAsCustomer,
      logout,
      switchTenant,
      updateActiveTenantName,
      hasPermission,
      refreshSession,
    }),
    [
      user,
      loading,
      needsSetup,
      login,
      loginWithPin,
      loginAsCustomer,
      logout,
      switchTenant,
      updateActiveTenantName,
      hasPermission,
      refreshSession,
    ],
  );

  return (
    <AuthContext.Provider value={authContextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
