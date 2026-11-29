'use client';

// PRD Ref: S06; Design Ref: §8.3, §12.6
// Audit Log Sistem (Hanya Baca & Tereduksi) Super Admin.

import { AuditLogViewer } from '@/components/super/AuditLogViewer';

export default function SuperAdminAuditPage() {
  return <AuditLogViewer />;
}
