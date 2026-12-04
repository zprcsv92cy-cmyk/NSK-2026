/* Local route reshaping. A handle moves its part of the curve, without changing its neighbours. */
(() => {
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 const onRink=({x,y})=>({x:clamp(x,22,458),y:clamp(y,20,840)});
 const points=route=>route?.type==='curve'&&route.points?.length>=2?route.points:
  route?.type==='skate'?[{x:route.x,y:route.y},{x:route.x2,y:route.y2}]:[];
 const scale=ps=>{
  const distances=[0];
  for(let i=1;i<ps.length;i++)distances.push(distances.at(-1)+Math.hypot(ps[i].x-ps[i-1].x,ps[i].y-ps[i-1].y));
  return distances;
 };
 function handles(route){
  const ps=points(route);if(ps.length<2)return [];
  const dist=scale(ps),len=dist.at(-1),slots=Math.min(4,ps.length-1,Math.max(1,Math.floor(len/45)));
  const indices=[0];
  for(let i=1;i<slots;i++){
   const at=len*i/slots;
   let closest=indices.at(-1)+1;
   for(let j=closest+1;j<ps.length-1;j++){
    if(Math.abs(dist[j]-at)<Math.abs(dist[closest]-at))closest=j;
   }
   if(closest<ps.length-1)indices.push(closest);
  }
  indices.push(ps.length-1);
  return indices.map(index=>({...ps[index],index}));
 }
 function to(route,anchors,index,delta){
  const ps=points(route),anchor=anchors.findIndex(a=>a.index===index);
  if(ps.length<2||anchor<0||!ps[index]||![delta.x,delta.y].every(Number.isFinite))return null;
  const from=anchors[anchor-1]?.index??index,until=anchors[anchor+1]?.index??index;
  const dist=scale(ps),center=dist[index];
  const target=onRink({x:ps[index].x+delta.x,y:ps[index].y+delta.y});
  const dx=target.x-ps[index].x,dy=target.y-ps[index].y;
  const next=ps.map((p,i)=>{
   if(i<from||i>until)return {...p};
   const progress=i===index?1:i<index?
    (dist[i]-dist[from])/(center-dist[from]||1):(dist[until]-dist[i])/(dist[until]-center||1);
   const weight=progress*progress*(3-2*progress);
   return onRink({x:p.x+dx*weight,y:p.y+dy*weight});
  });
  const result={...route,x:next[0].x,y:next[0].y};
  if(route.type==='curve')result.points=next;
  if(route.type==='skate'||Number.isFinite(route.x2)){result.x2=next.at(-1).x;result.y2=next.at(-1).y;}
  return result;
 }
 window.NskRinkRouteShaping=Object.freeze({handles,to});
})();
