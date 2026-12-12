import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function createDatabase(path=':memory:'){
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON');
 const exists=db.prepare("SELECT name FROM sqlite_master WHERE name='payment_links'").get();
 if(!exists)db.exec(readFileSync(new URL('../drizzle/0000_gateway.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
 function prepare(sql,params=[]){return {bind(...values){return prepare(sql,values);},async first(){return db.prepare(sql).get(...params)||null;},async all(){return {results:db.prepare(sql).all(...params)};},async run(){const r=db.prepare(sql).run(...params);return {meta:{changes:Number(r.changes)}};},_sql:sql,_params:params};}
 return {prepare,async batch(statements){db.exec('BEGIN IMMEDIATE');try{const results=[];for(const item of statements)results.push(await item.run());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}},close(){db.close();},raw:db};
}
