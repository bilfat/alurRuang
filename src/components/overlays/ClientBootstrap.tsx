'use client';

// Client bootstrap mounted inside root Server Component layout:
// provides ToastProvider, OverlayProvider, OverlayHost, registers core & domain modals,
// and installs DevTools QA hooks once on mount.
// PRD Ref: M01–M10, M13–M18, M20–M28, M30–M38; Design Ref: §4.3, §13

import * as React from 'react';
import { subscribeRemoteSync } from '@/lib/engine/db';
import { registerQaHooks } from '@/lib/engine/test-hooks';
import { MobileNavDrawer } from '@/components/shell/MobileNavDrawer';
import { OverlayProvider } from './OverlayContext';
import { OverlayHost } from './OverlayHost';
import { registerOverlayRenderer } from './registry';
import { ToastProvider, useToast } from './ToastContext';
import { AccessHelpModal } from './modals/AccessHelpModal';
import { AccountFormModal } from './modals/AccountFormModal';
import { ApproveFacultyAtomicModal } from './modals/ApproveFacultyAtomicModal';
import { ApproveLetterModal } from './modals/ApproveLetterModal';
import { AssignmentModal } from './modals/AssignmentModal';
import { AuditDetailModal } from './modals/AuditDetailModal';
import { BuildingSubmitModal } from './modals/BuildingSubmitModal';
import { CalendarEventDetailModal } from './modals/CalendarEventDetailModal';
import { CancelRequestModal } from './modals/CancelRequestModal';
import { CancellationDecisionModal } from './modals/CancellationDecisionModal';
import { ChangePasswordModal } from './modals/ChangePasswordModal';
import { ConfirmBookingModal } from './modals/ConfirmBookingModal';
import { ConflictWarningModal } from './modals/ConflictWarningModal';
import { DeactivateConfirmModal } from './modals/DeactivateConfirmModal';
import { DeclineOfferModal } from './modals/DeclineOfferModal';
import { DirtyGuardModal } from './modals/DirtyGuardModal';
import { DocumentViewerModal } from './modals/DocumentViewerModal';
import { ExternalScheduleModal } from './modals/ExternalScheduleModal';
import { FileReplaceModal } from './modals/FileReplaceModal';
import { GuestVerifyModal } from './modals/GuestVerifyModal';
import { LogoutModal } from './modals/LogoutModal';
import { ManualAlternativeModal } from './modals/ManualAlternativeModal';
import { MasterDataModal } from './modals/MasterDataModal';
import { MasterFormDrawer } from './modals/MasterFormDrawer';
import { PolicyDiffModal } from './modals/PolicyDiffModal';
import { PublicSlotModal } from './modals/PublicSlotModal';
import { ReadonlyReferenceModal } from './modals/ReadonlyReferenceModal';
import { RecoveryApplyModal } from './modals/RecoveryApplyModal';
import { ReissueGuestAccessModal } from './modals/ReissueGuestAccessModal';
import { RejectApplicationModal } from './modals/RejectApplicationModal';
import { RequestRevisionModal } from './modals/RequestRevisionModal';
import { RevisionSubmitModal } from './modals/RevisionSubmitModal';
import { RunOptimizerModal } from './modals/RunOptimizerModal';
import { ScheduleBlockModal } from './modals/ScheduleBlockModal';
import { SendOfferModal } from './modals/SendOfferModal';
import { StaleConflictModal } from './modals/StaleConflictModal';
import { SubmitConfirmModal } from './modals/SubmitConfirmModal';
import { UnitFormModal } from './modals/UnitFormModal';
import { FacilityQuickViewModal } from '@/components/facilities/FacilityDetailView';

let coreRegistered = false;

