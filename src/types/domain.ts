// Canonical domain models, status enums, and API envelopes for AlurRuang.
// PRD Ref: §2, §4, §15, §16, §17, §18

export type RoleCode =
  | 'PUBLIC'
  | 'DITMAWA'
  | 'LOGAS'
  | 'FACULTY'
  | 'SUPER_ADMIN';

export type FacilityType = 'PUBLIC' | 'FACULTY';

export type UnitType = 'DITMAWA' | 'LOGAS' | 'FACULTY';

export type ApprovalRoute = 'PUBLIC_TWO_STAGE' | 'FACULTY_ONE_STAGE';

export type LetterStatus =
  | 'PENDING_REVIEW'
  | 'REVISION_REQUIRED'
  | 'APPROVED'
  | 'REJECTED';

export type BookingStatus =
  | 'NOT_SUBMITTED'
  | 'PENDING'
  | 'REVISION_REQUIRED'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'CANCELLED';

export type ConflictState = 'NONE' | 'POTENTIAL' | 'SLOT_UNAVAILABLE';

export type CancellationStatus = 'NONE' | 'REQUESTED' | 'APPROVED' | 'DENIED';

export type RequestLifecycle = 'ACTIVE' | 'CLOSED';

export type OfferStatus =
  | 'OPEN'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'INVALIDATED';

export type JobStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'NO_SOLUTION'
  | 'FAILED'
  | 'STALE';

export type SolverStatus = 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE' | 'UNKNOWN';

export type DocumentImpactKind = 'KEEP' | 'REVIEW' | 'REPLACE';

export type ApprovalImpactKind =
  | 'NONE'
  | 'REVALIDATE_LETTER'
  | 'RESET_LETTER_AND_BOOKING'
  | 'REROUTE_OWNER';

export type CalendarSourceType = 'REQUEST' | 'EXTERNAL' | 'BLOCK';

export type ApplicantCategory =
  | 'UKM'
  | 'ORMAWA'
  | 'MAHASISWA_MANDIRI'
  | 'MAHASISWA'
  | 'UNIT_INTERNAL';

export type EventCategory =
  | 'SEMINAR'
  | 'WORKSHOP'
  | 'LOMBA'
  | 'RAPAT'
  | 'KEGIATAN_MAHASISWA'
  | 'LAINNYA';

export type StatusTone =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'neutral'
  | 'revision'
  | 'offer'
  | 'unavailable';

export type AllowedAction =
  | 'REVISE_APPLICATION'
  | 'SUBMIT_TO_BUILDING'
  | 'VIEW_OFFERS'
  | 'RECOVER_APPLICATION'
  | 'CANCEL_APPLICATION'
  | 'REQUEST_CANCELLATION'
  | 'VIEW_PROOF'
  | 'APPROVE_LETTER'
  | 'REQUEST_LETTER_REVISION'
  | 'REJECT_LETTER'
  | 'CONFIRM_BOOKING'
  | 'REQUEST_BOOKING_REVISION'
  | 'REJECT_BOOKING'
  | 'APPROVE_FACULTY_ATOMIC'
  | 'REQUEST_FACULTY_REVISION'
  | 'REJECT_FACULTY'
  | 'APPROVE_CANCELLATION'
  | 'DENY_CANCELLATION'
  | 'CANCEL_OPERATIONAL'
  | 'REISSUE_GUEST_ACCESS'
  | 'CREATE_OFFER'
  | 'RUN_OPTIMIZER'
  | 'MANAGE_CALENDAR'
  | 'EDIT_FACILITY';

