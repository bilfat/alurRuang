// Pure redirect sanitization helper shared by middleware and admin login.
// PRD Ref: A01, A04, §19.1

/**
 * Accepts only strictly internal relative paths (starting with `/` and not `//`),
 * rejecting open redirects, schemes, backslashes, control chars, and auth loop targets.
 */
export function sanitizeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return null;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return null;
  if (/[\r\n\0\\]/.test(trimmed)) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed, 'http://alurruang.local');
    if (parsed.origin !== 'http://alurruang.local') return null;
    const normalized = `${parsed.pathname}${parsed.search}`;
    if (
      parsed.pathname === '/admin/login' ||
      parsed.pathname.startsWith('/admin/login/') ||
      parsed.pathname === '/admin/aktivasi' ||
      parsed.pathname.startsWith('/admin/aktivasi/')
    ) {
      return null;
    }
    return normalized;
  } catch {
    return null;
  }
}
