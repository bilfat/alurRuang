'use client';

// Protected admin session, scope management, live actionable counts, and dirty-navigation guard.
// PRD Ref: A03, A04, D01–D06, L01–L12, F01–F12, S01–S07, M07, M23; Design Ref: §7.2, §11

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api, isApiError, type AdminOverviewStats } from '@/lib/api';
import { getDbSnapshot, subscribeDb } from '@/lib/engine/db';
import { canAccessRoutePrefix } from '@/lib/ui/permissions';
import { sanitizeNextPath } from '@/lib/ui/safe-redirect';
import type { AdminAccount, Building } from '@/types/domain';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';

export interface ScopedFacultyOption {
  id: string;
  code: string;
  name: string;
}

export interface SuperSidebarCounts {
  orphan_buildings_count: number;
  invited_accounts_count: number;
}

export interface AdminSessionContextValue {
  account: AdminAccount | null;
  loading: boolean;
  activeBuildingId: string | null;
  setActiveBuildingId: (buildingId: string | null) => void;
  activeFacultyId: string | null;
  setActiveFacultyId: (facultyId: string | null) => void;
  assignedBuildings: Building[];
  assignedFaculties: ScopedFacultyOption[];
  refreshSession: () => Promise<void>;
  counts: AdminOverviewStats | null;
  superCounts: SuperSidebarCounts | null;
  countsLoading: boolean;
  isDirty: boolean;
  setIsDirty: (dirty: boolean) => void;
  guardNavigation: (fn: () => void) => void;
  scopeEpoch: number;
}

const AdminSessionContext = React.createContext<AdminSessionContextValue | null>(
  null,
);

// Tracks an intentional user-initiated logout so concurrent subscribeDb refreshes
// triggered by api.auth.logout() do not emit a duplicate session-expired toast or ?next= redirect.
let intentionalLogoutInProgress = false;

export function markIntentionalLogout(): void {
  intentionalLogoutInProgress = true;
}

export function clearIntentionalLogout(): void {
  intentionalLogoutInProgress = false;
}

function isMissingRequiredScopeForPath(
  account: AdminAccount,
  pathname: string,
): boolean {
  const isLogasPath =
    pathname === '/admin/logas' || pathname.startsWith('/admin/logas/');
  if (
    isLogasPath &&
    account.role === 'LOGAS' &&
    account.assignment.building_ids.length === 0 &&
    !account.assignment.can_create_public_buildings
  ) {
    return true;
  }

  const isFacultyPath =
    pathname === '/admin/fakultas' || pathname.startsWith('/admin/fakultas/');
  if (
    isFacultyPath &&
    account.role === 'FACULTY' &&
    account.assignment.unit_ids.length === 0
  ) {
    return true;
  }

  return false;
}

