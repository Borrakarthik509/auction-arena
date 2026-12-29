# Telugu Movie Auction — Complete Guide Book

The complete, up-to-date player and developer guide to **Telugu Movie Auction** — covering all three game modes, exact rules, host controls, pause/resume, rematch/rejoin, secret-grade security, the validated 16-hero catalogue, mobile-first UI design, API/WebSocket protocol, testing, and Render deployment.

---

## 1. Quick Overview & Core Numbers

**Telugu Movie Auction** is a **server-authoritative**, mobile-first **2-to-20 player** auction game built with:
- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4, Lucide icons
- **Backend:** Python 3.12, FastAPI, Pydantic v2, WebSockets (`uvicorn[standard]`)
- **Data:** Structured JSON catalogue separated into public metadata and server-only secret grades (with a PostgreSQL-ready repository protocol in `backend/app/models/repository.py`)

| Setting | Value |
|---|---|
| Players per game | `2` to `20` |
| Starting budget per player | `25` auction points (no borrowing, no negative balance) |
| Max movies per player | `5` (never a 6th movie) |
| Opening bid / min raise | `1 pt` / `+1 pt` (larger raises allowed up to remaining budget) |
| Classic 2-player turn timer | `30` seconds (sequential turns) |
| Classic 3–20 player timer | `20` seconds (open bidding, resets on each valid bid) |
| Open Auction Mode timer | `20` seconds (open bidding, resets on each valid bid) |
| Hero modes | **Single-Hero** (1 shared hero) or **Multi-Hero** (2–16 combined, deduplicated) |
| Start pool rule (Classic) | Strictly `players × 5 < unique movies` (at least `5 × players + 1`) |
| Start pool rule (Open Auction) | `unique movies >= 1` — **all** unique films of selected heroes are auctioned |
| Secret grades revealed | **Only** after `phase == "completed"` |

---

## 2. System Architecture

The browser never calculates budgets, timers, allocations, grades, or winners. It displays server-sent public state and submits player intents (`bid`, `pass`, `take`, `ready`, `pause_game`, etc.).

```mermaid
flowchart LR
    A["React + TypeScript Frontend\n(Mobile-first, Vite proxy in dev)"] -- "REST API (/api/*)\nCatalogue, local play, room setup" --> B["FastAPI Routes\n(routes.py)"]
    A <-- "WebSocket (/ws/rooms/{code}?token=...)\nReal-time sync, timers & reconnect" --> C["WebSocket Endpoint\n(ws.py)"]
    B --> D["RoomManager\n(room_manager.py)\nasyncio.Lock, tokens & timers"]
    C --> D
    D --> E["AuctionEngine\n(auction.py)\nPure authoritative state machine"]
    E --> F["Fallback Policy\n(fallback.py — 2p Classic only)"]
    E --> G["MovieCatalogue\n(catalogue.py)"]
    G --> H["movies_public.json\n(No grades/scores)"]
    G -. "Server-only until\nphase == completed" .-> I["movies_grades.json\n(Secret grades & scores)"]
    G --> J["catalogue_summary.json\n(Validation totals: 19,420)"]
```

- **Local Multiplayer** runs against the FastAPI `/api/local/games/*` endpoints so no login or internet is needed while keeping secret grades completely outside the compiled JS bundle.
- **Online Multiplayer** uses REST to create/join rooms and WebSockets for instant multi-device sync, server-enforced timers, host controls, pause/resume, and reconnection.

---

## 3. Game Hierarchy & The Three Modes

The application uses **two primary game categories**:
- **Local Play** — 2–20 players sharing one device (Classic Auction rules).
- **Multiplayer** — online room (2–20 players) where the host chooses between two sub-modes:
  1. **Classic Auction**
  2. **Open Auction** (`"Bid freely. No assigned starter. Unsold movies are allowed."`)

> Open Auction is **not** a separate top-level category; it is strictly a sub-mode within **Multiplayer**.

### Side-by-Side Comparison

