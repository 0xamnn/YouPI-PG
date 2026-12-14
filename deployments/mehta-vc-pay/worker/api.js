const DEFAULT_NAME='MEHTA VC';
const DEFAULT_UPI='paytm.s1astwf@pty';
const MAX_BODY=8192;
const SECURITY={
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
export function amountToPaise(value){
  const text=String(value??'').trim();
  if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(text))throw new Error('Enter an amount with up to two decimal places.');
  const [rupees,fraction='']=text.split('.');
  const paise=Number(rupees)*100+Number(fraction.padEnd(2,'0'));
  if(!Number.isSafeInteger(paise)||paise<100||paise>10000000)throw new Error('Enter an amount between ₹1 and ₹1,00,000.');
  return paise;
}
export function referenceValue(value){
  const ref=String(value??'').trim().toUpperCase();
  if(!/^[A-Z0-9-]{6,35}$/.test(ref))throw new Error('Enter the transaction reference from your UPI app (6 to 35 letters or digits).');
  return ref;
}
export function effectiveStatus(row,now=Date.now()){
  return row.status==='CREATED'&&Date.parse(row.expires_at)<=now?'EXPIRED':row.status;
}
const accessKeyCache=new Map();
function decodeJwtPart(value){
  if(!/^[A-Za-z0-9_-]+$/.test(value))throw new Error('Invalid token');
  const raw=atob(value.replaceAll('-','+').replaceAll('_','/'));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
export async function verifyAccessToken(request,env){
  const team=String(env.CF_ACCESS_TEAM||'');const audience=String(env.CF_ACCESS_AUD||'');
  if(!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team)||!audience)return null;
  const token=request?.headers.get('cf-access-jwt-assertion');
  if(!token||token.length>8192)return null;
  try{
    const parts=token.split('.');if(parts.length!==3)return null;
    const header=JSON.parse(new TextDecoder().decode(decodeJwtPart(parts[0])));
    const claims=JSON.parse(new TextDecoder().decode(decodeJwtPart(parts[1])));
    const now=Date.now()/1000;
    const audiences=Array.isArray(claims.aud)?claims.aud:[claims.aud];
    if(header.alg!=='RS256'||!header.kid||claims.iss!=='https://'+team||!audiences.includes(audience)||!Number.isFinite(claims.exp)||claims.exp<=now||(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now+30)))return null;
    const cacheKey=team+'|'+header.kid;let cached=accessKeyCache.get(cacheKey);
    if(!cached||cached.expires<Date.now()){
      const response=await fetch('https://'+team+'/cdn-cgi/access/certs',{signal:AbortSignal.timeout(5000)});
      if(!response.ok)return null;
      const jwks=await response.json();const jwk=jwks.keys?.find(key=>key.kid===header.kid&&key.kty==='RSA'&&(!key.alg||key.alg==='RS256'));
      if(!jwk)return null;
      const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
      cached={key,expires:Date.now()+300000};accessKeyCache.set(cacheKey,cached);
    }
    const valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',cached.key,decodeJwtPart(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
    return valid?claims:null;
  }catch{return null;}
}
export async function ownerIdentity(ctx,env,request){
  if(!env.ADMIN_EMAIL)return null;
  try {
    const identity=ctx?.access?await ctx.access.getIdentity():await verifyAccessToken(request,env);
    const email=String(identity?.email||'').trim().toLowerCase();
    return email===String(env.ADMIN_EMAIL).trim().toLowerCase()?{email}:null;
  } catch { return null; }
}
function reply(value,status=200,headers={}){
  return new Response(JSON.stringify(value),{status,headers:{...SECURITY,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}});
}
function fail(message,status=400){return reply({error:message},status);}
async function body(request){
  if(Number(request.headers.get('content-length')||0)>MAX_BODY)throw new Error('The request is too large.');
  const reader=request.body?.getReader();
  if(!reader)throw new Error('A request body is required.');
  let bytes=0;const chunks=[];
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BODY){await reader.cancel();throw new Error('The request is too large.');}chunks.push(value);}
  const buffer=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.byteLength;}
  try{return JSON.parse(new TextDecoder().decode(buffer));}catch{throw new Error('The request must contain valid JSON.');}
}
function publicPayment(row){return {id:row.id,amountPaise:row.amount_paise,note:row.note,merchantName:row.merchant_name,upiId:row.upi_id,status:effectiveStatus(row),createdAt:row.created_at,expiresAt:row.expires_at,reviewedAt:row.reviewed_at||null};}
function privatePayment(row){return {...publicPayment(row),utr:row.utr||null,claimedAt:row.claimed_at||null,decisionNote:row.decision_note||null};}
async function profile(env){
  const {results=[]}=await env.DB.prepare('SELECT key,value FROM gateway_settings').all();
  const settings=Object.fromEntries(results.map(row=>[row.key,row.value]));
  const upiId=settings.upiId||env.UPI_ID||DEFAULT_UPI;
  return {name:settings.name||env.MERCHANT_NAME||DEFAULT_NAME,upiId,...(upiId===DEFAULT_UPI?{qrUrl:'/paytm-business-qr.jpg',qrRecipient:'Aman Mehta'}:{})};
}
async function limited(request,env,kind,max=30){
  const ip=request.headers.get('cf-connecting-ip')||'unknown';
  const bucket=Math.floor(Date.now()/3600000);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(kind+'|'+ip+'|'+bucket));
  const key=Array.from(new Uint8Array(hash)).map(x=>x.toString(16).padStart(2,'0')).join('');
  const now=Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM request_limits WHERE expires_at < ?').bind(now),
    env.DB.prepare('INSERT INTO request_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').bind(key,now+7200000)
  ]);
  const row=await env.DB.prepare('SELECT count FROM request_limits WHERE key=?').bind(key).first();
  return row.count>max;
}
function publicUpi(row){
  const query=new URLSearchParams({pa:row.upi_id,pn:row.merchant_name,am:(row.amount_paise/100).toFixed(2),cu:'INR',tn:row.note.slice(0,80),tr:row.id.replace('pay_','')});
  return 'upi://pay?'+query.toString();
}
async function createPayment(request,env,isOwner){
  if(!isOwner&&await limited(request,env,'create'))return fail('Too many payment requests. Please try again in an hour.',429);
  const input=await body(request);
  const amount=amountToPaise(input.amount);
  const note=String(input.note??'').trim()||'Payment to MEHTA VC';
  if(note.length<2||note.length>120)throw new Error('Add a payment description between 2 and 120 characters.');
  const ttl=isOwner&&[3600,86400,604800].includes(Number(input.ttl))?Number(input.ttl):86400;
  const merchant=await profile(env);
  const id='pay_'+crypto.randomUUID().replaceAll('-','');
  const now=new Date().toISOString();
  const expires=new Date(Date.now()+ttl*1000).toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO payment_links(id,amount_paise,note,merchant_name,upi_id,status,created_at,expires_at) VALUES (?,?,?,?,?,'CREATED',?,?)").bind(id,amount,note,merchant.name,merchant.upiId,now,expires),
    env.DB.prepare('INSERT INTO gateway_audit(id,payment_id,event,actor,details,created_at) VALUES (?,?,?,?,?,?)').bind(crypto.randomUUID(),id,'CREATED',isOwner?'OWNER':'CUSTOMER','Payment request created',now)
  ]);
  const row=await env.DB.prepare('SELECT * FROM payment_links WHERE id=?').bind(id).first();
  return reply({payment:publicPayment(row)},201);
}
async function claim(request,env,row){
  if(await limited(request,env,'claim',20))return fail('Too many reference submissions. Please try again in an hour.',429);
  const input=await body(request);const utr=referenceValue(input.utr);
  if(row.status==='PENDING_REVIEW'&&row.utr===utr)return reply({payment:publicPayment(row)});
  if(effectiveStatus(row)!=='CREATED')return fail('This payment link is no longer accepting a reference.',409);
  const now=new Date().toISOString();
  try{
    const result=await env.DB.batch([
      env.DB.prepare("UPDATE payment_links SET status='PENDING_REVIEW',utr=?,claimed_at=? WHERE id=? AND status='CREATED' AND expires_at>?").bind(utr,now,row.id,now),
      env.DB.prepare("INSERT INTO gateway_audit(id,payment_id,event,actor,details,created_at) SELECT ?,?,'REFERENCE_SUBMITTED','CUSTOMER','Customer submitted a payment reference',? WHERE EXISTS(SELECT 1 FROM payment_links WHERE id=? AND claimed_at=? AND utr=?)").bind(crypto.randomUUID(),row.id,now,row.id,now,utr)
    ]);
    if(!result[0].meta.changes)return fail('The payment status changed. Refresh this page.',409);
  }catch(error){
    if(/unique|constraint/i.test(error.message))return fail('This transaction reference has already been submitted. Contact MEHTA VC if you need help.',409);
    throw error;
  }
  return reply({payment:publicPayment(await env.DB.prepare('SELECT * FROM payment_links WHERE id=?').bind(row.id).first())});
}
async function review(request,env,row,identity){
  const input=await body(request);
  const status=input.decision==='verify'?'VERIFIED':input.decision==='reject'?'REJECTED':null;
  const evidence=String(input.evidence||'').trim();
  if(!status||evidence.length<10||evidence.length>1000)throw new Error('Choose a decision and record at least 10 characters of payment verification notes.');
  if(row.status!=='PENDING_REVIEW')return fail('Only a payment awaiting review can be verified or rejected.',409);
  const now=new Date().toISOString();const eventId=crypto.randomUUID();
  const result=await env.DB.batch([
    env.DB.prepare("UPDATE payment_links SET status=?,reviewed_at=?,decision_note=?,reviewed_by=?,review_event_id=? WHERE id=? AND status='PENDING_REVIEW'").bind(status,now,evidence,identity.email,eventId,row.id),
    env.DB.prepare('INSERT INTO gateway_audit(id,payment_id,event,actor,details,created_at) SELECT ?,?,?,?, ?,? WHERE EXISTS(SELECT 1 FROM payment_links WHERE id=? AND review_event_id=?)').bind(eventId,row.id,status,'OWNER',evidence,now,row.id,eventId)
  ]);
  if(!result[0].meta.changes)return fail('This payment has already been reviewed.',409);
  return reply({payment:privatePayment(await env.DB.prepare('SELECT * FROM payment_links WHERE id=?').bind(row.id).first())});
}
function csvCell(value){let s=String(value??'');if(/^[\s]*[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
async function handler(request,env,ctx){
  const url=new URL(request.url);const path=url.pathname;const method=request.method;
  if(url.hostname==='app.vcmehta.com'){
    url.protocol='https:';url.host='payment.vcmehta.com';
    return new Response(null,{status:308,headers:{...SECURITY,Location:url.href,'Cache-Control':'public, max-age=300'}});
  }
  const identity=await ownerIdentity(ctx,env,request);
  const isOwner=Boolean(identity);
  if(/^\/style(?:\.[a-f0-9]{12})?\.css$/.test(path))return new Response(STYLE,{headers:{...SECURITY,'Content-Type':'text/css; charset=utf-8','Cache-Control':'public, max-age=3600'}});
  if(/^\/theme(?:\.[a-f0-9]{12})?\.js$/.test(path))return new Response(THEME_CLIENT,{headers:{...SECURITY,'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-cache'}});
  if(/^\/app(?:\.[a-f0-9]{12})?\.js$/.test(path))return new Response(CLIENT,{headers:{...SECURITY,'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-cache'}});
  if(/^\/vcmehta-(?:logo|mark)(?:\.[a-f0-9]{12})?\.svg$/.test(path)||path==='/favicon.svg')return new Response(path.startsWith('/vcmehta-logo')?LOGO_SVG:MARK_SVG,{headers:{...SECURITY,'Content-Type':'image/svg+xml','Cache-Control':'public, max-age=3600'}});
  if(path==='/paytm-business-qr.jpg')return new Response(Uint8Array.from(atob(PAYTM_QR_BASE64),c=>c.charCodeAt(0)),{headers:{...SECURITY,'Content-Type':'image/jpeg','Cache-Control':'public, max-age=3600','Content-Disposition':'inline; filename="MEHTA-VC-Paytm-QR.jpg"'}});
  if(path==='/health')return reply({status:'UP',service:'vcmehta-pay'});
  if(path==='/api/me')return reply({signedIn:isOwner,isOwner,setupRequired:!env.ADMIN_EMAIL});
  if(path.startsWith('/api/')){
    if(!env.DB)return fail('The payment database is not configured. Please contact the merchant.',503);
    if(!['GET','HEAD'].includes(method)){
      if(request.headers.get('origin')!==url.origin||request.headers.get('x-requested-with')!=='vcmehta-pay')return fail('Open this payment page directly and try again.',403);
    }
    if(path.startsWith('/api/admin/')&&!isOwner)return fail('Sign in with the merchant account to continue.',403);
    if(path==='/api/profile'&&method==='GET')return reply({profile:await profile(env)});
    if(path==='/api/payments'&&method==='POST')return createPayment(request,env,isOwner);
    if(path==='/api/admin/payments'&&method==='GET'){
      const {results=[]}=await env.DB.prepare('SELECT * FROM payment_links ORDER BY created_at DESC LIMIT 200').all();
      const stats=await env.DB.prepare("SELECT COALESCE(SUM(CASE WHEN status='VERIFIED' THEN amount_paise ELSE 0 END),0) AS verifiedPaise, SUM(CASE WHEN status='PENDING_REVIEW' THEN 1 ELSE 0 END) AS pendingReview, SUM(CASE WHEN status='CREATED' AND expires_at>? THEN 1 ELSE 0 END) AS activeLinks, COUNT(*) AS total FROM payment_links").bind(new Date().toISOString()).first();
      return reply({payments:results.map(privatePayment),stats});
    }
    if(path==='/api/admin/export'&&method==='GET'){
      const {results=[]}=await env.DB.prepare('SELECT * FROM payment_links ORDER BY created_at DESC LIMIT 10000').all();
      const rows=[['Payment ID','Amount INR','Description','Status','UPI reference','Created','Reviewed','Review notes'],...results.map(p=>[p.id,(p.amount_paise/100).toFixed(2),p.note,effectiveStatus(p),p.utr,p.created_at,p.reviewed_at,p.decision_note])];
      return new Response(rows.map(row=>row.map(csvCell).join(',')).join('\r\n'),{headers:{...SECURITY,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="mehta-vc-payments.csv"','Cache-Control':'no-store'}});
    }
    if(path==='/api/admin/profile'&&method==='POST'){
      const input=await body(request);const name=String(input.name||'').trim();const upiId=String(input.upiId||'').trim().toLowerCase();
      if(name.length<2||name.length>60||!/^[-a-zA-Z0-9._]{2,64}@[-a-zA-Z0-9.]{2,64}$/.test(upiId))throw new Error('Enter a display name and a valid UPI ID.');
      await env.DB.batch([env.DB.prepare("INSERT INTO gateway_settings(key,value) VALUES ('name',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(name),env.DB.prepare("INSERT INTO gateway_settings(key,value) VALUES ('upiId',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(upiId)]);
      return reply({profile:await profile(env)});
    }
    const match=path.match(/^\/api\/(admin\/)?payments\/(pay_[a-f0-9]{32})(?:\/(claim|review|cancel|qr\.svg))?$/);
    if(match){
      const row=await env.DB.prepare('SELECT * FROM payment_links WHERE id=?').bind(match[2]).first();
      if(!row)return fail('This payment link could not be found.',404);
      const action=match[3];
      if(!action&&method==='GET')return reply({payment:match[1]?privatePayment(row):{...publicPayment(row),upiUri:effectiveStatus(row)==='CREATED'?publicUpi(row):undefined}});
      if(action==='claim'&&method==='POST'&&!match[1])return claim(request,env,row);
      if(action==='review'&&method==='POST'&&match[1])return review(request,env,row,identity);
      if(action==='cancel'&&method==='POST'&&match[1]){
        const result=await env.DB.prepare("UPDATE payment_links SET status='CANCELLED' WHERE id=? AND status='CREATED'").bind(row.id).run();
        return result.meta.changes?reply({cancelled:true}):fail('Only an unpaid payment link can be cancelled.',409);
      }
      if(action==='qr.svg'&&method==='GET'&&!match[1]){
        if(effectiveStatus(row)!=='CREATED')return fail('This payment link is no longer active.',409);
        const code=qrcode(0,'M');code.addData(publicUpi(row));code.make();
        return new Response(code.createSvgTag({cellSize:4,margin:16,scalable:true}),{headers:{...SECURITY,'Content-Type':'image/svg+xml','Cache-Control':'no-store'}});
      }
    }
    return fail('This endpoint was not found.',404);
  }
  if(path==='/'||path==='/checkout'||path==='/dashboard'||path==='/privacy'||path==='/terms'||/^\/pay\/pay_[a-f0-9]{32}$/.test(path)){
    return new Response(PAGE,{headers:{...SECURITY,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  }
  return new Response('<!doctype html><title>Page not found · MEHTA VC</title><main style="font-family:system-ui;margin:64px"><h1>This page could not be found.</h1><p>The payment link may be incomplete.</p><a href="/">Return to MEHTA VC payments</a></main>',{status:404,headers:{...SECURITY,'Content-Type':'text/html; charset=utf-8'}});
}
export default {async fetch(request,env,ctx){try{return await handler(request,env,ctx);}catch(error){if(error instanceof SyntaxError)return fail('The request could not be read.');const known=/Enter |Add a payment|Choose a decision|request (is|must)|body is/i.test(error.message);if(known)return fail(error.message);console.error('Gateway request failed',error.name);return fail('The request could not be completed. Please try again.',500);}}};
