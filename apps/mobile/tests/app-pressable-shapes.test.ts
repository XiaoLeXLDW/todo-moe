import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';
import { expect, it } from 'vitest';
import { projectsScreenStyles as project } from '../components/projects-screen/projects-screen.styles';
import { styles as editor } from '../components/task-edit/task-edit-modal.styles';
import { styles as capture } from '../components/quick-capture-sheet/quick-capture-sheet.styles';
import { styles as list } from '../components/task-list/task-list.styles';
import { styles as calendar } from '../components/views/calendar/calendar-view.styles';
import { styles as settings } from '../components/settings/settings.styles';
import { styles as inbox } from '../components/inbox-processing-modal.styles';

// AppPressable tests cover the runtime fallback, including style callbacks.
// Audit every JSX caller for overrides which could bypass that fallback.
it('keeps square feedback exclusive to full-width, clipped menu rows', () => {
  const invalid: string[] = [];
  let count = 0;
  for (const folder of ['app', 'components', 'contexts', 'moe']) {
    const root = join(__dirname, '..', folder);
    for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.tsx') || file.endsWith('.test.tsx')) continue;
      const source = readFileSync(join(root, file), 'utf8');
      if (!source.includes('AppPressable')) continue;
      const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visit = (node: ts.Node) => {
        if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === 'AppPressable') {
          count++;
          const props = node.attributes.properties;
          const attr = (name: string) => props.find((p): p is ts.JsxAttribute =>
            ts.isJsxAttribute(p) && p.name.getText() === name);
          const style = attr('style')?.initializer?.getText() ?? '';
          const shape = attr('pressShape')?.initializer?.getText().replace(/['"]/g, '') ?? 'auto';
          const overlay = attr('pressedColor')?.initializer?.getText();
          const menuRow = /styles\.(menuItem|projectOptionsRow|statusMenuItem|tokenSuggestionItem)\b/.test(style);
          const backdrop = style === '{StyleSheet.absoluteFill}';
          // An opaque surface color here would cover the row's text.
          if (!style || props.some(ts.isJsxSpreadAttribute) || attr('android_ripple')
            || (overlay && !/rgba\([^)]+,\s*0?\.\d+\)/.test(overlay))
            || /borderRadius:\s*0\b/.test(style)
            || (menuRow ? shape !== 'bleed' : backdrop ? shape !== 'none' : !['auto', 'pill'].includes(shape))) {
            invalid.push(`${file}:${tree.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(tree);
    }
  }
  expect(count).toBeGreaterThanOrEqual(387);
  expect(invalid).toEqual([]);
});

it('keeps independent icon actions centered in round targets', () => {
  for (const style of [
    project.folderAddButton, project.backButton, project.projectHeaderActionButton, project.sectionManagerCloseButton,
    capture.closeButton, list.bulkOrganizeCloseButton, calendar.composerCloseButton, editor.inlineIcon,
    settings.topBarBackButton, settings.manageRowAction,
  ]) {
    expect(style.width).toEqual(style.height);
    expect(style).toMatchObject({ borderRadius: 999, alignItems: 'center', justifyContent: 'center' });
  }
  expect({ ...inbox.headerActionButton, ...inbox.headerActionButtonLeft }).toMatchObject({
    minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 999,
  });
});

it('clips edge-to-edge menus and rounds inset picker and sort options', () => {
  for (const [container, row] of [
    [project.projectOptionsList, project.projectOptionsRow],
    [project.statusMenu, project.statusMenuItem],
    [editor.tokenSuggestionsMenu, editor.tokenSuggestionItem],
  ] as const) {
    expect(container.overflow).toBe('hidden');
    expect(container.borderRadius).toBeGreaterThan(0);
    expect(row.width).toBe('100%');
  }
  for (const option of [editor.pickerItem, capture.pickerRow, list.sortItem]) {
    expect(option.borderRadius).toBeGreaterThanOrEqual(12);
    expect(option.borderRadius).toBeLessThanOrEqual(14);
  }
});
