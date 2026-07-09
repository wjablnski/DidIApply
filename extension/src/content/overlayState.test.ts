import { describe, expect, it } from 'vitest';

import { OverlayRegistry } from './overlayState';

describe('OverlayRegistry', () => {
  it('tracks registered nodes', () => {
    const registry = new OverlayRegistry();
    const a = document.createElement('span');
    const b = document.createElement('span');
    registry.register(a);
    registry.register(b);
    expect(registry.count).toBe(2);
    expect(registry.has(a)).toBe(true);
  });

  it('removeAll detaches every node from the DOM and clears the set', () => {
    const registry = new OverlayRegistry();
    const host = document.createElement('span');
    document.body.append(host);
    registry.register(host);

    expect(document.body.contains(host)).toBe(true);
    registry.removeAll();

    expect(document.body.contains(host)).toBe(false);
    expect(registry.count).toBe(0);
  });
});
