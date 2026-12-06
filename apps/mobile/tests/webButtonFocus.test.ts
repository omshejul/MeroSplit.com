import test from 'node:test';
import assert from 'node:assert/strict';
import { componentSource } from './sourceHarness.ts';
import ts from 'typescript';
function button(extra: Record<string, any> = {}) {
  let focused=false;
  const React={forwardRef:(fn:any)=>fn,createElement:(type:any,props:any,...children:any[])=>({type,props,children})};
  const render = new Function(
    'env',
    `with(env){${ts.transpile(componentSource('src/Button.tsx'),{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React})};return Button;}`,
  )({
    React,
    useState:()=>[focused,(value:boolean)=>focused=value],
    usePressFeedback:()=>({onPressIn(){},onPressOut(){}}),
    useUI:()=>({palette:{accent:'accent'},ui:{},dark:false}),
    radii:{pill:999},
    Platform:{OS:'web'},
    Pressable:'Pressable',
    View:'View',
    Text:'Text',
    tapHaptic(){},
    ...extra,
  });
  return (props: Record<string, any> = {})=>render({title:'Activity',...props},null);
}
test('mouse focus is quiet; keyboard focus stays visible and pointer use clears it',()=>{
 const render=button();let tree=render();
 tree.props.onFocus({currentTarget:{matches:()=>false}});
 assert.ok(!render().props.style({pressed:false}).some((s:any)=>s?.outlineWidth===2));
 tree.props.onFocus({currentTarget:{matches:(selector:string)=>selector===':focus-visible'}});
 assert.ok(render().props.style({pressed:false}).some((s:any)=>s?.outlineWidth===2));
 render().props.onPointerDown({});
 assert.ok(!render().props.style({pressed:false}).some((s:any)=>s?.outlineWidth===2));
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
