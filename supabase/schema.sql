-- ============================================================================
-- UATF CyberLab: Ingeniería Social y Ciberdefensa
-- Esquema PostgreSQL + RLS + Realtime para Supabase
-- ============================================================================

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  active_question_id uuid,
  show_vote_results boolean not null default false,
  show_telemetry_results boolean not null default false,
  allow_notes_feed_on_mobile boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  order_index integer not null default 1,
  category text not null,
  prompt text not null,
  options jsonb not null,
  correct_index integer,
  explanation text not null,
  is_custom boolean not null default false,
  created_at timestamptz not null default now(),
  constraint questions_options_is_array check (jsonb_typeof(options) = 'array')
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'sessions_active_question_fkey'
      and conrelid = 'public.sessions'::regclass
  ) then
    alter table public.sessions
      add constraint sessions_active_question_fkey
      foreign key (active_question_id)
      references public.questions(id)
      on delete set null;
  end if;
end $$;

create table if not exists public.presenter_secrets (
  session_id uuid primary key references public.sessions(id) on delete cascade,
  pin_sha256 text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  device_hash text not null check (char_length(device_hash) between 8 and 128),
  option_index integer not null check (option_index >= 0 and option_index <= 10),
  created_at timestamptz not null default now(),
  constraint votes_unique_device_per_question unique (session_id, question_id, device_hash)
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  device_hash text not null check (char_length(device_hash) between 8 and 128),
  author_alias text not null default 'Anónimo' check (char_length(btrim(author_alias)) between 1 and 40),
  message text not null check (char_length(btrim(message)) between 4 and 280),
  tactic text not null default 'Pretexting' check (
    tactic in (
      'Pretexting',
      'Halagar',
      'Afirmación Falsa',
      'Bracketing',
      'Urgencia / Miedo',
      'Autoridad',
      'Curiosidad / Premio',
      'Otro'
    )
  ),
  is_highlighted boolean not null default false,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.note_likes (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  device_hash text not null check (char_length(device_hash) between 8 and 128),
  created_at timestamptz not null default now(),
  constraint note_likes_unique_per_device unique (note_id, device_hash)
);

create table if not exists public.device_telemetry (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  device_hash text not null check (char_length(device_hash) between 8 and 128),
  os_name text not null check (char_length(os_name) <= 60),
  browser_name text not null check (char_length(browser_name) <= 60),
  device_type text not null check (device_type in ('Móvil', 'Tablet', 'Escritorio', 'Otro')),
  screen_res text not null check (char_length(screen_res) <= 32),
  viewport_res text not null check (char_length(viewport_res) <= 32),
  pixel_ratio text not null default '1x' check (char_length(pixel_ratio) <= 16),
  timezone text not null check (char_length(timezone) <= 64),
  language text not null check (char_length(language) <= 32),
  network_type text not null default 'No expuesto' check (char_length(network_type) <= 32),
  cpu_cores integer check (cpu_cores is null or (cpu_cores >= 1 and cpu_cores <= 256)),
  device_memory text not null default 'No expuesto' check (char_length(device_memory) <= 24),
  color_scheme text not null default 'Claro' check (color_scheme in ('Claro', 'Oscuro')),
  touch_support boolean not null default false,
  cookies_enabled boolean not null default true,
  entry_source text not null default 'qr' check (char_length(entry_source) <= 32),
  created_at timestamptz not null default now(),
  constraint telemetry_unique_device_per_session unique (session_id, device_hash)
);

-- Índices para claves foráneas y consultas en tiempo real
create index if not exists idx_sessions_active_question on public.sessions(active_question_id);
create index if not exists idx_questions_session_order on public.questions(session_id, order_index);
create index if not exists idx_votes_session_question on public.votes(session_id, question_id);
create index if not exists idx_votes_question on public.votes(question_id);
create index if not exists idx_notes_session_created on public.notes(session_id, created_at desc);
create index if not exists idx_note_likes_note on public.note_likes(note_id);
create index if not exists idx_telemetry_session_created on public.device_telemetry(session_id, created_at desc);

-- ============================================================================
-- Privilegios mínimos y Row Level Security (RLS)
-- ============================================================================
grant usage on schema public to anon, authenticated;

grant select on public.sessions to anon, authenticated;
grant select on public.questions to anon, authenticated;
grant select, insert on public.votes to anon, authenticated;
grant select, insert on public.notes to anon, authenticated;
grant select, insert on public.note_likes to anon, authenticated;
grant select, insert on public.device_telemetry to anon, authenticated;

revoke all on public.presenter_secrets from public, anon, authenticated;
grant select, insert, update, delete on public.presenter_secrets to service_role;

alter table public.sessions enable row level security;
alter table public.presenter_secrets enable row level security;
alter table public.questions enable row level security;
alter table public.votes enable row level security;
alter table public.notes enable row level security;
alter table public.note_likes enable row level security;
alter table public.device_telemetry enable row level security;

-- Políticas de lectura para participantes y proyector
drop policy if exists "sessions_select_active" on public.sessions;
create policy "sessions_select_active"
  on public.sessions for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "presenter_secrets_deny_clients" on public.presenter_secrets;
create policy "presenter_secrets_deny_clients"
  on public.presenter_secrets for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "questions_select_active" on public.questions;
create policy "questions_select_active"
  on public.questions for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.is_active = true
    )
  );

