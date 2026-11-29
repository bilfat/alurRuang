'use client';

// PRD Ref: S05; Design Ref: §8.3, §12.6
// Konfigurasi, Master Data & Mode Demo Hanya Baca Super Admin.

import { GlobalConfigManager } from '@/components/super/GlobalConfigManager';

export default function SuperAdminConfigPage() {
  return <GlobalConfigManager />;
}