| Feature | Classic 2-Player | Classic 3–20 Player | Open Auction Mode (2–20p) |
|---|---|---|---|
| **Who starts Round 1?** | Virtual coin toss (`Heads`/`Tails`) | Uniform random starter draw | **None** — no coin toss, no starter |
| **Opening bid** | Forced `1 pt` by starter | Forced `1 pt` by starter | **None** — starts at `No bids yet` |
| **Turn order** | Sequential (alternating) | Open (any eligible bidder) | Open (any eligible bidder) |
| **Timer** | `30s` per turn | `20s` going-once clock | `20s` going-once clock |
| **Movies auctioned** | `10` (`5 × 2`) | `5 × players` | **All** unique movies of selected heroes |
| **Round label in UI** | `Round X / 10` | `Round X / N` | `Round X` only (no `/ total`) |
| **Unsold movies allowed?** | No | No | **Yes** (`UNSOLD`, `0 pts` deducted) |
| **Zero budget before 5 movies** | **TAKE (1 pt) / PASS (FREE)** | **Permanently Frozen** | **Eliminated** (removed from bidding) |
| **5/5 movies acquired** | Leaves auction (`Full`) | Leaves auction (`Full`) | Leaves auction (`Full 5/5`) |
| **Free / Fallback allocation** | Yes (full/both-broke) | Only `opponent_full_free` when all others hit `5/5` | **Never** |
| **TAKE / PASS solo offer** | **Yes (2p Classic only)** | Disabled (`NOT_SOLO_OFFER`) | Disabled (`NOT_SOLO_OFFER`) |
| **Final movies per player** | **Exact `5` each** | `0..5` (incomplete valid) | `0..5` (incomplete valid) |

### Detailed Rules Per Mode

#### A. Classic 2-Player Mode
1. Coin toss picks who opens Movie 1 at `1 pt`; starter alternates each round.
2. Opponent has `30s` to raise (`current_bid + 1` up to remaining budget) or pass/timeout (awards movie to highest bidder).
3. If one player fills all `5/5` slots, all remaining movies go **FREE** (`opponent_full_free`) to the opponent with full grade & score.
4. **Solo offer (`TAKE` / `PASS`):** When only one non-full player has `>= 1 pt` left (the opponent has `0 pts`):
   - **TAKE** awards the current movie to the eligible player for `1 pt` (`solo_take`).
   - **PASS** (or timeout) immediately awards the movie **FREE** (`solo_pass_free`) to the zero-budget opponent, who cannot reject it.
5. If neither player can afford `1 pt`, `fallback.py` distributes remaining movies **FREE** (`fewer_movies_then_alternate` by default).
6. Match strictly validates **exact `5` movies per player**.

#### B. Classic 3–20 Player Mode
1. Random draw chooses who opens Movie 1 at `1 pt`; starter rotates clockwise each round (skipping full/frozen players).
2. **Open bidding** (`current_turn_player_id = null`): any eligible non-leading player can bid at any time. Each valid bid resets the `20s` clock.
3. Players who cannot afford `current_bid + 1` are auto-passed for that round so play never stalls.
4. **Permanent freezing:** If a player reaches **`0 pts` before collecting 5 movies**, `is_frozen = true`. They **cannot** bid (`PLAYER_FROZEN`), pass, receive free movies, or participate further.
5. `TAKE/PASS` and fallback allocation are **completely disabled**.
6. If only 1 non-full player remains and all others reached `5/5` full (and that player has `>= 1 pt`), remaining movies go **FREE** (`opponent_full_free`).
7. If only 1 eligible player remains alongside frozen non-full players, they win remaining movies uncontested at `1 pt` (`uncontested_opening`) until hitting `5/5` or `0 pts`.
8. Once `0` eligible players remain, the auction finishes immediately. Incomplete collections (`< 5` movies) are valid in final results.

#### C. Open Auction Mode (2–20 Players)
1. **No coin toss, no designated starting bidder, no forced opening bid.** Every round opens with `current_bid = 0`, `leading_player_id = null`, `min_next_bid = 1`.
2. **All unique movies** from the selected hero(es) are shuffled uniformly and auctioned (no `5 × players` cap; e.g., Prabhas = all 20 films, all 16 heroes = all 303 films). The UI shows only `Round 1`, `Round 2`, etc.
3. Any eligible player (`budget >= 1`, `movies < 5`, not passed on this round, not currently leading) can bid first or raise (`20s` clock resets on each bid).
4. **Unsold movies:**
   - If the `20s` timer expires with no bids (`unsold_no_bids`), **or** every eligible player passes with no bids (`unsold_all_passed`), the movie is marked **`UNSOLD`**.
   - **No winner, no points deducted, no collection change.** The movie is recorded in `unsold_movies` (shown live in the arena and on final results).