drop policy if exists "votes_select_active" on public.votes;
create policy "votes_select_active"
  on public.votes for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.is_active = true
    )
  );

drop policy if exists "votes_insert_valid" on public.votes;
create policy "votes_insert_valid"
  on public.votes for insert
  to anon, authenticated
  with check (
    char_length(device_hash) between 8 and 128
    and option_index between 0 and 10
    and exists (
      select 1 from public.questions q
      join public.sessions s on s.id = q.session_id
      where q.id = question_id
        and q.session_id = session_id
        and s.is_active = true
    )
  );

drop policy if exists "notes_select_active" on public.notes;
create policy "notes_select_active"
  on public.notes for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.is_active = true
    )
  );

drop policy if exists "notes_insert_valid" on public.notes;
create policy "notes_insert_valid"
  on public.notes for insert
  to anon, authenticated
  with check (
    char_length(device_hash) between 8 and 128
    and char_length(btrim(message)) between 4 and 280
    and is_hidden = false
    and is_highlighted = false
    and exists (
      select 1 from public.sessions s
      where s.id = session_id and s.is_active = true
    )
  );

drop policy if exists "note_likes_select_active" on public.note_likes;
create policy "note_likes_select_active"
  on public.note_likes for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.notes n
      join public.sessions s on s.id = n.session_id
      where n.id = note_id and s.is_active = true
    )
  );

drop policy if exists "note_likes_insert_valid" on public.note_likes;
create policy "note_likes_insert_valid"
  on public.note_likes for insert
  to anon, authenticated
  with check (
    char_length(device_hash) between 8 and 128
    and exists (
      select 1 from public.notes n
      join public.sessions s on s.id = n.session_id
      where n.id = note_id and n.is_hidden = false and s.is_active = true
    )
  );

drop policy if exists "telemetry_select_active" on public.device_telemetry;
create policy "telemetry_select_active"
  on public.device_telemetry for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.is_active = true
    )
  );

drop policy if exists "telemetry_insert_valid" on public.device_telemetry;
create policy "telemetry_insert_valid"
  on public.device_telemetry for insert
  to anon, authenticated
  with check (
    char_length(device_hash) between 8 and 128
    and exists (
      select 1 from public.sessions s
      where s.id = session_id and s.is_active = true
    )
  );

-- ============================================================================
-- Realtime Publication & Replica Identity
-- ============================================================================
alter table public.sessions replica identity full;
alter table public.notes replica identity full;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['sessions', 'questions', 'votes', 'notes', 'note_likes', 'device_telemetry']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;

-- ============================================================================
-- Datos iniciales (Sesión UATF 2026 + Preguntas basadas en Informe Auditoria.pdf)
-- PIN por defecto del expositor: 2026
-- ============================================================================
do $$
declare
  v_session_id uuid;
  v_first_q_id uuid;
