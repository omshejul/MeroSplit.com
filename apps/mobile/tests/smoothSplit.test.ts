import { componentSource, billSelectionSources } from './sourceHarness.ts';
import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as accounting from '../src/accounting.ts';
import { currencySymbol } from '../src/currency.ts';
const code = componentSource(...billSelectionSources);
const React={createElement:(type:any,props:any,...children:any[])=>({type,props:props??{},children})};
function fixture(motion = true) {
  const events:string[]=[];
  const env: any = {
    ...accounting,
    currencySymbol,
    React,
    View:'View',
    Text:'Text',
    Button:'Button',
    SettingsRow:'SettingsRow',
    Avatar:'Avatar',
    Icon:'Icon',
    TextField:'TextField',
    RadioChoice:'RadioChoice',
    Checkbox:{Item:'Checkbox'},
    StyleSheet:{create:(v:any)=>v,hairlineWidth:1},
    useUI:()=>({ui:{},palette:{},motion:{enabled:motion}}),
    animateLayout:(enabled:boolean,duration:number)=>{if(enabled)events.push(`animation ${duration}`);},
    useLayoutTransition:()=>()=>events.push('animation'),
  };
  const render = ts.transpile(code, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const fields = new Function('env', `with(env){${render};return {PayerFields,SplitFields};}`)(withSharedUI(env));
  return { ...fields, events };
}
const nodes=(t:any):any[]=>Array.isArray(t)?t.flatMap(nodes):t?.children?[t,...t.children.flatMap(nodes)]:[];
const draft={amount:'1200',mode:'equal',participantIds:['a','b'],payerIds:['a'],multiplePayers:true,payerAmounts:{a:'1200'},splitValues:{}};
const props = {
  participants:[{id:'a',name:'Om',profile_photo:{id:'photo-a'}},{id:'b',name:'Dev'}],
  draft,
  disabled:false,
  preserveRemoved:false,
  label:(id:string)=>id,
  onChange:()=>{},
  status:'',
};
test('selecting a payer keeps their input slot and does not trigger layout motion', () => {
  const f=fixture();
  const tree=f.PayerFields({...props,onToggle:()=>f.events.push('toggle'),onAdjust:()=>{}});
  nodes(tree).find(n=>n.type==='Button'&&n.props.accessibilityRole==='checkbox'&&n.props.accessibilityLabel==='b').props.onPress();
  assert.deepEqual(f.events,['toggle']);
});
test('split methods are a compact icon-and-label selector before the person list', () => {
  const f=fixture(),tree=f.SplitFields(props);
  const flat=nodes(tree);
  const group=flat.find(n=>n.props.accessibilityRole==='radiogroup'||n.props.role==='radiogroup');
  assert.ok(group,'Expected a segmented split-method selector');
  const choices=nodes(group).filter(n=>n.type==='Button');
  assert.equal(choices.length,5);
  for (const option of choices) {
    assert.ok(nodes(option).some(n=>n.type==='Icon'||n.type==='Text'&&n.children.includes(currencySymbol())));
    assert.ok(nodes(option).some(n=>n.type==='Text'));
  }
  assert.ok(flat.indexOf(group)<flat.findIndex(n=>n.type==='Button'&&n.props.accessibilityRole==='checkbox'));
});

test('the split-method label removes its section margin only in the inline editor', () => {
  const { SplitFields } = fixture();
  const heading = (inline: boolean) => nodes(SplitFields({ ...props, inline }))
    .find(node => node.type === 'SectionHeading' && node.children.includes('Split method'));
  assert.deepEqual(heading(true).props.style, { marginTop: 0 });
  assert.equal(heading(false).props.style, false);
});

test('explicit mode changes animate for 200ms and membership changes commit without animation',()=>{
 const f=fixture();
 const changed={...props,onChange:()=>f.events.push('change')};
 const tree=f.SplitFields(changed);
 nodes(tree).find(n=>n.type==='Button'&&n.props.accessibilityLabel==='Shares').props.onPress();
 assert.deepEqual(f.events,['animation 200','change']);f.events.length=0;
 const reduced=fixture(false);
 nodes(reduced.SplitFields(props)).find(n=>n.props.accessibilityLabel==='Shares').props.onPress();
 assert.deepEqual(reduced.events,[]);
 const shares=f.SplitFields({...changed,draft:{...draft,mode:'shares',splitValues:{a:'1',b:'1'}}});
 nodes(shares).find(n=>n.type==='Button'&&n.props.accessibilityRole==='checkbox').props.onPress();
 assert.deepEqual(f.events,['change']);
});

test('adjustment split previews equal remainder plus signed amounts and reports negative final shares',()=>{
 const f=fixture();
 const flat=nodes(f.SplitFields({...props,draft:{...draft,amount:'100',mode:'adjustment',splitValues:{a:'10',b:'-20'}}}));
 const fields=flat.filter(n=>n.type==='TextField');assert.deepEqual(fields.map(n=>n.props.value),['10','20']);
 const rows=flat.filter(n=>n.type==='Button'&&n.props.accessibilityRole==='checkbox');
 assert.deepEqual(rows.map(n=>n.props.accessibilityLabel),['a, ₹65.00','b, ₹35.00']);
 const invalid=nodes(f.SplitFields({...props,draft:{...draft,amount:'100',mode:'adjustment',splitValues:{a:'-200',b:'0'}}}));
 assert.ok(invalid.some(n=>n.type==='ErrorText'&&n.children.some((v:any)=>typeof v==='string'&&v.includes('negative'))));
});
