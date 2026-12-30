'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  ChevronRight,
  Copy,
  MailPlus,
  PackagePlus,
  Phone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { useAuth } from '@/components/auth/AuthProvider';
import { CommandHeader } from '@/components/layout/CommandHeader';
import { useDukaSyncShell } from '@/components/layout/DukaSyncShellProvider';
import {
  createBranchApi,
  createProductApi,
  fetchOrgProducts,
  fetchOrgStaff,
  inviteStaffApi,
  resendStaffInviteApi,
  revokeStaffInviteApi,
  setStaffStatusApi,
  updateOrgProductApi,
  updateStaffMemberApi,
} from '@/lib/api';
import type { AuthUser, OrgProductRecord, StaffInvitationRecord, UserRole } from '@/lib/types';
import { formatKsh } from '@/lib/vat';

function TeamAndCatalogInner() {
  const { user: currentUser, organization, branches, refreshSession } = useAuth();
  const { branchCode, bumpSyncRevision } = useDukaSyncShell();

  const [staff, setStaff] = useState<AuthUser[]>([]);
  const [invitations, setInvitations] = useState<StaffInvitationRecord[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Staff Directory & Profile Modal State
  const [showDeactivated, setShowDeactivated] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<AuthUser | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('CASHIER');
  const [editBranchCodes, setEditBranchCodes] = useState<string[]>([]);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Staff Invite State
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('CASHIER');
  const [inviteBranchCodes, setInviteBranchCodes] = useState<string[]>([]);

  // Branch Create State
  const [newBranchCode, setNewBranchCode] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchType, setNewBranchType] = useState<'RETAIL_DEPOT' | 'MOBILE_VAN'>('RETAIL_DEPOT');

  // SKU Create State
  const [skuCode, setSkuCode] = useState('');
  const [skuName, setSkuName] = useState('');
  const [skuCategory, setSkuCategory] = useState('CEMENT');
  const [skuUom, setSkuUom] = useState('PCS');
  const [skuTaxCategory, setSkuTaxCategory] = useState<'A' | 'E' | 'Z' | 'X'>('A');
  const [skuCost, setSkuCost] = useState('500');
  const [skuPrice, setSkuPrice] = useState('650');
  const [skuReorder, setSkuReorder] = useState('10');
  const [skuQty, setSkuQty] = useState('25');

  // Product Catalog List & Edit Modal State
  const [catalogProducts, setCatalogProducts] = useState<OrgProductRecord[]>([]);
  const [showInactiveProducts, setShowInactiveProducts] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<OrgProductRecord | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdCategory, setEditProdCategory] = useState('CEMENT');
  const [editProdUom, setEditProdUom] = useState('PCS');
  const [editProdTax, setEditProdTax] = useState<'A' | 'E' | 'Z' | 'X'>('A');
  const [editProdCost, setEditProdCost] = useState('0');
  const [editProdPrice, setEditProdPrice] = useState('0');
  const [editProdReorder, setEditProdReorder] = useState('10');
  const [editProdQty, setEditProdQty] = useState('0');
  const [editProdReason, setEditProdReason] = useState('');
  const [editProdActive, setEditProdActive] = useState(true);
  const [prodModalError, setProdModalError] = useState<string | null>(null);

  const TAX_RATE_BY_CATEGORY: Record<'A' | 'E' | 'Z' | 'X', number> = {
    A: 16,
    E: 8,
    Z: 0,
    X: 0,
  };

  const loadStaff = useCallback(async () => {
    try {
      const data = await fetchOrgStaff();
      setStaff(data.staff);
      setInvitations(data.invitations);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load staff list.');
    }
  }, []);

  const loadProducts = useCallback(async () => {
    try {
      const list = await fetchOrgProducts(branchCode, true);
      setCatalogProducts(list);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load product catalog.');
    }
  }, [branchCode]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const toggleBranchCode = (list: string[], code: string): string[] =>
    list.includes(code) ? list.filter((c) => c !== code) : [...list, code];

  const formatBranchScopeLabel = (codes?: string[]) =>
    codes && codes.length > 0 ? codes.join(', ') : 'ALL BRANCHES';

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('invite');
    setStatusBanner(null);
    setErrorBanner(null);
    try {
      const inv = await inviteStaffApi({
        email: inviteEmail.trim(),
        full_name: inviteName.trim(),
        role: inviteRole,
        assigned_branch_codes: inviteBranchCodes,
      });
      setInviteName('');
      setInviteEmail('');
      setInviteBranchCodes([]);
      await loadStaff();
      setStatusBanner(
        inv.email_sent
          ? `Invitation emailed via Brevo SMTP to ${inv.email}.`
          : `Invitation created for ${inv.email}.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to invite staff member.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyInviteLink = async (inv: StaffInvitationRecord) => {
    if (!inv.invite_url) return;
    try {
      await navigator.clipboard.writeText(inv.invite_url);
      setCopiedInviteId(inv.id);
      setStatusBanner(`Copied invitation link for ${inv.full_name} (${inv.email}).`);
      setTimeout(() => {
        setCopiedInviteId((curr) => (curr === inv.id ? null : curr));
      }, 2000);
    } catch {
      setErrorBanner(`Clipboard unavailable. Invite link: ${inv.invite_url}`);
    }
  };

  const handleResendOrRenewInvite = async (inv: StaffInvitationRecord) => {
    setBusy(`resend-${inv.id}`);
    setStatusBanner(null);
    setErrorBanner(null);
    try {
      const updated = await resendStaffInviteApi(inv.id);
      await loadStaff();
      if (updated.renewed) {
        setStatusBanner(`Renewed link (+72h) & re-sent invitation to ${updated.email}.`);
      } else {
        setStatusBanner(`Re-sent invitation email to ${updated.email}.`);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to resend invitation.');
    } finally {
      setBusy(null);
    }
  };

  const handleRevokeInvite = async (inv: StaffInvitationRecord) => {
    setBusy(`revoke-${inv.id}`);
    setStatusBanner(null);
    setErrorBanner(null);
    try {
      const res = await revokeStaffInviteApi(inv.id);
      await loadStaff();
      setStatusBanner(res.detail || `Cancelled invitation for ${inv.email}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to revoke invitation.');
    } finally {
      setBusy(null);
    }
  };

  const getExpiryBadge = (inv: StaffInvitationRecord) => {
    const msLeft = new Date(inv.expires_at).getTime() - Date.now();
    if (inv.is_expired || msLeft <= 0) {
      return { label: 'EXPIRED', expired: true };
    }
    const hoursLeft = Math.max(1, Math.round(msLeft / (1000 * 60 * 60)));
    return { label: `VALID • ~${hoursLeft}h LEFT`, expired: false };
  };

  const openStaffModal = (member: AuthUser) => {
    setSelectedStaff(member);
    setEditFullName(member.full_name);
    setEditPhone(member.phone || '');
    setEditRole(member.role);
    setEditBranchCodes(member.assigned_branch_codes ?? []);
    setConfirmDeactivate(false);
    setModalError(null);
  };

  const closeStaffModal = useCallback(() => {
    setSelectedStaff(null);
    setConfirmDeactivate(false);
    setModalError(null);
  }, []);

  useEffect(() => {
    if (!selectedStaff) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeStaffModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedStaff, closeStaffModal]);

  const handleSaveStaffProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff) return;
    setBusy('staff-save');
    setModalError(null);
    setStatusBanner(null);
    try {
      const payload: {
        full_name?: string;
        phone?: string;
        role?: UserRole;
        assigned_branch_codes?: string[];
      } = {
        full_name: editFullName.trim(),
        phone: editPhone.trim(),
        assigned_branch_codes: editBranchCodes,
      };
      if (selectedStaff.role !== 'OWNER' && selectedStaff.id !== currentUser?.id) {
        payload.role = editRole;
      }
      const updated = await updateStaffMemberApi(selectedStaff.id, payload);
      setSelectedStaff(updated);
      await loadStaff();
      if (updated.id === currentUser?.id) {
        await refreshSession();
      }
      setStatusBanner(`Updated profile for ${updated.full_name}.`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to update staff profile.');
    } finally {
      setBusy(null);
    }
  };

  const handleToggleStaffStatus = async (member: AuthUser, nextActive: boolean) => {
    setBusy('staff-status');
    setModalError(null);
    setStatusBanner(null);
    try {
      const updated = await setStaffStatusApi(member.id, nextActive);
      setSelectedStaff(updated);
      setConfirmDeactivate(false);
      await loadStaff();
      setStatusBanner(
        nextActive
          ? `Reactivated ${updated.full_name}. They can sign in again.`
          : `Deactivated ${updated.full_name}. Login revoked immediately; all historical sales, GRNs & ledger entries remain preserved.`
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to update staff status.');
    } finally {
      setBusy(null);
    }
  };

  const activeStaffCount = staff.filter((m) => m.is_active !== false).length;
  const deactivatedStaffCount = staff.length - activeStaffCount;
  const visibleStaff = showDeactivated
    ? staff
    : staff.filter((m) => m.is_active !== false);

  const canEditMember = (member: AuthUser) =>
    !(member.role === 'OWNER' && currentUser?.role !== 'OWNER');
  const canDeactivateMember = (member: AuthUser) =>
    member.id !== currentUser?.id &&
    !(member.role === 'OWNER' && currentUser?.role !== 'OWNER');

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('branch');
    setStatusBanner(null);
    setErrorBanner(null);
    try {
      const created = await createBranchApi({
        code: newBranchCode.trim().toUpperCase(),
        name: newBranchName.trim(),
        branch_type: newBranchType,
      });
      setNewBranchCode('');
      setNewBranchName('');
      await refreshSession();
      setStatusBanner(`Provisioned branch ${created.code} (${created.name}) + default POS terminal.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create branch.');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('sku');
    setStatusBanner(null);
    setErrorBanner(null);
    try {
      const taxRatePercent = TAX_RATE_BY_CATEGORY[skuTaxCategory];
      const created = await createProductApi({
        sku: skuCode.trim().toUpperCase(),
        name: skuName.trim(),
        category_code: skuCategory,
        unit_of_measure: skuUom,
        tax_category: skuTaxCategory,
        tax_rate_percent: taxRatePercent,
        cost_price_ksh: Number(skuCost) || 0,
        retail_price_ksh: Number(skuPrice) || 0,
        reorder_threshold: Math.max(0, Number(skuReorder) || 0),
        initial_quantity: Number(skuQty) || 0,
        branch_code: branchCode,
      });
      setSkuCode('');
      setSkuName('');
      await loadProducts();
      bumpSyncRevision();
      setStatusBanner(
        `Added SKU ${created.sku} (${created.name}) [${skuUom} • Rate ${skuTaxCategory} ${taxRatePercent}%] to catalog & branch inventory.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create SKU.');
    } finally {
      setBusy(null);
    }
  };

  const openProductModal = (prod: OrgProductRecord) => {
    setSelectedProduct(prod);
    setEditProdName(prod.name);
    setEditProdCategory(prod.category_code);
    setEditProdUom(prod.unit_of_measure);
    setEditProdTax(prod.tax_category);
    setEditProdCost(String(prod.cost_price_ksh));
    setEditProdPrice(String(prod.retail_price_ksh));
    setEditProdReorder(String(prod.reorder_threshold));
    setEditProdQty(String(prod.quantity_on_hand));
    setEditProdReason('');
    setEditProdActive(prod.is_active);
    setProdModalError(null);
  };

  const closeProductModal = useCallback(() => {
    setSelectedProduct(null);
    setProdModalError(null);
  }, []);

  useEffect(() => {
    if (!selectedProduct) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeProductModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedProduct, closeProductModal]);

  const handleSaveProductEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    setBusy('sku-edit');
    setProdModalError(null);
    setStatusBanner(null);
    try {
      const nextQtyNum = Math.max(0, Math.floor(Number(editProdQty) || 0));
      const qtyChanged = nextQtyNum !== selectedProduct.quantity_on_hand;
      const taxRatePercent = TAX_RATE_BY_CATEGORY[editProdTax];

      const updated = await updateOrgProductApi(selectedProduct.id, {
        name: editProdName.trim(),
        category_code: editProdCategory,
        unit_of_measure: editProdUom,
        tax_category: editProdTax,
        tax_rate_percent: taxRatePercent,
        cost_price_ksh: Number(editProdCost) || 0,
        retail_price_ksh: Number(editProdPrice) || 0,
        reorder_threshold: Math.max(0, Number(editProdReorder) || 0),
        is_active: editProdActive,
        branch_code: branchCode || undefined,
        ...(qtyChanged
          ? {
              adjusted_quantity: nextQtyNum,
              adjustment_reason:
                editProdReason.trim() || 'Manual physical stock count correction from /team',
            }
          : {}),
      });
      await loadProducts();
      bumpSyncRevision();
      setSelectedProduct(null);
      setStatusBanner(
        qtyChanged
          ? `Updated ${updated.sku} (${updated.name}) and logged audited stock correction on ${branchCode}: ${selectedProduct.quantity_on_hand} -> ${updated.quantity_on_hand} ${updated.unit_of_measure}.`
          : `Updated ${updated.sku} (${updated.name}) [${formatKsh(updated.retail_price_ksh)} • Rate ${updated.tax_category}].`
      );
    } catch (err) {
      setProdModalError(err instanceof Error ? err.message : 'Unable to update SKU.');
    } finally {
      setBusy(null);
    }
  };

  const inactiveProdCount = catalogProducts.filter((p) => !p.is_active).length;
  const visibleCatalogProducts = showInactiveProducts
    ? catalogProducts
    : catalogProducts.filter((p) => p.is_active);

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <CommandHeader />

      <main className="mx-auto max-w-[1600px] space-y-5 p-3 lg:p-5">
        <div className="keycap-card flex flex-wrap items-center justify-between gap-3 bg-surface p-4">
          <div>
            <div className="font-mono-tabular text-[11px] font-semibold text-brand-primary uppercase">
              TENANT ORGANIZATION CONSOLE
            </div>
            <h1 className="font-display text-lg font-bold uppercase">
              {organization?.name} • TEAM, BRANCHES &amp; CATALOG
            </h1>
          </div>
          <div className="font-mono-tabular text-xs text-text-secondary">
            {staff.length} STAFF • {branches.length} BRANCHES / VANS
          </div>
        </div>

        {statusBanner && (
          <div className="rounded-[4px] border border-etims-signed-fg bg-etims-signed-bg p-3 text-xs font-semibold text-etims-signed-fg">
            {statusBanner}
          </div>
        )}
        {errorBanner && (
          <div className="rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs font-semibold text-status-void-fg">
            {errorBanner}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Staff & Invitations */}
          <section className="keycap-card space-y-4 bg-surface p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-brand-primary" />
                <h2 className="font-display text-xs font-bold tracking-[0.06em] uppercase">
                  STAFF ACCOUNTS &amp; BREVO INVITATIONS
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDeactivated((prev) => !prev)}
                className={`rounded-[2px] border px-2 py-0.5 font-mono-tabular text-[10px] font-bold uppercase ${
                  showDeactivated
                    ? 'border-brand-primary bg-brand-primary text-on-brand'
                    : 'border-border-subtle bg-surface-elevated text-text-secondary hover:border-border-strong'
                }`}
              >
                {showDeactivated
                  ? `SHOWING ALL (${staff.length})`
                  : `DEACTIVATED: ${deactivatedStaffCount}`}
              </button>
            </div>

            <form onSubmit={(e) => void handleInviteStaff(e)} className="space-y-2.5">
              <div className="grid gap-2.5 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Full Name"
                  className="h-9 rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
                />
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="staff@company.co.ke"
                  className="h-9 rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  className="h-9 rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs"
                >
                  <option value="CASHIER">CASHIER</option>
                  <option value="STORE_MANAGER">STORE_MANAGER</option>
                  <option value="VAN_SALES">VAN_SALES</option>
                  <option value="ACCOUNTANT">ACCOUNTANT</option>
                </select>
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="keycap-btn flex h-9 items-center justify-center gap-1 bg-brand-primary px-3 font-display text-[11px] font-bold text-on-brand uppercase disabled:opacity-50"
                >
                  <MailPlus className="h-3.5 w-3.5" />
                  <span>INVITE</span>
                </button>
              </div>
              {branches.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 font-mono-tabular text-[10px]">
                  <span className="font-display font-bold text-text-muted uppercase">
                    BRANCH SCOPE:
                  </span>
                  <button
                    type="button"
                    onClick={() => setInviteBranchCodes([])}
                    className={`rounded-[2px] border px-2 py-0.5 font-bold uppercase ${
                      inviteBranchCodes.length === 0
                        ? 'border-brand-primary bg-brand-primary text-on-brand'
                        : 'border-border-subtle bg-surface-elevated text-text-secondary hover:border-border-strong'
                    }`}
                  >
                    ALL BRANCHES
                  </button>
                  {branches.map((b) => {
                    const selected = inviteBranchCodes.includes(b.code);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() =>
                          setInviteBranchCodes((prev) => toggleBranchCode(prev, b.code))
                        }
                        className={`rounded-[2px] border px-2 py-0.5 font-bold ${
                          selected
                            ? 'border-brand-secondary bg-brand-secondary-soft text-brand-secondary'
                            : 'border-border-subtle bg-surface-elevated text-text-secondary hover:border-border-strong'
                        }`}
                      >
                        {b.code}
                      </button>
                    );
                  })}
                </div>
              )}
            </form>

            <div className="space-y-2">
              {visibleStaff.map((member) => {
                const inactive = member.is_active === false;
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => openStaffModal(member)}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-[4px] border px-3 py-2.5 text-left text-xs transition-colors ${
                      inactive
                        ? 'border-status-void-fg/40 bg-status-void-bg/40 opacity-85 hover:border-status-void-fg'
                        : 'border-border-subtle bg-surface-elevated hover:border-brand-primary hover:bg-surface'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-text-primary">{member.full_name}</span>
                        {inactive && (
                          <span className="rounded-[2px] border border-status-void-fg bg-status-void-bg px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-status-void-fg">
                            DEACTIVATED
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-tabular text-[11px] text-text-muted">
                        <span>{member.email}</span>
                        {member.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {member.phone}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-[2px] border border-border-subtle bg-surface px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-text-secondary">
                        {formatBranchScopeLabel(member.assigned_branch_codes)}
                      </span>
                      <span className="rounded-[2px] border border-border-strong bg-surface px-2 py-0.5 font-mono-tabular text-[10px] font-bold">
                        {member.role}
                      </span>
                      <ChevronRight className="h-4 w-4 text-text-muted" />
                    </div>
                  </button>
                );
              })}
            </div>

            {invitations.length > 0 && (
              <div className="border-t border-border-subtle pt-3">
                <div className="mb-2 font-mono-tabular text-[10px] font-semibold text-text-muted uppercase">
                  PENDING EMAIL INVITATIONS ({invitations.length})
                </div>
                <div className="space-y-2">
                  {invitations.map((inv) => {
                    const expiry = getExpiryBadge(inv);
                    const isCopied = copiedInviteId === inv.id;
                    return (
                      <div
                        key={inv.id}
                        className={`space-y-2 rounded-[4px] border px-3 py-2 font-mono-tabular text-[11px] ${
                          expiry.expired
                            ? 'border-status-void-fg/60 bg-status-void-bg text-status-void-fg'
                            : 'border-offline-queued-fg/50 bg-offline-queued-bg text-offline-queued-fg'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-sans text-xs font-semibold text-text-primary">
                              {inv.full_name}
                            </div>
                            <div className="truncate text-[11px] opacity-90">{inv.email}</div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-bold ${
                                expiry.expired
                                  ? 'border-status-void-fg bg-surface text-status-void-fg'
                                  : 'border-offline-queued-fg/60 bg-surface text-offline-queued-fg'
                              }`}
                            >
                              {expiry.label}
                            </span>
                            <span className="rounded-[2px] border border-border-subtle bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-text-secondary">
                              {formatBranchScopeLabel(inv.assigned_branch_codes)}
                            </span>
                            <span className="rounded-[2px] border border-border-strong bg-surface px-1.5 py-0.5 text-[10px] font-bold text-text-primary">
                              {inv.role}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 border-t border-current/20 pt-2">
                          {inv.invite_url && !expiry.expired && (
                            <button
                              type="button"
                              onClick={() => void handleCopyInviteLink(inv)}
                              className="keycap-btn inline-flex h-7 items-center gap-1 bg-surface px-2.5 font-display text-[10px] font-bold text-text-primary uppercase"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3 w-3 text-etims-signed-fg" />
                                  <span className="text-etims-signed-fg">COPIED</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>COPY LINK</span>
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleResendOrRenewInvite(inv)}
                            className="keycap-btn inline-flex h-7 items-center gap-1 bg-brand-primary px-2.5 font-display text-[10px] font-bold text-on-brand uppercase disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${busy === `resend-${inv.id}` ? 'animate-spin' : ''}`}
                            />
                            <span>{expiry.expired ? 'RENEW & SEND' : 'RESEND'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleRevokeInvite(inv)}
                            title="Cancel this invitation"
                            className="keycap-btn ml-auto inline-flex h-7 items-center gap-1 border-status-void-fg bg-status-void-bg px-2 font-display text-[10px] font-bold text-status-void-fg uppercase disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>REVOKE</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Right Column: Add Branch + Add SKU */}
          <div className="space-y-4 lg:col-span-6">
            <section className="keycap-card space-y-3 bg-surface p-4">
              <div className="flex items-center gap-2 border-b border-border-subtle pb-2">
                <Building2 className="h-4 w-4 text-brand-secondary" />
                <h2 className="font-display text-xs font-bold tracking-[0.06em] uppercase">
                  ADD BRANCH OR MOBILE VAN UNIT
                </h2>
              </div>

              <form onSubmit={(e) => void handleCreateBranch(e)} className="grid gap-2.5 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  value={newBranchCode}
                  onChange={(e) => setNewBranchCode(e.target.value)}
                  placeholder="Code (e.g. KIAMBU-02)"
                  className="h-9 rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs uppercase"
                />
                <input
                  type="text"
                  required
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="Branch Name"
                  className="h-9 rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs sm:col-span-2"
                />
                <select
                  value={newBranchType}
                  onChange={(e) => setNewBranchType(e.target.value as 'RETAIL_DEPOT' | 'MOBILE_VAN')}
                  className="h-9 rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs"
                >
                  <option value="RETAIL_DEPOT">RETAIL DEPOT</option>
                  <option value="MOBILE_VAN">MOBILE VAN</option>
                </select>
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="keycap-btn h-9 bg-brand-secondary px-3 font-display text-[11px] font-bold text-white uppercase disabled:opacity-50 sm:col-span-4"
                >
                  CREATE BRANCH &amp; POS TERMINAL
                </button>
              </form>
            </section>

            <section className="keycap-card space-y-3 bg-surface p-4">
              <div className="flex items-center gap-2 border-b border-border-subtle pb-2">
                <PackagePlus className="h-4 w-4 text-etims-signed-fg" />
                <h2 className="font-display text-xs font-bold tracking-[0.06em] uppercase">
                  ADD NEW PRODUCT SKU (TO {branchCode || 'ALL BRANCHES'})
                </h2>
              </div>

              <form onSubmit={(e) => void handleCreateProduct(e)} className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    SKU Code
                  </label>
                  <input
                    type="text"
                    required
                    value={skuCode}
                    onChange={(e) => setSkuCode(e.target.value)}
                    placeholder="e.g. SKU-SOL-001"
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    value={skuName}
                    onChange={(e) => setSkuName(e.target.value)}
                    placeholder="e.g. Chloride Exide 100Ah Solar Battery"
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    Category
                  </label>
                  <select
                    value={skuCategory}
                    onChange={(e) => setSkuCategory(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs"
                  >
                    <option value="CEMENT">CEMENT</option>
                    <option value="PAINT">PAINT</option>
                    <option value="ELECTRICAL">ELECTRICAL</option>
                    <option value="PLUMBING">PLUMBING</option>
                    <option value="STEEL">STEEL</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    Unit (UOM)
                  </label>
                  <select
                    value={skuUom}
                    onChange={(e) => setSkuUom(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs"
                  >
                    <option value="PCS">PCS (Pieces)</option>
                    <option value="PC">PC (Single Item)</option>
                    <option value="BAG">BAG (50kg/20kg Bag)</option>
                    <option value="TIN">TIN (Paint Tin)</option>
                    <option value="ROLL">ROLL (Cable Roll)</option>
                    <option value="BAR">BAR (Steel Bar)</option>
                    <option value="SHEET">SHEET (Iron Sheet)</option>
                    <option value="BOX">BOX (Carton/Box)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    eTIMS Tax Rate
                  </label>
                  <select
                    value={skuTaxCategory}
                    onChange={(e) => setSkuTaxCategory(e.target.value as 'A' | 'E' | 'Z' | 'X')}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs"
                  >
                    <option value="A">Rate A — 16% VAT</option>
                    <option value="E">Rate E — 8% Special</option>
                    <option value="Z">Rate Z — 0% Zero-Rated</option>
                    <option value="X">Rate X — VAT Exempt</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    Cost (KSh)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={skuCost}
                    onChange={(e) => setSkuCost(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    Retail (KSh)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={skuPrice}
                    onChange={(e) => setSkuPrice(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    Reorder Alert
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={skuReorder}
                    onChange={(e) => setSkuReorder(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-muted uppercase">
                    Opening Qty
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={skuQty}
                    onChange={(e) => setSkuQty(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                  />
                </div>
                <div className="flex items-end sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="keycap-btn h-9 w-full bg-brand-primary px-3 font-display text-[11px] font-bold text-on-brand uppercase disabled:opacity-50"
                  >
                    SAVE SKU TO CATALOG &amp; STOCK
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>

        {/* Full Width Catalog SKU Directory (Click any SKU to edit metadata or log audited stock correction) */}
        <section className="keycap-card space-y-3 bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
            <div>
              <h2 className="font-display text-xs font-bold tracking-[0.06em] uppercase">
                PRODUCT CATALOG ({visibleCatalogProducts.length}) — CLICK ANY SKU TO EDIT OR ADJUST {branchCode || 'BRANCH'} STOCK
              </h2>
              <p className="font-mono-tabular text-[11px] text-text-muted">
                Price/tax edits apply to future sales only; past eTIMS receipts remain immutable.
              </p>
            </div>
            {inactiveProdCount > 0 && (
              <button
                type="button"
                onClick={() => setShowInactiveProducts((v) => !v)}
                className={`rounded-[2px] border px-2 py-0.5 font-mono-tabular text-[10px] font-bold uppercase ${
                  showInactiveProducts
                    ? 'border-brand-primary bg-brand-primary text-on-brand'
                    : 'border-border-subtle bg-surface-elevated text-text-secondary hover:border-border-strong'
                }`}
              >
                {showInactiveProducts
                  ? `SHOWING ALL (${catalogProducts.length})`
                  : `SHOW INACTIVE (${inactiveProdCount})`}
              </button>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleCatalogProducts.map((prod) => (
              <button
                key={prod.id}
                type="button"
                onClick={() => openProductModal(prod)}
                className={`flex flex-col justify-between gap-2 rounded-[4px] border p-3 text-left text-xs transition-colors ${
                  prod.is_active
                    ? 'border-border-subtle bg-surface-elevated hover:border-brand-primary hover:bg-surface'
                    : 'border-status-void-fg/40 bg-status-void-bg/40 opacity-85'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 font-mono-tabular text-[10px]">
                    <span className="rounded-[2px] border border-border-strong bg-surface px-1.5 py-0.5 font-bold">
                      {prod.sku}
                    </span>
                    <span className="rounded-[2px] border border-border-subtle bg-surface px-1.5 py-0.5 text-text-secondary">
                      {prod.tax_category} {Number(prod.tax_rate_percent)}%
                    </span>
                    {!prod.is_active && (
                      <span className="rounded-[2px] border border-status-void-fg bg-status-void-bg px-1.5 py-0.5 font-bold text-status-void-fg">
                        INACTIVE
                      </span>
                    )}
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-muted" />
                </div>
                <div className="line-clamp-2 font-semibold text-text-primary">{prod.name}</div>
                <div className="flex items-center justify-between border-t border-border-subtle pt-1.5 font-mono-tabular text-[11px]">
                  <span className="font-bold text-text-primary">
                    {formatKsh(prod.retail_price_ksh)}
                  </span>
                  <span className="text-text-secondary">
                    {prod.quantity_on_hand} {prod.unit_of_measure}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>

      {selectedStaff && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Staff profile for ${selectedStaff.full_name}`}
          onClick={closeStaffModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="keycap-card max-h-[90vh] w-full max-w-lg overflow-y-auto bg-surface p-5 text-text-primary"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-bold uppercase">
                    {selectedStaff.full_name}
                  </h2>
                  <span
                    className={`rounded-[2px] border px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold ${
                      selectedStaff.is_active === false
                        ? 'border-status-void-fg bg-status-void-bg text-status-void-fg'
                        : 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
                    }`}
                  >
                    {selectedStaff.is_active === false ? 'DEACTIVATED' : 'ACTIVE'}
                  </span>
                </div>
                <div className="mt-0.5 font-mono-tabular text-xs text-text-muted">
                  {selectedStaff.email}
                </div>
              </div>
              <button
                type="button"
                onClick={closeStaffModal}
                aria-label="Close staff profile"
                className="keycap-btn flex h-8 w-8 shrink-0 items-center justify-center bg-surface-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="mt-3 break-words rounded-[4px] border border-status-void-fg bg-status-void-bg p-2.5 text-xs font-semibold text-status-void-fg">
                {modalError}
              </div>
            )}

            {/* Metadata Grid */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 font-mono-tabular text-[11px]">
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">MOBILE PHONE</div>
                <div className="mt-0.5 font-semibold text-text-primary">
                  {selectedStaff.phone || 'Not set'}
                </div>
              </div>
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">ROLE &amp; SECURITY</div>
                <div className="mt-0.5 inline-flex items-center gap-1 font-semibold text-text-primary">
                  <ShieldCheck className="h-3 w-3 text-brand-primary" />
                  {selectedStaff.role}
                </div>
              </div>
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">EMAIL VERIFIED / OFFLINE PIN</div>
                <div className="mt-0.5 font-semibold text-text-primary">
                  {selectedStaff.is_email_verified ? 'Verified' : 'Unverified'} • PIN:{' '}
                  {selectedStaff.has_offline_pin ? 'Set' : 'None'}
                </div>
              </div>
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">JOINED / LAST LOGIN</div>
                <div className="mt-0.5 text-[10px] font-semibold text-text-primary">
                  {new Date(selectedStaff.date_joined).toLocaleDateString('en-KE')} •{' '}
                  {selectedStaff.last_login
                    ? new Date(selectedStaff.last_login).toLocaleDateString('en-KE')
                    : 'Never'}
                </div>
              </div>
            </div>

            {/* Preserved Historical Audit Stats */}
            <div className="mt-3 rounded-[4px] border border-border-strong bg-surface-elevated p-3">
              <div className="font-mono-tabular text-[10px] font-bold text-text-muted uppercase">
                PRESERVED AUDIT ACTIVITY
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 font-mono-tabular text-xs">
                <div>
                  <div className="text-[10px] text-text-muted">SALES</div>
                  <div className="font-bold text-text-primary">
                    {selectedStaff.sales_count ?? 0}
                  </div>
                  <div className="text-[10px] text-etims-signed-fg">
                    {formatKsh(Number(selectedStaff.sales_total_ksh ?? 0))}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-text-muted">GRNs POSTED</div>
                  <div className="font-bold text-text-primary">
                    {selectedStaff.grns_count ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-text-muted">CONFLICTS</div>
                  <div className="font-bold text-text-primary">
                    {selectedStaff.conflicts_resolved_count ?? 0}
                  </div>
                </div>
              </div>
            </div>

            {/* Edit Form */}
            {canEditMember(selectedStaff) ? (
              <form onSubmit={(e) => void handleSaveStaffProfile(e)} className="mt-4 space-y-3 border-t border-border-subtle pt-3">
                <div className="font-display text-[11px] font-bold tracking-wider uppercase">
                  EDIT PROFILE &amp; ROLE
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editFullName}
                      onChange={(e) => setEditFullName(e.target.value)}
                      className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                      Mobile Phone
                    </label>
                    <input
                      type="text"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="+2547..."
                      className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-2.5">
                  <div className="flex-1">
                    <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                      Assigned Role
                    </label>
                    <select
                      disabled={selectedStaff.role === 'OWNER' || selectedStaff.id === currentUser?.id}
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value as UserRole)}
                      className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs disabled:opacity-50"
                    >
                      {selectedStaff.role === 'OWNER' && <option value="OWNER">OWNER</option>}
                      <option value="STORE_MANAGER">STORE_MANAGER</option>
                      <option value="CASHIER">CASHIER</option>
                      <option value="VAN_SALES">VAN_SALES</option>
                      <option value="ACCOUNTANT">ACCOUNTANT</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="keycap-btn h-9 bg-brand-primary px-4 font-display text-[11px] font-bold text-on-brand uppercase disabled:opacity-50"
                  >
                    {busy === 'staff-save' ? 'SAVING...' : 'SAVE CHANGES'}
                  </button>
                </div>
                {branches.length > 0 && (
                  <div className="space-y-1.5 rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                    <div className="font-display text-[10px] font-bold text-text-muted uppercase">
                      Branch Access Scope ({formatBranchScopeLabel(editBranchCodes)})
                    </div>
                    <div className="flex flex-wrap gap-1.5 font-mono-tabular text-[10px]">
                      <button
                        type="button"
                        onClick={() => setEditBranchCodes([])}
                        className={`rounded-[2px] border px-2.5 py-1 font-bold uppercase ${
                          editBranchCodes.length === 0
                            ? 'border-brand-primary bg-brand-primary text-on-brand'
                            : 'border-border-subtle bg-surface text-text-secondary hover:border-border-strong'
                        }`}
                      >
                        ALL BRANCHES
                      </button>
                      {branches.map((b) => {
                        const selected = editBranchCodes.includes(b.code);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() =>
                              setEditBranchCodes((prev) => toggleBranchCode(prev, b.code))
                            }
                            className={`rounded-[2px] border px-2.5 py-1 font-bold ${
                              selected
                                ? 'border-brand-secondary bg-brand-secondary-soft text-brand-secondary'
                                : 'border-border-subtle bg-surface text-text-secondary hover:border-border-strong'
                            }`}
                          >
                            {b.code} — {b.name}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-text-muted">
                      Select 0 for All Branches, 1 to lock to a single depot/van, or 2+ to limit switching to those branches.
                    </p>
                  </div>
                )}
              </form>
            ) : (
              <div className="mt-4 rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5 text-xs text-text-secondary">
                Only a Business Owner can modify or offboard an Owner account.
              </div>
            )}

            {/* Soft Offboard / Reactivate Control */}
            <div className="mt-4 border-t border-border-subtle pt-3">
              {selectedStaff.is_active === false ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-text-secondary">
                    Restores login access immediately. All past records stayed intact.
                  </span>
                  <button
                    type="button"
                    disabled={busy !== null || !canDeactivateMember(selectedStaff)}
                    onClick={() => void handleToggleStaffStatus(selectedStaff, true)}
                    className="keycap-btn inline-flex h-8 items-center gap-1.5 border-etims-signed-fg bg-etims-signed-bg px-3 font-display text-[10px] font-bold text-etims-signed-fg uppercase disabled:opacity-50"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>REACTIVATE STAFF</span>
                  </button>
                </div>
              ) : !canDeactivateMember(selectedStaff) ? (
                <p className="text-[11px] text-text-muted">
                  {selectedStaff.id === currentUser?.id
                    ? 'You cannot deactivate your own active account.'
                    : 'Only a Business Owner can deactivate an Owner account.'}
                </p>
              ) : confirmDeactivate ? (
                <div className="space-y-2 rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs text-status-void-fg">
                  <div className="font-semibold">
                    Confirm offboarding {selectedStaff.full_name}?
                  </div>
                  <p className="text-[11px]">
                    Their login and API access stop immediately. All historical sales, KRA eTIMS receipts, GRNs, and stock movements stay preserved for audits — and you can reactivate them later.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleToggleStaffStatus(selectedStaff, false)}
                      className="keycap-btn h-8 border-status-void-fg bg-status-void-fg px-3 font-display text-[10px] font-bold text-white uppercase disabled:opacity-50"
                    >
                      {busy === 'staff-status' ? 'DEACTIVATING...' : 'CONFIRM DEACTIVATE'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeactivate(false)}
                      className="keycap-btn h-8 bg-surface px-3 font-display text-[10px] font-bold text-text-primary uppercase"
                    >
                      CANCEL
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-text-secondary">
                    Soft-offboard revokes login without deleting sales or audit history.
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmDeactivate(true)}
                    className="keycap-btn inline-flex h-8 items-center gap-1.5 border-status-void-fg bg-status-void-bg px-3 font-display text-[10px] font-bold text-status-void-fg uppercase"
                  >
                    <UserX className="h-3.5 w-3.5" />
                    <span>DEACTIVATE STAFF</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {selectedProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit product ${selectedProduct.sku}`}
          onClick={closeProductModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="keycap-card max-h-[90vh] w-full max-w-lg overflow-y-auto bg-surface p-5 text-text-primary"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-[2px] border border-border-strong bg-brand-primary px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-on-brand">
                    {selectedProduct.sku}
                  </span>
                  <h2 className="font-display text-base font-bold uppercase">EDIT PRODUCT SKU</h2>
                </div>
                <div className="mt-1 font-mono-tabular text-[11px] text-text-muted">
                  BARCODE: {selectedProduct.barcode} • BRANCH: {branchCode || 'MAIN-01'}
                </div>
              </div>
              <button
                type="button"
                onClick={closeProductModal}
                aria-label="Close product editor"
                className="keycap-btn flex h-8 w-8 shrink-0 items-center justify-center bg-surface-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {prodModalError && (
              <div className="mt-3 break-words rounded-[4px] border border-status-void-fg bg-status-void-bg p-2.5 text-xs font-semibold text-status-void-fg">
                {prodModalError}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveProductEdit(e)} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                  Product Name
                </label>
                <input
                  type="text"
                  required
                  value={editProdName}
                  onChange={(e) => setEditProdName(e.target.value)}
                  className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                    Category
                  </label>
                  <select
                    value={editProdCategory}
                    onChange={(e) => setEditProdCategory(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs"
                  >
                    <option value="CEMENT">CEMENT</option>
                    <option value="PAINT">PAINT</option>
                    <option value="ELECTRICAL">ELECTRICAL</option>
                    <option value="PLUMBING">PLUMBING</option>
                    <option value="STEEL">STEEL</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                    Unit (UOM)
                  </label>
                  <select
                    value={editProdUom}
                    onChange={(e) => setEditProdUom(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs"
                  >
                    <option value="PCS">PCS</option>
                    <option value="PC">PC</option>
                    <option value="BAG">BAG</option>
                    <option value="TIN">TIN</option>
                    <option value="ROLL">ROLL</option>
                    <option value="BAR">BAR</option>
                    <option value="SHEET">SHEET</option>
                    <option value="BOX">BOX</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                    eTIMS Tax Rate
                  </label>
                  <select
                    value={editProdTax}
                    onChange={(e) => setEditProdTax(e.target.value as 'A' | 'E' | 'Z' | 'X')}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-xs"
                  >
                    <option value="A">Rate A — 16%</option>
                    <option value="E">Rate E — 8%</option>
                    <option value="Z">Rate Z — 0%</option>
                    <option value="X">Rate X — Exempt</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                    Cost (KSh)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={editProdCost}
                    onChange={(e) => setEditProdCost(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                    Retail (KSh)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={editProdPrice}
                    onChange={(e) => setEditProdPrice(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                    Reorder Alert
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={editProdReorder}
                    onChange={(e) => setEditProdReorder(e.target.value)}
                    className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                  />
                </div>
              </div>

              {/* Audited Branch Stock Count Correction */}
              <div className="space-y-2 rounded-[4px] border border-border-strong bg-surface-elevated p-3">
                <div className="font-mono-tabular text-[10px] font-bold text-brand-primary uppercase">
                  AUDITED STOCK CORRECTION ({branchCode || 'MAIN-01'}) — CURRENT: {selectedProduct.quantity_on_hand}{' '}
                  {selectedProduct.unit_of_measure}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                      New Qty On Hand
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editProdQty}
                      onChange={(e) => setEditProdQty(e.target.value)}
                      className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface px-2.5 font-mono-tabular text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-display text-[10px] font-bold text-text-muted uppercase">
                      Audit Reason (Required if qty changes)
                    </label>
                    <input
                      type="text"
                      value={editProdReason}
                      onChange={(e) => setEditProdReason(e.target.value)}
                      placeholder="e.g. Correcting opening count from 25 to 6"
                      className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface px-2.5 text-xs"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-text-muted">
                  Changing quantity writes an immutable `DAMAGE_ADJUST` entry in the StockMovement ledger.
                </p>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={editProdActive}
                  onChange={(e) => setEditProdActive(e.target.checked)}
                />
                <span>
                  Active in POS register (uncheck to hide from cashiers without deleting history)
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-border-subtle pt-3">
                <button
                  type="button"
                  onClick={closeProductModal}
                  className="keycap-btn h-9 bg-surface-elevated px-4 font-display text-[11px] font-bold uppercase"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="keycap-btn h-9 bg-brand-primary px-4 font-display text-[11px] font-bold text-on-brand uppercase disabled:opacity-50"
                >
                  {busy === 'sku-edit' ? 'SAVING...' : 'SAVE SKU CHANGES'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TeamPage() {
  return (
    <AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER']}>
      <TeamAndCatalogInner />
    </AuthGuard>
  );
}