begin
  insert into public.sessions (code, title, show_vote_results, show_telemetry_results, allow_notes_feed_on_mobile)
  values (
    'UATF-2026',
    'La Ingeniería Social y Estrategias de Ciberdefensa',
    false,
    false,
    false
  )
  on conflict (code) do update
    set title = excluded.title
  returning id into v_session_id;

  insert into public.presenter_secrets (session_id, pin_sha256)
  values (
    v_session_id,
    encode(sha256(convert_to('2026', 'UTF8')), 'hex')
  )
  on conflict (session_id) do nothing;

  if not exists (select 1 from public.questions where session_id = v_session_id) then
    insert into public.questions (session_id, order_index, category, prompt, options, correct_index, explanation)
    values
      (
        v_session_id,
        1,
        'Cap. 2.2 • Vectores de Ataque',
        '¿Por qué canal crees que es más fácil engañar hoy a un estudiante o funcionario universitario?',
        '["SMS o Mensajería (WhatsApp / Telegram / DM) — Smishing", "Correo electrónico falso — Phishing", "Llamada telefónica con presión o voz IA — Vishing", "Código QR alterado en afiche o aula — Quishing", "Wi-Fi gratuita abierta o USB olvidado — MitM / Baiting"]'::jsonb,
        null,
        'El informe (Cap. 2.2 - 2.5) explica que en jóvenes Telegram, WhatsApp, Instagram y códigos QR (Quishing) tienen alta exposición, y los ataques reales suelen combinar varios canales.'
      ),
      (
        v_session_id,
        2,
        'Cap. 3.1 • Mito Técnico',
        'Recibes un enlace por SMS y al abrirlo ves el candado de seguridad (https://). ¿Significa que el sitio es oficial y seguro?',
        '["Sí, el candado garantiza que la web es legítima y auditada", "No, HTTPS solo cifra el tráfico; una página fraudulenta también puede tener candado", "Sí, siempre que cargue rápido desde el celular"]'::jsonb,
        1,
        'Cap. 3.1 (Smishing): Un error común es confiar en el candado o protocolo https:// de una web fraudulenta; este solo indica que el tráfico viaja cifrado, no que el dominio sea legítimo.'
      ),
      (
        v_session_id,
        3,
        'Cap. 5.2 • Halagar ("Dorar la píldora")',
        'Un supuesto consultor comenta: «Qué bien armada tienen la red aquí, se nota que sabes bastante. ¿Qué marca de firewall y cuántas VLANs usan?» ¿Qué técnica aplica?',
        '["Bracketing (Horquillado)", "Halagar («Dorar la píldora»)", "Afirmación Falsa", "Estafa del CEO (BEC)"]'::jsonb,
        1,
        'Cap. 5.2: «Halagar» explota la vanidad y el orgullo profesional. Al recibir un elogio aparentemente sincero, la víctima baja la guardia y revela detalles de infraestructura.'
      ),
      (
        v_session_id,
        4,
        'Cap. 5.4 • Bracketing (Horquillado)',
        'Alguien en recepción sugiere: «Calculo que aquí manejan unas 10 o 15 terminales de control, ¿verdad?» esperando que lo corrijas con la cifra real. ¿Qué técnica utiliza?',
        '["Pretexting (Pretexto)", "Bracketing (Horquillado)", "Browser Fingerprinting", "Vishing"]'::jsonb,
        1,
        'Cap. 5.4: El Bracketing es una variante de la afirmación falsa enfocada en lanzar una estimación aproximada para provocar que la persona entregue el número exacto.'
      ),
      (
        v_session_id,
        5,
        'Cap. 5.3 • Afirmación Falsa',
        'Un visitante afirma: «Bah, con cuatro cámaras viejas que graban solo un par de días basta para todo el edificio» buscando que lo desmientas con datos reales. ¿Qué técnica usa?',
        '["Afirmación Falsa", "Smishing", "Pass-the-Cookie", "Google Dorking"]'::jsonb,
        0,
        'Cap. 5.3: La Afirmación Falsa lanza un dato deliberadamente incorrecto o exagerado para provocar una reacción defensiva y obtener datos reales de capacidad.'
      ),
      (
        v_session_id,
        6,
        'Cap. 4.3 • Rastreo y Tokens',
        '¿Por qué el robo de cookies o tokens de sesión activos (Pass-the-Cookie) representa un riesgo crítico?',
        '["Porque cambia la contraseña del Wi-Fi", "Porque permite suplantar la identidad saltándose contraseña y 2FA", "Porque solo afecta si usas modo incógnito"]'::jsonb,
        1,
        'Cap. 4.3: Al importar tokens de sesión activos, el servidor asume que se trata de una sesión previamente validada, eludiendo contraseña y verificación en dos pasos (2FA).'
      ),
      (
        v_session_id,
        7,
        'Cap. 7 • Ciberdefensa por Capas',
        'Te llama alguien de «Soporte Técnico» con urgencia extrema pidiendo el código SMS de 6 dígitos que te acaba de llegar para «evitar el bloqueo». ¿Qué debes hacer?',
        '["Dictar el código rápido para evitar el bloqueo", "Cortar la llamada, nunca compartir códigos 2FA y verificar por canal oficial independiente", "Enviar captura del código por WhatsApp"]'::jsonb,
        1,
        'Cap. 2.6 y Cap. 7: Nunca compartir códigos 2FA ni contraseñas por teléfono. Ante urgencia extrema, cortar la comunicación y verificar por un canal oficial independiente.'
      );
  end if;

  select id into v_first_q_id
  from public.questions
  where session_id = v_session_id
  order by order_index asc
  limit 1;

  update public.sessions
  set active_question_id = coalesce(active_question_id, v_first_q_id)
  where id = v_session_id;
