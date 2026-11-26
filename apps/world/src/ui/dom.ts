/** Tạo phần tử DOM gọn: h('button', { class: 'gbtn', onclick: fn }, 'Nhãn'). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, unknown> = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

let toastTimer = 0;
export function toast(root: HTMLElement, msg: string, ms = 2600) {
  root.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast' }, msg);
  root.append(el);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), ms);
}

/** Bảng nổi có tiêu đề và nút đóng. Trả về hàm đóng. */
export function sheet(root: HTMLElement, title: string, body: (Node | null)[], onClose?: () => void): () => void {
  const close = () => {
    bg.remove();
    onClose?.();
  };
  const bg = h(
    'div',
    { class: 'sheet-bg', onclick: (e: Event) => e.target === bg && close() },
    h('div', { class: 'sheet', role: 'dialog', 'aria-label': title },
      h('header', {}, h('h2', {}, title), h('button', { class: 'gbtn red close', onclick: close, 'aria-label': 'Đóng' }, '✕')),
      h('div', { class: 'body' }, ...body.filter((b): b is Node => b !== null)),
    ),
  );
  root.append(bg);
  return close;
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = () => resolve(inp.files?.[0] ?? null);
    inp.click();
  });
}
