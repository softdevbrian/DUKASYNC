'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getOutboxTelemetry, getPendingOutboxQueue } from '@/lib/offline-db';
import { syncOutboxBatch } from '@/lib/api';

interface ShellContextValue {
  branchCode: string;
  setBranchCode: (code: string) => void;
  terminalCode: string;
  isOfflineSimulated: boolean;
  browserOffline: boolean;
  effectiveOffline: boolean;
  toggleOfflineSwitch: (nextOffline?: boolean) => void;
  outboxCount: number;
  outboxBytes: number;
  refreshOutboxTelemetry: () => Promise<void>;
  isSyncing: boolean;
  lastSyncSummary: string | null;
  triggerOutboxFlush: () => Promise<void>;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  syncRevision: number;
  bumpSyncRevision: () => void;
  outboxDrawerOpen: boolean;
  setOutboxDrawerOpen: (open: boolean) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function DukaSyncShellProvider({ children }: { children: React.ReactNode }) {
  const { organization, branches, terminals, isAuthenticated } = useAuth();
  const [branchCode, setBranchCodeState] = useState<string>('');
  const [isOfflineSimulated, setIsOfflineSimulated] = useState<boolean>(false);
  const [browserOffline, setBrowserOffline] = useState<boolean>(false);
  const [outboxCount, setOutboxCount] = useState<number>(0);
  const [outboxBytes, setOutboxBytes] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncSummary, setLastSyncSummary] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [syncRevision, setSyncRevision] = useState<number>(0);
  const [outboxDrawerOpen, setOutboxDrawerOpen] = useState<boolean>(false);

  // Align active branchCode cleanly whenever the authenticated organization changes
  useEffect(() => {
    if (!isAuthenticated || branches.length === 0) {
      setBranchCodeState('');
      return;
    }
    setBranchCodeState((current) => {
      if (current && branches.some((b) => b.code === current)) {
        return current;
      }
      return branches[0].code;
    });
  }, [isAuthenticated, organization?.id, branches]);

  const activeBranchCode = branchCode || branches[0]?.code || '';
  const matchedTerminal =
    terminals.find((t) => t.branch_code === activeBranchCode && t.device_platform === 'WEB_REGISTER') ??
    terminals.find((t) => t.branch_code === activeBranchCode) ??
    terminals[0];
  const terminalCode = matchedTerminal?.terminal_code ?? 'POS-01';
  const effectiveOffline = isOfflineSimulated || browserOffline;

  const bumpSyncRevision = useCallback(() => {
    setSyncRevision((prev) => prev + 1);
  }, []);

  const refreshOutboxTelemetry = useCallback(async () => {
    if (!organization?.id || !activeBranchCode) {
      setOutboxCount(0);
      setOutboxBytes(0);
      return;
    }
    const telemetry = await getOutboxTelemetry(activeBranchCode);
    setOutboxCount(telemetry.count);
    setOutboxBytes(telemetry.bytes);
  }, [organization?.id, activeBranchCode]);

  useEffect(() => {
    setBrowserOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);

    const onOnline = () => setBrowserOffline(false);
    const onOffline = () => setBrowserOffline(true);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    void refreshOutboxTelemetry();
  }, [refreshOutboxTelemetry, syncRevision]);

  const setBranchCode = (code: string) => {
    setBranchCodeState(code);
  };

  const toggleOfflineSwitch = (nextOffline?: boolean) => {
    setIsOfflineSimulated((prev) => (typeof nextOffline === 'boolean' ? nextOffline : !prev));
  };

  const triggerOutboxFlush = useCallback(async () => {
    if (!activeBranchCode) return;
    if (effectiveOffline) {
      setLastSyncSummary('Cannot drain outbox while Network Kill-Switch is OFFLINE.');
      return;
    }

    const pending = await getPendingOutboxQueue(activeBranchCode);
    if (pending.length === 0) {
      setLastSyncSummary('Outbox queue is empty — all receipts synced.');
      return;
    }

    setIsSyncing(true);
    try {
      const res = await syncOutboxBatch(activeBranchCode, terminalCode, pending, true);
      setLastSyncSummary(
        `Synced ${res.batch.newly_committed_count} receipt(s) to eTIMS OSCU (${res.batch.idempotent_skipped_count} skipped, ${res.batch.conflicts_flagged_count} conflict(s)) in ${res.batch.processing_ms}ms.`
      );
      await refreshOutboxTelemetry();
      bumpSyncRevision();
    } catch (err) {
      setLastSyncSummary(err instanceof Error ? err.message : 'Outbox sync failed.');
    } finally {
      setIsSyncing(false);
    }
  }, [activeBranchCode, terminalCode, effectiveOffline, refreshOutboxTelemetry, bumpSyncRevision]);

  return (
    <ShellContext.Provider
      value={{
        branchCode: activeBranchCode,
        setBranchCode,
        terminalCode,
        isOfflineSimulated,
        browserOffline,
        effectiveOffline,
        toggleOfflineSwitch,
        outboxCount,
        outboxBytes,
        refreshOutboxTelemetry,
        isSyncing,
        lastSyncSummary,
        triggerOutboxFlush,
        searchQuery,
        setSearchQuery,
        syncRevision,
        bumpSyncRevision,
        outboxDrawerOpen,
        setOutboxDrawerOpen,
      }}
    >
      {children}
    </ShellContext.Provider>
  );
}

export function useDukaSyncShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) {
    throw new Error('useDukaSyncShell must be used inside DukaSyncShellProvider');
  }
  return ctx;
}
