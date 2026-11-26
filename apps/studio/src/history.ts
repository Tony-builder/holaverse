/**
 * Hoàn tác / làm lại trong Xưởng. Mỗi bước giữ bản trước và bản sau của
 * MỘT công trình (null = chưa có / đã xoá). Các sửa liền nhau cùng một ô
 * (ví dụ bấm mũi tên số tầng liên tục) được gộp thành một bước.
 */
import type { Landmark } from '../../world/src/landmarks/types';

export interface Step {
  id: string;
  before: Landmark | null;
  after: Landmark | null;
  label: string;
  key?: string;
  at: number;
}

export class History {
  private undoStack: Step[] = [];
  private redoStack: Step[] = [];
  onChange?: () => void;

  push(step: Omit<Step, 'at'>) {
    const last = this.undoStack[this.undoStack.length - 1];
    const now = Date.now();
    if (last && step.key && last.key === step.key && last.id === step.id && now - last.at < 1500) {
      last.after = step.after;
      last.at = now;
    } else {
      this.undoStack.push({ ...step, at: now });
      if (this.undoStack.length > 200) this.undoStack.shift();
    }
    this.redoStack = [];
    this.onChange?.();
  }

  undo(): Step | undefined {
    const s = this.undoStack.pop();
    if (s) this.redoStack.push(s);
    this.onChange?.();
    return s;
  }

  redo(): Step | undefined {
    const s = this.redoStack.pop();
    if (s) this.undoStack.push(s);
    this.onChange?.();
    return s;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  peekUndo(): string | undefined {
    return this.undoStack[this.undoStack.length - 1]?.label;
  }

  peekRedo(): string | undefined {
    return this.redoStack[this.redoStack.length - 1]?.label;
  }
}
