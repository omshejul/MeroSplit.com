import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const read=(name:string)=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=ts.createSourceFile('nav.tsx',read('src/AppNavigation.tsx'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function component(name:string,os:string){
 const fn=source.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name)!;
 const React={createElement:(type:any,props:any,...children:any[])=>({type,props:props??{},children})};
 const styles:any={floating:{position:'absolute',bottom:0,paddingBottom:16},floatingContent:{},tabs:{},title:{}};
 const code = ts.transpile(fn.getText(source), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }).replace('export ', '');
 const env = withSharedUI({
  React, Platform: { OS: os }, View: 'View', SafeAreaView: 'SafeAreaView', BottomSafeArea: 'BottomSafeArea',
  Button: 'Button', AddActionButton: 'AddActionButton', TabBarSurface: 'TabBarSurface', TabButton: 'TabButton',
  tabs: [], styles, pageWidthStyle: {}, Animated: { View: 'View' }, useMotionValue: () => 1,
  initialTabBarHeight: 65, useState: (value: number) => [value, () => {}],
  useUI: () => ({ palette: {}, motion: { enabled: false } }),
 });
 return new Function('env', 'with(env){' + code + ';return ' + name + ';}')(env);
}
test('only sticky controls consume the iOS bottom inset, with unchanged Android/web placement',()=>{
 for(const os of ['ios','android','web']){
  const floating=component('AddBillButton',os)({disabled:false,onPress(){}}),tabs=component('AppTabs',os)({selected:'Groups',busy:false,onSelect(){}});
  assert.equal(floating.children[0].children[0].type,'AddActionButton');assert.equal(floating.children[0].children[0].props.title,'Add bill');
  assert.equal(floating.type,'BottomSafeArea');assert.equal(tabs.type,'BottomSafeArea');
  assert.equal(floating.props.style.bottom,0);assert.equal(floating.props.style.paddingBottom,16);assert.equal(floating.props.pointerEvents,'box-none');
 }
});
test('all full-page iOS scrollers request UIKit safe content insets instead of clipping their viewport',()=>{
 for (const file of [
   'GroupScreen', 'ActivityScreen', 'BillVersionHistory', 'SignInLayout', 'GroupJoinDialog', 'EmailLinkScreens',
 ]) assert.match(read(`src/${file}.tsx`), /contentInsetAdjustmentBehavior\s*=\s*["']automatic["']/, file);
 assert.match(read('src/app/renderAppScroll.tsx'),/contentInsetAdjustmentBehavior=\{Platform.OS === 'ios' \? 'automatic' : undefined\}/);
 assert.match(read('src/BillChatScreen.tsx'),/<BottomSafeArea/,'chat composer owns its inset below the list');
});

test('bottom controls drop the home-indicator inset with the iOS keyboard, then restore it', () => {
  const source = read('src/BottomSafeArea.tsx')
    .replace(/^import .*$/gm, '')
    .replace('export default ', '');
  const React = { createElement: (type: any, props: any) => ({ type, props }) };
  for (const os of ['ios', 'android', 'web']) {
    let visible = false;
    const listeners: any = {};
    let cleanup: any;
    const render = new Function(
      'env',
      `with(env){${ts.transpile(source, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })};return BottomSafeArea;}`,
    )(
      withSharedUI({
        React,
        SafeAreaView: 'SafeAreaView',
        Platform: { OS: os },
        Keyboard: {
          isVisible: () => false,
          scheduleLayoutAnimation() {},
          addListener: (name: string, fn: any) => {
            listeners[name] = fn;
            return {
              remove() {
                delete listeners[name];
              },
            };
          },
        },
        useState: () => [visible, (v: boolean) => (visible = v)],
        useEffect: (fn: any) => {
          cleanup = fn();
        },
      }),
    );
    assert.deepEqual(render({}).props.edges, os === 'ios' ? ['bottom'] : []);
    if (os === 'ios') {
      listeners.keyboardWillShow({ endCoordinates: { height: 328 } });
      assert.deepEqual(render({}).props.edges, []);
      listeners.keyboardWillHide({ endCoordinates: { height: 0 } });
      assert.deepEqual(render({}).props.edges, ['bottom']);
      cleanup();
      assert.deepEqual(Object.keys(listeners), []);
    } else assert.deepEqual(Object.keys(listeners), []);
  }
});
