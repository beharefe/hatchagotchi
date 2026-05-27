# Hatchagotchi

A gene-driven AI pet evolution game. Hatch an egg, chat with your pet, and watch its personality grow through real-time gene mutations powered by a local LLM.

Each pet has 8 genes — **Curiosity, Memory, Visual, Logic, Creativity, Aggression, Empathy, Loyalty** — that shape its language, tone, and SVG body. Training sessions mutate genes based on conversation content. More genes = more brain capacity = richer personality.

---

## How it works

1. **Hatch** — spawn an egg; genes are randomly seeded, and a unique procedural SVG creature is generated from them
2. **Talk** — chat with your pet; its replies reflect its current gene profile (high Aggression = sassy, high Curiosity = asks questions back)
3. **Feedback** — rate each reply Good or Try Again; Good feedback distributes +8–14 gene points based on message content
4. **Evolve** — genes grow toward a 550-point cap, unlocking deeper personality at each threshold

Limit: 2 training sessions per real day per pet.

---

## Stack

| Layer | Tech |
|---|---|
| Framework | Next.js 15 (App Router, Turbopack) |
| Database | Supabase (Postgres + pgvector) |
| LLM | Ollama — `gemma4:4b` (runs locally) |
| Cache / rate-limit | Redis (ioredis) |
| Styling | Tailwind CSS v3 |
| Language | TypeScript |

---

## Local setup

**Prerequisites:** Node 20+, Docker, [Ollama](https://ollama.com)

```bash
# 1. Pull the model
ollama pull gemma4:4b

# 2. Start Supabase + Redis
docker compose up -d

# 3. Install deps and run
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables

Copy `.env.example` to `.env.local` and fill in:

```
POSTGRES_URL=          # Supabase connection string
REDIS_URL=             # Redis URL (default: redis://localhost:6379)
OLLAMA_BASE_URL=       # Ollama API base (default: http://localhost:11434)
```

---

## Project structure

```
app/
  api/pets/       — hatch + fetch pets
  api/train/      — LLM inference + gene mutation
components/
  PetCard.tsx     — pet summary card
  ProceduralBaby.tsx — deterministic SVG creature from genes
  TrainingChat.tsx — chat UI + feedback loop
lib/
  genes.ts        — gene math, mutation logic, personality mapping
  db.ts           — Supabase queries
```

---

## Author

**Efe** — [efe@efebehar.dev](mailto:efe@efebehar.dev)