end $$;

-- ============================================================================
-- Función RPC protegida por PIN del expositor (Presenter Action)
-- ============================================================================
create or replace function public.presenter_action(
  p_session_code text,
  p_pin text,
  p_action text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
  v_pin_hash text;
  v_expected_hash text;
  v_question_id uuid;
  v_note_id uuid;
  v_bool boolean;
  v_scope text;
  v_next_order integer;
  v_new_pin text;
  v_prompt text;
  v_category text;
  v_options jsonb;
  v_correct_idx integer;
  v_explanation text;
begin
  if p_pin is null or pg_catalog.char_length(pg_catalog.btrim(p_pin)) < 2 then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'PIN de expositor requerido');
  end if;

  select s.id into v_session_id
  from public.sessions s
  where s.code = p_session_code and s.is_active = true;

  if v_session_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Sesión no encontrada');
  end if;

  select ps.pin_sha256 into v_expected_hash
  from public.presenter_secrets ps
  where ps.session_id = v_session_id;

  v_pin_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.btrim(p_pin), 'UTF8')),
    'hex'
  );

  if v_expected_hash is null or v_pin_hash <> v_expected_hash then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'PIN de expositor incorrecto');
  end if;

  if p_action = 'verify_pin' then
    return pg_catalog.jsonb_build_object('ok', true, 'session_id', v_session_id);

  elsif p_action = 'set_active_question' then
    v_question_id := (p_payload->>'questionId')::uuid;
    if not exists (
      select 1 from public.questions q
      where q.id = v_question_id and q.session_id = v_session_id
    ) then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'Pregunta inválida');
    end if;

    update public.sessions
    set
      active_question_id = v_question_id,
      show_vote_results = case
        when coalesce((p_payload->>'resetReveal')::boolean, true) then false
        else show_vote_results
      end,
      updated_at = pg_catalog.now()
    where id = v_session_id;

    return pg_catalog.jsonb_build_object('ok', true, 'active_question_id', v_question_id);

  elsif p_action = 'toggle_vote_results' then
    v_bool := (p_payload->>'value')::boolean;
    update public.sessions
    set
      show_vote_results = coalesce(v_bool, not show_vote_results),
      updated_at = pg_catalog.now()
    where id = v_session_id
    returning show_vote_results into v_bool;

    return pg_catalog.jsonb_build_object('ok', true, 'show_vote_results', v_bool);

  elsif p_action = 'toggle_telemetry_results' then
    v_bool := (p_payload->>'value')::boolean;
    update public.sessions
    set
      show_telemetry_results = coalesce(v_bool, not show_telemetry_results),
      updated_at = pg_catalog.now()
    where id = v_session_id
    returning show_telemetry_results into v_bool;

    return pg_catalog.jsonb_build_object('ok', true, 'show_telemetry_results', v_bool);

  elsif p_action = 'toggle_mobile_notes_feed' then
    v_bool := (p_payload->>'value')::boolean;
    update public.sessions
    set
      allow_notes_feed_on_mobile = coalesce(v_bool, not allow_notes_feed_on_mobile),
      updated_at = pg_catalog.now()
    where id = v_session_id
    returning allow_notes_feed_on_mobile into v_bool;

    return pg_catalog.jsonb_build_object('ok', true, 'allow_notes_feed_on_mobile', v_bool);

  elsif p_action = 'highlight_note' then
    v_note_id := (p_payload->>'noteId')::uuid;
    v_bool := coalesce((p_payload->>'value')::boolean, true);

    update public.notes
    set is_highlighted = false
    where session_id = v_session_id;

    if v_bool then
      update public.notes
      set is_highlighted = true
      where id = v_note_id and session_id = v_session_id;
    end if;

    return pg_catalog.jsonb_build_object('ok', true);

  elsif p_action = 'hide_note' then
    v_note_id := (p_payload->>'noteId')::uuid;
    v_bool := coalesce((p_payload->>'value')::boolean, true);

    update public.notes
    set
      is_hidden = v_bool,
      is_highlighted = case when v_bool then false else is_highlighted end
    where id = v_note_id and session_id = v_session_id;

    return pg_catalog.jsonb_build_object('ok', true);

  elsif p_action = 'create_custom_question' then
    v_prompt := pg_catalog.btrim(coalesce(p_payload->>'prompt', ''));
    v_category := pg_catalog.btrim(coalesce(p_payload->>'category', 'Debate en Vivo'));
    v_options := p_payload->'options';
    v_correct_idx := case
      when p_payload ? 'correctIndex' and p_payload->>'correctIndex' is not null and p_payload->>'correctIndex' <> ''
        then (p_payload->>'correctIndex')::integer
      else null
    end;
    v_explanation := pg_catalog.btrim(coalesce(
      p_payload->>'explanation',
      'Pregunta creada en vivo durante la exposición de Ingeniería Social.'
    ));

    if pg_catalog.char_length(v_prompt) < 5
      or v_options is null
      or pg_catalog.jsonb_typeof(v_options) <> 'array'
      or pg_catalog.jsonb_array_length(v_options) < 2
      or pg_catalog.jsonb_array_length(v_options) > 6 then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'La pregunta requiere enunciado y entre 2 y 6 opciones');
    end if;

    select coalesce(max(q.order_index), 0) + 1 into v_next_order
    from public.questions q
    where q.session_id = v_session_id;

    insert into public.questions (session_id, order_index, category, prompt, options, correct_index, explanation, is_custom)
    values (v_session_id, v_next_order, v_category, v_prompt, v_options, v_correct_idx, v_explanation, true)
    returning id into v_question_id;

    update public.sessions
    set
      active_question_id = v_question_id,
      show_vote_results = false,
      updated_at = pg_catalog.now()
    where id = v_session_id;

    return pg_catalog.jsonb_build_object('ok', true, 'question_id', v_question_id);

  elsif p_action = 'change_pin' then
    v_new_pin := pg_catalog.btrim(coalesce(p_payload->>'newPin', ''));
    if pg_catalog.char_length(v_new_pin) < 4 or pg_catalog.char_length(v_new_pin) > 24 then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'El PIN debe tener entre 4 y 24 caracteres');
    end if;

    update public.presenter_secrets
    set
      pin_sha256 = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_new_pin, 'UTF8')), 'hex'),
      updated_at = pg_catalog.now()
    where session_id = v_session_id;

    return pg_catalog.jsonb_build_object('ok', true);

  elsif p_action = 'reset_session' then
    v_scope := coalesce(p_payload->>'scope', 'all');

    if v_scope in ('votes', 'all') then
      delete from public.votes where session_id = v_session_id;
      update public.sessions
      set show_vote_results = false, updated_at = pg_catalog.now()
      where id = v_session_id;
    end if;

    if v_scope in ('notes', 'all') then
      delete from public.notes where session_id = v_session_id;
    end if;

    if v_scope in ('telemetry', 'all') then
      delete from public.device_telemetry where session_id = v_session_id;
      update public.sessions
      set show_telemetry_results = false, updated_at = pg_catalog.now()
      where id = v_session_id;
    end if;

    return pg_catalog.jsonb_build_object('ok', true, 'scope', v_scope);

  else
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Acción no reconocida');
  end if;
