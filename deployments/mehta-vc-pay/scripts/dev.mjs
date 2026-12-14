import http from 'node:http';
import {mkdirSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {createDatabase} from './sqlite-d1.mjs';
mkdirSync(new URL('../.local/',import.meta.url),{recursive:true});
const DB=createDatabase(new URL('../.local/dev.sqlite',import.meta.url).pathname);
const port=Number(process.env.PORT||5173);
http.createServer(async(req,res)=>{
 try{
  const source=await readFile(new URL('../dist/server/index.js',import.meta.url),'utf8');
  const worker=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const chunks=[];for await(const c of req)chunks.push(c);
  const headers=new Headers(req.headers);
  // Local preview only. Hosted code contains no mock identity mechanism.
  headers.set('cf-connecting-ip','127.0.0.1');
  const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers,...(chunks.length?{body:Buffer.concat(chunks),duplex:'half'}:{})});
  const response=await worker.default.fetch(request,{DB,ADMIN_EMAIL:'owner@example.com',MERCHANT_NAME:'MEHTA VC',UPI_ID:'paytm.s1astwf@pty'},{access:{getIdentity:async()=>({email:'owner@example.com'})}});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(e){console.error(e.message);res.writeHead(500);res.end('Local preview failed');}
}).listen(port,'127.0.0.1',()=>console.log('MEHTA VC preview: http://127.0.0.1:'+port));
