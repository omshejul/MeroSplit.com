import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

function fixture(name:string) {
  let cursor=0;
  const slots:any[]=[],effects:(()=>void)[]=[],animations:any[]=[];
  const hooks = {
    useState(initial:any) {
      const i=cursor++;
      slots[i]??={value:typeof initial==='function'?initial():initial};
      return [slots[i].value,(v:any)=>slots[i].value=typeof v==='function'?v(slots[i].value):v];
    },
    useRef(initial:any){const i=cursor++;return slots[i]??={current:initial};},
    useEffect(fn:()=>any, deps:any[]) {
      const i=cursor++;
      if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j]))effects.push(()=>{slots[i]?.cleanup?.();slots[i]={deps,cleanup:fn()};});
    },
  };
  class Value {
    value:number;
    constructor(v:number){this.value=v;}
    setValue(v:number){this.value=v;}
    stopAnimation(){}
    interpolate(config:any){return{value:this,config};}
  }
  const Animated = {
    Value,
    timing(value:Value, config:any) {
      const a = {
        value,
        config,
        stopped:false,
        done:undefined as any,
        start(done?:any){a.done=done;animations.push(a);},
        stop(){a.stopped=true;a.done?.({finished:false});},
      };
      return a;
    },
  };
  const exports:any={};
  runInNewContext(
    ts.transpile(readFileSync(new URL('../src/usePickerTransition.ts',import.meta.url),'utf8'),{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}),
    {exports,require:(id:string)=>id==='react'?hooks:{Animated,Easing:{out:(v:any)=>v,cubic:'cubic'},Platform:{OS:'ios'}}},
  );
  return {
    animations,
    render(...args:any[]){cursor=0;const result=exports[name](...args);effects.splice(0).forEach(fn=>fn());return result;},
    finish(i=animations.length-1){const a=animations[i];a.value.setValue(a.config.toValue);a.done?.({finished:true});},
    unmount(){slots.forEach(s=>s?.cleanup?.());},
  };
}

test('picker selection panel stays mounted until its own animation completes', () => {
  const h=fixture('usePickerTransition');
  assert.equal(h.render(false,true).present,false);
  h.render(true,true);
  let state=h.render(true,true);
  assert.equal(state.present,true);
  assert.equal(h.animations.at(-1).config.duration,180);
  assert.equal(h.animations.at(-1).config.useNativeDriver,true);
  h.finish();
  state=h.render(false,true);
  assert.equal(state.present,true);
  assert.equal(h.animations.at(-1).config.duration,140);
  h.finish();
  assert.equal(h.render(false,true).present,false);
  h.unmount();
});
test('rapid reopen ignores a stale exit completion and cancels the old animation', () => {
  const h=fixture('usePickerTransition');
  h.render(true,true);
  h.finish();
  h.render(false,true);
  const exit=h.animations.at(-1);
  h.render(true,true);
  assert.equal(exit.stopped,true);
  exit.done({finished:true});
  assert.equal(h.render(true,true).present,true);
  h.finish();
  assert.equal(h.render(true,true).opacity.value,1);
  h.unmount();
});
test('reduced motion presents the opaque panel and closes immediately without a tween', () => {
  const h=fixture('usePickerTransition');
  h.render(false,false);
  h.render(true,false);
  const open=h.render(true,false);
  assert.equal(open.present,true);
  assert.equal(open.opacity.value,1);
  assert.equal(open.translateY,0);
  h.render(false,false);
  assert.equal(h.render(false,false).present,false);
  assert.equal(h.animations.length,0);
  h.unmount();
});
test('picker panels mounted already visible enter from their own opaque destination', () => {
  const h=fixture('usePickerTransition');
  let state=h.render(true,true);
  assert.equal(state.opacity.value,0);
  h.finish();
  state=h.render(true,true);
  assert.equal(state.opacity.value,1);
  h.unmount();
});
