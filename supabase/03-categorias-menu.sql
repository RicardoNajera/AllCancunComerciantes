-- =====================================================================
-- 03) CATEGORÍAS DEL MENÚ — cada negocio crea las suyas con su nombre
-- ---------------------------------------------------------------------
-- El comerciante ordena su tienda a su criterio: crea categorías
-- ("Bebidas", "Postres", "Combos"…) y mete sus productos en ellas.
--
--   categorias_menu : una fila por categoría, con el nombre que puso
--                     el dueño. Solo pertenece a su negocio.
--   productos.categoria_id : en qué categoría vive el producto.
--                     Si la categoría se borra, el producto NO se borra:
--                     queda "Sin categoría" (on delete set null).
--
-- Seguridad (RLS): el dueño ve y administra las suyas; el público (app
-- del cliente) solo lee las de negocios activos. Igual que productos.
--
-- Correr en el SQL Editor de Supabase. Es idempotente.
-- =====================================================================

create table if not exists public.categorias_menu (
  id             uuid primary key default gen_random_uuid(),
  negocio_id     uuid not null references public.negocios(id) on delete cascade,
  nombre         text not null,
  orden          smallint not null default 0,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),

  constraint nombre_categoria_largo check (char_length(trim(nombre)) between 2 and 40)
);

create index if not exists categorias_menu_negocio_idx
  on public.categorias_menu (negocio_id, orden);

/* Sin categorías repetidas dentro del mismo negocio */
create unique index if not exists categorias_menu_nombre_unico
  on public.categorias_menu (negocio_id, lower(trim(nombre)));

/* El producto vive dentro de una categoría (opcional) */
alter table public.productos
  add column if not exists categoria_id uuid references public.categorias_menu(id) on delete set null;

create index if not exists productos_categoria_idx on public.productos (categoria_id);

-- Fecha de actualizado automática
create or replace function public.actualizar_fecha_categoria_menu()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en = now();
  return new;
end;
$$;

drop trigger if exists al_actualizar_categoria_menu on public.categorias_menu;
create trigger al_actualizar_categoria_menu
  before update on public.categorias_menu
  for each row execute function public.actualizar_fecha_categoria_menu();

-- ─────────────────────────────────────────────────────────────────
-- Permisos de tabla
-- ─────────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.categorias_menu to authenticated;
grant select                         on public.categorias_menu to anon;

-- ─────────────────────────────────────────────────────────────────
-- RLS
-- ─────────────────────────────────────────────────────────────────
alter table public.categorias_menu enable row level security;

drop policy if exists "Ver categorias de negocios activos o propias" on public.categorias_menu;
create policy "Ver categorias de negocios activos o propias"
  on public.categorias_menu for select
  to authenticated
  using (
    exists (
      select 1 from public.negocios n
      where n.id = categorias_menu.negocio_id
        and (n.estado = 'activo' or n.dueno_id = auth.uid())
    )
  );

drop policy if exists "Ver categorias sin sesion" on public.categorias_menu;
create policy "Ver categorias sin sesion"
  on public.categorias_menu for select
  to anon
  using (
    exists (
      select 1 from public.negocios n
      where n.id = categorias_menu.negocio_id
        and n.estado = 'activo'
    )
  );

drop policy if exists "Crear categorias en negocio propio" on public.categorias_menu;
create policy "Crear categorias en negocio propio"
  on public.categorias_menu for insert
  to authenticated
  with check (
    exists (
      select 1 from public.negocios n
      where n.id = categorias_menu.negocio_id
        and n.dueno_id = auth.uid()
    )
  );

drop policy if exists "Editar categorias de negocio propio" on public.categorias_menu;
create policy "Editar categorias de negocio propio"
  on public.categorias_menu for update
  to authenticated
  using (
    exists (
      select 1 from public.negocios n
      where n.id = categorias_menu.negocio_id
        and n.dueno_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.negocios n
      where n.id = categorias_menu.negocio_id
        and n.dueno_id = auth.uid()
    )
  );

drop policy if exists "Borrar categorias de negocio propio" on public.categorias_menu;
create policy "Borrar categorias de negocio propio"
  on public.categorias_menu for delete
  to authenticated
  using (
    exists (
      select 1 from public.negocios n
      where n.id = categorias_menu.negocio_id
        and n.dueno_id = auth.uid()
    )
  );

-- Verificación rápida
select 'tabla categorias_menu' as revision,
  case when to_regclass('public.categorias_menu') is not null then 'OK' else 'FALTA' end as estado
union all
select 'columna productos.categoria_id',
  case when exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'productos' and column_name = 'categoria_id'
  ) then 'OK' else 'FALTA' end;
