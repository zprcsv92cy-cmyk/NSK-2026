import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../navigation.js',import.meta.url),'utf8');
const section=source.slice(source.indexOf('  const keyboardEditor='),source.indexOf('  function mountCodes('));
function fixture({editing=true,nested=true,zoom=1,height=390,offset=60,embedded=false,nativeForm=false,landscapePhone=false,desktop=false,chat=false}={}){
 const events={},visualEvents={},styles=new Map(),classes=new Set();
 const scroll={scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:300})};
 const input={tagName:'INPUT',matches:()=>true,closest:()=>scroll,getBoundingClientRect:()=>({top:400,bottom:444})};
 const body={tagName:'BODY',matches:()=>false};
 const compact=new Set();
 const inner={activeElement:editing?input:body,documentElement:{classList:{toggle:(key,on)=>on?compact.add(key):compact.delete(key),remove:key=>compact.delete(key)}}};
 const document={body:{classList:{contains:cls=>cls==='nsk-shell'&&(landscapePhone||desktop)}},activeElement:nested?{tagName:'IFRAME',matches:()=>false,contentDocument:inner}:inner.activeElement,
  documentElement:{dataset:{nskNativeForm:String(nativeForm)},classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)},style:{getPropertyValue:key=>styles.get(key),setProperty:(key,value)=>styles.set(key,value)}},
  querySelector:()=>chat?{contentDocument:inner}:null,addEventListener:(name,fn)=>events[name]=fn};
 const window={innerWidth:landscapePhone||desktop?844:390,innerHeight:landscapePhone||desktop?390:800,matchMedia:query=>({matches:landscapePhone&&query.includes('pointer:coarse')}),scrollY:0,visualViewport:{scale:zoom,height,offsetTop:offset,addEventListener:(name,fn)=>visualEvents[name]=fn},addEventListener:()=>{},scrollTo:()=>{window.scrollY=0;}};
 window.parent=window;if(embedded)window.NSKShellHost={};
 let queued;
 Function('document','window','requestAnimationFrame','setTimeout',section+'bindMobileViewport();')(document,window,fn=>{queued=fn;return 1;},()=>{});
 return {window,inner,input,body,document,styles,classes,compact,scroll,resize(){visualEvents.resize();queued();}};
}
test('keyboard inside iframe uses visible height and pan and reveals field',()=>{
 const f=fixture();assert.equal(f.styles.get('--nsk-app-height'),'390px');assert.equal(f.styles.get('--nsk-app-top'),'60px');assert(f.classes.has('nsk-keyboard-open'));assert.equal(f.scroll.scrollTop,160);
});
test('keyboard dismissal restores full height even if input stays focused',()=>{
 const f=fixture();f.window.visualViewport.height=800;f.window.visualViewport.offsetTop=0;f.resize();assert.equal(f.styles.get('--nsk-app-height'),'800px');assert.equal(f.styles.get('--nsk-app-top'),'0px');assert(!f.classes.has('nsk-keyboard-open'));
});
test('pinch zoom is not mistaken for keyboard',()=>{
 const f=fixture({zoom:2});assert.equal(f.styles.get('--nsk-app-height'),'800px');assert(!f.classes.has('nsk-keyboard-open'));assert.equal(f.scroll.scrollTop,0);
});
test('non-editing viewport and desktop preserve normal navigation',()=>{
 const f=fixture({editing:false});assert(!f.classes.has('nsk-keyboard-open'));
 const g=fixture();g.window.innerWidth=1200;g.resize();assert(!g.classes.has('nsk-keyboard-open'));
});
test('direct editors supported and inner frames do not shrink twice',()=>{
 const f=fixture({nested:false});assert(f.classes.has('nsk-keyboard-open'));
 const g=fixture();g.window.parent={};g.resize();assert.equal(g.styles.get('--nsk-app-height'),'800px');assert(!g.classes.has('nsk-keyboard-open'));
});

test('equal viewport heights after keyboard dismissal keep navigation available with retained focus',()=>{
 const f=fixture();f.window.innerHeight=390;f.window.visualViewport.height=390;f.resize();
 assert(!f.classes.has('nsk-keyboard-open'));
 assert.equal(f.styles.get('--nsk-app-height'),'390px');
});

