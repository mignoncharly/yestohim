import { describe, expect, it } from 'vitest';
import { isActivePath } from '@/components/layout/nav-link';
import { NAV_ITEMS, MOBILE_NAV_ITEMS } from '@/components/layout/nav-items';

describe('isActivePath', () => {
  it('marks home active only on an exact match', () => {
    expect(isActivePath('/', '/')).toBe(true);
    expect(isActivePath('/needs', '/')).toBe(false);
  });

  it('keeps a destination active across its whole subtree', () => {
    expect(isActivePath('/needs', '/needs')).toBe(true);
    expect(isActivePath('/needs/123', '/needs')).toBe(true);
    expect(isActivePath('/needs/123/offers', '/needs')).toBe(true);
  });

  it('does not match a sibling route that merely shares a prefix', () => {
    // `/needsomething` starts with `/needs` as a string but is a different
    // destination; matching it would highlight the wrong tab.
    expect(isActivePath('/needsomething', '/needs')).toBe(false);
  });
});

describe('navigation items', () => {
  it('gives every destination a unique key and href', () => {
    expect(new Set(NAV_ITEMS.map((item) => item.key)).size).toBe(NAV_ITEMS.length);
    expect(new Set(NAV_ITEMS.map((item) => item.href)).size).toBe(NAV_ITEMS.length);
  });

  it('leaves room for the create action in the mobile bar', () => {
    // The bottom bar is a five-column grid and the middle column belongs to
    // the create button, so at most four destinations can be mobile.
    expect(MOBILE_NAV_ITEMS.length).toBeLessThanOrEqual(4);
  });

  it('exposes home first, so the primary bar always starts at the loop', () => {
    expect(NAV_ITEMS[0]?.href).toBe('/');
  });
});
