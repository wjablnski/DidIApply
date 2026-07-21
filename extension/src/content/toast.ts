/**
 * In-page save confirmation toast (Spec 03 §12). A brief, self-dismissing pill
 * shown after auto-capture saves a posting on Apply-click. Rendered inside a
 * Shadow DOM so page styles can't touch it and it stays identifiable/removable.
 * DOM-touching but pure w.r.t. chrome; unit-tested in jsdom.
 */

/** Marker attribute on every injected toast host, so `removeAllToasts` can find them. */
export const TOAST_MARKER = 'data-didiapply-toast';

/** Scoped stylesheet for the toast (isolated from the host page). */
export function toastShadowCss(): string {
  return `
    :host { all: initial; }
    .toast {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 2147483647;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      max-width: 320px;
      padding: 10px 14px;
      border-radius: 12px;
      background: #111725;
      color: #fff;
      font: 500 13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.08);
    }
    .dot { width: 8px; height: 8px; border-radius: 999px; background: #6d86ff; flex: 0 0 auto; }
  `;
}

/** Inject a confirmation toast into `doc`, returning the host node. */
export function injectToast(doc: Document, text: string): Element {
  const host = doc.createElement('div');
  host.setAttribute(TOAST_MARKER, '');
  host.setAttribute('role', 'status');

  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = toastShadowCss();

  const toast = doc.createElement('div');
  toast.className = 'toast';
  const dot = doc.createElement('span');
  dot.className = 'dot';
  const label = doc.createElement('span');
  label.textContent = text;
  toast.append(dot, label);
  shadow.append(style, toast);

  (doc.body ?? doc.documentElement).append(host);
  return host;
}

/** Remove every toast host on the page. */
export function removeAllToasts(doc: Document): void {
  doc.querySelectorAll(`[${TOAST_MARKER}]`).forEach((node) => node.remove());
}
