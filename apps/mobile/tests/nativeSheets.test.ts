import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createNativeSheetStore} from '../src/nativeSheetStore.ts';

const file = ts.createSourceFile(
  'NativeSheet.tsx',
  readFileSync(new URL('../src/NativeSheet.tsx',import.meta.url),'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const code = ts.transpile(
  file.statements.filter(node=>!ts.isImportDeclaration(node)).map(node=>node.getText(file).replace(/^export (?:default )?/, '')).join('\n'),
  {target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React},
);
function harness(store=createNativeSheetStore<any>()) {
  let cursor=0,prevent=false,onPrevent:any,focused=true;
  const slots:any[]=[],effects:(()=>void)[]=[],cleanups=new Map<number,()=>void>(),actions:any[]=[],options:any[]=[];
  let state:any={key:'test-stack',index:0,routes:[{name:'expense',key:'form',params:{groupId:'g'}}]};
  const navigation = {
    setOptions:(value:any)=>{options.push(value);},
    getState:()=>state,
    isFocused:()=>focused,
    dispatch: (action:any) => {
      actions.push(action);
      if(action.type==='PUSH')state={...state,index:1,routes:[state.routes[0],{key:'overlay',name:'sheet',params:action.payload.params}]};
    },
    goBack:()=>{actions.push({type:'BACK'});state={...state,index:0,routes:state.routes.slice(0,1)};},
  };
  const effect = (fn:()=>void|(()=>void), deps?:any[]) => {
    const index=cursor++,previous=slots[index];
    if (!deps||!previous||deps.some((v,i)=>!Object.is(v,previous[i]))) {
      slots[index]=deps;
      effects.push(()=>{cleanups.get(index)?.();const cleanup=fn();if(cleanup)cleanups.set(index,cleanup);else cleanups.delete(index);});
    }
  };
  const env = {
    Platform:{OS:'android'},
    React:{createElement:(type:any,props:any,...children:any[])=>({type,props:props??{},children})},
    createContext:()=>({Provider:'Provider'}),
    createNativeSheetStore,
    Button:'Button', CloseDialogActions:'CloseDialogActions',
    useContext:()=>store,
    useNavigation:()=>navigation,
    useRoute:()=>state.routes[0],
    StackActions:{pop:(count:number)=>({type:'POP',payload:{count}}),push:(name:string,params:any)=>({type:'PUSH',payload:{name,params}})},
    useId:()=>':sheet:',
    useRef:(initial:any)=>slots[cursor++]??={current:initial},
    useState: (initial:any) => {
      const i=cursor++;
      if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;
      return[slots[i],(value:any)=>{slots[i]=value;}];
    },
    useEffect:effect,
    useLayoutEffect:effect,
    useSyncExternalStore:(_subscribe:any,snapshot:()=>any)=>snapshot(),
    usePreventRemove:(enabled:boolean,fn:any)=>{prevent=enabled;onPrevent=fn;},
  };
  const api = new Function(
    'env',
    `with(env){` +
    ` const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';` +
    `${code};return {NativeSheet,NativeSheetScreen};}`,
  )(env);
  return {
    store,
    actions,
    options,
    navigation,
    render:(name:'NativeSheet'|'NativeSheetScreen',props:any)=>{cursor=0;const tree=api[name](props);effects.splice(0).forEach(run=>run());return tree;},
    unmount:()=>{[...cleanups.values()].reverse().forEach(run=>run());cleanups.clear();},
    remove:(action:any)=>{if(prevent)onPrevent({data:{action}});else navigation.dispatch(action);},
    prevented:()=>prevent,
    focus:(value:boolean)=>{focused=value;},
    state:(value:any)=>{state=value;},
  };
}

test('controlled sheet content updates without pushing another route or moving form values into params', () => {
  const h=harness(),dismiss=()=>{},first={field:'12.50'},props={visible:false,disabled:false,onDismiss:dismiss,children:first};
  h.render('NativeSheet',props);
  assert.equal(h.actions.length,0);
  h.render('NativeSheet',{...props,visible:true});
  assert.equal(h.actions.length,1);
  assert.equal(h.store.get(':sheet:').children,first);
  assert.deepEqual(h.actions[0].payload.params,{groupId:'g',sheetId:':sheet:',ownerKey:'form'});
  const next={field:'37.50'};
  h.render('NativeSheet',{...props,visible:true,disabled:true,children:next});
  assert.equal(h.actions.length,1);
  assert.equal(h.store.get(':sheet:').children,next);
  assert.equal(h.store.get(':sheet:').disabled,true);
  h.render('NativeSheet',props);
  assert.equal(h.store.get(':sheet:'),undefined);
  assert.equal(h.actions.at(-1).type,'POP');
  assert.equal(h.actions.at(-1).source,'overlay');
  assert.equal(h.actions.at(-1).target,'test-stack');
  h.unmount();
});

test('native dismissal closes only its registered owner, and a removed owner cannot pop another screen', () => {
  const store=createNativeSheetStore<any>();
  let dismissed=0;
  store.set('id',{children:'fields',disabled:false,onDismiss:()=>dismissed++});
  const screen=harness(store);
  screen.render('NativeSheetScreen',{route:{params:{sheetId:'id'}},navigation:screen.navigation,blocked:false});
  screen.unmount();
  assert.equal(dismissed,1);
  assert.equal(store.get('id'),undefined);
  const owner=harness();
  owner.render('NativeSheet',{visible:true,disabled:false,onDismiss(){},children:'fields'});
  owner.state({index:0,routes:[{name:'home',key:'new-account'}]});
  owner.unmount();
  assert.equal(owner.actions.length,1,'no Back on a replacement route');
  assert.equal(owner.store.get(':sheet:'),undefined);
});

test('busy sheets block user dismissal and replay an app action only after the lock releases while focused', () => {
  for (const focused of [true,false]) {
    const h=harness(),props={route:{params:{sheetId:'id'}},navigation:h.navigation,blocked:false};
    h.store.set('id',{children:'fields',disabled:true,onDismiss(){}});
    h.render('NativeSheetScreen',props);
    assert.equal(h.prevented(),true);
    h.remove({type:'GO_BACK'});
    assert.equal(h.actions.length,0);
    const action={type:'POP',appNavigation:true};
    h.remove(action);
    h.render('NativeSheetScreen',props);
    assert.equal(h.actions.length,0);
    h.focus(focused);
    h.store.set('id',{children:'fields',disabled:false,onDismiss(){}});
    h.render('NativeSheetScreen',props);
    assert.equal(h.prevented(),false);
    assert.equal(h.actions.length,focused?1:0);
    if(focused)assert.equal(h.actions[0],action);
    h.unmount();
  }
});

test('split Done reserves feedback only for an empty selection and fades the error without shifting the actions', () => {
  const source = readFileSync(new URL('../src/SheetActions.tsx', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  let attempted = false, dismissals = 0, motionEnabled = true;
  const motion: [number, boolean][] = [];
  const render = new Function('env', `with(env){${code}; return SheetActions;}`)({
    React: { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }) },
    Button: 'Button', DialogActions: 'DialogActions', ErrorText: 'ErrorText', View: 'View', Animated: { View: 'AnimatedView' }, pageGutter: 16,
    useUI: () => ({ motion: { enabled: motionEnabled } }),
    useMotionValue: (target: number, enabled: boolean) => { motion.push([target, enabled]); return target; },
    useState: () => [attempted, (value: boolean) => { attempted = value; }],
  });
  const actions = (count: number, requireSelection = true) => render({
    count, requireSelection, disabled: false, onDone: () => dismissals++,
  }).children;
  const [empty, row] = actions(0);
  assert.equal(row.type, 'DialogActions');
  const [done] = row.children;
  assert.equal(empty.type, 'AnimatedView');
  assert.equal(empty.props['aria-hidden'], true);
  assert.equal(empty.props.style.opacity, 0);
  assert.equal(empty.children[0].type, 'ErrorText');
  assert.equal(empty.children[0].props.animate, false);
  assert.deepEqual(empty.children[0].children, ['Choose at least one person.']);
  assert.equal(done.props.title, 'Done');
  assert.ok(!done.props.disabled);
  done.props.onPress();
  assert.equal(dismissals, 0);
  assert.equal(actions(0)[0].props['aria-hidden'], false);
  assert.deepEqual(motion.at(-1), [1, true]);
  motionEnabled = false;
  assert.equal(actions(1)[0], false);
  assert.deepEqual(motion.at(-1), [0, false]);
  assert.equal(actions(1, false)[0], false);
  actions(1)[1].children[0].props.onPress();
  assert.equal(dismissals, 1);
  for (const file of ['BottomSheet.tsx', 'BottomSheet.web.tsx']) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.match(source, /<SheetHeader/);
    assert.ok(source.indexOf('<SheetActions') > source.indexOf('<SheetHeader'));
  }
});

