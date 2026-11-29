// Unified typed API namespace mirroring PRD §18.2.
// PRD Ref: §18.2; Design Ref: §5.2

import { adminApi } from './admin';
import { authApi } from './auth';
import { ApiClientError, isApiError, type ApiErrorStatus } from './client';
import { documentsApi } from './documents';
import { guestApi } from './guest';
import { publicApi } from './public';
import { superApi } from './super';

export const api = {
  public: publicApi,
  guest: guestApi,
  documents: documentsApi,
  auth: authApi,
  admin: adminApi,
  super: superApi,
};

export { ApiClientError, isApiError, type ApiErrorStatus };
export { fetchAllPages } from './pagination';
export type { CreateOfferPayload } from '@/types/domain';
export type {
  CreateApplicationPayload,
  CreateApplicationResponse,
  ListFacilitiesParams,
  PublicFacilityItem,
  TrackingLookupResponse,
  TrackingSummary,
} from './public';
export type { AdminHistoryEntry, AdminOverviewStats } from './admin';
export type {
  ApplyRecoveryPayload,
  RecoveryDocumentImpact,
  RecoveryPreviewResult,
  RouteTransitionKind,
} from '@/lib/engine/recovery';
export type { DocumentAccessGrant } from '@/lib/engine/blob-store';
export type { PublicAvailabilityEntry } from '@/lib/engine/availability';
