/**
 * Kết nối với các khả năng của trang khi chạy trong Claude (artifact):
 * lưu file ra máy, kho dữ liệu chung của team, và biết ai đang xem.
 * Chạy ở nơi khác (npm run dev, GitHub Pages) thì mọi thứ trả về null
 * và app tự dùng cách thường (tải file trực tiếp, localStorage).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Use = (name: string) => Promise<any>;

function claudeUse(): Use | null {
  const c = (window as unknown as { claude?: { use?: Use } }).claude;
  return c && typeof c.use === 'function' ? c.use.bind(c) : null;
}

/** Lấy một khả năng, chờ tối đa `ms`; không có thì null. */
export async function capability<T = any>(name: string, ms = 10000): Promise<T | null> {
  // window.claude có thể được gắn sau khi trang chạy; chờ một lúc.
  const t0 = performance.now();
  let use = claudeUse();
  while (!use && performance.now() - t0 < 1500) {
    await new Promise((r) => setTimeout(r, 100));
    use = claudeUse();
  }
  if (!use) return null;
  try {
    return await Promise.race([use(name), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
  } catch {
    return null;
  }
}

/** Lưu file: dùng khả năng `downloads` nếu có, không thì thẻ <a download>. */
export async function saveFile(filename: string, data: string | Blob, type = 'application/json'): Promise<boolean> {
  const dl = await capability<{ save(o: { filename: string; data: string | Blob }): Promise<unknown> }>('downloads', 3000);
  if (dl) {
    try {
      await dl.save({ filename, data });
      return true;
    } catch {
      return false;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  a.download = filename;
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
  return true;
}

export function inClaude(): boolean {
  return claudeUse() !== null;
}
