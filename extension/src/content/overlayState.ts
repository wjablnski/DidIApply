/**
 * Tracks injected overlay host nodes (Spec 03 §6) so `removeAll()` can fully
 * delete them — the toggle-off requirement is "zero DidIApply nodes remain",
 * not merely hidden. Pure registry; unit-tested (jsdom).
 */

export class OverlayRegistry {
  private readonly nodes = new Set<Element>();

  register(node: Element): void {
    this.nodes.add(node);
  }

  has(node: Element): boolean {
    return this.nodes.has(node);
  }

  get count(): number {
    return this.nodes.size;
  }

  /** Detach every tracked node from the DOM and forget them. */
  removeAll(): void {
    for (const node of this.nodes) node.remove();
    this.nodes.clear();
  }
}
