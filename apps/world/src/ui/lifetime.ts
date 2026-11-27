/**
 * Vòng đời của một khu đang mở. Mọi trình nghe sự kiện gắn vào window đăng ký
 * với `lifetime()`; khi đổi khu thì `endLifetime()` gỡ hết một lượt.
 */
let ctl = new AbortController();

export function lifetime(): AbortSignal {
  return ctl.signal;
}

export function endLifetime() {
  ctl.abort();
  ctl = new AbortController();
}