end;
$$;

revoke all on function public.presenter_action(text, text, text, jsonb) from public;
grant execute on function public.presenter_action(text, text, text, jsonb) to anon, authenticated;

-- ============================================================================
-- Secciones por expositor, imágenes en preguntas y Storage
-- ============================================================================
create table if not exists public.question_sections (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  order_index integer not null default 1,
  created_at timestamptz not null default now()
);

create index if not exists idx_question_sections_session_order
  on public.question_sections(session_id, order_index);

grant select on public.question_sections to anon, authenticated;
alter table public.question_sections enable row level security;

create policy "question_sections_select_active"
  on public.question_sections for select
  to anon, authenticated
  using (exists (select 1 from public.sessions s where s.id = session_id and s.is_active = true));

alter table public.questions
  add column if not exists section_id uuid references public.question_sections(id) on delete set null;

alter table public.questions
  add column if not exists image_url text check (image_url is null or char_length(image_url) <= 2000);

create index if not exists idx_questions_section_order
  on public.questions(section_id, order_index);

alter publication supabase_realtime add table public.question_sections;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-images', 'question-images', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "question_images_public_select"
  on storage.objects for select to anon, authenticated using (bucket_id = 'question-images');

create policy "question_images_anon_insert"
  on storage.objects for insert to anon, authenticated with check (bucket_id = 'question-images');

