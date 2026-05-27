-- Hatchagotchi memory persistence system
-- Run against existing container: docker compose exec postgres psql -U hatchagotchi -d hatchagotchi < supabase/migrations/002_memories.sql

-- Structured extracted memories (Mem0-style)
create table if not exists memories (
  id           uuid primary key default gen_random_uuid(),
  pet_id       uuid not null references pets(id) on delete cascade,
  subject      text not null,
  predicate    text not null,
  object       text not null,
  raw_text     text not null,
  confidence   real not null default 0.7,
  stability    real not null default 1.0,  -- FSRS: days until confidence drops to 0.9
  review_count int  not null default 1,
  last_review  timestamptz not null default now(),
  created_at   timestamptz not null default now(),

  -- One fact per (pet, subject, predicate) pair — updates on re-discovery
  unique (pet_id, subject, predicate)
);

create index if not exists memories_pet_id_idx       on memories (pet_id);
create index if not exists memories_pet_score_idx    on memories (pet_id, confidence desc, last_review desc);

-- Raw interaction log (separate from chat history, used for extraction pipeline)
create table if not exists interactions (
  id         uuid primary key default gen_random_uuid(),
  pet_id     uuid not null references pets(id) on delete cascade,
  user_msg   text not null,
  pet_reply  text not null,
  created_at timestamptz not null default now()
);

create index if not exists interactions_pet_id_idx on interactions (pet_id, created_at desc);
