const TEAM='NSK Team 18';
const PAGE=50;
const ZERO_WIDTH=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const KEY=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TEXT_LIMIT=1200;
const MAX_FILE=1000000;
const SELECT=`SELECT m.id,m.text,m.created_at,m.attachment_name,m.attachment_kind,m.attachment_hash,u.display_name AS author,
  m.author_id=? AS mine FROM auth_team_chat_messages m JOIN auth_users u ON u.id=m.author_id`;
function publicMessage(row){
  const base={id:row.id,text:row.text,sent_at:row.created_at.replace(' ','T')+'Z',author:row.author,mine:!!row.mine};
  if(row.attachment_name)base.attachment={name:row.attachment_name,kind:row.attachment_kind};
  return base;
}

const positive=raw=>typeof raw==='string'&&/^[1-9]\d*$/.test(raw)&&Number.isSafeInteger(Number(raw));
async function attachmentOf(value){
  if(value==null)return null;
  if(!value||typeof value.base64!=='string'||value.base64.length>Math.ceil(MAX_FILE/3)*4||
     typeof value.name!=='string'||!['image','file'].includes(value.kind))throw Error('Bilagan är för stor eller har fel format.');
  const name=value.name.normalize('NFC').replace(/[^\p{L}\p{N}. _-]/gu,'_').trim().slice(-110);
  const ext=name.split('.').at(-1).toLowerCase();
  const data=Uint8Array.from(atob(value.base64),c=>c.charCodeAt(0));
  const prefix=(...args)=>args.every((value,i)=>data[i]===value);
  if(!data.length||data.length>MAX_FILE)throw Error('Bilagan får vara högst 1 MB.');
  if(value.kind==='image'&&(!['jpg','jpeg'].includes(ext)||!prefix(255,216,255)||data.at(-2)!==255||data.at(-1)!==217))
    throw Error('Bilden kunde inte läsas.');
  if(value.kind==='file'){
    const pdf=ext==='pdf'&&prefix(37,80,68,70,45);
    const office=['docx','xlsx','pptx'].includes(ext)&&prefix(80,75,3,4);
    if(!pdf&&!office)throw Error('Välj en PDF-, Word-, Excel- eller PowerPoint-fil.');
  }
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');
  return {name,kind:value.kind,hash,buffer:data.buffer};
}
export async function handleTeamChat(request,db,actor,json,afterSend){
  if(!actor)return json({error:'Inte inloggad'},401);
  if(!actor.permissions?.includes('read')||!actor.memberships?.some(m=>m.team_id===TEAM))return json({error:'Du har inte tillgång till lagchatten.'},403);
  const viewer=actor.user.id;
  if(request.method==='GET'){
    const query=new URL(request.url).searchParams;
    const image=query.get('attachment');
    if(image!==null){
      if(!positive(image))return json({error:'Ogiltig bilaga.'},400);
      const row=await db.prepare('SELECT attachment_name,attachment_kind,attachment_blob FROM auth_team_chat_messages WHERE team_id=? AND id=? AND attachment_blob IS NOT NULL').bind(TEAM,Number(image)).first();
      if(!row)return json({error:'Bilagan hittades inte.'},404);
      const bytes=Array.isArray(row.attachment_blob)?new Uint8Array(row.attachment_blob):row.attachment_blob;
      const headers={'cache-control':'private, no-store','content-type':row.attachment_kind==='image'?'image/jpeg':'application/octet-stream'};
      if(row.attachment_kind!=='image')headers['content-disposition']="attachment; filename*=UTF-8''"+encodeURIComponent(row.attachment_name);
      return new Response(bytes,{headers});
    }
    const since=query.get('unread_after');
    if(since!==null){
      if(since!=='0'&&!positive(since))return json({error:'Ogiltig sidposition.'},400);
      const row=await db.prepare('SELECT COUNT(*) AS count FROM (SELECT id FROM auth_team_chat_messages WHERE team_id=? AND id>? AND author_id<>? LIMIT 100)').bind(TEAM,Number(since),viewer).first();
      return json({ok:true,unread:Number(row?.count)||0});
    }
    const raw=query.get('before'),before=raw===null?null:Number(raw);
    if(raw!==null&&(!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(before)))return json({error:'Ogiltig sidposition.'},400);
    const rows=(await db.prepare(SELECT+' WHERE m.team_id=? AND (? IS NULL OR m.id<?) ORDER BY m.id DESC LIMIT ?')
      .bind(viewer,TEAM,before,before,PAGE+1).all()).results||[];
    return json({ok:true,has_older:rows.length>PAGE,messages:rows.slice(0,PAGE).reverse().map(publicMessage)});
  }
  if(request.method!=='POST')return json({error:'Otillåten metod.'},405);
  let input;
  try{input=await request.json();}catch{return json({error:'Ogiltigt meddelande.'},400);}
  if(!input||Array.isArray(input)||typeof input.text!=='string'||typeof input.client_id!=='string'||!KEY.test(input.client_id))
    return json({error:'Ogiltigt meddelande.'},400);
  const text=input.text.replace(/\r\n?/g,'\n').trim(),client=input.client_id.toLowerCase();
  if([...text].length>TEXT_LIMIT||ZERO_WIDTH.test(text))return json({error:'Skriv ett meddelande på högst 1 200 tecken.'},400);
  let file;try{file=await attachmentOf(input.attachment);}catch(error){return json({error:error.message},400);}
  if(!text&&!file)return json({error:'Skriv ett meddelande eller välj en bilaga.'},400);
  const existing=()=>db.prepare(SELECT+' WHERE m.team_id=? AND m.author_id=? AND m.client_id=?').bind(viewer,TEAM,viewer,client).first();
  let saved=await existing(), inserted=false;
  if(!saved){
    // SQLite serializes the check and insert as one statement. The team, time
    // and author are chosen by the server, never by the client.
    const result=await db.prepare(`INSERT INTO auth_team_chat_messages(team_id,author_id,client_id,text,attachment_name,attachment_kind,attachment_hash,attachment_blob)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (
        SELECT 1 FROM auth_team_memberships tm JOIN auth_users u ON u.id=tm.user_id
         WHERE tm.user_id=? AND tm.team_id=? AND u.disabled=0
      ) AND (SELECT COUNT(*) FROM auth_team_chat_messages WHERE team_id=? AND author_id=? AND created_at>=datetime('now','-60 seconds'))<12
      ON CONFLICT(team_id,author_id,client_id) DO NOTHING`)
      .bind(TEAM,viewer,client,text,file?.name??null,file?.kind??null,file?.hash??null,file?.buffer??null,viewer,TEAM,TEAM,viewer).run();
    inserted=result.meta?.changes===1;
    saved=await existing();
  }
  if(!saved)return json({error:'Meddelandet skickades inte. Vänta en stund och försök igen.'},429);
  if(saved.text!==text||saved.attachment_hash!==(file?.hash??null)||saved.attachment_name!==(file?.name??null))return json({error:'Meddelandet har redan skickats med annan text.'},409);
  const message=publicMessage(saved);
  if(inserted)afterSend?.(message);
  return json({ok:true,message},200);
}
