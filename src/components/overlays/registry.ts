'use client';

// Extensible typed overlay registry so core and domain modals register cleanly
// without modifying OverlayHost core logic.
// PRD Ref: M01–M38; Design Ref: §4.3, §13

import type * as React from 'react';
import type { KeyValueItem } from '@/components/ui/cards';
import type {
  AdminAccount,
  AlternativeOffer,
  Application,
  ApprovalImpactKind,
  ApprovalRoute,
  AuditLogEntry,
  Building,
  CalendarEntry,
  DocumentImpactKind,
  EventCategory,
  FacilityType,
  GlobalConfig,
  OptimizationJob,
  StatusTone,
  Unit,
} from '@/types/domain';
import type { AdminPendingCalendarItem } from '@/components/calendar/CalendarWorkspace';

export type OverlaySize =
  | 'xs'
  | 'sm'
  | 'md'
  | 'lg'
  | 'xl'
  | 'viewer'
  | 'drawer';

export type OverlayPresentation = 'dialog' | 'drawer-left' | 'drawer-right';

// --- Core Modal Prop Contracts (PRD Ref: M01, M02, M05, M06, M07, M17, M20, M23, M25, M27, M28, M30, M31) ---

export type DocumentViewerModalProps =
  | {
      mode: 'public-photo';
      title: string;
      subtitle?: string;
      src: string;
      alt: string;
    }
  | {
      mode: 'private-document';
      documentId: string;
      title?: string;
      documentType?: string;
      version?: number;
      filename?: string;
    }
  | {
      mode: 'local-draft';
      title: string;
      filename: string;
      mimeType: string;
      sizeBytes: number;
      blob: Blob;
    };

export interface ConflictWarningModalProps {
  variant: 'POTENTIAL' | 'SLOT_UNAVAILABLE';
  roomName: string;
  buildingName?: string;
  startIso: string;
  endIso: string;
  pendingCount?: number;
  explanation?: string;
  onProceed?: () => void;
  onChooseOther?: () => void;
  onViewAlternatives?: () => void;
}

export interface GuestVerifyModalProps {
  applicationId?: string;
  referenceHint?: string;
  redirectToDetail?: boolean;
  onVerified?: (result: {
    application_id: string;
    reference: string;
    expires_at: string;
  }) => void;
}

export interface AccessHelpModalProps {
  mode: 'guest' | 'admin';
  returnTo?: {
    type: string;
    props?: Record<string, unknown>;
  };
}

export interface LogoutModalProps {
  isDirty?: boolean;
  onLoggedOut?: () => void;
}

export interface DeactivateDependencyItem {
  label: string;
  count?: number;
  blocking?: boolean;
}

export interface DeactivateConfirmModalProps {
  entityLabel: string;
  entityName: string;
  actionLabel?: string;
  title?: string;
  description?: string;
  dependencies?: DeactivateDependencyItem[];
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  onConfirm: (reason: string) => Promise<void> | void;
}

export interface StaleConflictDeltaItem {
  label: string;
  before?: string;
  after?: string;
}

export interface StaleConflictModalProps {
  title?: string;
  message?: string;
  deltaItems?: StaleConflictDeltaItem[];
  reloadLabel?: string;
  backLabel?: string;
  onReload: () => Promise<void> | void;
  onBack?: () => void;
}

export interface DirtyGuardModalProps {
  title?: string;
  message?: string;
  stayLabel?: string;
  leaveLabel?: string;
  onConfirmLeave: () => void;
  onStay?: () => void;
}

export interface FileReplaceModalProps {
  fileLabel: string;
  currentFilename: string;
  currentVersion?: number;
  currentSizeBytes?: number;
  allowedMimeTypes?: string[];
  maxSizeMb?: number;
  allowRemove?: boolean;
  onReplace: (file: File) => Promise<void> | void;
  onRemove?: () => Promise<void> | void;
}

export interface ChangePasswordModalProps {
  onSuccess?: () => void;
}

