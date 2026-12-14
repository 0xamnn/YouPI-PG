import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);
const read=p=>readFile(new URL(p,root),'utf8');
const [qr,api,page,css,rawClient,theme]=await Promise.all(['worker/qr-lib.js','worker/api.js','web/index.html','web/style.css','web/app.js','web/theme.js'].map(read));
const assetVersion=value=>createHash('sha256').update(value).digest('hex').slice(0,12);
const [logo,mark]=await Promise.all(['web/assets/vcmehta-logo.svg','web/assets/vcmehta-mark.svg'].map(read));
const client=rawClient.replace('/vcmehta-logo.svg?v=dark','/vcmehta-logo.'+assetVersion(logo)+'.svg').replaceAll('/vcmehta-mark.svg','/vcmehta-mark.'+assetVersion(mark)+'.svg');
const versionedPage=page.replace('/theme.js','/theme.'+assetVersion(theme)+'.js').replace('/style.css','/style.'+assetVersion(css)+'.css').replace('/app.js','/app.'+assetVersion(client)+'.js').replace('/favicon.svg?v=vcmehta','/vcmehta-mark.'+assetVersion(mark)+'.svg');
await rm(new URL('dist/',root),{recursive:true,force:true});
await mkdir(new URL('dist/server/',root),{recursive:true});
const merchantQr=(await readFile(new URL('web/assets/paytm-business-qr.jpg',root))).toString('base64');
const source=qr.replace(/export default qrcode;\s*export \{ qrcode \};?\s*$/,'')+'\nconst PAGE='+JSON.stringify(versionedPage)+';\nconst STYLE='+JSON.stringify(css)+';\nconst CLIENT='+JSON.stringify(client)+';\nconst THEME_CLIENT='+JSON.stringify(theme)+';\nconst PAYTM_QR_BASE64='+JSON.stringify(merchantQr)+';\nconst LOGO_SVG='+JSON.stringify(logo)+';\nconst MARK_SVG='+JSON.stringify(mark)+';\n'+api;
await writeFile(new URL('dist/server/index.js',root),source);
await writeFile(new URL('dist/_worker.js',root),source);
await writeFile(new URL('dist/index.html',root),versionedPage);
await writeFile(new URL('dist/_routes.json',root),JSON.stringify({version:1,include:['/*'],exclude:[]}));

console.log('Built MEHTA VC payment gateway');