5. **Elimination & cap:** Reaching `0 pts` (`is_eliminated = true`, `PLAYER_ELIMINATED`) or `5/5` movies (`is_full = true`, `PLAYER_FULL`) permanently removes a player from bidding.
6. **Zero free/automatic allocations:** No `opponent_full_free`, no `fallback_free`, no `TAKE/PASS`.
7. If only 1 eligible player remains, the match **continues normally** — they can bid at their chosen normal price or pass/timeout to leave movies `UNSOLD`.
8. Match finishes when all movies in the selected pool are processed, all players hit `5/5`, or `0` eligible players remain. Incomplete collections (`0..5`) are valid in final results.

---

## 4. Lobby, Host Controls, Pause & Rematch

### Host-Only Controls (Online Rooms)
The room creator (`player_1`, marked with a crown icon) has exclusive control over:
- **Hero & Mode Selection:** Switching **Single-Hero / Multi-Hero**, picking heroes, or toggling **Classic / Open Auction Mode** updates everyone and resets readiness. Non-host attempts return `HOST_ONLY` (guests can still edit their display name).
- **Remove Player (`kick_player`):** Before the game starts (or after completion), the host can click the trash icon on any non-host player card. The removed player receives `{"type": "kicked"}`, socket closes with `4403`, their `sessionStorage` token is cleared, and they return home without auto-reconnecting.
- **Start Now (`start_game`):** Starts the auction early once `>= 2` players have joined and the pool rule is satisfied.
- **Pause & Resume (`pause_game` / `resume_game`):** Freezes the server countdown mid-bidding (`paused_remaining_ms`), blocks bids/passes/takes with `AUCTION_PAUSED`, and skips server timeouts. Resuming restores the exact remaining time (minimum `1s` grace) and increments `turn_seq`. In **Local Multiplayer**, Pause/Resume is available on the shared device via REST (`/pause` and `/resume`).

### Rejoin, Leave & Rematch After Completion
- **Page refresh / Wi-Fi drop:** The seat's cryptographic `player_token` is stored in `sessionStorage` (`tma_online_session_v1`). Reconnecting restores the exact seat, `auction_mode`, budgets, won movies, unsold movies, and live or paused timer.
- **Explicit Leave / Return to Home:** Sends `{"type": "leave_room"}` before disconnecting so the seat is cleanly freed in `waiting` or `completed` phases (transfers host to the next seat if the host leaves; deletes the room if empty) — preventing disconnected players from blocking rematch.
- **Post-Game Rematch Options:**
  - Live `X / Y ready for rematch` counter on the Results screen.
  - Clicking **Rematch** toggles `rematch_ready`; auto-starts when everyone is ready.
  - **Host-only `Start Rematch Now`:** Launches a fresh match immediately even if someone is away.
  - **Host-only `Back to Lobby` (`return_to_lobby`):** Resets the room to `waiting` so the host can remove players, let new players join via the room code, or change heroes/mode.
  - **Joining after completion:** `POST /api/rooms/{code}/join` accepts new players when `phase == "completed"` and cleanly resets the room into `waiting`.

---

## 5. Scoring, Tie-Breaking & Security

### Scoring Formula
For every player at match end:
- `total_score` = sum of scores of all owned movies (including any `FREE` movies at full original grade & score; max possible `500`)
- `total_spent` = sum of acquisition prices (`0` for free movies)
- `remaining_budget` = `25 - total_spent` (verified against `player.budget`)
- `free_movies_count` = number of free movies acquired

### Ranking & Tie-Breaking
Sorted descending by **`(total_score, remaining_budget)`**:
1. Higher **`total_score`** wins (`tie_break_reason = "score"`).
2. Equal score → higher **`remaining_budget`** wins (`tie_break_reason = "remaining_budget"`).
3. Equal score and budget → **Draw** (`is_draw = true`, `winner_ids` lists all tied `#1` players).

### Secret-Grade Privacy Guarantees
- `movies_public.json` contains **zero** `grade` or `score` fields.
- Live `AuctionPublicState` schema physically has **no** `grade` or `score` fields.
- `GET /api/local/games/{id}/results` and `GET /api/rooms/{code}/results` return **`403 RESULTS_LOCKED`** until `phase == "completed"`.
- Compiled frontend bundle (`frontend/dist/assets/*.js`) is scanned to verify `0` secret-grade strings ship to the browser.