export interface ReadonlyReferenceAction {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: 'primary' | 'secondary';
}

export interface ReadonlyReferenceModalProps {
  mode: 'facility' | 'historical-decision';
  title: string;
  subtitle?: string;
  badges?: Array<{ label: string; tone: StatusTone }>;
  items: KeyValueItem[];
  photoUrl?: string | null;
  photoAlt?: string | null;
  notice?: string;
  actions?: ReadonlyReferenceAction[];
}

export interface PolicyDiffRow {
  field: string;
  before: string;
  after: string;
}

export interface PolicyDiffModalProps {
  title?: string;
  description?: string;
  effectiveAt?: string;
  diffs: PolicyDiffRow[];
  dependencies?: string[];
  requireReason?: boolean;
  reasonLabel?: string;
  confirmLabel?: string;
  onConfirm: (reason: string) => Promise<boolean | void> | boolean | void;
}

export interface MobileNavDrawerProps {
  variant: 'public' | 'admin';
  pathname?: string;
  adminData?: import('@/components/shell/MobileNavDrawer').MobileAdminDrawerData;
}

export type PublicSlotState =
  | 'AVAILABLE'
  | 'PENDING'
  | 'CONFIRMED'
  | 'BLOCKED'
  | 'CLOSED'
  | 'PAST';

export interface PublicSlotModalProps {
  roomId: string;
  roomName: string;
  roomSlug: string;
  buildingName: string;
  facilityType: FacilityType;
  startIso: string;
  endIso: string;
  state: PublicSlotState;
  pendingCount?: number;
  publicLabel?: string;
}

export interface FacilityQuickViewModalProps {
  slug: string;
  initialDate?: string;
  initialStartTime?: string;
  initialEndTime?: string;
}

export interface SubmitConfirmModalProps {
  eventName: string;
  roomName: string;
  buildingName: string;
  ownerUnitName: string;
  facilityType: FacilityType;
  approvalRoute: ApprovalRoute;
  startIso: string;
  endIso: string;
  participantCount: number;
  uploadedFilesCount: number;
  consentAccepted: boolean;
  pendingOverlapCount?: number;
  onConfirmSubmit: () => Promise<void>;
  onSlotConflict?: () => void;
}

export interface RevisionSubmitModalProps {
  reference: string;
  targetReviewerLabel: string;
  approvalImpactNote: string;
  fieldDiffs: Array<{ label: string; before: string; after: string }>;
  replacedFiles: Array<{ label: string; filename: string }>;
  onConfirmSubmit: () => Promise<void>;
  onStaleConflict?: () => Promise<void> | void;
}

export interface BuildingSubmitModalProps {
  reference: string;
  eventName: string;
  roomName: string;
  buildingName: string;
  startIso: string;
  endIso: string;
  accProofSummary: string;
  forwardedDocs: Array<{ label: string; filename: string }>;
  extraDocs: Array<{ label: string; filename: string }>;
  onConfirmSubmit: () => Promise<void>;
  onSlotConflict?: () => void;
  onStaleConflict?: () => Promise<void> | void;
  onViewAlternatives?: () => void;
}

export interface RecoveryApplyModalProps {
  reference: string;
  beforeSummary: {
    roomName: string;
    buildingName: string;
    ownerUnitName: string;
    startIso: string;
    endIso: string;
  };
  afterSummary: {
    roomName: string;
    buildingName: string;
    ownerUnitName: string;
    startIso: string;
    endIso: string;
  };
  documentImpacts: Array<{
    label: string;
    filename: string;
    impact: DocumentImpactKind;
    note: string;
  }>;
  approvalImpactSummary: string;
  isCrossUnitReroute: boolean;
  onConfirmApply: () => Promise<void>;
  onStaleConflict?: () => Promise<void> | void;
  onSlotConflict?: () => void;
}

export interface CancelRequestModalProps {
  reference: string;
  eventName: string;
  roomName: string;
  startIso: string;
  endIso: string;
  isConfirmedBooking: boolean;
  onConfirmCancel: (reason: string) => Promise<void>;
  onStaleConflict?: () => Promise<void> | void;
}