export interface Unit {
  id: string;
  code: string;
  name: string;
  type: UnitType;
  description?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type DataSourceLabel = 'LOGAS_TERRAS_IMPORT' | 'SYNTHETIC';

export interface Building {
  id: string;
  slug: string;
  code: string;
  name: string;
  owner_unit_id: string;
  owner_unit_name?: string;
  facility_type: FacilityType;
  location: string;
  description: string;
  photo_url?: string | null;
  photo_alt?: string | null;
  source_label?: DataSourceLabel;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface OpeningHourWindow {
  /** 0 = Minggu, 1 = Senin, ..., 6 = Sabtu */
  day_of_week: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  is_open: boolean;
  /** HH:mm in Asia/Jakarta WIB */
  open_time: string;
  /** HH:mm in Asia/Jakarta WIB */
  close_time: string;
}

export interface RequiredDocumentSpec {
  kind: string;
  label: string;
  description?: string;
  required: boolean;
  allowed_mime_types: string[];
  max_size_bytes: number;
  stage: 'INITIAL' | 'BUILDING_SUBMIT';
}

export interface RoomPolicy {
  room_id: string;
  inherit_global: boolean;
  opening_hours: OpeningHourWindow[];
  min_lead_time_hours: number;
  max_lead_time_days: number;
  max_duration_hours: number;
  buffer_minutes: number;
  allowed_applicant_categories: ApplicantCategory[];
  allow_cross_faculty: boolean;
  requires_ditmawa_proof_on_acc: boolean;
  required_documents: RequiredDocumentSpec[];
  version: number;
  updated_at: string;
}

export interface Room {
  id: string;
  slug: string;
  code: string;
  name: string;
  building_id: string;
  building_name?: string;
  owner_unit_id: string;
  owner_unit_name?: string;
  facility_type: FacilityType;
  approval_route: ApprovalRoute;
  floor?: string;
  location_detail?: string;
  description: string;
  capacity: number;
  amenities: string[];
  photo_url?: string | null;
  photo_alt?: string | null;
  source_label?: DataSourceLabel;
  is_bookable: boolean;
  is_active: boolean;
  policy_summary?: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ApplicantInfo {
  full_name: string;
  identity_number?: string;
  category: ApplicantCategory;
  origin_unit_id?: string;
  organization_name?: string;
  email: string;
  phone_number?: string;
}

export interface FlexibilityPreference {
  time_flexible: boolean;
  earliest_start_iso?: string | null;
  latest_end_iso?: string | null;
  room_flexible: boolean;
  candidate_room_ids: string[];
}

export interface ApplicationDocument {
  id: string;
  application_id: string;
  revision_id: string;
  kind: string;
  label: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  version: number;
  is_active: boolean;
  impact?: DocumentImpactKind;
  uploaded_at: string;
  uploaded_by_label?: string;
}

export interface ApplicationRevision {
  id: string;
  application_id: string;
  revision_number: number;
  room_id: string;
  room_name: string;
  building_id: string;
  building_name: string;
  owner_unit_id: string;
  facility_type: FacilityType;
  start_iso: string;
  end_iso: string;
  event_name: string;
  event_category: EventCategory;
  event_description: string;
  participant_count: number;
  required_amenities: string[];
  notes?: string;
  flexibility: FlexibilityPreference;
  change_summary?: string;
  recovery_reason?: string;
  created_at: string;
}

export interface DecisionRecord {
  id: string;
  application_id: string;
  revision_id: string;
  stage: 'LETTER' | 'BOOKING' | 'FACULTY_ATOMIC' | 'CANCELLATION' | 'RECOVERY';
  action: string;
  result: string;
  reason_public: string;
  reason_internal?: string;
  requested_revision_fields?: string[];
  actor_id?: string;
  actor_label: string;
  actor_role: RoleCode;
  timestamp: string;
}

export interface Application {
  id: string;
  reference: string;
  facility_type: FacilityType;
  approval_route: ApprovalRoute;
  owner_unit_id: string;
  owner_unit_name: string;
  building_id: string;
  building_name: string;
  room_id: string;
  room_name: string;
  applicant: ApplicantInfo;
  event_name: string;
  event_category: EventCategory;
  event_description: string;
  participant_count: number;
  required_amenities: string[];
  start_iso: string;
  end_iso: string;
  notes?: string;
  flexibility: FlexibilityPreference;
  consent_accepted: boolean;
  consent_policy_version: string;
  active_revision_id: string;
  active_revision_number: number;
  version: number;
  letter_status: LetterStatus;
  booking_status: BookingStatus;
  conflict_state: ConflictState;
  cancellation_status: CancellationStatus;
  request_lifecycle: RequestLifecycle;
  letter_approved_revision_id?: string | null;
  submitted_to_building_at?: string | null;
  confirmed_at?: string | null;
  requested_revision_fields?: string[];
  latest_public_reason?: string | null;
  allowed_actions: AllowedAction[];
  revisions?: ApplicationRevision[];
  documents?: ApplicationDocument[];
  decisions?: DecisionRecord[];
  created_at: string;
  updated_at: string;
}

export interface CalendarEntry {
  id: string;
  room_id: string;
  room_name?: string;
  building_id: string;
  owner_unit_id: string;
  source_type: CalendarSourceType;
  start_iso: string;
  end_iso: string;
  status: 'CONFIRMED' | 'ACTIVE_BLOCK' | 'CANCELLED';
  title_public?: string;
  title_internal?: string;
  reason_public?: string;
  reason_internal?: string;
  block_category?: 'MAINTENANCE' | 'KULIAH' | 'INTERNAL_EVENT' | 'OTHER';
  external_source_ref?: string;
  external_category?: string;
  application_id?: string | null;
  application_ref?: string | null;
  created_by_label?: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ConflictGroup {
  id: string;
  room_id: string;
  room_name: string;
  building_id: string;
  building_name: string;
  owner_unit_id: string;
  facility_type: FacilityType;
  window_start_iso: string;
  window_end_iso: string;
  conflict_state: Exclude<ConflictState, 'NONE'>;
  total_pending_count: number;
  actionable_count: number;
  pre_submit_aggregate_count: number;
  fixed_occupancy: CalendarEntry[];
  accessible_request_ids: string[];
  version: number;
  updated_at: string;
}

export interface OptimizationAssignment {
  application_id: string;
  application_ref: string;
  event_name?: string;
  original_room_id: string;
  original_room_name: string;
  original_start_iso: string;
  original_end_iso: string;
  proposed_room_id: string;
  proposed_room_name: string;
  proposed_building_id: string;
  proposed_building_name: string;
  proposed_start_iso: string;
  proposed_end_iso: string;
  room_changed: boolean;
  time_changed: boolean;
  disruption_score: number;
  constraint_notes: string[];
}

export interface UnallocatedRequest {
  application_id: string;
  application_ref: string;
  event_name?: string;
  reasons: string[];
}

export interface OptimizationJob {
  id: string;
  conflict_group_id: string;
  building_id?: string;
  scope_unit_id: string;
  status: JobStatus;
  solver_status: SolverStatus;
  input_version: number;
  policy_summary: string;
  result_assignments: OptimizationAssignment[];
  unallocated: UnallocatedRequest[];
  warnings: string[];
  created_by_label: string;
  created_at: string;
  completed_at?: string | null;
}

export interface OfferOption {
  id: string;
  room_id: string;
  room_name: string;
  building_id: string;
  building_name: string;
  owner_unit_id: string;
  owner_unit_name: string;
  facility_type: FacilityType;
  start_iso: string;
  end_iso: string;
  approval_impact: ApprovalImpactKind;
  document_impacts: Array<{
    document_id: string;
    filename: string;
    kind: string;
    impact: DocumentImpactKind;
    note?: string;
  }>;
  summary_note?: string;
}

export interface AlternativeOffer {
  id: string;
  application_id: string;
  application_ref: string;
  created_by_label: string;
  created_by_role: RoleCode;
  status: OfferStatus;
  options: OfferOption[];
  note_public?: string;
  expires_at: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface CreateOfferPayload {
  application_id: string;
  options: Array<{
    room_id: string;
    start_iso: string;
    end_iso: string;
    summary_note?: string;
  }>;
  expires_in_hours?: number;
  expires_at?: string;
  note_public?: string;
  optimization_job_id?: string;
  expected_input_version?: number;
}

export interface AdminAssignment {
  id: string;
  admin_account_id: string;
  role: Exclude<RoleCode, 'PUBLIC'>;
  unit_ids: string[];
  building_ids: string[];
  can_create_public_buildings: boolean;
  version: number;
  updated_at: string;
}

export interface AdminAccount {
  id: string;
  full_name: string;
  email: string;
  role: Exclude<RoleCode, 'PUBLIC'>;
  is_active: boolean;
  activation_pending: boolean;
  assignment: AdminAssignment;
  version: number;
  created_at: string;
  updated_at: string;
  last_login_at?: string | null;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor_id: string;
  actor_label: string;
  actor_role: RoleCode;
  action: string;
  entity_type: string;
  entity_ref: string;
  revision_id?: string | null;
  revision_number?: number | null;
  unit_id?: string | null;
  unit_name?: string | null;
  outcome: 'SUCCESS' | 'DENIED' | 'CONFLICT' | 'ERROR';
  reason?: string;
  redacted_diff?: Record<string, { before?: unknown; after?: unknown }>;
  correlation_id: string;
}

export interface ConsultationInquiry {
  id: string;
  reference: string;
  applicant_name: string;
  identity_number?: string;
  email: string;
  phone_number?: string;
  preferred_room_id?: string;
  preferred_room_name?: string;
  topic: string;
  notes: string;
  status_label: 'PERMINTAAN_INFORMASI_SIMULASI';
  created_at: string;
}

export interface StudentSimProfile {
  id: string;
  full_name: string;
  identity_number: string;
  email: string;
  affiliation_kind: 'UKM' | 'ORMAWA' | 'MAHASISWA_MANDIRI';
  organization_name?: string;
  origin_unit_id?: string;
  affiliation_label: string;
  mode_label: 'SIMULASI_MAHASISWA';
}

export interface GlobalConfig {
  id: string;
  default_min_lead_time_hours: number;
  default_max_lead_time_days: number;
  default_max_duration_hours: number;
  default_buffer_minutes: number;
  default_offer_expiry_hours: number;
  max_upload_size_mb: number;
  allowed_document_mime_types: string[];
  consent_policy_version: string;
  privacy_notice_version: string;
  enable_public_tracking_summary: boolean;
  material_change_resets_letter: boolean;
  official_contact_label?: string;
  amenities_catalog: string[];
  event_categories: Array<{ code: EventCategory; label: string }>;
  version: number;
  effective_at: string;
  updated_at: string;
}

export interface ApiError {
  code: string;
  message: string;
  field_errors?: Record<string, string>;
  correlation_id?: string;
  retry_after?: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  filters?: Record<string, string | number | boolean | undefined>;
}

export interface DetailResponse<T> {
  data: T;
  version: number;
  allowed_actions: AllowedAction[];
}