### Race-Condition & Anti-Cheat Guards
- Per-room `asyncio.Lock` serializes all bids, passes, takes, pauses, kicks, joins, and timeouts.
- Timer tasks carry `_timer_generation` plus `(round_number, turn_seq)` checks so stale/canceled timers exit safely.
- Every bid carries a UUID `bid_id` (replays return `DUPLICATE_BID`).
- Bids arriving at or after `turn_deadline_monotonic` return `LATE_BID` and trigger authoritative timeout resolution.

---

## 6. Validated Movie Catalogue (Audience-Pulse Revised)

- **16 Heroes** · **310 hero-associated entries** · **303 unique canonical movies** · **19,420 total score**
- Validated automatically on every server startup — server refuses to boot if any entry, score, or total mismatches.

### Grade Scale & Distribution

| Grade | Points | Entries |
|---|---:|---:|
| **S** | 100 | 51 |
| **A** | 80 | 84 |
| **B** | 60 | 81 |
| **C** | 40 | 43 |
| **D** | 25 | 34 |
| **E** | 10 | 17 |

### Per-Hero Summary

| Hero | Movies | Total Score |
|---|---:|---:|
| Prabhas | 20 | 1,265 |
| Allu Arjun | 20 | 1,260 |
| Jr NTR | 20 | 1,325 |
| Ram Charan | 15 | 810 |
| Mahesh Babu | 20 | 1,240 |
| Pawan Kalyan | 20 | 1,205 |
| Chiranjeevi | 20 | 1,395 |
| Nandamuri Balakrishna | 20 | 1,300 |
| Nani | 20 | 1,370 |
| Vijay Deverakonda | 15 | 825 |
| Ravi Teja | 20 | 1,315 |
| Venkatesh | 20 | 1,435 |
| Nagarjuna | 20 | 1,455 |
| Ram Pothineni | 20 | 1,040 |
| Naga Chaitanya | 20 | 1,040 |
| Gopichand | 20 | 1,140 |
| **Total** | **310 entries (303 unique)** | **19,420** |

### Shared Films & Distinct Same-Title Pairs
- **7 shared canonical films** (deduplicated in combined pools so they never appear twice in one match):
  - `Varsham` (Prabhas, Gopichand)
  - `RRR` (Jr NTR, Ram Charan)
  - `Seethamma Vakitlo Sirimalle Chettu` (Mahesh Babu, Venkatesh)
  - `Yevade Subramanyam` (Nani, Vijay Deverakonda)
  - `Venky Mama` (Venkatesh, Naga Chaitanya)
  - `Manam` (Nagarjuna, Naga Chaitanya)
  - `Bangarraju` (Nagarjuna, Naga Chaitanya)
- **2 distinct same-title pairs** (separate canonical IDs & grades):
  - `Kushi` — Pawan Kalyan (`S`, `100`) vs Vijay Deverakonda (`B`, `60`)
  - `Gang Leader` — Chiranjeevi (`A`, `80`) vs Nani (`B`, `60`)

---

## 7. Midnight Gold UI, Mobile-First Controls & Animations

- **Design System — Midnight Gold:** Deep charcoal / near-black canvas (`#0D0D10`), restrained dark cards (`#15151A`, hairline border `#26262F`), muted metallic gold primary accent (`#C9A24B` / `#D8B767` / `#DFC072`), subtle emerald secondary accent (`#10B981` / `emerald-400`), Gold/Silver/Bronze ranking badges (`#1`, `#2`, `#3`), and `made by kittynoir` footer pill.
- **Mobile Scroll & Ergonomics:**
  - `overflow-x: clip` on `body` (no nested root scroll container, preserves `position: sticky` headers and bottom dock).
  - Dynamic viewport units (`100dvh`, `88dvh`, `65dvh`) with `safe-area-inset-top` / `safe-area-inset-bottom`.
  - `touch-action: manipulation` on buttons (zero tap delay), `touch-pan-x` on horizontal chip strips & tables, and `snap-x snap-mandatory` on mobile player chips.
  - Native-style **bottom sheets** for `BiddingControls` and `RulesModal` (drag handle pill, `overscroll-contain`, background scroll lock, `Escape` close).
  - Haptic micro-feedback (`navigator.vibrate(8)` where supported) on stepper and bid/pass buttons.
- **Animations** (all respect `prefers-reduced-motion: reduce`):
  - Subtle ambient glow, `stageEnter` on each new movie, `pulseBid` on bid updates, `soldStamp` on `Sold!` / `UNSOLD`, `urgentTick` pulse halo at `<= 5s`, `statusPulse` dot on active rounds, `slideDown` player movie drawers, and staggered `fadeUp` cards.
