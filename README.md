# Telugu Movie Auction — Phase 1

A polished, responsive **2-to-20 player** Telugu Movie Auction web game built with **React + TypeScript + Tailwind CSS** and a server-authoritative **Python FastAPI + WebSockets** backend.

Supports **Local Play** (single-device classic rules) and **Multiplayer** (online rooms for up to 20 players via room codes and real-time WebSockets), with **Classic Auction** and **Open Auction** sub-modes inside Multiplayer and both **Single-Hero** and **Multi-Hero** pools. Styled with the **Midnight Gold** cinematic dark theme.

---

## Key Features

- **Authoritative auction engine**: Server validates every bid, increment, remaining budget, turn order, 30-second countdown, duplicate `bid_id`, and late bid rejection.
- **Secret grades never leak early**: Movie metadata (`movies_public.json`) and grades (`movies_grades.json`) are stored in separate backend files. No grade or score field is ever sent to clients until the auction finishes (`phase == "completed"`).
- **Validated catalogue**: Enforces all 16 heroes, 310 hero-associated entries (303 unique canonical movies), exact grade-to-point mappings (`E = 10` through `S = 100`), per-hero totals, overall total of **19,420**, and canonical deduplication of shared films (`RRR`, `Varsham`, `Seethamma Vakitlo Sirimalle Chettu`, `Yevade Subramanyam`, `Manam`, `Bangarraju`, `Venky Mama`). Distinct films sharing a title (`Kushi`, `Gang Leader`) stay separate with their own grades.
- **Local & Online modes (2–20 players)**: Single-Hero or Multi-Hero mode (combine up to all 16 heroes = 303 unique films), host-only hero selection, host start-now or all-ready auto-start, coin toss / opening draw, `−` / `+` bid stepper with direct value entry, pass, whole-second countdown ring (30s 2p / 20s open bidding), reconnect tokens, ranked leaderboard, and rematch flow.
- **Responsive minimal design**: Desktop layout with keyboard shortcuts (`−`/`+` or arrow keys, `Enter`, `P`), mobile stacked layout with large touch targets, zero horizontal scrolling.
- **PostgreSQL & Admin ready**: Clean `CatalogueRepository` protocol in `backend/app/models/repository.py` and isolated `fallback.py` policy make adding PostgreSQL and an admin dashboard straightforward in future phases.

---

## Project Folder Structure

```text
Biddinggame/
├── README.md
├── HOW_THE_GAME_WORKS.md
├── render.yaml                       # Render Blueprint (API + Static Site)
├── .gitignore
├── backend/
│   ├── requirements.txt
│   ├── pytest.ini
│   ├── .env.example
│   ├── app/
│   │   ├── main.py                   # FastAPI entrypoint, CORS, startup validation
│   │   ├── config.py                 # Environment configuration
│   │   ├── data/
│   │   │   ├── movies_public.json    # 310 hero-associated public entries (no grades)
│   │   │   ├── movies_grades.json    # Secret server-side grades (303 canonical IDs)
│   │   │   └── catalogue_summary.json# Official validation constants (19,420 total)
│   │   ├── models/
│   │   │   ├── schemas.py            # Public vs completed-results Pydantic models
│   │   │   └── repository.py         # PostgreSQL-ready repository protocol
│   │   ├── engine/
│   │   │   ├── catalogue.py          # Strict loader, validator, uniform pool sampler
│   │   │   ├── fallback.py           # Isolated 2-player zero-budget fallback policy
│   │   │   ├── auction.py            # Core authoritative auction state machine
│   │   │   └── room_manager.py       # Online rooms, asyncio timers, reconnect tokens
│   │   └── api/
│   │       ├── routes.py             # REST API (catalogue, local game, room create/join)
│   │       └── ws.py                 # WebSocket handler (/ws/rooms/{room_code})
│   └── tests/
│       ├── test_catalogue.py         # 310 entries, grades, hero totals, dedup
│       ├── test_engine.py            # Rules, timeouts, 2p TAKE/PASS, 3+p freeze, tie-break
│       └── test_api_ws.py            # REST + WebSocket sync, host-only, reconnect, privacy
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html
    ├── .env.example
    └── src/
        ├── types/game.ts
        ├── lib/
        │   ├── api.ts
        │   └── format.ts
        ├── components/
        │   ├── Header.tsx
        │   ├── ConnectionBadge.tsx
        │   ├── HeroCard.tsx
        │   ├── RulesModal.tsx
        │   ├── CoinToss.tsx
        │   ├── CountdownRing.tsx
        │   ├── PlayerPanel.tsx
        │   ├── MovieSpotlight.tsx
        │   └── BiddingControls.tsx
        ├── pages/
        │   ├── WelcomePage.tsx
        │   ├── LocalSetupPage.tsx
        │   ├── OnlineLobbyPage.tsx
        │   ├── AuctionRoomPage.tsx
        │   └── ResultsPage.tsx
        ├── test/
        │   ├── setup.ts
        │   └── app.test.tsx
        ├── App.tsx
        └── main.tsx
```

