/**
 * Kho công trình của Xưởng.
 *
 * - Chạy trong Claude (artifact có kho dữ liệu): mỗi công trình là một tài liệu
 *   `landmarks/<id>`, cả team thấy và sửa chung, cập nhật trực tiếp.
 *   Ảnh tham khảo chung của một cụm nằm ở `clusters/<cụm>`.
 * - Chạy ở máy (npm run dev): lưu trong localStorage của trình duyệt.
 * Kho trống thì Xưởng mời nạp bản phác trong repo: worlds/hoalac/layers/landmarks.json.
 */
import { capability } from '../../world/src/platform/claude';
import { parseLandmark, parseLandmarksFile, type Landmark, type LandmarksFile } from '../../world/src/landmarks/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type SaveState = 'loading' | 'saved' | 'saving' | 'local' | 'error' | 'readonly' | 'offline';

const LOCAL_KEY = 'holaverse:studio:landmarks';
const LOCAL_CLUSTERS = 'holaverse:studio:clusters';
const WORLD = 'hoalac';
const okRef = (u: unknown): u is string => typeof u === 'string' && (u.startsWith('/_blob/') || u.startsWith('https://'));

export interface Meta {
  /** Ai sửa lần cuối (id người dùng) và lúc nào. */
  by?: string;
  at?: number;
}

export class LandmarkStore {
  private items = new Map<string, Landmark>();
  private meta = new Map<string, Meta>();
  private clusters = new Map<string, string[]>();
  private listeners: ((ids: string[] | null, remote: boolean) => void)[] = [];
  private db: any = null;
  private user: any = null;
  private dirty = new Set<string>();
  private deleted = new Set<string>();
  private dirtyClusters = new Set<string>();
  private timer = 0;
  private writing = false;
  private names = new Map<string, string>();
  uid: string | null = null;
  shared = false;
  canWrite = true;
  /** Người sửa được artifact (Editor, Owner). */
  canAdmin = false;
  state: SaveState = 'loading';
  onState?: () => void;

  list(): Landmark[] {
    return [...this.items.values()].sort((a, b) => a.cluster.localeCompare(b.cluster) || a.name.localeCompare(b.name, 'vi'));
  }

  get(id: string): Landmark | undefined {
    return this.items.get(id);
  }

  metaOf(id: string): Meta {
    return this.meta.get(id) ?? {};
  }

  nameOf(uid?: string): string {
    if (!uid) return '';
    if (uid === this.uid) return 'bạn';
    return this.names.get(uid) || 'một người trong team';
  }

  clusterRefs(cluster: string): string[] {
    return this.clusters.get(cluster) ?? [];
  }

  get size(): number {
    return this.items.size;
  }

  subscribe(fn: (ids: string[] | null, remote: boolean) => void) {
    this.listeners.push(fn);
  }

  private emit(ids: string[] | null, remote = false) {
    for (const fn of this.listeners) fn(ids, remote);
  }