- **Desktop Keyboard Shortcuts:** `−` / `+` (or arrow keys) step bid, `Enter` submits, `P` passes.
- **Player Movie Drawers:** Tap/click any player's name in the sidebar or horizontal chip strip to inspect the movies they won so far (grades stay sealed).
- **Distinct Status Badges:** `Leading` (highest bidder), `Eligible` (can still bid), `Collection Complete` (`5/5`), `Frozen` (Classic Multiplayer `0 pts` only), `Eliminated` (Open Auction `0 pts` only), `Passed` (passed current movie only).

---

## 8. REST API & WebSocket Reference

### REST Endpoints (`/api`)

| Method & Path | Purpose |
|---|---|
| `GET /api/health` | Health status, catalogue validity, room count |
| `GET /api/heroes` | List all 16 heroes with movie counts (no grades) |
| `GET /api/catalogue/validation` | Aggregate validation report (no individual grades) |
| `GET /api/catalogue/heroes/{hero_id}/movies` | Public film list for a hero (no grades) |
| `POST /api/local/games` | Create local 2–20p session (`auction_mode`: `"classic"` \| `"open_auction"`) |
| `GET /api/local/games/{id}` | Fetch current local game state |
| `POST /api/local/games/{id}/begin` | Advance classic game from `coin_toss` to Round 1 |
| `POST /api/local/games/{id}/bid` | Submit validated bid (`bid_id`, `player_id`, `amount`, `round_number`, `turn_seq`) |
| `POST /api/local/games/{id}/take` | Solo player chooses `TAKE` (`1 pt`, 2p Classic only) |
| `POST /api/local/games/{id}/pass` | Submit pass (or `FREE` in 2p solo offer / unsold if all pass in Open Auction) |
| `POST /api/local/games/{id}/timeout` | Resolve expired timer on server clock |
| `POST /api/local/games/{id}/pause` | Pause active local auction |
| `POST /api/local/games/{id}/resume` | Resume paused local auction |
| `GET /api/local/games/{id}/results` | Final grades & standings (`403` before completion) |
| `POST /api/rooms` | Create online room (`player_name`, `hero_mode`, `selected_hero_ids`, `auction_mode`) |
| `POST /api/rooms/{code}/join` | Join room (`waiting` or `completed` phase; `409 ROOM_FULL` past 20) |
| `GET /api/rooms/{code}` | Public room snapshot (no tokens, no grades) |
| `GET /api/rooms/{code}/results` | Final grades & standings (`403` before completion) |

### WebSocket Protocol (`/ws/rooms/{room_code}?token={player_token}`)

**Client → Server:**
- `{"type": "ready", "ready": true | false}`
- `{"type": "start_game"}` *(host only — works in lobby & post-game rematch)*
- `{"type": "update_profile", "name": "...", "hero_mode": "...", "selected_hero_ids": [...], "auction_mode": "classic" | "open_auction"}` *(hero/mode fields are host only)*
- `{"type": "kick_player", "player_id": "player_3"}` *(host only — lobby or completed)*
- `{"type": "pause_game"}` / `{"type": "resume_game"}` *(host only — active bidding)*
- `{"type": "return_to_lobby"}` *(host only — post-game)*
- `{"type": "leave_room"}` *(explicit leave — frees seat cleanly)*
- `{"type": "bid", "amount": 5, "round_number": 1, "turn_seq": 3, "bid_id": "..."}`
- `{"type": "take", "round_number": 2, "turn_seq": 4}` *(2p Classic solo offer only)*
- `{"type": "pass", "round_number": 1, "turn_seq": 3}`
- `{"type": "sync"}` / `{"type": "ping"}`

**Server → Client:**
- `{"type": "connected", "room_code": "...", "player_id": "...", "state": {...}}`
- `{"type": "state_update", "state": {...}}`
- `{"type": "game_results", "results": {...}}` *(sent only when `phase == "completed"`)*
- `{"type": "kicked", "message": "..."}` *(followed by close code `4403`)*
- `{"type": "error", "code": "...", "message": "..."}`
- `{"type": "pong", "server_now_epoch_ms": ...}`

---

## 9. Running Locally & Testing