export interface DeclineOfferModalProps {
  offerSummary: string;
  expiresAt: string;
  onConfirmDecline: (reason: string) => Promise<void>;
  onStaleConflict?: () => Promise<void> | void;
}

export type AdminReviewRoleMode = 'ditmawa' | 'logas' | 'faculty';

export interface ApproveLetterModalProps {
  applicationId: string;
  reference: string;
  eventName: string;
  roomName: string;
  buildingName: string;
  startIso: string;
  endIso: string;
  version: number;
  requiresProofUpload?: boolean;
  onApproved?: (updated: Application) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface RequestRevisionModalProps {
  applicationId: string;
  reference: string;
  eventName: string;
  roleMode: AdminReviewRoleMode;
  version: number;
  initialSelectedFields?: string[];
  onSubmitted?: (updated: Application) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface RejectApplicationModalProps {
  applicationId: string;
  reference: string;
  eventName: string;
  roomName: string;
  startIso: string;
  endIso: string;
  roleMode: AdminReviewRoleMode;
  version: number;
  onRejected?: (updated: Application) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface CalendarEventDetailModalProps {
  roleMode: AdminReviewRoleMode;
  kind: 'REQUEST' | 'EXTERNAL' | 'BLOCK' | 'PENDING';
  entry?: CalendarEntry;
  pendingItem?: AdminPendingCalendarItem;
  roomName?: string;
  buildingName?: string;
  applicationHref?: string;
  conflictHref?: string;
  onOpenApplication?: (applicationId: string) => void;
  onOpenConflict?: (roomId: string, startIso: string) => void;
  onEditBlock?: (entry: CalendarEntry) => void;
  onEditExternal?: (entry: CalendarEntry) => void;
  onDeleteEntry?: (entry: CalendarEntry) => void;
}

export interface ReissueGuestAccessModalProps {
  applicationId: string;
  reference: string;
  eventName: string;
  applicantName: string;
  version: number;
  onReissued?: (result: {
    application_id: string;
    reference: string;
    guest_access_code: string;
    version: number;
  }) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface ConfirmBookingModalProps {
  applicationId: string;
  reference: string;
  eventName: string;
  roomName: string;
  buildingName: string;
  startIso: string;
  endIso: string;
  version: number;
  letterApprovedAt?: string | null;
  letterApprovedBy?: string | null;
  competingPendingCount?: number;
  onConfirmed?: (updated: Application) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface ApproveFacultyAtomicModalProps {
  applicationId: string;
  reference: string;
  eventName: string;
  roomName: string;
  buildingName: string;
  ownerUnitName?: string;
  startIso: string;
  endIso: string;
  version: number;
  competingPendingCount?: number;
  onApproved?: (updated: Application) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface ScheduleBlockModalProps {
  roleMode: 'logas' | 'faculty';
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  existingEntry?: CalendarEntry;
  prefill?: {
    roomId?: string;
    date?: string;
    startTime?: string;
    endTime?: string;
  };
  onSaved?: (entry: CalendarEntry) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface CancellationDecisionModalProps {
  mode: 'decide_request' | 'operational_cancel';
  applicationId: string;
  reference: string;
  eventName: string;
  roomName: string;
  buildingName: string;
  startIso: string;
  endIso: string;
  version: number;
  applicantCancelReason?: string | null;
  onCompleted?: (updated: Application) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface ExternalScheduleModalProps {
  roleMode: 'logas' | 'faculty';
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  existingEntry?: CalendarEntry;
  prefill?: {
    roomId?: string;
    date?: string;
    startTime?: string;
    endTime?: string;
  };
  onSaved?: (entry: CalendarEntry) => void;
  onStaleConflict?: () => Promise<void> | void;
}

export type MasterFormDrawerMode =
  | 'building-create'
  | 'building-edit'
  | 'room-create'
  | 'room-edit'
  | 'room-rules';

export interface MasterFormDrawerProps {
  mode: MasterFormDrawerMode;
  roleMode: 'logas' | 'faculty';
  basePath: string;
  buildingId?: string;
  roomId?: string;
  initialBuildingId?: string;
  activeBuildingId?: string;
  activeFacultyId?: string;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
}

export interface SendOfferDraftOption {
  id: string;
  roomId: string;
  roomName: string;
  buildingName: string;
  facilityType: FacilityType;
  startIso: string;
  endIso: string;
  approvalImpact: ApprovalImpactKind;
  approvalImpactSummary?: string;
  documentImpacts?: Array<{
    filename: string;
    label: string;
    impact: DocumentImpactKind;
    note?: string;
  }>;
  constraintNotes?: string[];
  summaryNote?: string;
}

export interface SendOfferModalProps {
  applicationId: string;
  applicationRef: string;
  eventName: string;
  participantCount: number;
  beforeSummary: {
    roomName: string;
    buildingName: string;
    startIso: string;
    endIso: string;
  };
  draftOptions: SendOfferDraftOption[];
  hasExistingOpenOffer?: boolean;
  existingOpenOfferSummary?: string;
  optimizationJobId?: string;
  expectedInputVersion?: number;
  defaultNotePublic?: string;
  defaultExpiryHours?: number;
  onOfferSent?: (offer: AlternativeOffer) => Promise<void> | void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface RunOptimizerModalProps {
  conflictGroupId: string;
  roomName: string;
  buildingName: string;
  windowStartIso: string;
  windowEndIso: string;
  scopeLabel: string;
  selectedRequests: Array<{
    id: string;
    reference: string;
    eventName: string;
    participantCount: number;
  }>;
  preSubmitAggregateCount?: number;
  fixedOccupancyCount: number;
  candidateRooms: Array<{
    id: string;
    code: string;
    name: string;
    buildingName: string;
    capacity: number;
  }>;
  defaultCandidateRoomIds?: string[];
  onJobCreated: (job: OptimizationJob) => void;
}

export interface ManualAlternativeModalProps {
  conflictGroupId: string;
  inputVersion: number;
  actionableRequests: Array<{
    id: string;
    reference: string;
    eventName: string;
    roomId: string;
    roomName: string;
    buildingName: string;
    startIso: string;
    endIso: string;
    participantCount: number;
    hasOpenOffer?: boolean;
    openOfferSummary?: string;
  }>;
  initialRequestId?: string;
  scopedRooms: Array<{
    id: string;
    code: string;
    name: string;
    buildingName: string;
    capacity: number;
    facilityType: FacilityType;
  }>;
  defaultExpiryHours?: number;
  onOfferSent?: (offer: AlternativeOffer) => Promise<void> | void;
  onStaleConflict?: () => Promise<void> | void;
}

export interface AccountFormModalProps {
  mode: 'create' | 'edit' | 'reset';
  account?: AdminAccount;
  units?: Unit[];
  buildings?: Building[];
  onSaved?: (account?: AdminAccount) => void | Promise<void>;
}

export interface UnitFormModalProps {
  mode: 'create' | 'edit';
  unit?: Unit & { admin_count?: number; facility_count?: number };
  existingUnits?: Unit[];
  onSaved?: (unit?: Unit) => void | Promise<void>;
}

export interface AssignmentModalProps {
  account: AdminAccount;
  units?: Unit[];
  buildings?: Building[];
  initialBuildingId?: string;
  onSaved?: (account?: AdminAccount) => void | Promise<void>;
}

export interface MasterDataModalProps {
  kind: 'amenity' | 'event-category';
  mode: 'create' | 'edit';
  configVersion: number;
  existingAmenities?: string[];
  initialAmenityName?: string;
  eventCategory?: { code: EventCategory; label: string };
  onSaved?: (config: GlobalConfig) => void | Promise<void>;
}

export interface AuditDetailModalProps {
  entry: AuditLogEntry;
}

export interface CoreOverlayPropsMap {
  'document-viewer': DocumentViewerModalProps;
  'conflict-warning': ConflictWarningModalProps;
  'guest-verify': GuestVerifyModalProps;
  'access-help': AccessHelpModalProps;
  logout: LogoutModalProps;
  'deactivate-confirm': DeactivateConfirmModalProps;
  'stale-conflict': StaleConflictModalProps;
  'dirty-guard': DirtyGuardModalProps;
  'file-replace': FileReplaceModalProps;
  'change-password': ChangePasswordModalProps;
  'readonly-reference': ReadonlyReferenceModalProps;
  'policy-diff': PolicyDiffModalProps;
  'mobile-nav': MobileNavDrawerProps;
  'public-slot': PublicSlotModalProps;
  'facility-quick-view': FacilityQuickViewModalProps;
  'submit-confirm': SubmitConfirmModalProps;
  'revision-submit': RevisionSubmitModalProps;
  'building-submit': BuildingSubmitModalProps;
  'recovery-apply': RecoveryApplyModalProps;
  'cancel-request': CancelRequestModalProps;
  'decline-offer': DeclineOfferModalProps;
  'approve-letter': ApproveLetterModalProps;
  'request-revision': RequestRevisionModalProps;
  'reject-application': RejectApplicationModalProps;
  'calendar-event-detail': CalendarEventDetailModalProps;
  'reissue-guest-access': ReissueGuestAccessModalProps;
  'confirm-booking': ConfirmBookingModalProps;
  'approve-faculty-atomic': ApproveFacultyAtomicModalProps;
  'schedule-block': ScheduleBlockModalProps;
  'cancellation-decision': CancellationDecisionModalProps;
  'external-schedule': ExternalScheduleModalProps;
  'master-form-drawer': MasterFormDrawerProps;
  'send-offer': SendOfferModalProps;
  'run-optimizer': RunOptimizerModalProps;
  'manual-alternative': ManualAlternativeModalProps;
  'account-form': AccountFormModalProps;
  'unit-form': UnitFormModalProps;
  'assignment-form': AssignmentModalProps;
  'master-data-form': MasterDataModalProps;
  'audit-detail': AuditDetailModalProps;
}

export type CoreOverlayType = keyof CoreOverlayPropsMap;

export interface OverlayInjectedProps {
  close: () => void;
  replace: (type: string, props?: Record<string, unknown>) => void;
  setPending: (pending: boolean) => void;
  pending: boolean;
}

export type OverlayRendererComponent<TProps = Record<string, unknown>> =
  React.ComponentType<TProps & OverlayInjectedProps>;

export interface OverlayRendererMeta {
  size?: OverlaySize;
  presentation?: OverlayPresentation;
  mobileSheet?: boolean;
  resolvePresentation?: (
    props: Record<string, unknown>,
  ) => OverlayPresentation | undefined;
}

export interface RegisteredOverlayEntry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Component: OverlayRendererComponent<any>;
  meta: OverlayRendererMeta;
}

const registry = new Map<string, RegisteredOverlayEntry>();
const registryListeners = new Set<() => void>();

export function registerOverlayRenderer<K extends CoreOverlayType>(
  type: K,
  Component: OverlayRendererComponent<CoreOverlayPropsMap[K]>,
  meta?: OverlayRendererMeta,
): void;
export function registerOverlayRenderer<TProps = Record<string, unknown>>(
  type: string,
  Component: OverlayRendererComponent<TProps>,
  meta?: OverlayRendererMeta,
): void;
export function registerOverlayRenderer(
  type: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Component: OverlayRendererComponent<any>,
  meta: OverlayRendererMeta = {},
): void {
  registry.set(type, { Component, meta });
  for (const listener of registryListeners) {
    listener();
  }
}

export function getOverlayRenderer(
  type: string,
): RegisteredOverlayEntry | undefined {
  return registry.get(type);
}

export function subscribeOverlayRegistry(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => {
    registryListeners.delete(listener);
  };
}
