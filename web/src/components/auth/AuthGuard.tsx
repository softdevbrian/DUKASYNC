'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { getDefaultRouteForRole, type UserRole } from '@/lib/types';

interface AuthGuardProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

export function AuthGuard({ children, allowedRoles }: AuthGuardProps) {
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading || !isAuthenticated || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4">
        <div className="keycap-card bg-surface px-6 py-5 text-center">
          <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-[4px] border-[1.5px] border-border-strong bg-brand-primary font-display text-sm font-bold text-on-brand">
            DS
          </div>
          <div className="font-display text-xs font-bold tracking-[0.08em] uppercase">
            VERIFYING WORKSPACE CREDENTIALS...
          </div>
          <div className="mt-1 font-mono-tabular text-[11px] text-text-muted">
            Loading tenant IndexedDB & JWT session
          </div>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallbackHref = getDefaultRouteForRole(user.role);
    const isAccountant = user.role === 'ACCOUNTANT';
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4">
        <div className="keycap-card max-w-md bg-surface p-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-[4px] border border-status-void-fg bg-status-void-bg text-status-void-fg">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="font-display text-base font-bold tracking-[0.04em] uppercase">
            ACCESS RESTRICTED FOR ROLE: {user.role.replace('_', ' ')}
          </h1>
          <p className="mt-2 text-xs text-text-secondary">
            {isAccountant
              ? 'This workspace requires ' +
                allowedRoles.join(' / ') +
                ' privileges. Accountants use the KRA eTIMS Console and Read-Only Stock & Ledger views.'
              : 'This console requires ' +
                allowedRoles.join(' / ') +
                ' privileges. Cashiers & Van Sales representatives operate on the POS Register & Receipts views.'}
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href={fallbackHref}
              className="keycap-btn bg-brand-primary px-4 py-2 font-display text-xs font-bold tracking-[0.06em] text-on-brand uppercase"
            >
              {isAccountant ? 'GO TO KRA eTIMS CONSOLE' : 'RETURN TO POS REGISTER'}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
