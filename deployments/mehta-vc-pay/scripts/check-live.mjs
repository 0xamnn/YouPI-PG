import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const origin='https://payment.vcmehta.com';
const built=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
const expectedAsset=built.match(/src="(\/app\.[a-f0-9]{12}\.js)"/)?.[1];
assert.ok(expectedAsset,'The release must use a content-hashed app asset.');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let lastError;
for(let attempt=0;attempt<12;attempt++){
  try{
    for(const path of ['/','/checkout']){
      const response=await fetch(origin+path,{signal:AbortSignal.timeout(15000)});
      assert.equal(response.status,200,`${path} must be public`);
      assert.ok((await response.text()).includes(expectedAsset),`${path} must serve this release`);
    }
    const client=await fetch(origin+expectedAsset,{signal:AbortSignal.timeout(15000)});
    assert.equal(client.status,200,'The released app asset must load.');
    const body=await client.text();
    assert.ok(body.includes('function landing()')&&body.includes('/checkout'),'Landing and checkout code must be deployed.');
    const profile=await fetch(origin+'/api/profile',{signal:AbortSignal.timeout(15000)});
    assert.equal(profile.status,200,'Public profile must load.');
    assert.ok((await profile.json()).profile,'Profile API must return a profile.');
    for(const path of ['/dashboard','/api/me','/api/admin/payments']){
      const response=await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(15000)});
      if([301,302,303,307,308].includes(response.status)){
        const target=new URL(response.headers.get('location'),origin);
        assert.ok(target.hostname.endsWith('.cloudflareaccess.com'),'Private routes must redirect to Cloudflare Access.');
      }else{
        assert.ok([401,403].includes(response.status),`${path} must reject unauthenticated access`);
      }
    }
    console.log('Live release verified: landing, checkout, assets, profile and owner-only routes.');
    process.exit(0);
  }catch(error){lastError=error;if(attempt<11)await sleep(5000);}
}
throw lastError;