  /** Mở kho: thử kho chung của Claude, không có thì dùng máy. */
  async open(): Promise<void> {
    this.db = await capability('db', 10000);
    this.user = await capability('user', 3000);
    if (this.db) {
      this.shared = true;
      try {
        this.uid = this.user ? await this.user.id() : null;
        const can = await this.user?.can?.('data.write');
        if (can === false) this.canWrite = false;
        this.canAdmin = !!(await this.user?.canEdit?.());
      } catch {
        /* giữ mặc định */
      }
      await this.openShared();
      return;
    }
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (raw) for (const lm of parseLandmarksFile(JSON.parse(raw), WORLD).landmarks) this.items.set(lm.id, lm);
      const rc = localStorage.getItem(LOCAL_CLUSTERS);
      if (rc) for (const [k, v] of Object.entries(JSON.parse(rc) as Record<string, unknown>)) if (Array.isArray(v)) this.clusters.set(k, v.filter(okRef));
    } catch {
      /* bỏ qua bản lưu hỏng */
    }
    this.setState('local');
    this.emit(null);
  }

  private async openShared() {
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = (s: SaveState) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.setState(s);
        this.emit(null);
        resolve();
      };
      const timer = window.setTimeout(() => finish('offline'), 10000);
      this.db.collection('landmarks').onSnapshot(
        (snap: any) => {
          const seen = new Set<string>();
          const changed: string[] = [];
          for (const d of snap.docs) {
            const id = String(d.id);
            seen.add(id);
            if (this.dirty.has(id)) continue; // mình đang có sửa chưa lưu: giữ bản của mình
            const body = d.data?.();
            if (!body || typeof body.json !== 'string') continue;
            try {
              const lm = parseLandmark(JSON.parse(body.json));
              if (!lm || lm.id !== id) continue;
              const old = this.items.get(id);
              if (!old || JSON.stringify(old) !== JSON.stringify(lm)) {
                this.items.set(id, lm);
                changed.push(id);
              }
              this.meta.set(id, { by: typeof body.by === 'string' ? body.by : undefined, at: Number(body.at) || undefined });
            } catch {
              /* tài liệu hỏng: bỏ qua */
            }
          }
          for (const id of [...this.items.keys()]) {
            if (!seen.has(id) && !this.dirty.has(id)) {
              this.items.delete(id);
              changed.push(id);
            }
          }
          if (snap.metadata?.fromCache && !done) return;
          void this.resolveNames();
          if (!done) finish(this.canWrite ? 'saved' : 'readonly');
          else if (changed.length) this.emit(changed, true);
        },
        (err: any) => {
          if (!done) finish('offline');
          else if (err?.code !== 'revoked') this.setState('offline');
        },
      );
      this.db.collection('clusters').onSnapshot(
        (snap: any) => {
          let any = false;
          for (const d of snap.docs) {
            const id = String(d.id);
            if (this.dirtyClusters.has(id)) continue;
            try {
              const refs = JSON.parse(String(d.data?.()?.refs ?? '[]'));
              if (Array.isArray(refs)) {
                this.clusters.set(id, refs.filter(okRef).slice(0, 24));
                any = true;
              }
            } catch {
              /* bỏ qua */
            }
          }
          if (any && done) this.emit(null, true);
        },
        () => undefined,
      );
    });
  }

  private async resolveNames() {
    const ids = [...new Set([...this.meta.values()].map((m) => m.by).filter((x): x is string => !!x && !this.names.has(x)))];
    if (!ids.length || !this.user?.profiles) return;
    try {
      const ps = await this.user.profiles(ids);
      for (const id of ids) this.names.set(id, ps?.[id]?.name || '');
    } catch {
      /* không có tên thì thôi */
    }
  }

  /** Nạp bản phác trong repo (thêm và ghi đè các công trình cùng mã). */
  async loadSeed(url: string): Promise<number> {
    const r = await fetch(url);
    const file = parseLandmarksFile(await r.json(), WORLD);
    for (const lm of file.landmarks) this.put(lm, false);
    this.emit(null);
    return file.landmarks.length;
  }

  /** Ghi một công trình (thêm mới hoặc thay). */
  put(lm: Landmark, emit = true) {
    lm.updatedAt = Date.now();
    this.items.set(lm.id, lm);
    this.meta.set(lm.id, { by: this.uid ?? undefined, at: lm.updatedAt });
    this.deleted.delete(lm.id);
    this.dirty.add(lm.id);
    if (emit) this.emit([lm.id]);
    this.schedule();
  }

  remove(id: string) {
    if (!this.items.delete(id)) return;
    this.deleted.add(id);
    this.dirty.add(id);
    this.emit([id]);
    this.schedule();
  }

  setClusterRefs(cluster: string, refs: string[]) {
    this.clusters.set(cluster, refs.filter(okRef).slice(0, 24));
    this.dirtyClusters.add(cluster);
    this.emit(null);
    this.schedule();
  }

  /** Thay toàn bộ kho bằng nội dung một file (nhập file). */
  replaceAll(file: LandmarksFile) {
    const keep = new Set(file.landmarks.map((l) => l.id));
    for (const id of [...this.items.keys()]) if (!keep.has(id)) this.remove(id);
    for (const lm of file.landmarks) this.put(lm, false);
    this.emit(null);
  }

  exportFile(): LandmarksFile {
    // Bỏ dấu thời gian để file trong repo ổn định giữa các lần xuất.
    const landmarks = this.list().map((l) => {
      const c = structuredClone(l);
      delete c.updatedAt;
      return c;
    });
    return { version: 1, world: WORLD, layer: 'landmarks', landmarks };
  }

  private schedule(ms = 600) {
    if (!this.shared) {
      // Lưu trên máy: ghi ngay, không cần chờ.
      void this.flush();
      return;
    }
    clearTimeout(this.timer);
    if (this.shared && this.canWrite) this.setState('saving');
    this.timer = window.setTimeout(() => void this.flush(), ms);
  }

  private saveLocal() {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(this.exportFile()));
      localStorage.setItem(LOCAL_CLUSTERS, JSON.stringify(Object.fromEntries(this.clusters)));
    } catch {
      /* trình duyệt chặn lưu: vẫn dùng được trong phiên này */
    }
  }

  private async flush() {
    if (!this.shared) {
      this.saveLocal();
      this.dirty.clear();
      this.deleted.clear();
      this.dirtyClusters.clear();
      return;
    }
    if (!this.canWrite) return;
    if (this.writing) {
      this.schedule(400);
      return;
    }
    this.writing = true;
    try {
      // Một lần ghi mỗi tài liệu, lần lượt.
      for (const id of [...this.dirty]) {
        const ref = this.db.doc(`landmarks/${id}`);
        if (this.deleted.has(id)) await ref.delete();
        else {
          const lm = this.items.get(id);
          if (lm) await ref.set({ json: JSON.stringify(lm), at: lm.updatedAt ?? Date.now(), name: lm.name, by: this.uid ?? '' });
        }
        this.dirty.delete(id);
        this.deleted.delete(id);
      }
      for (const c of [...this.dirtyClusters]) {
        await this.db.doc(`clusters/${c}`).set({ refs: JSON.stringify(this.clusters.get(c) ?? []), at: Date.now() });
        this.dirtyClusters.delete(c);
      }
      this.setState(this.dirty.size || this.dirtyClusters.size ? 'saving' : 'saved');
    } catch (err: any) {
      if (err?.code === 'permission_denied' || err?.code === 'not_granted' || err?.code === 'forbidden') {
        this.canWrite = false;
        this.setState('readonly');
      } else {
        this.setState('error');
        this.schedule(4000);
      }
    } finally {
      this.writing = false;
    }
  }

  /** Còn thay đổi chưa ghi xong. */
  get pending(): boolean {
    return this.dirty.size > 0 || this.dirtyClusters.size > 0;
  }

  private setState(s: SaveState) {
    this.state = s;
    this.onState?.();
  }
}
