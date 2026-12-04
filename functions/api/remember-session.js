// Expose only remembered-device actions, with a first-party httpOnly cookie.
const production='https://nsk18.pages.dev';
export async function onRequest({request,env}){
 const url=new URL(request.url);
 const host=env.NSK_REMEMBER_APP_ORIGIN||production;
 if(url.origin!==host)return new Response('Not found',{status:404});
 if(!['GET','POST'].includes(request.method))return new Response(null,{status:405});
 if(request.method==='POST'&&(request.headers.get('Origin')!==host||
    !/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')))
  return new Response(null,{status:403});
 const upstream=env.NSK_REMEMBER_AUTH_ORIGIN||'https://nsk-auth.peter-hasselberg.workers.dev';
 const headers=new Headers();
 for(const key of ['Authorization','Content-Type','Cookie','User-Agent']){
  const value=request.headers.get(key);if(value)headers.set(key,value);
 }
 const response=await fetch(new URL('/api/auth/remember-session',upstream),{
  method:request.method,headers,body:request.body,redirect:'manual'
 });
 const outgoing=new Headers({'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'});
 const cookie=response.headers.get('Set-Cookie');
 if(cookie)outgoing.set('Set-Cookie',cookie);
 return new Response(response.body,{status:response.status,headers:outgoing});
}
