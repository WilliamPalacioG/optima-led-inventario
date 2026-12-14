-- Óptima LED · instalación NUEVA. Ejecutar una vez en SQL Editor de Supabase.
-- No habilita el acceso a quien se registra: requiere inventory_members explícito.
begin;
create table public.inventory_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('admin','operator','reader')),
 enabled boolean not null default true
);
create table public.inventory_locations(code text primary key check(code ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'));
create table public.inventory_products (
 id uuid primary key,reference text not null unique check(length(reference) between 1 and 80),
 name text not null check(length(name) between 1 and 200),category text not null check(length(category) between 1 and 80),
 min_stock bigint not null default 0 check(min_stock between 0 and 1000000000)
);
create table public.inventory_balances (
 product_id uuid references public.inventory_products(id),location text references public.inventory_locations(code),
 quantity bigint not null default 0 check(quantity between 0 and 1000000000),primary key(product_id,location)
);
create table public.inventory_moves (
 seq bigint generated always as identity unique,
 id uuid primary key,type text not null check(type in ('entrada','salida','traslado','anulacion')),
 product_id uuid not null references public.inventory_products(id),quantity bigint not null check(quantity between 1 and 1000000000),
 source text references public.inventory_locations(code),target text references public.inventory_locations(code),
 person text not null default '',destination text not null default '',notes text not null default '',
 actor text not null,actor_id uuid not null references auth.users(id),created_at timestamptz not null default clock_timestamp(),
 original_id uuid unique references public.inventory_moves(id),
 check(source is not null or target is not null),check(source is distinct from target)
);
create index inventory_moves_product_date on public.inventory_moves(product_id,created_at desc);
insert into public.inventory_locations(code)
select 'OP'||lpad(n::text,3,'0')||s from generate_series(1,50) n cross join unnest(array['D','I']) s;
alter table public.inventory_members enable row level security;
alter table public.inventory_locations enable row level security;
alter table public.inventory_products enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.inventory_moves enable row level security;
-- Sin privilegios directos. Todas las lecturas/escrituras pasan por funciones verificadas.
revoke all on public.inventory_members,public.inventory_locations,public.inventory_products,public.inventory_balances,public.inventory_moves from anon,authenticated;

create function public.inventory_snapshot() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r text;result jsonb;
begin
 select role into r from public.inventory_members where user_id=auth.uid() and enabled;
 if r is null then raise exception 'Cuenta sin acceso al inventario. Contacta con el administrador.';end if;
 -- Una única sentencia SELECT proporciona una instantánea coherente.
 select jsonb_build_object('version',1,'role',r,
 'locations',coalesce((select jsonb_agg(code order by code) from public.inventory_locations),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(to_jsonb(p) order by p.reference) from public.inventory_products p),'[]'::jsonb),
 'balances',coalesce((select jsonb_agg(to_jsonb(b)) from public.inventory_balances b),'[]'::jsonb),
 'moves',coalesce((select jsonb_agg(to_jsonb(m) order by m.seq desc) from public.inventory_moves m),'[]'::jsonb)) into result;
 return result;
end;$$;

create function public.inventory_command(p jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r text;action text:=p->>'action';mid uuid;pid uuid;q bigint;src text;dst text;
 kind text;person_name text:=left(trim(coalesce(p->>'person','')),200);
 destination_name text:=left(trim(coalesce(p->>'destination','')),200);
 note text:=left(trim(coalesce(p->>'notes','')),1000);actor_name text;orig public.inventory_moves;
 ref text;product_name text;cat text;minimum bigint;loc text;balance bigint;original uuid;
begin
 -- Serializa las escrituras y evita doble gasto entre móviles y traslados cruzados.
 perform pg_advisory_xact_lock(781420011);
 select role into r from public.inventory_members where user_id=auth.uid() and enabled;
 if r is null or r='reader' then raise exception 'No tienes permiso para modificar el inventario.';end if;
 select email into actor_name from auth.users where id=auth.uid();
 if action='product' then
  if r<>'admin' then raise exception 'Solo un administrador puede crear productos.';end if;
  ref:=upper(trim(p->>'reference'));product_name:=trim(p->>'name');cat:=trim(p->>'category');
  if coalesce(ref,'')='' or coalesce(product_name,'')='' or coalesce(cat,'')='' then raise exception 'Completa referencia, nombre y categoría.';end if;
  if coalesce(p->>'min_stock','') !~ '^[0-9]+$' then raise exception 'Stock mínimo no válido.';end if;
  minimum:=(p->>'min_stock')::bigint;
  if exists(select 1 from public.inventory_products where id=(p->>'id')::uuid and reference=ref and name=product_name and category=cat and min_stock=minimum) then return jsonb_build_object('ok',true);end if;
  insert into public.inventory_products(id,reference,name,category,min_stock)values((p->>'id')::uuid,ref,product_name,cat,minimum);
  return jsonb_build_object('ok',true);
 elsif action='location' then
  if r<>'admin' then raise exception 'Solo un administrador puede crear ubicaciones.';end if;
  loc:=upper(trim(p->>'location'));
  insert into public.inventory_locations(code)values(loc) on conflict do nothing;
  return jsonb_build_object('ok',true);
 elsif action not in ('move','reverse') or action is null then raise exception 'Operación desconocida.';
 end if;
 mid:=(p->>'id')::uuid;
 if exists(select 1 from public.inventory_moves where id=mid) then return jsonb_build_object('ok',true,'already_applied',true);end if;
 if action='reverse' then
  if r<>'admin' then raise exception 'Solo un administrador puede anular movimientos.';end if;
  if note='' then raise exception 'Indica el motivo de la anulación.';end if;
  select * into orig from public.inventory_moves where id=(p->>'original_id')::uuid;
  if orig.id is null or orig.type='anulacion' then raise exception 'Movimiento no anulable.';end if;
  if exists(select 1 from public.inventory_moves where original_id=orig.id) then raise exception 'El movimiento ya está anulado.';end if;
  original:=orig.id;pid:=orig.product_id;q:=orig.quantity;src:=orig.target;dst:=orig.source;kind:='anulacion';destination_name:='Anulación';person_name:=actor_name;
 else
  kind:=p->>'type';
  if kind is null or kind not in('entrada','salida','traslado') then raise exception 'Tipo no válido.';end if;
  if coalesce(p->>'quantity','') !~ '^[0-9]+$' then raise exception 'La cantidad debe ser un entero positivo.';end if;
  q:=(p->>'quantity')::bigint;
  if q<1 or q>1000000000 then raise exception 'Cantidad fuera de rango.';end if;
  pid:=(p->>'product_id')::uuid;
  if not exists(select 1 from public.inventory_products where id=pid) then raise exception 'Selecciona un producto válido.';end if;
  src:=case when kind='entrada' then null else nullif(p->>'source','') end;
  dst:=case when kind='salida' then null else nullif(p->>'target','') end;
  if kind='salida' and (person_name='' or destination_name='') then raise exception 'Indica la persona que retira y el destino.';end if;
  if kind='entrada' and dst is null or kind='salida' and src is null or kind='traslado' and (src is null or dst is null) then raise exception 'Completa las ubicaciones.';end if;
 end if;
 if src is not null and src=dst then raise exception 'Origen y destino deben ser distintos.';end if;
 if src is not null and not exists(select 1 from public.inventory_locations where code=src) or dst is not null and not exists(select 1 from public.inventory_locations where code=dst) then raise exception 'Ubicación no válida.';end if;
 if src is not null then
  select quantity into balance from public.inventory_balances where product_id=pid and location=src;
  if coalesce(balance,0)<q then raise exception 'Stock insuficiente en la ubicación de origen.';end if;
  update public.inventory_balances set quantity=quantity-q where product_id=pid and location=src;
 end if;
 if dst is not null then
  insert into public.inventory_balances(product_id,location,quantity)values(pid,dst,q)
  on conflict(product_id,location) do update set quantity=public.inventory_balances.quantity+excluded.quantity;
 end if;
 insert into public.inventory_moves(id,type,product_id,quantity,source,target,person,destination,notes,actor,actor_id,original_id)
 values(mid,kind,pid,q,src,dst,person_name,destination_name,note,actor_name,auth.uid(),original);
 return jsonb_build_object('ok',true,'id',mid);
end;$$;
revoke all on function public.inventory_snapshot() from public,anon;
revoke all on function public.inventory_command(jsonb) from public,anon;
grant execute on function public.inventory_snapshot() to authenticated;
grant execute on function public.inventory_command(jsonb) to authenticated;
commit;

-- Después de crear una cuenta en Authentication > Users, ejecuta APARTE:
-- insert into public.inventory_members(user_id,role)
-- select id,'admin' from auth.users where email='TU_CORREO';
-- Para operarios usa 'operator'. Para consulta usa 'reader'.
-- Desactivar: update public.inventory_members set enabled=false where user_id='UUID';