-- ============================================================================
-- Funciones RPC para gestionar secciones y preguntas (con imágenes y orden)
-- ============================================================================
create or replace function public.manage_sections(
  p_session_code text,
  p_pin text,
  p_mode text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
  v_pin_hash text;
  v_expected_hash text;
  v_section_id uuid;
  v_other_id uuid;
  v_cur_order integer;
  v_other_order integer;
  v_next_order integer;
  v_title text;
  v_dir text;
begin
  if p_pin is null or pg_catalog.char_length(pg_catalog.btrim(p_pin)) < 2 then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'PIN de expositor requerido');
  end if;

  select s.id into v_session_id
  from public.sessions s
  where s.code = p_session_code and s.is_active = true;

  if v_session_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Sesión no encontrada');
  end if;

  select ps.pin_sha256 into v_expected_hash
  from public.presenter_secrets ps
  where ps.session_id = v_session_id;

  v_pin_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.btrim(p_pin), 'UTF8')),
    'hex'
  );

  if v_expected_hash is null or v_pin_hash <> v_expected_hash then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'PIN de expositor incorrecto');
  end if;

  if p_mode = 'create' then
    v_title := pg_catalog.btrim(coalesce(p_payload->>'title', ''));
    if pg_catalog.char_length(v_title) < 2 or pg_catalog.char_length(v_title) > 120 then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'Título de sección inválido');
    end if;

    select coalesce(max(qs.order_index), 0) + 1 into v_next_order
    from public.question_sections qs
    where qs.session_id = v_session_id;

    insert into public.question_sections (session_id, title, order_index)
    values (v_session_id, v_title, v_next_order)
    returning id into v_section_id;

    return pg_catalog.jsonb_build_object('ok', true, 'section_id', v_section_id);

  elsif p_mode = 'rename' then
    v_section_id := (p_payload->>'sectionId')::uuid;
    v_title := pg_catalog.btrim(coalesce(p_payload->>'title', ''));
    if pg_catalog.char_length(v_title) < 2 or pg_catalog.char_length(v_title) > 120 then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'Título de sección inválido');
    end if;

    update public.question_sections
    set title = v_title
    where id = v_section_id and session_id = v_session_id;

    if not found then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'Sección no encontrada');
    end if;

    return pg_catalog.jsonb_build_object('ok', true, 'section_id', v_section_id);

  elsif p_mode = 'move' then
    v_section_id := (p_payload->>'sectionId')::uuid;
    v_dir := coalesce(p_payload->>'direction', 'prev');

    select qs.order_index into v_cur_order
    from public.question_sections qs
    where qs.id = v_section_id and qs.session_id = v_session_id;

    if v_cur_order is null then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'Sección no encontrada');
    end if;

    if v_dir = 'prev' then
      select qs.id, qs.order_index into v_other_id, v_other_order
      from public.question_sections qs
      where qs.session_id = v_session_id and qs.order_index < v_cur_order
      order by qs.order_index desc
      limit 1;
    else
      select qs.id, qs.order_index into v_other_id, v_other_order
      from public.question_sections qs
      where qs.session_id = v_session_id and qs.order_index > v_cur_order
      order by qs.order_index asc
      limit 1;
    end if;

    if v_other_id is not null then
      update public.question_sections set order_index = v_other_order where id = v_section_id;
      update public.question_sections set order_index = v_cur_order where id = v_other_id;
    end if;

    return pg_catalog.jsonb_build_object('ok', true);
  else
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Modo inválido');
  end if;
end;
$$;

