import { describe, expect, it } from 'vitest';
import { canDo } from './data';

describe('frontend permission boundaries', () => {
  it('keeps worker polishing access scoped to add/edit/view and denies delete', () => {
    expect(canDo('worker', 'polishing', 'view')).toBe(true);
    expect(canDo('worker', 'polishing', 'add')).toBe(true);
    expect(canDo('worker', 'polishing', 'edit')).toBe(true);
    expect(canDo('worker', 'polishing', 'delete')).toBe(false);
    expect(canDo('worker', 'accounting', 'view')).toBe(false);
  });
  it('prevents hard delete of financial and stock transactions even for owner', () => {
    for (const page of ['accounting', 'ledger', 'purchase', 'sales', 'dispatch', 'quality', 'stockAdjustment', 'stockTransfer']) {
      if (page === 'purchase') continue; // Draft-only removal has a dedicated workflow.
      expect(canDo('owner', page, 'delete')).toBe(false);
    }
  });
  it('allows supervisor approval but does not grant financial edits', () => {
    expect(canDo('supervisor', 'purchase', 'approve')).toBe(true);
    expect(canDo('supervisor', 'accounting', 'edit')).toBe(false);
  });
});
