import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { canAccessRoutePrefix, getRoleHomePath } from '@/lib/ui/permissions';
import { SearchInput } from '@/components/ui/inputs';
import { DateTimePicker } from '@/components/ui/date-time-picker';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('permissions route helpers', () => {
  it('returns canonical Indonesian admin home paths for every role', () => {
    expect(getRoleHomePath('PUBLIC')).toBe('/');
    expect(getRoleHomePath('DITMAWA')).toBe('/admin/ditmawa');
    expect(getRoleHomePath('LOGAS')).toBe('/admin/logas');
    expect(getRoleHomePath('FACULTY')).toBe('/admin/fakultas');
    expect(getRoleHomePath('SUPER_ADMIN')).toBe('/admin/super');
  });

  it('enforces role prefixes for /admin/fakultas and /admin/profil', () => {
    expect(canAccessRoutePrefix('FACULTY', '/admin/fakultas')).toBe(true);
    expect(canAccessRoutePrefix('FACULTY', '/admin/fakultas/pengajuan')).toBe(true);
    expect(canAccessRoutePrefix('LOGAS', '/admin/fakultas')).toBe(false);
    expect(canAccessRoutePrefix('PUBLIC', '/admin/fakultas')).toBe(false);

    expect(canAccessRoutePrefix('DITMAWA', '/admin/profil')).toBe(true);
    expect(canAccessRoutePrefix('LOGAS', '/admin/profil')).toBe(true);
    expect(canAccessRoutePrefix('FACULTY', '/admin/profil')).toBe(true);
    expect(canAccessRoutePrefix('SUPER_ADMIN', '/admin/profil')).toBe(true);
    expect(canAccessRoutePrefix('PUBLIC', '/admin/profil')).toBe(false);
  });

  it('allows public auth routes /admin/login and /admin/aktivasi, and fails closed for unknown /admin/* paths', () => {
    expect(canAccessRoutePrefix('PUBLIC', '/admin/login')).toBe(true);
    expect(canAccessRoutePrefix('PUBLIC', '/admin/aktivasi')).toBe(true);
    expect(canAccessRoutePrefix('PUBLIC', '/admin/aktivasi/tok-123')).toBe(true);

    expect(canAccessRoutePrefix('PUBLIC', '/admin')).toBe(false);
    expect(canAccessRoutePrefix('PUBLIC', '/admin/unknown-secret')).toBe(false);
    expect(canAccessRoutePrefix('PUBLIC', '/admin/faculty')).toBe(false);
    expect(canAccessRoutePrefix('DITMAWA', '/admin/unknown-secret')).toBe(false);

    expect(canAccessRoutePrefix('PUBLIC', '/fasilitas')).toBe(true);
    expect(canAccessRoutePrefix('PUBLIC', '/kalender')).toBe(true);
  });
});

describe('SearchInput debounce lifecycle', () => {
  it('skips emitting on initial mount, emits once after debounceMs, and does not double-emit on Clear', () => {
    vi.useFakeTimers();
    const onDebounced = vi.fn();

    function Harness() {
      const [val, setVal] = React.useState('');
      return (
        <SearchInput
          label="Cari fasilitas"
          value={val}
          onValueChange={setVal}
          debounceMs={300}
          onDebouncedChange={onDebounced}
        />
      );
    }

    render(<Harness />);

    // Should NOT emit on initial mount
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onDebounced).not.toHaveBeenCalled();

    // Typing should emit once after 300ms
    const input = screen.getByRole('searchbox', { name: 'Cari fasilitas' });
    fireEvent.change(input, { target: { value: 'Aula' } });

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onDebounced).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(onDebounced).toHaveBeenCalledTimes(1);
    expect(onDebounced).toHaveBeenLastCalledWith('Aula');

    // Clicking Clear should emit '' immediately and NOT trigger a redundant timer call
    const clearBtn = screen.getByRole('button', { name: 'Hapus pencarian' });
    fireEvent.click(clearBtn);
    expect(onDebounced).toHaveBeenCalledTimes(2);
    expect(onDebounced).toHaveBeenLastCalledWith('');

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onDebounced).toHaveBeenCalledTimes(2);
  });
});

describe('DateTimePicker fieldset accessibility', () => {
  it('places <legend> as the first direct child of <fieldset> for a valid accessible name', () => {
    render(
      <DateTimePicker
        label="Jadwal kegiatan"
        dateValue="2026-12-20"
        startTimeValue="08:00"
        endTimeValue="10:00"
        onDateChange={() => {}}
        onStartTimeChange={() => {}}
        onEndTimeChange={() => {}}
      />,
    );

    const group = screen.getByRole('group', { name: /Jadwal kegiatan/i });
    expect(group.tagName).toBe('FIELDSET');
    expect(group.firstElementChild?.tagName).toBe('LEGEND');
  });
});