---

## Validated Movie Catalogue Summary

Grade mapping: `E = 10`, `D = 25`, `C = 40`, `B = 60`, `A = 80`, `S = 100`.

- **16 Heroes** · **310 hero-associated entries** · **303 unique canonical movies** · **19,420 total score**
- Grade distribution: `S: 51`, `A: 84`, `B: 81`, `C: 43`, `D: 34`, `E: 17`
- Full per-hero breakdown is served live at `/api/catalogue/validation` and enforced strictly on startup.

---

## Local Development Setup

### Prerequisites
- Python **3.11+**
- Node.js **18+** (with npm)

### 1. Start the Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

On macOS/Linux:
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify health & validation report:
- `http://localhost:8000/api/health`
- `http://localhost:8000/api/catalogue/validation`

### 2. Start the Frontend (Vite + React)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` and `/ws` directly to `http://127.0.0.1:8000`, so both Local Multiplayer and Online Multiplayer (open two browser windows/tabs) work with zero login and no internet required.

---

## Running Tests

### Backend (`pytest`)
```bash
cd backend
pytest -v
```

### Frontend (`vitest` + TypeScript check + production build)
```bash
cd frontend
npm test
npm run build
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Description |
|---|---|---|
| `ENVIRONMENT` | `development` | `development` or `production` |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed frontend origins |
| `INITIAL_BUDGET` | `25` | Starting auction points per player |
| `MOVIES_PER_PLAYER` | `5` | Target movie count per player |
| `TOTAL_MOVIES` | `10` | Default 2-player total (`5 × players` dynamically in 2–20p mode) |
| `OPENING_BID` | `1` | Starting bid amount |
| `MIN_BID_INCREMENT` | `1` | Minimum raise per turn |
| `TURN_DURATION_SECONDS` | `30.0` | Server-enforced 2-player bidding timer |
| `OPEN_BIDDING_TIMER_SECONDS` | `20.0` | Server-enforced 3–20 player open-bidding timer |
| `ROUND_TRANSITION_SECONDS` | `1.6` | Brief sold banner pause in online mode |
| `COIN_TOSS_SECONDS` | `2.2` | Coin toss animation duration before Round 1 |
| `FALLBACK_POLICY` | `fewer_movies_then_alternate` | 2-player-only policy when neither player can bid (`fewer_movies_then_alternate` or `strict_alternate`) |
| `DATA_BACKEND` | `json` | Ready for `postgres` in future phase |
| `DATABASE_URL` | *(empty)* | Future PostgreSQL connection URL |

### Frontend (`frontend/.env`)

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | *(empty)* | Backend origin (empty uses Vite proxy in dev; set to Render Web Service URL in prod) |
| `VITE_WS_BASE_URL` | *(empty)* | Optional explicit WebSocket origin (`wss://...`); auto-derived from `VITE_API_BASE_URL` if blank |

---

## Deploying to Render (Free Tier)

### Option A: One-Click Blueprint (`render.yaml`)
1. Push this repository to GitHub.
2. Log into [Render](https://render.com) → **New → Blueprint** → select the repo.
3. Render automatically provisions:
   - `telugu-movie-auction-api` (Python Web Service, root `backend`)
   - `telugu-movie-auction` (Static Site, root `frontend`, publishes `dist`)
4. Update these two environment variables after Render assigns exact URLs:
   - Backend `CORS_ORIGINS` = your actual Static Site URL (e.g. `https://telugu-movie-auction.onrender.com`)
   - Frontend `VITE_API_BASE_URL` = your actual API URL (e.g. `https://telugu-movie-auction-api.onrender.com`), then trigger a manual redeploy of the Static Site so Vite embeds it.

### Option B: Manual Services
- **Backend Web Service**: Root Directory `backend`, Build `pip install -r requirements.txt`, Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, Health Check `/api/health`.
- **Frontend Static Site**: Root Directory `frontend`, Build `npm install && npm run build`, Publish Directory `dist`, Rewrite rule `/* -> /index.html`.

> Note on Render free tier: Free Web Services sleep after ~15 minutes of inactivity and take ~30–50 seconds to wake up on the first request. WebSockets (`wss://`) work natively on Render with no paid add-on.
