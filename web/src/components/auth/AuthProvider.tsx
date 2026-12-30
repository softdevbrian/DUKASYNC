'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchAuthConfig,
  fetchCurrentSession,
  getStoredTokens,
  loadCachedSessionSnapshot,
  registerAuthExpiredHandler,
  saveCachedSessionSnapshot,
  setStoredTokens,
} from '@/lib/api';
import { setActiveOfflineOrgId } from '@/lib/offline-db';
import type {
  AuthSessionResponse,
  AuthUser,
  Branch,
  DemoPersona,
  OrganizationSummary,
  PosTerminal,
} from '@/lib/types';

interface AuthContextValue {
  user: AuthUser | null;
  organization: OrganizationSummary | null;
  branches: Branch[];
  terminals: PosTerminal[];
  isAuthenticated: boolean;
  isLoading: boolean;
  demoLoginEnabled: boolean;
  demoPersonas: DemoPersona[];
  setSession: (session: AuthSessionResponse) => void;
  refreshSession: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organization, setOrganization] = useState<OrganizationSummary | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [terminals, setTerminals] = useState<PosTerminal[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [demoLoginEnabled, setDemoLoginEnabled] = useState<boolean>(false);
  const [demoPersonas, setDemoPersonas] = useState<DemoPersona[]>([]);

  const applySnapshot = useCallback(
    (snapshot: Omit<AuthSessionResponse, 'access' | 'refresh'> | null) => {
      if (!snapshot) {
        setUser(null);
        setOrganization(null);
        setBranches([]);
        setTerminals([]);
        setActiveOfflineOrgId(null);
        saveCachedSessionSnapshot(null);
        return;
      }

      setUser(snapshot.user);
      setOrganization(snapshot.organization);
      setBranches(snapshot.branches);
      setTerminals(snapshot.terminals);
      setDemoLoginEnabled(Boolean(snapshot.demo_login_enabled));
      setActiveOfflineOrgId(snapshot.organization?.id ?? null);
      saveCachedSessionSnapshot(snapshot);
    },
    []
  );

  const setSession = useCallback(
    (session: AuthSessionResponse) => {
      setStoredTokens(session.access, session.refresh);
      const { access: _a, refresh: _r, ...snapshot } = session;
      void _a;
      void _r;
      applySnapshot(snapshot);
      setIsLoading(false);
    },
    [applySnapshot]
  );

  const logout = useCallback(() => {
    setStoredTokens(null, null);
    applySnapshot(null);
  }, [applySnapshot]);

  const refreshSession = useCallback(async () => {
    const { access } = getStoredTokens();
    if (!access) {
      return;
    }
    try {
      const fresh = await fetchCurrentSession();
      applySnapshot(fresh);
    } catch {
      // Offline reloads rely on cached snapshot safely
    }
  }, [applySnapshot]);

  useEffect(() => {
    registerAuthExpiredHandler(() => {
      logout();
    });
    return () => registerAuthExpiredHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      const { access } = getStoredTokens();
      const cached = loadCachedSessionSnapshot();

      if (access && cached) {
        if (active) {
          applySnapshot(cached);
          setIsLoading(false);
        }
      }

      try {
        const cfg = await fetchAuthConfig();
        if (active) {
          setDemoLoginEnabled(cfg.demo_login_enabled);
          setDemoPersonas(cfg.demo_personas);
        }
      } catch {
        // Offline or backend booting
      }

      if (access) {
        try {
          const fresh = await fetchCurrentSession();
          if (active) {
            applySnapshot(fresh);
          }
        } catch {
          if (!cached && active) {
            setStoredTokens(null, null);
            applySnapshot(null);
          }
        }
      }

      if (active) {
        setIsLoading(false);
      }
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, [applySnapshot]);

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        branches,
        terminals,
        isAuthenticated: Boolean(user && organization),
        isLoading,
        demoLoginEnabled,
        demoPersonas,
        setSession,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
