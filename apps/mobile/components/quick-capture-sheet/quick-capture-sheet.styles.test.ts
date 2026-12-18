import { describe, expect, it } from 'vitest';

import { styles } from './quick-capture-sheet.styles';

const flattenStyle = (value: any): Record<string, unknown> => (
  Array.isArray(value)
    ? Object.assign({}, ...value.map(flattenStyle))
    : value
);

describe('quick capture sheet styles', () => {
  it('aligns both inputs with the circular recording target', () => {
    for (const field of [styles.input, styles.noteInput]) {
      expect(flattenStyle(field)).toMatchObject({ minHeight: 44, borderRadius: 16 });
    }
    expect(flattenStyle(styles.recordButton)).toMatchObject({ width: 44, height: 44, borderRadius: 22 });
  });
  it('keeps option chips wide enough before wrapping at large font settings', () => {
    expect(flattenStyle(styles.optionChip)).toMatchObject({
      flexBasis: 120,
      flexGrow: 1,
      flexShrink: 1,
    });
    expect(flattenStyle(styles.customDateButton)).toMatchObject({
      flexBasis: 120,
      flexGrow: 1,
      flexShrink: 1,
    });
    expect(flattenStyle(styles.optionText)).toMatchObject({
      textAlign: 'center',
    });
  });
});
