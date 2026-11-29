'use client';

// PRD Ref: P03; Design Ref: §4.1, §8.2, §10
// Public Facility Detail page (/fasilitas/[slug]) with notFound() trigger for invalid/inactive slugs.

import * as React from 'react';
import { notFound, useParams, useSearchParams } from 'next/navigation';
import { FacilityDetailView } from '@/components/facilities/FacilityDetailView';

function FacilityDetailRouteContent({ slug }: { slug: string }) {
  const searchParams = useSearchParams();
  const [missing, setMissing] = React.useState(false);

  if (missing || !slug) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-[var(--public-max)] px-4 pt-6 pb-24 md:px-6 md:pt-8 lg:pb-12 min-[1200px]:px-8">
      <FacilityDetailView
        slug={slug}
        initialDate={searchParams.get('date') ?? ''}
        initialStartTime={searchParams.get('start') ?? ''}
        initialEndTime={searchParams.get('end') ?? ''}
        onNotFound={() => setMissing(true)}
      />
    </div>
  );
}

export default function FacilityDetailPage() {
  const params = useParams<{ slug: string }>();
  const rawSlug = params?.slug;
  const slug = Array.isArray(rawSlug) ? rawSlug[0] ?? '' : rawSlug ?? '';

  return (
    <React.Suspense fallback={null}>
      <FacilityDetailRouteContent slug={slug} />
    </React.Suspense>
  );
}
