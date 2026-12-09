import test from 'node:test';
import assert from 'node:assert/strict';
import { nodes, text, fixture } from './sharedComponentsTestHelpers.ts';

test('attachment choices have icons, dispatch the source once, and respect camera capability and disabled state', () => {
  for (const supported of [false,true]) {
    const picked:any[]=[];
    let dismissed=0;
    const f=fixture({canTakePhoto:()=>supported});
    const options=f.render('AttachmentOptions',{disabled:false,onPick:(v:any)=>picked.push(v)});
    const buttons = nodes(options).filter(node => node.type === 'Button');
    assert.deepEqual(
      buttons.map(node => node.props.accessibilityLabel),
      supported ? ['Take photo', 'Choose photo', 'Choose file'] : ['Choose photo', 'Choose file'],
    );
    assert.ok(buttons.every(node => nodes(node).some(part => part.type === 'IconBadge')));
    buttons.forEach(n=>n.props.onPress());
    assert.deepEqual(picked,supported?['camera',true,false]:[true,false]);
    const disabled=f.render('AttachmentOptions',{disabled:true,onPick:(v:any)=>picked.push(v)});
    picked.length=0;
    nodes(disabled).filter(n=>n.type==='Button').forEach(n=>n.props.onPress());
    assert.deepEqual(picked,[]);
    const menuPicked:any[]=[];
    const menu=f.render('AttachmentPicker',{visible:true,disabled:false,anchor:'square',onDismiss:()=>dismissed++,onPick:(v:any)=>menuPicked.push(v)});
    assert.equal(menu.props.anchor,'square');
    assert.equal(menu.props.anchorPosition,'bottom');
    assert.equal(menu.props.visible,true);
    menu.props.onDismiss();
    assert.equal(dismissed,1);
  }
});

test('popover consumes Android Back without navigating and removes its listener', () => {
  let handler:()=>boolean, cleanup:()=>void, removed=0, dismissed=0;
  const f = fixture({
    useEffect:(effect:()=>any)=>{cleanup=effect();},
    BackHandler:{addEventListener:(event:string,fn:()=>boolean)=>{assert.equal(event,'hardwareBackPress');handler=fn;return {remove:()=>removed++};}},
  });
  const props={visible:true,anchor:'square',onDismiss:()=>dismissed++,children:null};
  f.render('PopoverMenu',props);
  assert.equal(handler!(),true);
  assert.equal(dismissed,1);
  cleanup!();
  assert.equal(removed,1);
  handler=undefined!;
  f.render('PopoverMenu',{...props,visible:false});
  assert.equal(handler,undefined);
});

test('popover items announce selection, show the trailing tick and use the destructive colour', () => {
  const f = fixture({ useUI: () => ({ palette: { negative: '#d00', accent: '#080' } }) });
  const row = f.render('PopoverMenuItem', { label: 'Remove', icon: 'remove', destructive: true, selected: true, onPress() {} });
  const button = f.find(row, n => n.type === 'Button');
  assert.equal(button.props.accessibilityRole, 'radio');
  assert.equal(button.props.accessibilityState.checked, true);
  assert.deepEqual(nodes(row).filter(n => n.type === 'Icon').map(n => n.props), [
    { name: 'remove', size: 20, color: '#d00' }, { name: 'tick', size: 18, color: '#080' },
  ]);
  assert.equal(f.find(row, n => n.type === 'Text').props.style[1].color, '#d00');
});

test('AttachmentRow keeps the thumbnail, filename, metadata, open callback and independent options', () => {
  const f = fixture();
  let opened = 0;
  const image = f.env.React.createElement('PrivateImage', { id: 'file' });
  const tree = f.render('AttachmentRow', {
    title: 'Receipt.pdf',
    subtitle: 'PDF · 1 KB',
    label: 'Open receipt',
    thumbnail: image,
    disabled: false,
    onOpen: () => opened++,
    options: 'Remove menu',
  });
  assert.equal(f.find(tree, n => n.type === 'PrivateImage'), image);
  assert.ok(text(tree).includes('Receipt.pdfPDF · 1 KB'));
  f.find(tree, n => n.props.accessibilityLabel === 'Open receipt').props.onPress();
  assert.equal(opened, 1);
  assert.ok(text(tree).endsWith('Remove menu'));
});

