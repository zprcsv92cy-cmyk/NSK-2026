import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {inflateSync} from 'node:zlib';

const source=readFileSync(new URL('../rink-drawer.js',import.meta.url),'utf8');

test('lossless rink PNG retains every original pixel, dimensions and print density',()=>{
 const png=Buffer.from(source.match(/const rinkBackground='data:image\/png;base64,([^']+)'/)[1],'base64');
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert(png.length<330000);
 let width,height,density;const idat=[];
 for(let offset=8;offset<png.length;){
  const n=png.readUInt32BE(offset),name=png.toString('ascii',offset+4,offset+8),data=png.subarray(offset+8,offset+8+n);
  if(name==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.deepEqual([...data.subarray(8)],[8,2,0,0,0]);}
  if(name==='pHYs')density=data.toString('hex');
  if(name==='IDAT')idat.push(data);
  offset+=12+n;
 }
 assert.deepEqual([width,height],[1008,1873]);
 assert.equal(density,'00000ec400000ec401');
 const filtered=inflateSync(Buffer.concat(idat)),stride=width*3,raw=Buffer.alloc(stride*height);
 assert.equal(filtered.length,(stride+1)*height);
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<height;y++){
  const row=y*stride,scan=y*(stride+1),filter=filtered[scan];assert(filter<=4);
  for(let x=0;x<stride;x++){
   const a=x<3?0:raw[row+x-3],b=y?raw[row+x-stride]:0,c=y&&x>=3?raw[row+x-stride-3]:0;
   raw[row+x]=filtered[scan+x+1]+(filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c));
  }
 }
 assert.equal(createHash('sha256').update(raw).digest('hex'),'e6ad5b580d901a082aea8a676d9d1edc58b1c9ad471d43f6d88eff5f6976fce5');
});

function scene(){
 const created=new Map();
 class Node{
  constructor(tag,props={}){this.tag=tag;this.props=props;this.children=[];this.parentNode=null;this.dataset={};}
  get firstChild(){return this.children[0];}
  get lastChild(){return this.children.at(-1);}
  append(n){n.parentNode=this;this.children.push(n);}
  remove(){if(!this.parentNode)return;const siblings=this.parentNode.children;siblings.splice(siblings.indexOf(this),1);this.parentNode=null;}
  replaceChildren(){for(const n of [...this.children])n.remove();}
 }
 const svg=new Node('svg');
 const el=(tag,props,parent)=>{const node=new Node(tag,props);created.set(tag,(created.get(tag)||0)+1);parent.append(node);return node;};
 const context={svg,$:()=>svg,el,palette:['#112233','#445566'],rinkBackground:'original-png',draw:(m,parent)=>el('g',{'data-mark':m.id},parent),marks:[{id:'one'}],textPreview:null,tidyPreview:null};
 const code=source.slice(source.indexOf(' let rinkBase='),source.indexOf(' function backwardPath('));
 const render=vm.runInNewContext(code+'\nrink',context);
 return {render,svg,context,created};
}
test('moving or previewing marks reuses the background and definitions without retaining old marks',()=>{
 const {render,svg,context,created}=scene();
 render();
 const [background,defs]=svg.children;
 assert.equal(background.props.href,'original-png');
 for(let i=0;i<60;i++){context.marks=[{id:'move-'+i}];render();}
 assert.equal(created.get('image'),1);
 assert.equal(created.get('defs'),1);
 assert.equal(svg.children[0],background);
 assert.equal(svg.children[1],defs);
 assert.equal(svg.children[2].props['data-mark'],'move-59');
 assert.equal(svg.children.length,3);
 context.textPreview={marks:[{id:'preview'}]};render();
 assert.equal(svg.children[0],background);
 assert.equal(svg.children.length,3);
 assert.equal(svg.children[2].props['data-editor-ui'],'text-preview');
 assert.equal(svg.children[2].children[0].props['data-mark'],'preview');
});
test('switching goal templates preserves original base order and rebuilds only on change',()=>{
 const {render,svg,created}=scene();
 render();svg.dataset.goalTemplate='movable';render();
 assert.deepEqual(svg.children.map(n=>n.tag),['image','rect','rect','line','line','defs','g']);
 const background=svg.firstChild;render();
 assert.equal(svg.firstChild,background);
 assert.equal(created.get('image'),2);
 delete svg.dataset.goalTemplate;render();
 assert.deepEqual(svg.children.map(n=>n.tag),['image','defs','g']);
 assert.equal(created.get('image'),3);
});
