const TEAM="NSK Team 18";
const whole=x=>Number.isSafeInteger(x)&&x>=0;
export async function chatBadgeState(db,actor,deviceSeen=0){
 const row=await db.prepare(`WITH scope AS (
 SELECT COALESCE((SELECT last_seen FROM auth_team_chat_seen WHERE team_id=? AND user_id=?),0) AS seen,
 COALESCE((SELECT MAX(id) FROM auth_team_chat_messages WHERE team_id=?),0) AS latest
 )
 SELECT MAX(seen,MIN(?,latest)) AS seen,latest,
   (SELECT COUNT(*) FROM auth_team_chat_messages m WHERE m.team_id=? AND m.author_id<>? AND m.id>MAX(seen,MIN(?,latest))) AS unread
 FROM scope`).bind(TEAM,actor,TEAM,deviceSeen,TEAM,actor,deviceSeen).first();
 return {account:actor,seen:row.seen,latest:row.latest,count:row.unread};
}
export async function chatBadgeRoute(db,actor,request,json){
 if(!actor)return json({error:"Inte inloggad"},401);
 if(!actor.permissions.includes("read")||!actor.memberships.some(m=>m.team_id===TEAM))return json({error:"Åtkomst nekad"},403);
 const id=actor.user.id;
 if(request.method==="POST"){
  let data;try{data=await request.json();}catch{return json({error:"Ogiltigt läskvitto."},400);}
  if(!whole(data?.seen))return json({error:"Ogiltigt läskvitto."},400);
  await db.prepare(`INSERT INTO auth_team_chat_seen(team_id,user_id,last_seen)
  VALUES (?,?,MIN(?,COALESCE((SELECT MAX(id) FROM auth_team_chat_messages WHERE team_id=?),0)))
  ON CONFLICT(team_id,user_id) DO UPDATE SET last_seen=MAX(last_seen,excluded.last_seen)`).bind(TEAM,id,data.seen,TEAM).run();
 }
 const floor=Number(new URL(request.url).searchParams.get("floor")||0);
 return json({ok:true,badge:await chatBadgeState(db,id,whole(floor)?floor:0)});
}
