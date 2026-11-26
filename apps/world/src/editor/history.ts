/** Lịch sử hoàn tác / làm lại. Mỗi lệnh tự biết cách làm và cách đảo ngược. */
export interface Command {
  label: string;
  undo(): void;
  redo(): void;
}

export class History {
  private past: Command[] = [];
  private future: Command[] = [];
  onChange?: () => void;
  constructor(private limit = 200) {}

  /** Ghi một lệnh đã được thực hiện xong. */
  push(c: Command) {
    this.past.push(c);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
    this.onChange?.();
  }

  undo(): string | null {
    const c = this.past.pop();
    if (!c) return null;
    c.undo();
    this.future.push(c);
    this.onChange?.();
    return c.label;
  }

  redo(): string | null {
    const c = this.future.pop();
    if (!c) return null;
    c.redo();
    this.past.push(c);
    this.onChange?.();
    return c.label;
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  clear() {
    this.past = [];
    this.future = [];
    this.onChange?.();
  }
}
