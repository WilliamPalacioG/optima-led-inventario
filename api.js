import {initialState,applyCommand,validateBackup} from './model.js';
const KEY='optima-led-local-v1';
const cfg=window.OPTIMA_CONFIG||{};
export const configured=!!(cfg.supabaseUrl&&cfg.supabaseKey);
let session=null,mode='cloud',role='reader';
export const api={get mode(){return mode;},get role(){return role;},get user(){return mode==='local'?'Prueba local':session?.user?.email||'';},
 async login(email,password){
  if(!configured)throw Error('Configura Supabase en config.js siguiendo la guía, o utiliza el modo de prueba local.');
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cfg.supabaseUrl))throw Error('La URL de Supabase no es válida.');
  session=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})},false);mode='cloud';
 },
 local(){mode='local';role='admin';session=null;},
 async logout(){if(session)try{await request('/auth/v1/logout',{method:'POST'});}catch{}session=null;role='reader';},
 async load(){if(mode==='local'){const raw=localStorage.getItem(KEY);return raw?JSON.parse(raw):initialState();}
  const s=await request('/rest/v1/rpc/inventory_snapshot',{method:'POST',body:'{}'});role=s.role;return s;
 },
 async command(cmd){if(mode==='local'){
  const update=async()=>{const s=await api.load();const next=applyCommand(s,cmd);localStorage.setItem(KEY,JSON.stringify(next));return next;};
  return navigator.locks?navigator.locks.request(KEY,update):update();
 }
 if(!navigator.onLine)throw Error('Necesitas conexión para registrar un movimiento compartido.');
 await request('/rest/v1/rpc/inventory_command',{method:'POST',body:JSON.stringify({p:cmd})});
 try{return await api.load();}catch(e){e.operationRejected=false;throw e;}
 },
 async restore(s){if(mode!=='local')throw Error('La restauración compartida debe realizarla el administrador de la base de datos.');validateBackup(s);const restore=async()=>{const current=await api.load();if(current.moves.length||current.products.length)throw Error('Restaura únicamente sobre un inventario local vacío.');localStorage.setItem(KEY,JSON.stringify(s));};return navigator.locks?navigator.locks.request(KEY,restore):restore();}
};
async function request(path,options={},useSession=true){
 if(useSession&&!session)throw Error('Inicia sesión para continuar.');
 if(useSession&&session.expires_at&&Date.now()/1000>session.expires_at-60){
  session=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})},false);
 }
 const headers={apikey:cfg.supabaseKey,'Content-Type':'application/json'};
 if(useSession)headers.Authorization=`Bearer ${session.access_token}`;
 const res=await fetch(cfg.supabaseUrl.replace(/\/$/,'')+path,{...options,headers,signal:AbortSignal.timeout(20000)});
 const body=await res.text();let data;try{data=body?JSON.parse(body):null;}catch{throw Error('Respuesta inesperada del servidor.');}
 if(!res.ok){const e=Error(data?.msg||data?.message||data?.error_description||'No se pudo completar la operación.');e.operationRejected=res.status>=400&&res.status<500;throw e;}
 if(data?.access_token)data.expires_at=Math.floor(Date.now()/1000)+(data.expires_in||3600);return data;
}
