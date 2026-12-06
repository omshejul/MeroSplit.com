import test from 'node:test';
import assert from 'node:assert/strict';
import { componentSource } from './sourceHarness.ts';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
function button(extra: Record<string, any> = {}){
 const React = {
   forwardRef: (fn: any) => fn,
   createElement: (type: any, props: any, ...children: any[]) => ({ type, props, children }),
 };
 const code = ts.transpile(componentSource('src/Button.tsx'), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
 const render = new Function('env', `with (env) {${code}; return Button;}`)({
   React, useUI: () => ({ palette: { accent: 'accent' }, ui: {} }),
   radii: { pill: 999 }, Platform: { OS: 'web' }, Pressable: 'Pressable', View: 'View', Text: 'Text', tapHaptic() {}, ...extra,
 });
 return (props: Record<string, any> = {}) => render({ title: 'Activity', ...props }, null);
}
test('web focus uses the themed keyboard outline, and attachments opt in to an inset ring', () => {
 const css = readFileSync(new URL('../src/webFocus.css', import.meta.url), 'utf8');
 assert.match(css, /:focus:not\(:focus-visible\)\s*{[^}]*outline: none/);
 assert.match(css, /:focus-visible\s*{[^}]*outline: 2px solid var\(--mero-focus-accent,/);
 assert.match(css, /\[data-focus-inset\]\):focus-visible\s*{[^}]*outline-offset: -2px/);
 assert.deepEqual(button()({ focusRingInset: true }).props.dataSet, { focusInset: '' });
 assert.equal(button({ Platform: { OS: 'ios' } })({ focusRingInset: true }).props.dataSet, undefined);
});

test('shared buttons give one haptic on completed actions, never on touch-down or disabled taps', () => {
 const calls: string[] = [], emit = (value: string) => calls.push(value), render = button({ tapHaptic: () => emit('haptic') });
 const tree = render({ onPress: () => emit('action') });
 tree.props.onPressIn({}); tree.props.onPressOut({}); assert.deepEqual(calls, []);
 tree.props.onPress({}); assert.deepEqual(calls, ['haptic', 'action']);
 render({ disabled: true, onPress: () => emit('disabled') }).props.onPress({});
 render().props.onPress({}); assert.deepEqual(calls, ['haptic', 'action']);
});

test('shared button sizes stay pill-shaped with a uniform opacity while pressed', () => {
 const render = button();
 for (const [size, height] of [['large', 52], ['regular', 44], ['small', 32]] as const) {
   const style = Object.assign({}, ...render({ size }).props.style({ pressed: true }).filter(Boolean));
   assert.equal(style.minHeight, height);
   assert.equal(style.borderRadius, 999);
   assert.equal(style.opacity, 0.65);
 }
});