test('MediaPreviewFrame sizes every fallback and exposes manual retry without retrying on render', () => {
  const f = fixture();
  let retried = 0;
  const preview = f.render('MediaPreviewFrame', { size: 48, borderRadius: 8, label: 'Preview unavailable', text: 'PDF' });
  assert.equal(preview.props.style.width, 48);
  assert.equal(preview.props.style.borderRadius, 8);
  assert.equal(preview.props.accessibilityRole, 'image');
  const retry = f.render('MediaPreviewFrame', { label: 'Retry preview', text: 'Try again', onRetry: () => retried++ });
  assert.equal(retried, 0);
  assert.equal(retry.props.accessibilityRole, 'button');
  retry.props.onPress();
  assert.equal(retried, 1);
});

test('OverflowMenu forwards open/dismiss/disabled state and preserves its action content', () => {
  const f = fixture();
  let opened = 0, closed = 0;
  const tree = f.render('OverflowMenu', {
    open: true,
    label: 'Message options',
    disabled: true,
    onOpen: () => opened++,
    onClose: () => closed++,
    children: 'Report message',
  });
  assert.equal(tree.props.visible, true);
  assert.equal(tree.props.anchor.props.disabled, true);
  tree.props.anchor.props.onPress();
  tree.props.onDismiss();
  assert.deepEqual([opened, closed], [1, 1]);
  assert.equal(text(tree), 'Report message');
});

test('ResendControls keep cooldown, pressed-action progress and alternate sign-in callbacks separate', () => {
  const f = fixture();
  let sent = 0, alternate = 0, changed = 0;
  const base = {
    busy: false,
    resendSeconds: 5,
    onResend: () => sent++,
    onAlternative: () => alternate++,
    alternativeLabel: 'Use code',
    onChangeEmail: () => changed++,
  };
  assert.equal(f.find(f.render('ResendControls', base), n => n.props.title === 'Resend in 5s').props.disabled, true);
  const busy = nodes(f.render('ResendControls', { ...base, busy: true, sending: false }));
  assert.equal(busy.some(n => n.props.title === 'Sending…'), false);
  const ready = f.render('ResendControls', { ...base, resendSeconds: 0 });
  f.find(ready, n => n.props.title === 'Resend code').props.onPress();
  f.find(ready, n => n.props.title === 'Use code').props.onPress();
  f.find(ready, n => n.props.title === 'Use another email').props.onPress();
  assert.deepEqual([sent, alternate, changed], [1, 1, 1]);
});

test('BillSummary uses the shared amount control and retains heading, category and metadata', () => {
  const f = fixture();
  const tree = f.render('BillSummary', { title: 'Dinner', amount: '1001', leading: 'Food icon', children: 'Date and people' });
  assert.equal(f.find(tree, n => n.type === 'AmountText').props.amount, '1001');
  assert.ok(text(tree).includes('Dinner'));
  assert.ok(text(tree).endsWith('Date and people'));
});

test('AppLogo uses one asset and respects the requested size without an extra accessible image', () => {
  const f = fixture({ Image: 'Image' });
  const logo = f.render('AppLogo', { size: 40 });
  assert.equal(logo.props.source, '../assets/brand/mark.png');
  assert.equal(logo.props.style.width, 40);
  assert.equal(logo.props.accessible, false);
});

test('FloatingActionContainer keeps stack actions above the physical safe area and reports full height', () => {
  for (const OS of ['ios', 'android', 'web']) {
    const f = fixture({ Platform: { OS } }); let height = 0;
    const tree = f.render('FloatingActionContainer', { children: 'Add', onHeight: (value: number) => height = value });
    assert.equal(tree.type, 'BottomSafeArea'); assert.equal(tree.props.pointerEvents, 'box-none'); assert.equal(tree.props.style.position, 'absolute');
    tree.props.onLayout({ nativeEvent: { layout: { height: 80 } } }); assert.equal(height, 80);
  }
});

test('FallbackTabLayout renders only the selected screen and forwards tab selection and swipe state', () => {
  const f = fixture({ useState: (initial: unknown) => [initial, () => {}] });
  const rendered: string[] = []; const select = () => {};
  const tree = f.render('FallbackTabLayout', { selected: 'Friends', busy: true, onSelect: select,
    render: (tab: string) => { rendered.push(tab); return 'People screen'; } });
  assert.deepEqual(rendered, ['Friends']); const tabs = f.find(tree, n => n.type === 'AppTabs'); assert.equal(tabs.props.selected, 'Friends');
  assert.equal(tabs.props.busy, true); assert.equal(tabs.props.onSelect, select);
});
