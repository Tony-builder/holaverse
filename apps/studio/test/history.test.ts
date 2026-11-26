import { describe, expect, it } from 'vitest';
import { History } from '../src/history';
import { defaultPart, type Landmark } from '../../world/src/landmarks/types';

const lm = (floors: number): Landmark => ({
  id: 'a', name: 'A', cluster: 'fpt', replaces: [], origin: { x: 0, y: 0 }, rot: 0, status: 'draft', parts: [defaultPart({ id: 'p', floors })],
});

describe('History', () => {
  it('hoàn tác và làm lại theo thứ tự', () => {
    const h = new History();
    h.push({ id: 'a', before: lm(1), after: lm(2), label: 'x' });
    h.push({ id: 'a', before: lm(2), after: lm(3), label: 'y' });
    expect(h.undo()?.before?.parts[0].floors).toBe(2);
    expect(h.undo()?.before?.parts[0].floors).toBe(1);
    expect(h.canUndo).toBe(false);
    expect(h.redo()?.after?.parts[0].floors).toBe(2);
  });

  it('gộp các sửa liền nhau cùng một ô thành một bước', () => {
    const h = new History();
    h.push({ id: 'a', before: lm(1), after: lm(2), label: 'tầng', key: 'p:floors' });
    h.push({ id: 'a', before: lm(2), after: lm(3), label: 'tầng', key: 'p:floors' });
    h.push({ id: 'a', before: lm(3), after: lm(4), label: 'tầng', key: 'p:floors' });
    const s = h.undo();
    expect(s?.before?.parts[0].floors).toBe(1);
    expect(s?.after?.parts[0].floors).toBe(4);
    expect(h.canUndo).toBe(false);
  });

  it('sửa mới thì xoá nhánh làm lại', () => {
    const h = new History();
    h.push({ id: 'a', before: lm(1), after: lm(2), label: 'x' });
    h.undo();
    expect(h.canRedo).toBe(true);
    h.push({ id: 'a', before: lm(1), after: lm(5), label: 'z' });
    expect(h.canRedo).toBe(false);
  });
});