export function registerCoreOverlays(): void {
  if (coreRegistered) return;
  coreRegistered = true;

  registerOverlayRenderer('document-viewer', DocumentViewerModal, {
    size: 'viewer',
    mobileSheet: true,
  });
  registerOverlayRenderer('conflict-warning', ConflictWarningModal, {
    size: 'md',
  });
  registerOverlayRenderer('guest-verify', GuestVerifyModal, {
    size: 'sm',
  });
  registerOverlayRenderer('access-help', AccessHelpModal, {
    size: 'md',
  });
  registerOverlayRenderer('logout', LogoutModal, {
    size: 'sm',
  });
  registerOverlayRenderer('deactivate-confirm', DeactivateConfirmModal, {
    size: 'md',
  });
  registerOverlayRenderer('stale-conflict', StaleConflictModal, {
    size: 'md',
  });
  registerOverlayRenderer('dirty-guard', DirtyGuardModal, {
    size: 'sm',
  });
  registerOverlayRenderer('file-replace', FileReplaceModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('change-password', ChangePasswordModal, {
    size: 'sm',
    mobileSheet: true,
  });
  registerOverlayRenderer('readonly-reference', ReadonlyReferenceModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('policy-diff', PolicyDiffModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('mobile-nav', MobileNavDrawer, {
    size: 'sm',
    resolvePresentation: (props) =>
      props.variant === 'admin' ? 'drawer-left' : 'drawer-right',
  });
  registerOverlayRenderer('public-slot', PublicSlotModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('facility-quick-view', FacilityQuickViewModal, {
    size: 'xl',
    mobileSheet: true,
  });
  registerOverlayRenderer('submit-confirm', SubmitConfirmModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('revision-submit', RevisionSubmitModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('building-submit', BuildingSubmitModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('recovery-apply', RecoveryApplyModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('cancel-request', CancelRequestModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('decline-offer', DeclineOfferModal, {
    size: 'sm',
  });
  registerOverlayRenderer('approve-letter', ApproveLetterModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('request-revision', RequestRevisionModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('reject-application', RejectApplicationModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('calendar-event-detail', CalendarEventDetailModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('reissue-guest-access', ReissueGuestAccessModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('confirm-booking', ConfirmBookingModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer(
    'approve-faculty-atomic',
    ApproveFacultyAtomicModal,
    {
      size: 'lg',
      mobileSheet: true,
    },
  );
  registerOverlayRenderer('schedule-block', ScheduleBlockModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('cancellation-decision', CancellationDecisionModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('external-schedule', ExternalScheduleModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('master-form-drawer', MasterFormDrawer, {
    size: 'drawer',
    presentation: 'drawer-right',
  });
  registerOverlayRenderer('send-offer', SendOfferModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('run-optimizer', RunOptimizerModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('manual-alternative', ManualAlternativeModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('account-form', AccountFormModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('unit-form', UnitFormModal, {
    size: 'md',
    mobileSheet: true,
  });
  registerOverlayRenderer('assignment-form', AssignmentModal, {
    size: 'lg',
    mobileSheet: true,
  });
  registerOverlayRenderer('master-data-form', MasterDataModal, {
    size: 'sm',
    mobileSheet: true,
  });
  registerOverlayRenderer('audit-detail', AuditDetailModal, {
    size: 'lg',
    mobileSheet: true,
  });
}

// Register core overlays at module evaluation so first client render can immediately open any core modal.
registerCoreOverlays();

function RemoteSyncToastListener() {
  const { toast } = useToast();
  const lastToastAtRef = React.useRef(0);

  React.useEffect(() => {
    return subscribeRemoteSync(() => {
      const now = Date.now();
      if (now - lastToastAtRef.current < 2500) return;
      lastToastAtRef.current = now;
      toast({
        tone: 'info',
        title: 'Data terbaru disinkronkan',
        message: 'Perubahan dari tab lain telah diperbarui secara otomatis.',
      });
    });
  }, [toast]);

  return null;
}

export function ClientBootstrap({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    registerQaHooks();
  }, []);

  return (
    <ToastProvider>
      <OverlayProvider>
        <RemoteSyncToastListener />
        {children}
        <OverlayHost />
      </OverlayProvider>
    </ToastProvider>
  );
}
