import { describe, expect, it } from 'vitest';

import { isAuthRoute, isProtectedRoute } from './routes';

describe('isProtectedRoute', () => {
  it('guards the dashboard and everything under it', () => {
    expect(isProtectedRoute('/dashboard')).toBe(true);
    expect(isProtectedRoute('/dashboard/settings')).toBe(true);
  });

  it('guards the operator admin surface (Spec 20 §6 — the cheap signed-in gate)', () => {
    expect(isProtectedRoute('/admin')).toBe(true);
    expect(isProtectedRoute('/admin/observability')).toBe(true);
  });

  it('guards account settings — export and deletion are session-only (Spec 19 §6)', () => {
    expect(isProtectedRoute('/settings')).toBe(true);
    expect(isProtectedRoute('/settings/danger')).toBe(true);
  });

  it('leaves public surfaces alone', () => {
    // `/privacy` must stay public — a logged-out visitor and 4.4's store review
    // both need to read the policy without a session (Spec 19 §6).
    for (const path of ['/', '/login', '/reset-password', '/preview', '/privacy']) {
      expect(isProtectedRoute(path)).toBe(false);
    }
  });

  it('is not fooled by a prefix that is not a path segment', () => {
    expect(isProtectedRoute('/dashboard.evil.example')).toBe(false);
    expect(isProtectedRoute('/admin.evil.example')).toBe(false);
    expect(isProtectedRoute('/settings.evil.example')).toBe(false);
  });
});

describe('isAuthRoute', () => {
  it('bounces a signed-in user away from sign-in and the reset request', () => {
    expect(isAuthRoute('/login')).toBe(true);
    expect(isAuthRoute('/reset-password')).toBe(true);
  });

  // The test this whole module exists for. A recovery link signs the user in
  // BEFORE the new password is set, so if the confirm page were treated as an
  // ordinary auth route they would be redirected to the dashboard and could
  // never finish — a reset that appears to work and silently does nothing.
  // Nobody testing while logged out can see this.
  it('leaves the reset confirm page reachable while signed in', () => {
    expect(isAuthRoute('/reset-password/confirm')).toBe(false);
  });

  it('does not treat unrelated paths as auth routes', () => {
    for (const path of ['/', '/dashboard', '/settings', '/privacy', '/loginx', '/reset-passwordx']) {
      expect(isAuthRoute(path)).toBe(false);
    }
  });
});