### Start Backend (Terminal 1)
```powershell
cd "d:\2026 dec\Biddinggame"
backend\.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

### Start Frontend (Terminal 2)
```powershell
cd "d:\2026 dec\Biddinggame"
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173
```

Open **http://127.0.0.1:5173** (Vite proxies `/api` and `/ws` to `http://127.0.0.1:8000`).

### Run Test Suites & Production Build
```powershell
# Backend (39 tests: catalogue, engine, Open Auction, REST & WebSockets)
backend\.venv\Scripts\python -m pytest -v backend\tests

# Frontend (16 Vitest UI tests)
npm --prefix frontend test

# Type-check + production bundle
npm --prefix frontend run build
```

---

## 10. GitHub Push & Render Free-Tier Deployment

### Push to GitHub (PowerShell)
```powershell
cd "d:\2026 dec\Biddinggame"
git add .
git status
git commit -m "Complete Telugu Movie Auction with Open Auction Mode, mobile polish, pause, kick, and audience-pulse ranks"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<REPO_NAME>.git
git push -u origin main
```

### Deploy on Render (Two Free Services)

You can use **New → Blueprint** with [render.yaml](render.yaml), or configure manually:

**1. Backend Web Service (Python 3):**
- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT` *(keep **1 worker** — Phase 1 rooms live in memory)*
- **Health Check Path:** `/api/health`
- **Env Vars:** `ENVIRONMENT=production`, `CORS_ORIGINS=https://<your-frontend>.onrender.com` *(no trailing slash)*

**2. Frontend Static Site:**
- **Root Directory:** `frontend`
- **Build Command:** `npm install && npm run build`
- **Publish Directory:** `dist`
- **Rewrite rule:** `/*` → `/index.html` (`Rewrite`)
- **Env Var:** `VITE_API_BASE_URL=https://<your-backend>.onrender.com` *(no trailing slash; `wss://` is auto-derived)*

> After first deploy, copy the exact Static Site URL into backend `CORS_ORIGINS` and redeploy both if changed. Render free tier sleeps after ~15 min idle (~30–50s cold start), and in-memory rooms reset on restart.

---

## 11. Project File Map

| Path | Responsibility |
|---|---|
| `GUIDEBOOK.md` | This complete player & developer guide book |
| `README.md` | Quick-start README & env variable summary |
| `HOW_THE_GAME_WORKS.md` | Earlier architecture overview |
| `render.yaml` | Render Blueprint (API + Static Site) |
| `backend/app/main.py` | FastAPI entrypoint, CORS, startup validation |
| `backend/app/config.py` | Pydantic environment settings |
| `backend/app/data/movies_public.json` | 310 public entries (no grades/scores) |
| `backend/app/data/movies_grades.json` | 303 canonical secret grades & scores |
| `backend/app/data/catalogue_summary.json` | Validation totals (`19,420` grand total) |
| `backend/app/models/schemas.py` | Public & completed-game Pydantic schemas |
| `backend/app/models/repository.py` | PostgreSQL-ready repository protocol |
| `backend/app/engine/catalogue.py` | Loader, startup validator & uniform sampler |
| `backend/app/engine/fallback.py` | Isolated 2p Classic fallback policy |
| `backend/app/engine/auction.py` | Authoritative 3-mode auction state machine |
| `backend/app/engine/room_manager.py` | Online rooms, locks, kick, pause, rematch, timers |
| `backend/app/api/routes.py` | REST endpoints (catalogue, local, rooms) |
| `backend/app/api/ws.py` | WebSocket protocol handler |
| `backend/tests/` | `test_catalogue.py`, `test_engine.py`, `test_open_auction.py`, `test_api_ws.py` |
| `frontend/src/App.tsx` | App state, WS reconnect, pause/kick/rematch wiring |
| `frontend/src/index.css` | Theme tokens, `overflow-x: clip`, mobile animations |
| `frontend/src/types/game.ts` | Shared TypeScript types |
| `frontend/src/lib/api.ts` | REST & WebSocket URL helpers |
| `frontend/src/lib/format.ts` | Formatting, grade colors, hero initials |
| `frontend/src/pages/` | `WelcomePage`, `LocalSetupPage`, `OnlineLobbyPage`, `AuctionRoomPage`, `ResultsPage` |
| `frontend/src/components/` | `Header`, `ConnectionBadge`, `HeroCard`, `RulesModal`, `CoinToss`, `CountdownRing`, `PlayerPanel`, `MovieSpotlight`, `BiddingControls` |
| `frontend/src/test/app.test.tsx` | 16 Vitest UI tests |
