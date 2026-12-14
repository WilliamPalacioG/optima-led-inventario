export const locations = () => Array.from({length:50},(_,i)=>['D','I'].map(side=>`OP${String(i+1).padStart(3,'0')}${side}`)).flat();
export const initialState = () => ({version:1,products:[],locations:locations(),balances:[],moves:[]});
export function quantity(s,id,loc){return s.balances.find(b=>b.product_id===id&&b.location===loc)?.quantity||0;}
export function total(s,id){return s.balances.filter(b=>b.product_id===id).reduce((a,b)=>a+b.quantity,0);}
const text=(v,max=200)=>String(v??'').trim().slice(0,max);
function assert(ok,msg){if(!ok)throw Error(msg);}
export function applyCommand(state,cmd,actor='Prueba local',role='admin'){
 const s=structuredClone(state); assert(role!=='reader','Tu perfil solo permite consultar.');
 if(cmd.action==='product'){
  assert(role==='admin','Solo un administrador puede crear productos.');
  const reference=text(cmd.reference,80).toUpperCase(),name=text(cmd.name),category=text(cmd.category,80);
  assert(reference&&name&&category,'Completa referencia, nombre y categoría.');
  assert(!s.products.some(p=>p.reference===reference),'La referencia ya existe.');
  const min_stock=Number(cmd.min_stock);assert(Number.isSafeInteger(min_stock)&&min_stock>=0&&min_stock<=1000000000,'Stock mínimo no válido.');
  s.products.push({id:cmd.id,reference,name,category,min_stock});return s;
 }
 if(cmd.action==='location'){
  assert(role==='admin','Solo un administrador puede crear ubicaciones.');
  const loc=text(cmd.location,40).toUpperCase();assert(/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(loc),'Usa entre 2 y 40 letras, números, guiones o guiones bajos.');assert(!s.locations.includes(loc),'La ubicación ya existe.');s.locations.push(loc);s.locations.sort();return s;
 }
 assert(cmd.action==='move'||cmd.action==='reverse','Operación desconocida.');
 assert(cmd.id,'Falta identificador de operación.');
 if(s.moves.some(m=>m.id===cmd.id))return s;
 let m;
 if(cmd.action==='reverse'){
  assert(role==='admin','Solo un administrador puede anular movimientos.');
  const original=s.moves.find(m=>m.id===cmd.original_id);
  assert(original&&original.type!=='anulacion','Movimiento no anulable.');assert(!s.moves.some(m=>m.original_id===original.id),'El movimiento ya está anulado.');
  assert(text(cmd.notes),'Indica el motivo de la anulación.');
  m={...original,id:cmd.id,type:'anulacion',source:original.target,target:original.source,original_id:original.id,destination:'Anulación',person:actor,notes:text(cmd.notes,1000)};
 }else{
  assert(['entrada','salida','traslado'].includes(cmd.type),'Tipo no válido.');
  const q=Number(cmd.quantity);assert(Number.isSafeInteger(q)&&q>0&&q<=1000000000,'La cantidad debe ser un entero positivo (máximo 1.000.000.000).');
  assert(s.products.some(p=>p.id===cmd.product_id),'Selecciona una referencia válida.');
  m={id:cmd.id,type:cmd.type,product_id:cmd.product_id,quantity:q,source:cmd.type==='entrada'?null:cmd.source,target:cmd.type==='salida'?null:cmd.target,person:text(cmd.person),destination:text(cmd.destination),notes:text(cmd.notes,1000),original_id:null};
  if(m.type==='salida')assert(m.person&&m.destination,'Indica quién retira y el destino del material.');
 }
 if(cmd.action==='move'){assert(m.type!=='traslado'||(m.source&&m.target),'Completa origen y destino.');}
 assert(m.source||m.target,'Falta ubicación.');assert(!m.source||s.locations.includes(m.source),'Origen no válido.');assert(!m.target||s.locations.includes(m.target),'Destino no válido.');assert(!m.source||m.source!==m.target,'Origen y destino deben ser distintos.');
 const adjust=(loc,delta)=>{if(!loc)return;let b=s.balances.find(b=>b.product_id===m.product_id&&b.location===loc);if(!b){b={product_id:m.product_id,location:loc,quantity:0};s.balances.push(b);}const n=b.quantity+delta;assert(n>=0,'Stock insuficiente en la ubicación de origen.');assert(Number.isSafeInteger(n)&&n<=1000000000,'El saldo supera el límite permitido.');b.quantity=n;};
 adjust(m.source,-m.quantity);adjust(m.target,m.quantity);m.created_at=new Date().toISOString();m.seq=(s.moves[0]?.seq||s.moves.length)+1;m.actor=actor;s.moves.unshift(m);return s;
}
export function validateBackup(s){
 assert(s&&s.version===1&&Array.isArray(s.products)&&Array.isArray(s.locations)&&Array.isArray(s.moves)&&Array.isArray(s.balances),'Copia incompatible.');
 assert(s.products.length<=100000&&s.moves.length<=500000,'Copia demasiado grande.');
 assert(new Set(s.locations).size===s.locations.length&&s.locations.every(l=>typeof l==='string'&&/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(l)),'Ubicaciones no válidas.');
 assert(new Set(s.products.map(p=>p.id)).size===s.products.length&&new Set(s.products.map(p=>p.reference)).size===s.products.length,'Productos duplicados.');
 s.products.forEach(p=>assert(typeof p.id==='string'&&p.id&&typeof p.reference==='string'&&p.reference&&typeof p.name==='string'&&typeof p.category==='string'&&Number.isSafeInteger(p.min_stock)&&p.min_stock>=0&&p.min_stock<=1000000000,'Producto no válido.'));
 assert(new Set(s.moves.map(m=>m.id)).size===s.moves.length,'Movimientos duplicados.');
 const replay={...s,balances:[],moves:[]};
 for(const m of [...s.moves].reverse()){
  assert(typeof m.id==='string'&&m.id&&typeof m.actor==='string'&&typeof m.person==='string'&&typeof m.destination==='string'&&typeof m.notes==='string'&&Number.isFinite(Date.parse(m.created_at)),'Movimiento no válido.');
  const c=m.type==='anulacion'?{action:'reverse',id:m.id,original_id:m.original_id,notes:m.notes}:{...m,action:'move'};
  const next=applyCommand(replay,c,m.actor);replay.balances=next.balances;replay.moves=next.moves;
  const generated=next.moves[0];assert(generated.product_id===m.product_id&&generated.quantity===m.quantity&&generated.source===m.source&&generated.target===m.target,'Historial incoherente.');
 }
 assert(new Set(s.balances.map(b=>`${b.product_id}/${b.location}`)).size===s.balances.length,'Saldos duplicados.');
 s.balances.forEach(b=>assert(s.products.some(p=>p.id===b.product_id)&&s.locations.includes(b.location)&&Number.isSafeInteger(b.quantity)&&b.quantity>=0&&b.quantity<=1000000000&&quantity(replay,b.product_id,b.location)===b.quantity,'Saldo incoherente con el historial.'));
 replay.balances.forEach(b=>assert(quantity(s,b.product_id,b.location)===b.quantity,'Faltan saldos de movimientos.'));return s;
}
