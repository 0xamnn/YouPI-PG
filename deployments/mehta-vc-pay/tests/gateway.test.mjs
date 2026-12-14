import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDatabase} from '../scripts/sqlite-d1.mjs';
const source=await readFile(new URL('../dist/server/index.js',import.meta.url),'utf8');
const module=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const origin='https://payment.vcmehta.com';
function fixture(){const DB=createDatabase();const env={DB,ADMIN_EMAIL:'owner@example.com'};return {DB,env,async call(path,{method='GET',data,owner=false,csrf=true}={}){const headers=new Headers();if(owner)headers.set('oai-authenticated-user-id','forged-untrusted-header');if(data){headers.set('content-type','application/json');if(csrf){headers.set('origin',origin);headers.set('x-requested-with','vcmehta-pay');}}const response=await module.default.fetch(new Request(origin+path,{method,headers,...(data?{body:JSON.stringify(data)}:{})}),env,owner?{access:{getIdentity:async()=>({email:'owner@example.com'})}}:{});const type=response.headers.get('content-type');return {response,value:type.includes('json')?await response.json():await response.text()};}};}
test('amount parsing uses exact paise and rejects malformed or out-of-range values',()=>{assert.equal(module.amountToPaise('499.09'),49909);for(const v of ['0','-1','1.001','Infinity','1e3','100000.01','abc'])assert.throws(()=>module.amountToPaise(v));});
test('Paytm switch uses the uploaded merchant QR and preserves the receiving account on legacy requests',async()=>{
  const f=fixture();
  try{
    await f.call('/api/admin/profile',{method:'POST',owner:true,data:{name:'MEHTA VC',upiId:'mehtavc@ptyes'}});
    const legacy=(await f.call('/api/payments',{method:'POST',data:{amount:'100',note:'Legacy receiving account'}})).value.payment;
    assert.equal((await f.call('/api/profile')).value.profile.qrUrl,undefined);
    await f.call('/api/admin/profile',{method:'POST',owner:true,data:{name:'MEHTA VC',upiId:'paytm.s1astwf@pty'}});
    const profile=(await f.call('/api/profile')).value.profile;
    assert.equal(profile.upiId,'paytm.s1astwf@pty');
    assert.equal(profile.qrUrl,'/paytm-business-qr.jpg');
    const created=(await f.call('/api/payments',{method:'POST',data:{amount:'499.09',note:'Paytm merchant checkout'}})).value.payment;
    const payment=(await f.call('/api/payments/'+created.id)).value.payment;
    const query=new URL(payment.upiUri).searchParams;
    assert.equal(query.get('pa'),'paytm.s1astwf@pty');
    assert.equal(query.get('am'),'499.09');
    assert.equal((await f.call('/api/payments/'+legacy.id)).value.payment.upiId,'mehtavc@ptyes');
    const qr=await module.default.fetch(new Request(origin+profile.qrUrl),f.env,{});
    assert.equal(qr.status,200);
    assert.equal(qr.headers.get('content-type'),'image/jpeg');
    assert.deepEqual(Buffer.from(await qr.arrayBuffer()),await readFile(new URL('../web/assets/paytm-business-qr.jpg',import.meta.url)));
  }finally{f.DB.close();}
});
test('dashboard, export, account changes, and decisions require the configured owner',async()=>{const f=fixture();for(const path of ['/api/admin/payments','/api/admin/export'])assert.equal((await f.call(path)).response.status,403);assert.equal((await f.call('/api/admin/profile',{method:'POST',data:{name:'Attacker',upiId:'bad@upi'}})).response.status,403);f.DB.close();});
test('missing Access context, spoofed headers, and another email never grant owner access',async()=>{assert.equal(await module.ownerIdentity({}, {ADMIN_EMAIL:'owner@example.com'}),null);assert.equal(await module.ownerIdentity({access:{getIdentity:async()=>({email:'someone@example.com'})}},{ADMIN_EMAIL:'owner@example.com'}),null);assert.equal(await module.ownerIdentity({access:{getIdentity:async()=>({email:'owner@example.com'})}},{}),null);});
test('cross-site write attempts are rejected',async()=>{const f=fixture();assert.equal((await f.call('/api/payments',{method:'POST',data:{amount:'100',note:'Test invoice'},owner:true,csrf:false})).response.status,403);f.DB.close();});
test('full manual review workflow preserves amount, hides private fields, and requires evidence',async()=>{const f=fixture();const created=await f.call('/api/payments',{method:'POST',owner:true,data:{amount:'499.09',note:'Test invoice'}});assert.equal(created.response.status,201);const id=created.value.payment.id;assert.equal(created.value.payment.amountPaise,49909);const qr=await f.call('/api/payments/'+id+'/qr.svg');assert.equal(qr.response.status,200);assert.match(qr.value,/<svg/);const claimed=await f.call('/api/payments/'+id+'/claim',{method:'POST',data:{utr:'123456789012',amount:'1',status:'VERIFIED'}});assert.equal(claimed.value.payment.status,'PENDING_REVIEW');assert.equal(claimed.value.payment.amountPaise,49909);const publicResult=await f.call('/api/payments/'+id);assert.equal(publicResult.value.payment.utr,undefined);assert.equal(publicResult.value.payment.decisionNote,undefined);assert.equal((await f.call('/api/admin/payments/'+id+'/review',{method:'POST',data:{decision:'verify',evidence:'Checked the receiving bank statement'}})).response.status,403);assert.equal((await f.call('/api/admin/payments/'+id+'/review',{method:'POST',owner:true,data:{decision:'verify',evidence:'ok'}})).response.status,400);const reviewed=await f.call('/api/admin/payments/'+id+'/review',{method:'POST',owner:true,data:{decision:'verify',evidence:'Matched exact amount and reference in receiving bank records'}});assert.equal(reviewed.value.payment.status,'VERIFIED');assert.equal((await f.call('/api/admin/payments/'+id+'/review',{method:'POST',owner:true,data:{decision:'reject',evidence:'Trying to reverse a completed review'}})).response.status,409);assert.equal((await f.call('/api/payments/'+id+'/qr.svg')).response.status,409);assert.equal(f.DB.raw.prepare("SELECT COUNT(*) AS n FROM gateway_audit WHERE payment_id=? AND event='VERIFIED'").get(id).n,1);f.DB.close();});
test('reused transaction references do not mark another payment as paid',async()=>{const f=fixture();const create=async()=> (await f.call('/api/payments',{method:'POST',owner:true,data:{amount:'100',note:'Test invoice'}})).value.payment.id;const a=await create(),b=await create();await f.call('/api/payments/'+a+'/claim',{method:'POST',data:{utr:'999999999999'}});assert.equal((await f.call('/api/payments/'+b+'/claim',{method:'POST',data:{utr:'999999999999'}})).response.status,409);assert.equal((await f.call('/api/payments/'+b)).value.payment.status,'CREATED');f.DB.close();});
test('receiving account and name are snapshotted on each link',async()=>{const f=fixture();const id=(await f.call('/api/payments',{method:'POST',owner:true,data:{amount:'100',note:'Original invoice'}})).value.payment.id;await f.call('/api/admin/profile',{method:'POST',owner:true,data:{name:'New merchant name',upiId:'changed@upi'}});const old=(await f.call('/api/payments/'+id)).value.payment;assert.equal(old.upiId,'paytm.s1astwf@pty');assert.equal(old.merchantName,'MEHTA VC');f.DB.close();});
test('expired requests reject payment references and cannot be reviewed as verified',async()=>{const f=fixture();const id=(await f.call('/api/payments',{method:'POST',owner:true,data:{amount:'100',note:'Expired invoice'}})).value.payment.id;f.DB.raw.prepare('UPDATE payment_links SET expires_at=? WHERE id=?').run('2000-01-01T00:00:00.000Z',id);assert.equal((await f.call('/api/payments/'+id)).value.payment.status,'EXPIRED');assert.equal((await f.call('/api/payments/'+id+'/claim',{method:'POST',data:{utr:'123456123456'}})).response.status,409);f.DB.close();});
test('Access JWTs require a valid signature, issuer, audience, expiry, and authorized email',async()=>{
  const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'test-access-key',alg:'RS256'};
  const env={ADMIN_EMAIL:'owner@example.com',CF_ACCESS_TEAM:'test-mehta-vc.cloudflareaccess.com',CF_ACCESS_AUD:'merchant-dashboard'};
  const now=Math.floor(Date.now()/1000);
  const base={iss:'https://'+env.CF_ACCESS_TEAM,aud:[env.CF_ACCESS_AUD],exp:now+300,nbf:now-10,email:env.ADMIN_EMAIL};
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const make=async(patch={},header={alg:'RS256',kid:jwk.kid})=>{
    const data=encode(header)+'.'+encode({...base,...patch});
    const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(data));
    return data+'.'+Buffer.from(signature).toString('base64url');
  };
  const request=token=>new Request(origin+'/api/me',{headers:{'cf-access-jwt-assertion':token}});
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async url=>{assert.equal(url,'https://'+env.CF_ACCESS_TEAM+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]});};
  try{
    const valid=await make();
    assert.deepEqual(await module.ownerIdentity({},env,request(valid)),{email:env.ADMIN_EMAIL});
    for(const patch of [{iss:'https://other.cloudflareaccess.com'},{aud:['other-app']},{exp:now-1},{nbf:now+3600}])assert.equal(await module.verifyAccessToken(request(await make(patch)),env),null);
    assert.equal(await module.ownerIdentity({},env,request(await make({email:'someone@example.com'}))),null);
    assert.equal(await module.verifyAccessToken(request(await make({}, {alg:'none',kid:jwk.kid})),env),null);
    const parts=valid.split('.');parts[1]=encode({...base,email:'attacker@example.com'});
    assert.equal(await module.verifyAccessToken(request(parts.join('.')),env),null);
    assert.equal(await module.verifyAccessToken(request('malformed.token'),env),null);
  }finally{globalThis.fetch=originalFetch;}
});