revoke all on function public.manage_sections(text, text, text, jsonb) from public;
grant execute on function public.manage_sections(text, text, text, jsonb) to anon, authenticated;

create or replace function public.manage_question(
  p_session_code text,
  p_pin text,
  p_mode text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
  v_pin_hash text;
  v_expected_hash text;
  v_question_id uuid;
  v_section_id uuid;
  v_other_id uuid;
  v_cur_order integer;
  v_other_order integer;
  v_prompt text;
  v_category text;
  v_options jsonb;
  v_correct_idx integer;
  v_explanation text;
  v_image_url text;
  v_next_order integer;
  v_dir text;
begin
  if p_pin is null or pg_catalog.char_length(pg_catalog.btrim(p_pin)) < 2 then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'PIN de expositor requerido');
  end if;

  select s.id into v_session_id
  from public.sessions s
  where s.code = p_session_code and s.is_active = true;

  if v_session_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Sesión no encontrada');
  end if;

  select ps.pin_sha256 into v_expected_hash
  from public.presenter_secrets ps
  where ps.session_id = v_session_id;

  v_pin_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.btrim(p_pin), 'UTF8')),
    'hex'
  );

  if v_expected_hash is null or v_pin_hash <> v_expected_hash then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'PIN de expositor incorrecto');
  end if;

  if p_mode = 'move' then
    v_question_id := (p_payload->>'questionId')::uuid;
    v_dir := coalesce(p_payload->>'direction', 'prev');

    select q.section_id, q.order_index into v_section_id, v_cur_order
    from public.questions q
    where q.id = v_question_id and q.session_id = v_session_id;

    if v_cur_order is null then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'Pregunta no encontrada');
    end if;

    if v_dir = 'prev' then
      select q.id, q.order_index into v_other_id, v_other_order
      from public.questions q
      where q.session_id = v_session_id
        and q.section_id is not distinct from v_section_id
        and q.order_index < v_cur_order
      order by q.order_index desc
      limit 1;
    else
      select q.id, q.order_index into v_other_id, v_other_order
      from public.questions q
      where q.session_id = v_session_id
        and q.section_id is not distinct from v_section_id
        and q.order_index > v_cur_order
      order by q.order_index asc
      limit 1;
    end if;

    if v_other_id is not null then
      update public.questions set order_index = v_other_order where id = v_question_id;
      update public.questions set order_index = v_cur_order where id = v_other_id;
    end if;

    return pg_catalog.jsonb_build_object('ok', true);
  end if;

  v_prompt := pg_catalog.btrim(coalesce(p_payload->>'prompt', ''));
  v_category := pg_catalog.btrim(coalesce(p_payload->>'category', 'Ingeniería Social'));
  v_options := p_payload->'options';
  v_correct_idx := case
    when p_payload ? 'correctIndex' and p_payload->>'correctIndex' is not null and p_payload->>'correctIndex' <> ''
      then (p_payload->>'correctIndex')::integer
    else null
  end;
  v_explanation := pg_catalog.btrim(coalesce(p_payload->>'explanation', ''));
  v_image_url := nullif(pg_catalog.btrim(coalesce(p_payload->>'imageUrl', '')), '');
  v_section_id := case
    when p_payload ? 'sectionId' and p_payload->>'sectionId' is not null and p_payload->>'sectionId' <> ''
      then (p_payload->>'sectionId')::uuid
    else null
  end;

  if v_section_id is not null and not exists (
    select 1 from public.question_sections qs
    where qs.id = v_section_id and qs.session_id = v_session_id
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Sección inválida');
  end if;

  if pg_catalog.char_length(v_prompt) < 4
    or pg_catalog.char_length(v_category) < 2
    or v_options is null
    or pg_catalog.jsonb_typeof(v_options) <> 'array'
    or pg_catalog.jsonb_array_length(v_options) < 2
    or pg_catalog.jsonb_array_length(v_options) > 6 then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'La pregunta requiere enunciado y entre 2 y 6 opciones');
  end if;

  if v_correct_idx is not null and (v_correct_idx < 0 or v_correct_idx >= pg_catalog.jsonb_array_length(v_options)) then
    v_correct_idx := null;
  end if;

  if p_mode = 'update' then
    v_question_id := (p_payload->>'questionId')::uuid;
    update public.questions
    set
      section_id = coalesce(v_section_id, section_id),
      category = v_category,
      prompt = v_prompt,
      options = v_options,
      correct_index = v_correct_idx,
      explanation = v_explanation,
      image_url = case
        when p_payload ? 'imageUrl' then v_image_url
        else image_url
      end
    where id = v_question_id and session_id = v_session_id;

    if not found then
      return pg_catalog.jsonb_build_object('ok', false, 'error', 'Pregunta no encontrada');
    end if;

    return pg_catalog.jsonb_build_object('ok', true, 'question_id', v_question_id);

  elsif p_mode = 'create' then
    if v_section_id is null then
      select qs.id into v_section_id
      from public.question_sections qs
      where qs.session_id = v_session_id
      order by qs.order_index asc
      limit 1;
    end if;

    select coalesce(max(q.order_index), 0) + 1 into v_next_order
    from public.questions q
    where q.session_id = v_session_id;

    insert into public.questions (
      session_id, section_id, order_index, category, prompt, options, correct_index, explanation, image_url, is_custom
    )
    values (
      v_session_id, v_section_id, v_next_order, v_category, v_prompt, v_options, v_correct_idx, v_explanation, v_image_url, true
    )
    returning id into v_question_id;

    update public.sessions
    set active_question_id = v_question_id, show_vote_results = false, updated_at = pg_catalog.now()
    where id = v_session_id;

    return pg_catalog.jsonb_build_object('ok', true, 'question_id', v_question_id);
  else
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Modo inválido');
  end if;
