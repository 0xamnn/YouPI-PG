import {copyFile, mkdir, readdir} from 'node:fs/promises';
import {resolve} from 'node:path';

const destination=process.argv[2];
if(!destination)throw new Error('Pass an empty deployment staging directory.');
await mkdir(destination,{recursive:true});
if((await readdir(destination)).length)throw new Error('Deployment staging directory must be empty.');
for(const name of ['_worker.js','_routes.json','index.html']){
  await copyFile(new URL('../dist/'+name,import.meta.url),resolve(destination,name));
}
console.log('Staged the worker, route manifest and HTML; no runtime settings or local data included.');