export function AdminSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { openOverlay, closeOverlay } = useOverlay();
  const { toast } = useToast();

  const [account, setAccount] = React.useState<AdminAccount | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [assignedBuildings, setAssignedBuildings] = React.useState<Building[]>(
    [],
  );
  const [assignedFaculties, setAssignedFaculties] = React.useState<
    ScopedFacultyOption[]
  >([]);
  const [activeBuildingId, setActiveBuildingIdState] = React.useState<
    string | null
  >(null);
  const [activeFacultyId, setActiveFacultyIdState] = React.useState<
    string | null
  >(null);
  const [counts, setCounts] = React.useState<AdminOverviewStats | null>(null);
  const [superCounts, setSuperCounts] =
    React.useState<SuperSidebarCounts | null>(null);
  const [countsLoading, setCountsLoading] = React.useState(true);
  const [isDirty, setIsDirty] = React.useState(false);
  const [scopeEpoch, setScopeEpoch] = React.useState(0);

  const isDirtyRef = React.useRef(isDirty);
  const activeBuildingRef = React.useRef(activeBuildingId);
  const activeFacultyRef = React.useRef(activeFacultyId);
  const handledAuthFailureRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  const reqSeqRef = React.useRef(0);
  const countsSeqRef = React.useRef(0);
  const routerRef = React.useRef(router);

  React.useEffect(() => {
    routerRef.current = router;
  }, [router]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  React.useEffect(() => {
    activeBuildingRef.current = activeBuildingId;
  }, [activeBuildingId]);

  React.useEffect(() => {
    activeFacultyRef.current = activeFacultyId;
  }, [activeFacultyId]);

  // Native browser beforeunload guard for real page refresh/tab close when dirty
  React.useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Reset dirty flag on route change after confirmed navigation
  React.useEffect(() => {
    setIsDirty(false);
  }, [pathname]);

  const loadCounts = React.useCallback(
    async (
      currentAccount: AdminAccount,
      buildingId: string | null,
      facultyId: string | null,
    ) => {
      const countsSeq = ++countsSeqRef.current;
      setCountsLoading(true);
      try {
        if (currentAccount.role === 'SUPER_ADMIN') {
          const [overview, superOverview] = await Promise.all([
            api.admin.getOverview(),
            api.super.getOverview(),
          ]);
          if (!mountedRef.current || countsSeq !== countsSeqRef.current) return;
          setCounts(overview);
          setSuperCounts({
            orphan_buildings_count: superOverview.orphan_buildings_count,
            invited_accounts_count: superOverview.invited_accounts_count,
          });
        } else {
          const overview = await api.admin.getOverview({
            building_id: buildingId ?? undefined,
            unit_id: facultyId ?? undefined,
          });
          if (!mountedRef.current || countsSeq !== countsSeqRef.current) return;
          setCounts(overview);
          setSuperCounts(null);
        }
      } catch {
        if (!mountedRef.current || countsSeq !== countsSeqRef.current) return;
        setCounts(null);
        setSuperCounts(null);
      } finally {
        if (mountedRef.current && countsSeq === countsSeqRef.current) {
          setCountsLoading(false);
        }
      }
    },
    [],
  );

  const refreshSession = React.useCallback(async () => {
    if (intentionalLogoutInProgress) return;
    const seq = ++reqSeqRef.current;

    try {
      const meRes = await api.auth.getMe();
      if (
        !mountedRef.current ||
        seq !== reqSeqRef.current ||
        intentionalLogoutInProgress
      ) {
        return;
      }

      const liveAccount = meRes.data;
      handledAuthFailureRef.current = false;
      setAccount(liveAccount);

      // Enforce route prefix and zero-scope authorization immediately
      if (
        !canAccessRoutePrefix(liveAccount.role, pathname) ||
        isMissingRequiredScopeForPath(liveAccount, pathname)
      ) {
        setLoading(false);
        routerRef.current.replace('/403');
        return;
      }

      // Resolve assigned buildings & faculties strictly within caller's scope
      let nextBuildingId = activeBuildingRef.current;
      let nextFacultyId = activeFacultyRef.current;

      if (liveAccount.role === 'LOGAS') {
        const bldRes = await api.admin.listBuildings({ status: 'all' });
        if (
          !mountedRef.current ||
          seq !== reqSeqRef.current ||
          intentionalLogoutInProgress
        ) {
          return;
        }
        setAssignedBuildings(bldRes.items);
        setAssignedFaculties([]);
        if (
          nextBuildingId &&
          !bldRes.items.some((b) => b.id === nextBuildingId)
        ) {
          nextBuildingId = null;
          setActiveBuildingIdState(null);
        }
      } else if (liveAccount.role === 'FACULTY') {
        const snap = getDbSnapshot();
        const faculties = snap.units
          .filter(
            (u) =>
              u.type === 'FACULTY' &&
              liveAccount.assignment.unit_ids.includes(u.id),
          )
          .map((u) => ({ id: u.id, code: u.code, name: u.name }));
        setAssignedFaculties(faculties);

        const bldRes = await api.admin.listBuildings({ status: 'all' });
        if (
          !mountedRef.current ||
          seq !== reqSeqRef.current ||
          intentionalLogoutInProgress
        ) {
          return;
        }
        setAssignedBuildings(bldRes.items);

        if (
          nextFacultyId &&
          !faculties.some((f) => f.id === nextFacultyId)
        ) {
          nextFacultyId = faculties.length === 1 ? (faculties[0]?.id ?? null) : null;
          setActiveFacultyIdState(nextFacultyId);
        } else if (!nextFacultyId && faculties.length === 1) {
          nextFacultyId = faculties[0]?.id ?? null;
          setActiveFacultyIdState(nextFacultyId);
        }
      } else {
        setAssignedBuildings([]);
        setAssignedFaculties([]);
      }

      setLoading(false);
      await loadCounts(liveAccount, nextBuildingId, nextFacultyId);
    } catch (err: unknown) {
      if (!mountedRef.current || seq !== reqSeqRef.current) return;

      setAccount(null);
      setCounts(null);
      setSuperCounts(null);
      setAssignedBuildings([]);
      setAssignedFaculties([]);
      setLoading(false);
      setCountsLoading(false);

      if (intentionalLogoutInProgress) {
        return;
      }

      if (isApiError(err) && err.status === 401) {
        if (!handledAuthFailureRef.current) {
          handledAuthFailureRef.current = true;
          closeOverlay(true);
          toast({
            tone: 'warning',
            title: 'Sesi petugas berakhir',
            message: 'Silakan login kembali untuk melanjutkan.',
          });
          const safeNext = sanitizeNextPath(pathname);
          const nextQuery = safeNext
            ? `?next=${encodeURIComponent(safeNext)}`
            : '';
          routerRef.current.replace(`/admin/login${nextQuery}`);
        }
      } else if (isApiError(err) && err.status === 403) {
        routerRef.current.replace('/403');
      }
    }
  }, [pathname, closeOverlay, toast, loadCounts]);

  React.useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  // Keep session, role/assignment invalidation, and sidebar badges synced with DB updates
  React.useEffect(() => {
    return subscribeDb(() => {
      void refreshSession();
    });
  }, [refreshSession]);

  const guardNavigation = React.useCallback(
    (fn: () => void) => {
      if (!isDirtyRef.current) {
        fn();
        return;
      }
      openOverlay('dirty-guard', {
        onConfirmLeave: () => {
          setIsDirty(false);
          fn();
        },
      });
    },
    [openOverlay],
  );

  const setActiveBuildingId = React.useCallback(
    (buildingId: string | null) => {
      if (buildingId === activeBuildingRef.current) return;
      const apply = () => {
        closeOverlay(true);
        setActiveBuildingIdState(buildingId);
        setScopeEpoch((e) => e + 1);
        setCounts(null);
        if (account) {
          void loadCounts(account, buildingId, activeFacultyRef.current);
        }
      };
      guardNavigation(apply);
    },
    [account, closeOverlay, guardNavigation, loadCounts],
  );

  const setActiveFacultyId = React.useCallback(
    (facultyId: string | null) => {
      if (facultyId === activeFacultyRef.current) return;
      const apply = () => {
        closeOverlay(true);
        setActiveFacultyIdState(facultyId);
        setScopeEpoch((e) => e + 1);
        setCounts(null);
        if (account) {
          void loadCounts(account, activeBuildingRef.current, facultyId);
        }
      };
      guardNavigation(apply);
    },
    [account, closeOverlay, guardNavigation, loadCounts],
  );

  const value = React.useMemo<AdminSessionContextValue>(
    () => ({
      account,
      loading,
      activeBuildingId,
      setActiveBuildingId,
      activeFacultyId,
      setActiveFacultyId,
      assignedBuildings,
      assignedFaculties,
      refreshSession,
      counts,
      superCounts,
      countsLoading,
      isDirty,
      setIsDirty,
      guardNavigation,
      scopeEpoch,
    }),
    [
      account,
      loading,
      activeBuildingId,
      setActiveBuildingId,
      activeFacultyId,
      setActiveFacultyId,
      assignedBuildings,
      assignedFaculties,
      refreshSession,
      counts,
      superCounts,
      countsLoading,
      isDirty,
      guardNavigation,
      scopeEpoch,
    ],
  );

  return (
    <AdminSessionContext.Provider value={value}>
      {children}
    </AdminSessionContext.Provider>
  );
}

export function useOptionalAdminSession(): AdminSessionContextValue | null {
  return React.useContext(AdminSessionContext);
}

export function useAdminSession(): AdminSessionContextValue {
  const ctx = React.useContext(AdminSessionContext);
  if (!ctx) {
    throw new Error(
      'useAdminSession harus dipanggil di dalam AdminSessionProvider.',
    );
  }
  return ctx;
}
