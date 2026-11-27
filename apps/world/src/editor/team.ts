/**
 * Bản nháp chung của team khi bản đồ chạy trong Claude (artifact có kho dữ liệu).
 *
 * Mỗi người một tài liệu `edits/<id>` (khu: `edits_<khu>/<id>`) chứa bản nháp của mình; ai cũng đọc được
 * của người khác, chỉ ghi được của mình (chủ artifact và Editor dọn được tất cả).
 * Trang gộp bản nháp của mọi người thành một lớp nằm giữa edits.json của repo
 * và bản nháp của mình, nên ai mở bản đồ cũng thấy việc cả team đang làm.
 * Chạy ngoài Claude thì lớp này tắt, app chỉ dùng localStorage.
 */
import type { WorldModel } from '../world/model';
import { countEdits, emptyEdits, mergeEdits, parseEdits, type EditsFile } from '../world/edits';
import { capability } from '../platform/claude';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Member {
  id: string;
  at: number;
  n: number;
  edits: EditsFile;
}

const MAX_DOC = 240 * 1024;

async function encode(json: string): Promise<{ data: string; z?: 1 }> {
  if (json.length < 100 * 1024 || typeof CompressionStream === 'undefined') return { data: json };
  const s = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = new Uint8Array(await new Response(s).arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { data: btoa(bin), z: 1 };
}

async function decode(data: string, z?: unknown): Promise<string> {
  if (!z) return data;
  const bin = atob(data);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(s).text();
}

export class TeamSync {
  enabled = false;
  uid: string | null = null;
  canWrite = true;
  canTidy = false;
  members: Member[] = [];
  status = '';
  onStatus?: () => void;
  private db: any = null;
  private user: any = null;
  private lastShared = '';
  private lastPushed = '';
  private pushTimer = 0;
  private pushing = false;
  private names = new Map<string, string>();
  private unsub: unknown = null;
  private disposed = false;

  constructor(private world: WorldModel, private onRemoteMine: (e: EditsFile) => void) {}

  async start() {
    this.db = await capability('db');
    this.user = await capability('user');
    if (!this.db || !this.user) return;
    try {
      this.uid = await this.user.id();
    } catch {
      this.uid = null;
    }
    if (!this.uid) return;
    this.enabled = true;
    try {
      const can = await this.user.can?.('data.write');
      if (can === false) this.canWrite = false;
      this.canTidy = !!(await this.user.canEdit?.());
    } catch {
      /* giữ mặc định */
    }
    this.setStatus('Đang tải bản nháp chung…');
    const timer = window.setTimeout(() => this.setStatus('Chưa kết nối được bản nháp chung'), 10000);
    let first = true;
    this.unsub = this.db.collection(this.col).onSnapshot(
      async (snap: any) => {
        if (!snap.metadata?.fromCache) clearTimeout(timer);
        const list: Member[] = [];
        for (const d of snap.docs) {
          const body = d.data?.();
          if (!body || typeof body.data !== 'string') continue;
          try {
            const e = parseEdits(JSON.parse(await decode(body.data, body.z)), this.world.meta.id);
            list.push({ id: d.id, at: Number(body.at) || 0, n: countEdits(e), edits: e });
          } catch {
            /* bỏ tài liệu hỏng */
          }
        }
        this.members = list.sort((a, b) => a.at - b.at);
        const mine = list.find((m) => m.id === this.uid);
        if (first && mine && !countEdits(this.world.exportDraft())) this.onRemoteMine(mine.edits);
        first = false;
        this.applyOthers();
        await this.resolveNames();
        this.setStatus('');
      },
      (err: any) => {
        clearTimeout(timer);
        this.setStatus(err?.code === 'revoked' ? '' : 'Mất kết nối bản nháp chung');
      },
    );
  }

  private applyOthers() {
    const { cols, rows } = this.world;
    let acc = emptyEdits(this.world.meta.id);
    for (const m of this.members) if (m.id !== this.uid) acc = mergeEdits(acc, m.edits, cols, rows);
    const key = JSON.stringify(acc);
    if (key === this.lastShared) return;
    this.lastShared = key;
    this.world.setShared(countEdits(acc) ? acc : null);
  }

  private async resolveNames() {
    try {
      const ids = this.members.map((m) => m.id);
      const ps = await this.user.profiles?.(ids);
      if (ps) for (const id of ids) this.names.set(id, ps[id]?.name || '');
    } catch {
      /* không có tên thì thôi */
    }
  }

  nameOf(id: string): string {
    if (id === this.uid) return 'Bạn';
    return this.names.get(id) || 'Thành viên';
  }

  /** Gọi khi bản nháp của mình đổi; gom lại rồi ghi một lần. */
  schedulePush() {
    if (this.disposed) return;
    if (!this.enabled || !this.canWrite) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = window.setTimeout(() => this.push(), 1500);
  }

  /** Ngừng nghe kho dữ liệu (khi đổi khu). */
  dispose() {
    this.disposed = true;
    clearTimeout(this.pushTimer);
    if (typeof this.unsub === 'function') (this.unsub as () => void)();
  }

  /** Đẩy ngay bản nháp còn chờ (trước khi rời trang hoặc đổi khu). */
  async flush() {
    if (!this.enabled || !this.canWrite) return;
    clearTimeout(this.pushTimer);
    await this.push();
  }

  /** Tài liệu bản nháp của mỗi người: bản đồ Hòa Lạc đầy đủ dùng `edits`, mỗi khu một bộ riêng. */
  private get col(): string {
    const id = this.world.meta.id;
    return id === 'hoalac' ? 'edits' : `edits_${id}`;
  }

  private async push() {
    if (this.pushing) {
      this.schedulePush();
      return;
    }
    const draft = this.world.exportDraft();
    const json = JSON.stringify(draft);
    if (json === this.lastPushed) return;
    this.pushing = true;
    try {
      const ref = this.db.doc(`${this.col}/${this.uid}`);
      if (!countEdits(draft)) await ref.delete();
      else {
        const enc = await encode(json);
        if (enc.data.length > MAX_DOC) {
          this.setStatus('Bản nháp quá lớn để chia sẻ trực tiếp: hãy Lưu file');
          return;
        }
        await ref.set({ at: Date.now(), n: countEdits(draft), ...enc });
      }
      this.lastPushed = json;
      this.setStatus('');
    } catch (err: any) {
      if (err?.code === 'invalid_argument') {
        this.canWrite = false;
        this.setStatus('Bạn chỉ có quyền xem bản nháp chung');
      } else this.setStatus('Chưa lưu được lên bản nháp chung, sẽ thử lại');
      if (this.canWrite) this.schedulePush();
    } finally {
      this.pushing = false;
    }
  }

  /** Xoá toàn bộ bản nháp chung (sau khi đã đưa vào repo). Chỉ chủ hoặc Editor. */
  async clearAll(): Promise<boolean> {
    if (!this.enabled) return false;
    try {
      for (const m of this.members) await this.db.doc(`${this.col}/${m.id}`).delete();
      this.lastPushed = '';
      return true;
    } catch {
      return false;
    }
  }

  summary(): string {
    if (!this.enabled) return '';
    const others = this.members.filter((m) => m.id !== this.uid && m.n > 0);
    if (!others.length) return '👥 Chưa ai khác có bản nháp';
    const total = others.reduce((s, m) => s + m.n, 0);
    return `👥 ${others.length} người khác · ${total.toLocaleString('vi-VN')} thay đổi`;
  }

  private setStatus(s: string) {
    this.status = s;
    this.onStatus?.();
  }
}
