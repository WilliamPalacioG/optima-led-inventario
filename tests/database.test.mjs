import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;`);
await db.exec(await fs.readFile(new URL('../supabase.sql',import.meta.url),'utf8'));
const admin='00000000-0000-0000-0000-000000000001',operator='00000000-0000-0000-0000-000000000002',reader='00000000-0000-0000-0000-000000000003',outsider='00000000-0000-0000-0000-000000000004';
for(const [id,role]of [[admin,'admin'],[operator,'operator'],[reader,'reader'],[outsider,null]]){await db.query('insert into auth.users values($1,$2)',[id,`${role||'outsider'}@example.test`]);if(role)await db.query('insert into public.inventory_members(user_id,role)values($1,$2)',[id,role]);}
async function user(id){await db.query(`select set_config('request.jwt.claim.sub',$1,false)`,[id]);await db.exec('set role authenticated');}
async function cmd(p){return db.query('select public.inventory_command($1::jsonb) result',[JSON.stringify(p)]);}
async function snap(){return (await db.query('select public.inventory_snapshot() s')).rows[0].s;}
let n=10;const id=()=>`10000000-0000-0000-0000-${String(++n).padStart(12,'0')}`;const pid=id();
await user(admin);assert.equal((await snap()).locations.length,100);
await cmd({action:'product',id:pid,reference:'LED-01',name:'Panel',category:'Iluminación',min_stock:5});
const entry={action:'move',id:id(),type:'entrada',product_id:pid,quantity:10,target:'OP001D'};await cmd(entry);await cmd(entry);
assert.equal((await snap()).moves.length,1);
await cmd({action:'move',id:id(),type:'salida',product_id:pid,quantity:3,source:'OP001D',person:'Persona',destination:'Obra'});
await assert.rejects(cmd({action:'move',id:id(),type:'salida',product_id:pid,quantity:8,source:'OP001D',person:'Persona',destination:'Obra'}),/insuficiente/);
const transfer={action:'move',id:id(),type:'traslado',product_id:pid,quantity:2,source:'OP001D',target:'OP001I'};await cmd(transfer);
let s=await snap();assert.equal(s.balances.find(b=>b.location==='OP001D').quantity,5);assert.equal(s.balances.find(b=>b.location==='OP001I').quantity,2);
await cmd({action:'reverse',id:id(),original_id:transfer.id,notes:'Error'});
await assert.rejects(cmd({action:'reverse',id:id(),original_id:transfer.id,notes:'Otra'}),/ya está/);
await assert.rejects(cmd({action:'reverse',id:id(),original_id:entry.id,notes:'No hay suficiente saldo'}),/insuficiente/);
await user(operator);await cmd({action:'move',id:id(),type:'entrada',product_id:pid,quantity:1,target:'OP001I'});
await assert.rejects(cmd({action:'location',location:'OP051D'}),/administrador/);
await assert.rejects(cmd({action:'reverse',id:id(),original_id:entry.id,notes:'X'}),/administrador/);
await user(reader);assert.equal((await snap()).products.length,1);await assert.rejects(cmd(entry),/permiso/);
await assert.rejects(db.exec(`insert into public.inventory_locations values('HACK')`),/permission denied/);
await user(outsider);await assert.rejects(snap(),/sin acceso/);
await db.exec('reset role');await db.query('update inventory_members set enabled=false where user_id=$1',[admin]);await user(admin);await assert.rejects(snap(),/sin acceso/);await assert.rejects(cmd(entry),/permiso/);
await db.exec('reset role;set role anon');await assert.rejects(snap(),/permission denied/);
console.log('PASS SQL: schema, 100 estanterías, entradas/salidas/traslados, stock insuficiente, idempotencia, anulaciones, roles, acceso directo denegado, cuenta ajena y cuenta deshabilitada.');await db.close();
