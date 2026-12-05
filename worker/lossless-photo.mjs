const pngSignature=[137,80,78,71,13,10,26,10];
const dimensions=(w,h)=>w>0&&h>0&&w<=10000&&h<=10000&&w*h<=65000000;
function concatenate(parts){
 const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let at=0;
 for(const p of parts){out.set(p,at);at+=p.length;}
 return out;
}
const matches=(bytes,pos,pattern)=>pattern.every((b,i)=>bytes[pos+i]===b);
const ascii=s=>Array.from(s,c=>c.charCodeAt(0));
function orientation(bytes){
 if(bytes.length<14||!matches(bytes,0,[69,120,105,102,0,0]))return 1;
 const b=bytes.subarray(6),d=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const le=b[0]===73&&b[1]===73;if(!le&&!(b[0]===77&&b[1]===77))return 1;
 if(d.getUint16(2,le)!==42)return 1;
 const i=d.getUint32(4,le);if(i>d.byteLength-2)return 1;
 const n=d.getUint16(i,le);
 for(let j=0;j<n&&i+2+12*j+12<=d.byteLength;j++){
  const p=i+2+12*j;
  if(d.getUint16(p,le)===274&&d.getUint16(p+2,le)===3&&d.getUint32(p+4,le)===1){
   const o=d.getUint16(p+8,le);return o>=1&&o<=8?o:1;
  }
 }
 return 1;
}
const minimalOrientation=o=>Uint8Array.of(255,225,0,34,69,120,105,102,0,0,77,77,0,42,0,0,0,8,0,1,1,18,0,3,0,0,0,1,0,o,0,0,0,0,0,0);
function jpeg(b){
 if(!matches(b,0,[255,216]))return null;
 const images=[];let i=2,found=false,scanned=false,o=1;
 while(i+2<=b.length){
  const start=i;if(b[i++]!==255)return null;
  while(b[i]===255)i++;
  const marker=b[i++];
  if(marker===217){
   if(i!==b.length||!found||!scanned)return null;
   return concatenate([b.subarray(0,2),...(o!==1?[minimalOrientation(o)]:[]),...images,b.subarray(start,i)]);
  }
  if(marker<192||marker===216||(marker>=208&&marker<=215)||i+2>b.length)return null;
  const n=(b[i]<<8)|b[i+1];if(n<2||i+n>b.length)return null;
  if([192,193,194].includes(marker)){
   if(found||n<8||!dimensions((b[i+5]<<8)|b[i+6],(b[i+3]<<8)|b[i+4]))return null;
   found=true;
  }
  const payload=b.subarray(i+2,i+n);i+=n;
  if(marker===225&&o===1)o=orientation(payload);
  const optional=marker>=224&&marker<=239||marker===254;
  const colour=marker===226&&matches(payload,0,ascii('ICC_PROFILE\0'))||marker===238&&payload.length===12&&matches(payload,0,ascii('Adobe'));
  if(!optional||colour)images.push(b.subarray(start,i));
  if(marker===218){
   if(!found)return null;scanned=true;
   const begin=i;
   while(i+1<b.length){
    if(b[i]!==255){i++;continue;}
    const j=i;while(b[i]===255)i++;
    const code=b[i];
    if(code===0||(code>=208&&code<=215)){i++;continue;}
    i=j;break;
   }
   images.push(b.subarray(begin,i));
  }
 }
 return null;
}
function png(b){
 if(!matches(b,0,pngSignature))return null;
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),chunks=[b.subarray(0,8)];
 let i=8,found=false,pixels=false;
 const keep=new Set(['IHDR','PLTE','IDAT','IEND','tRNS','gAMA','cHRM','sRGB','iCCP','sBIT','cICP','mDCV','cLLI','bKGD']);
 while(i+12<=b.length){
  const n=d.getUint32(i),end=i+n+12;if(end>b.length)return null;
  const k=String.fromCharCode(...b.subarray(i+4,i+8));
  if(!found&&k!=='IHDR'||['acTL','fcTL','fdAT'].includes(k))return null;
  if(k==='IHDR'){if(found||n!==13||!dimensions(d.getUint32(i+8),d.getUint32(i+12)))return null;found=true;}
  if(k==='IDAT')pixels=true;
  if(k==='IEND')return pixels&&n===0&&end===b.length?concatenate([...chunks,b.subarray(i,end)]):null;
  if(keep.has(k))chunks.push(b.subarray(i,end));
  else if(/^[A-Z]/.test(k))return null;
  i=end;
 }
 return null;
}
export function keepPixelsWithoutPrivateMetadata(bytes,mime){
 return mime==='image/jpeg'?jpeg(bytes):mime==='image/png'?png(bytes):null;
}