end;
$$;

revoke all on function public.manage_question(text, text, text, jsonb) from public;
grant execute on function public.manage_question(text, text, text, jsonb) to anon, authenticated;

-- ============================================================================
-- Sincronización de escenario activo y reacciones multi-emoji en el muro
-- ============================================================================
alter table public.sessions
  add column if not exists active_stage text not null default 'votes'
  check (active_stage in ('votes', 'notes'));

create table if not exists public.note_reactions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  device_hash text not null check (char_length(device_hash) between 8 and 128),
  emoji text not null check (emoji in ('👍', '😮', '😂', '🔥', '🎯')),
  created_at timestamptz not null default now(),
  constraint note_reactions_unique unique (note_id, device_hash, emoji)
);

create index if not exists idx_note_reactions_note on public.note_reactions(note_id);
grant select, insert on public.note_reactions to anon, authenticated;
alter table public.note_reactions enable row level security;

create policy "note_reactions_select_active"
  on public.note_reactions for select to anon, authenticated
  using (exists (select 1 from public.notes n join public.sessions s on s.id = n.session_id where n.id = note_id and n.is_hidden = false and s.is_active = true));

create policy "note_reactions_insert_valid"
  on public.note_reactions for insert to anon, authenticated
  with check (char_length(device_hash) between 8 and 128 and exists (select 1 from public.notes n join public.sessions s on s.id = n.session_id where n.id = note_id and n.is_hidden = false and s.is_active = true));

alter publication supabase_realtime add table public.note_reactions;

-- ============================================================================
-- Regla 1 reacción por usuario, bloqueo de solo-emojis y telemetría ampliada
-- ============================================================================
create or replace function public.enforce_single_note_reaction()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.note_reactions nr
    where nr.note_id = new.note_id
      and nr.device_hash = new.device_hash
  ) then
    raise exception 'Solo se permite una reacción por mensaje' using errcode = '23505';
  end if;
  return new;
end;
$$;

create trigger trg_single_note_reaction
  before insert on public.note_reactions
  for each row
  execute function public.enforce_single_note_reaction();

alter table public.notes
  add constraint notes_require_text_chars
  check (char_length(regexp_replace(message, '[^A-Za-z0-9áéíóúÁÉÍÓÚüÜñÑ]', '', 'g')) >= 2) not valid;

alter table public.device_telemetry
  add column if not exists gpu_renderer text not null default 'No expuesto' check (char_length(gpu_renderer) <= 140),
  add column if not exists canvas_hash text not null default 'n/d' check (char_length(canvas_hash) <= 32),
  add column if not exists battery_info text not null default 'No expuesto' check (char_length(battery_info) <= 48),
  add column if not exists connection_detail text not null default 'No expuesto' check (char_length(connection_detail) <= 80),
  add column if not exists hardware_signals text not null default 'No expuesto' check (char_length(hardware_signals) <= 120);
