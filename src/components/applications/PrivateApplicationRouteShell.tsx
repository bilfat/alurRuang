'use client';

// PRD Ref: P09–P14; Design Ref: §15.1, §16.2
// Client boundary connecting GuestAccessGate to each private applicant route view.

import * as React from 'react';
import { AlternativesListView } from './AlternativesListView';
import { GuestAccessGate } from './GuestAccessGate';
import { PrivateDetailView } from './PrivateDetailView';
import { ProofDocumentsView } from './ProofDocumentsView';
import { RecoveryComparisonView } from './RecoveryComparisonView';
import { RevisionForm } from './RevisionForm';
import { SubmitBuildingView } from './SubmitBuildingView';

export type PrivateApplicationViewKind =
  | 'detail'
  | 'revisi'
  | 'ajukan-gedung'
  | 'alternatif'
  | 'pemulihan'
  | 'bukti';

export interface PrivateApplicationRouteShellProps {
  applicationId: string;
  view: PrivateApplicationViewKind;
}

export function PrivateApplicationRouteShell({
  applicationId,
  view,
}: PrivateApplicationRouteShellProps) {
  return (
    <GuestAccessGate applicationId={applicationId}>
      {({ application, refresh }) => {
        switch (view) {
          case 'detail':
            return (
              <PrivateDetailView
                application={application}
                onRefresh={refresh}
              />
            );
          case 'revisi':
            return (
              <RevisionForm application={application} onRefresh={refresh} />
            );
          case 'ajukan-gedung':
            return (
              <SubmitBuildingView
                application={application}
                onRefresh={refresh}
              />
            );
          case 'alternatif':
            return (
              <AlternativesListView
                application={application}
                onRefresh={refresh}
              />
            );
          case 'pemulihan':
            return (
              <React.Suspense fallback={null}>
                <RecoveryComparisonView
                  application={application}
                  onRefresh={refresh}
                />
              </React.Suspense>
            );
          case 'bukti':
            return <ProofDocumentsView application={application} />;
        }
      }}
    </GuestAccessGate>
  );
}