test('native Back notifies the form once and owner cleanup cannot issue a second pop from stale state', () => {
  const store=createNativeSheetStore<any>(),owner=harness(store),screen=harness(store);
  let dismissed=0;
  const props={visible:true,disabled:false,onDismiss:()=>dismissed++,children:'fields'};
  owner.render('NativeSheet',props);
  screen.render('NativeSheetScreen',{route:{params:{sheetId:':sheet:'}},navigation:screen.navigation,blocked:false});
  screen.unmount();
  assert.equal(dismissed,1);
  owner.render('NativeSheet',{...props,visible:false});
  assert.equal(owner.actions.length,1,'only the original push, even when owner getState still contains the removed sheet');
  owner.unmount();
});

test('iOS uses a 24pt sheet mask within the full-screen modal and compensates for the safe-area top with the keyboard', () => {
  const input = new URL('../src/BottomSheet.tsx', import.meta.url);
  const source = readFileSync(input, 'utf8').replace(/^import .*$/gm, '').replace(/^export default /gm, '');
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  let top = 47;
  const env = {
    Button: 'Button', pageGutter: 16, SheetHeader: 'SheetHeader', SheetActions: 'SheetActions',
    sheetHandle: { width: 36, height: 4 }, ScrollPrefetch: { Provider: 'Provider' },
    RaisedListSurface: { Provider: 'RaisedListSurface' },
    useRef: (current: unknown) => ({ current }), useState: (initial: () => unknown) => [initial()],
    React: { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }) },
    Platform: { OS: 'ios' }, Modal: 'Modal', useDialogRegistration() {}, KeyboardAvoidingView: 'KeyboardAvoidingView',
    DialogScrollEdge: 'DialogScrollEdge', useDialogScrollMetrics: () => ({}), useDialogScrollEdge: () => ({ clipped: false }),
    ScrollView: 'ScrollView', View: 'View', RowGroup: 'RowGroup', LoadingOverlay: 'LoadingOverlay', radii: { sheet: 24 },
    StyleSheet: { create: (styles: any) => styles, absoluteFill: {} },
    PanResponder: { create: (handlers: unknown) => ({ panHandlers: handlers }) },
    useSafeAreaInsets: () => ({ top, bottom: 34, left: 0, right: 0 }),
    useWindowDimensions: () => ({ height: 844 }),
    useUI: () => ({ palette: { scrim: 'scrim' }, motion: { enabled: false } }),
  };
  const component = new Function('env', `with(env){${code};return Sheet;}`)(env);
  let dismissed = 0;
  const render = (disabled = false) => component({ visible: true, disabled, onDismiss: () => dismissed++, children: 'fields' });
  const nodes = (value: any): any[] => Array.isArray(value) ? value.flatMap(nodes)
    : value && typeof value === 'object' ? [value, ...nodes(value.children)] : [];
  const tree = render();
  assert.equal(tree.props.presentationStyle, 'overFullScreen');
  assert.equal(tree.props.transparent, true);
  const viewport = tree.children[1];
  const sheet = viewport.children[0].props.style;
  assert.equal(sheet[0].borderTopLeftRadius, 24);
  assert.equal(sheet[0].borderTopRightRadius, 24);
  assert.equal(sheet[0].flexShrink, 1);
  assert.equal(viewport.props.style[0].justifyContent, 'flex-end');
  assert.equal(viewport.props.style[1].marginTop, 47);
  assert.equal(viewport.props.behavior, 'padding');
  assert.equal(tree.children[0].props.style[1].backgroundColor, 'scrim');
  assert.equal(nodes(tree).find(node => node.type === 'SheetHeader').props.onDone, undefined);
  assert.ok(nodes(tree).find(node => node.type === 'SheetActions'));
  nodes(tree).find(node => node.props.onPanResponderRelease).props.onPanResponderRelease(null, { dy: 64, vy: 0 });
  assert.equal(dismissed, 1);
  top = 0;
  assert.equal(render().children[1].props.style[1].marginTop, 0);
  render(true).props.onRequestClose();
  assert.equal(dismissed, 1, 'a busy sheet stays open');
});
