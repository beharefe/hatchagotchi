-- Hatchagotchi MVP schema
-- Mounted as docker-entrypoint-initdb.d/001_pets.sql → runs once on first postgres boot

create extension if not exists vector;

-- ── Pets ──────────────────────────────────────────────────────────────────────
create table if not exists pets (
  id               uuid primary key default gen_random_uuid(),
  name             text not null default 'Baby',
  genes            jsonb not null default '{}'::jsonb,
  total_points     integer not null default 380,
  day              integer not null default 0,
  last_training    timestamptz,
  trains_today     integer not null default 0,
  svg_seed         integer not null default 0,
  brain_capacity   integer not null default 180,
  mana_current     integer not null default 55,
  mana_last_regen  timestamptz default now(),

  -- What the human claims to be ("mother", "master", "brother", "god", …)
  -- Detected from chat history and stored for prompt injection
  relationship     text default null,

  -- Future RAG
  memory_chunks    vector(384),

  created_at       timestamptz not null default now()
);

create index if not exists pets_created_at_idx on pets (created_at asc);
alter table pets disable row level security;

-- ── Chat history ──────────────────────────────────────────────────────────────
create table if not exists pet_messages (
  id         uuid primary key default gen_random_uuid(),
  pet_id     uuid not null references pets(id) on delete cascade,
  role       text not null check (role in ('user', 'assistant')),
  content    text not null,
  created_at timestamptz not null default now()
);

create index if not exists pet_messages_pet_id_idx on pet_messages (pet_id, created_at asc);
alter table pet_messages disable row level security;
