import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
const layer = (css: string, selector: string) => {
  const zIndex = css.split(selector)[1]?.split('}')[0].match(/z-index:\s*(\d+)/)?.[1];
  assert.ok(zIndex, `Missing z-index for ${selector}`);
  return Number(zIndex);
};

test('shared dialogs use a nested Base UI portal above the web sheet viewport', () => {
  assert.match(source('KeyboardDialog.tsx'), /import Modal from '\.\/DialogModal'/);
  assert.match(source('DialogModal.tsx'), /export \{ Modal as default \} from 'react-native'/);
  assert.match(source('BottomSheet.web.tsx'), /<SheetDialogContext.Provider value>[\s\S]*\{children\}[\s\S]*<\/SheetDialogContext.Provider>/);
  assert.match(source('DialogModal.web.tsx'), /<Dialog.Portal>\s*<Dialog.Popup className="mero-sheet-dialog"/);
  assert.ok(layer(source('dialogModal.css'), '.mero-sheet-dialog') > layer(source('bottomSheet.css'), '.mero-sheet-viewport'));
});

test('web sheets suppress the shell outline while leaving the shared control focus ring in place', () => {
  const css = source('webFocus.css');
  assert.match(css, /:is\(\.mero-sheet-popup, \.mero-sheet-dialog\):focus-visible\s*{\s*outline: none !important;/);
  assert.match(css, /^:focus-visible\s*{\s*outline: 2px solid/m);
  assert.match(source('BottomSheet.web.tsx'), /<Drawer.Popup\s+className="mero-sheet-popup"/);
});