test('native user editor detects the keyboard but never offsets the fixed menu',()=>{
 const f=fixture({nativeForm:true,nested:false});
 assert(f.classes.has('nsk-keyboard-open'));
 assert.equal(f.styles.size,0);
 // Closing the keyboard can leave the same field focused on iPhone.
 f.window.visualViewport.height=800;f.window.visualViewport.offsetTop=0;f.resize();
 assert(!f.classes.has('nsk-keyboard-open'));
 assert.equal(f.styles.size,0);
});

test('the Users menu is fixed but hidden while typing, and the shell does not lift its bottom menu',()=>{
 const css=readFileSync(new URL('../app.css',import.meta.url),'utf8');
 const keyboardStyles=css.slice(css.indexOf('/* Give mobile editors the visible space'));
 assert.match(keyboardStyles,/nsk-keyboard-open:not\(\[data-nsk-native-form\]\) body\.nsk-arena>\.arena-bottom\{display:none!important\}/);
 const users=readFileSync(new URL('../anvandare/index.html',import.meta.url),'utf8');
 assert.match(users,/\.arena-bottom\{position:fixed;bottom:0;/);
 assert.match(users,/nsk-keyboard-open[^{}]*>\.arena-bottom\{visibility:hidden;pointer-events:none\}/);
 assert.doesNotMatch(users,/--nsk-menu-bottom/);
});

test('embedded editor leaves viewport sizing exclusively to its outer shell',()=>{
 const f=fixture({embedded:true});
 assert.equal(f.styles.size,0);assert.equal(f.classes.size,0);assert.equal(f.scroll.scrollTop,0);
});

test('email field below view is revealed when keyboard gap detection is false',()=>{
 const f=fixture({height:800,offset:0});
 assert(!f.classes.has('nsk-keyboard-open'));
 assert.equal(f.scroll.scrollTop,160);
});

test('training attendance controls do not dismiss the menu when no text keyboard was opened',()=>{
 for(const control of ['checkbox','file','date','select']){
  const f=fixture({editing:false,height:800,offset:0});
  f.inner.activeElement={matches:selector=>control==='select'?selector.includes(',select'):!selector.includes('[type='+control+']')};
  f.resize();
  assert(!f.classes.has('nsk-keyboard-open'),control);
 }
});

test('short touch landscape follows the visible keyboard without treating a desktop as a phone',()=>{
 const mobile=fixture({landscapePhone:true,height:205,offset:24});
 assert(mobile.classes.has('nsk-keyboard-open'));
 assert.equal(mobile.styles.get('--nsk-app-height'),'205px');
 assert.equal(mobile.styles.get('--nsk-app-top'),'24px');
 mobile.window.visualViewport.height=390;mobile.window.visualViewport.offsetTop=0;mobile.resize();
 assert(!mobile.classes.has('nsk-keyboard-open'));assert.equal(mobile.styles.get('--nsk-app-height'),'390px');
 const desktop=fixture({desktop:true,height:205,offset:24});
 assert(!desktop.classes.has('nsk-keyboard-open'));assert.equal(desktop.styles.get('--nsk-app-height'),'390px');
});


test('chat reflows within the visible viewport; both menus come back when the keyboard closes',()=>{
 const f=fixture({chat:true});
 assert(f.classes.has('nsk-chat-keyboard'));assert(f.compact.has('nsk-chat-keyboard'));
 f.window.visualViewport.height=800;f.window.visualViewport.offsetTop=0;f.resize();
 assert(!f.classes.has('nsk-chat-keyboard'));assert(!f.compact.has('nsk-chat-keyboard'));
 const css=readFileSync(new URL('../arena-theme.css',import.meta.url),'utf8');
 assert.match(css,/html\.nsk-chat-keyboard body\.nsk-shell>\.arena-bottom/);
 assert.match(css,/html\.nsk-chat-keyboard body\.team-chat-page>\.arena-bottom\{display:none!important\}/);
 assert(!fixture().classes.has('nsk-chat-keyboard'));
});

test('chat also handles a keyboard that resizes both viewports',()=>{
 const f=fixture({chat:true,editing:false,height:800,offset:0});
 f.inner.activeElement=f.input;f.window.innerHeight=440;f.window.visualViewport.height=440;f.resize();
 assert(f.classes.has('nsk-chat-keyboard'));assert(f.compact.has('nsk-chat-keyboard'));
 f.window.innerHeight=800;f.window.visualViewport.height=800;f.resize();
 assert(!f.classes.has('nsk-chat-keyboard'));assert(!f.compact.has('nsk-chat-keyboard'));
});


test('both viewports shrinking hides the native Users menu until full height actually returns',()=>{
 const f=fixture({nativeForm:true,nested:false,editing:false,height:800,offset:0});
 f.document.activeElement=f.input;f.window.innerHeight=440;f.window.visualViewport.height=440;f.resize();
 assert(f.classes.has('nsk-keyboard-open'));assert.equal(f.styles.size,0);
 f.document.activeElement=f.body;f.resize();
 assert(f.classes.has('nsk-keyboard-open'),'blur must not flash the menu before the keyboard has gone');
 f.document.activeElement=f.input;f.resize();
 assert(f.classes.has('nsk-keyboard-open'),'switching from name to email does not reset keyboard height');
 f.window.innerHeight=800;f.window.visualViewport.height=800;f.resize();
 assert(!f.classes.has('nsk-keyboard-open'),'same field can keep focus when keyboard is dismissed');
 assert.equal(f.styles.size,0);
});

test('shell with both heights shrinking hides only for editors and restores with focus retained',()=>{
 const f=fixture({editing:false,height:800,offset:0});
 f.inner.activeElement=f.input;f.window.innerHeight=440;f.window.visualViewport.height=440;f.resize();
 assert(f.classes.has('nsk-keyboard-open'));assert.equal(f.styles.get('--nsk-app-height'),'440px');
 f.inner.activeElement=f.body;f.resize();assert(f.classes.has('nsk-keyboard-open'));
 f.window.innerHeight=800;f.window.visualViewport.height=800;f.resize();
 assert(!f.classes.has('nsk-keyboard-open'));
 f.inner.activeElement=f.input;f.window.innerHeight=740;f.window.visualViewport.height=740;f.resize();
 assert(!f.classes.has('nsk-keyboard-open'),'small browser chrome changes are not a keyboard');
});

test('rotated native Users hides the bar only until the keyboard is closed',()=>{
 const f=fixture({nativeForm:true,nested:false,landscapePhone:true,editing:false,height:390,offset:0});
 f.document.activeElement=f.input;f.window.visualViewport.height=205;f.resize();
 assert(f.classes.has('nsk-keyboard-open'));assert.equal(f.styles.size,0);
 f.window.visualViewport.height=390;f.resize();
 assert(!f.classes.has('nsk-keyboard-open'));
 const html=readFileSync(new URL('../anvandare/index.html',import.meta.url),'utf8');
 assert.match(html,/screen and \(orientation:landscape\)[^{}]*\(pointer:coarse\)/);
 assert.match(html,/body\.nsk-arena>\.arena-bottom\{position:fixed;[^{}]*display:grid/);
});

test('direct Users URLs stay native, also when the installed app opens index.html',()=>{
 const entry=readFileSync(new URL('../shell-entry.js',import.meta.url),'utf8');
 const origin='https://example.test';
 function open(path,standalone){
  const attributes={},redirects=[];
  const window={navigator:{standalone}};window.parent=window;
  const document={currentScript:{src:origin+'/shell-entry.js'},documentElement:{dataset:attributes,style:{}},addEventListener(){}};
  const location=new URL(path,origin);location.replace=url=>redirects.push(url);
  Function('window','document','location',entry)(window,document,location);
  return {attributes,redirects};
 }
 assert.equal(open('/anvandare/index.html',false).attributes.nskNativeForm,'true');
 assert.deepEqual(open('/startsida/anvandare/',true).redirects,[]);
 assert.deepEqual(open('/anvandare/index.html?a=1#test',true).redirects,[origin+'/startsida/anvandare/?a=1#test']);
});
