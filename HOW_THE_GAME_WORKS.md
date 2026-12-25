# How Telugu Movie Auction Works

A complete plain-language and technical guide to the game rules, engine internals, real-time multiplayer sync, catalogue structure, and security model behind **Telugu Movie Auction**.

---

## 1. High-Level Architecture

The game is **server-authoritative**: the browser only displays public state and sends player intents (`bid`, `pass`, `ready`, `start_game`). All rules, timers, balances, movie selection, secret grades, and winners are computed strictly on the Python FastAPI backend.

```mermaid
flowchart LR
    A["React + TypeScript Frontend\n(Desktop & Mobile)"] -- "REST API (/api/*)\nLocal games & room setup" --> B["FastAPI Backend\n(routes.py)"]
    A <-- "WebSocket (/ws/rooms/{code})\nReal-time 2-20p sync" --> C["WebSocket Handler\n(ws.py)"]
    B --> D["RoomManager\n(room_manager.py)\nLocks, tokens & asyncio timers"]
    C --> D
    D --> E["AuctionEngine\n(auction.py)\nPure rules state machine"]
    E --> F["Fallback Policy\n(fallback.py)"]
    E --> G["MovieCatalogue\n(catalogue.py)"]
    G --> H["movies_public.json\n(Safe to expose)"]
    G -. "Server-only until\nphase == completed" .-> I["movies_grades.json\n(Secret grades & scores)"]
    G --> J["catalogue_summary.json\n(Validation constants)"]
```

- **Local Multiplayer** also talks to the local FastAPI backend (`/api/local/games/*`) so **no login or internet is needed** while still keeping secret movie grades completely out of the browser bundle until the match finishes.
- **Online Multiplayer** uses REST to create/join rooms and WebSockets (`/ws/rooms/{room_code}?token=...`) for instant bidirectional state sync, timers, presence, and reconnection.

---

## 2. Core Game Numbers

| Setting | Value | Notes |
|---|---:|---|
| Players per game | `2` to `20` | Enforced via `MIN_PLAYERS` / `MAX_PLAYERS` |
| Starting budget per player | `25` pts | No borrowing, no negative balances |
| Movies per player | `5` max | Exactly `5` in 2-player; fewer than `5` valid in 3–20 player if frozen at `0` pts |
| Total movies auctioned | `5 × players` | e.g. `10` for 2p, `25` for 5p, `100` for 20p |
| Opening bid | `1` pt | Placed automatically by the round's starter |
| Minimum bid increment | `+1` pt | Larger jumps allowed up to remaining budget |
| 2-player turn timer | `30` seconds | Sequential turns (`TURN_DURATION_SECONDS`) |
| 3–20 player open-bid timer | `20` seconds | Non-sequential (`OPEN_BIDDING_TIMER_SECONDS`) |
| Start pool condition | `players × 5 < unique movies` | **Strictly less than** (at least `5 × players + 1`) |

---

## 3. Complete Match Lifecycle

```mermaid
stateDiagram-v2
    [*] --> waiting: Create room / setup lobby
    waiting --> coin_toss: All players ready OR Host clicks Start Now\n(requires >= 2 players & players*5 < pool)
    coin_toss --> bidding: Coin toss / random draw finishes (2.2s)
    bidding --> bidding: Valid bid resets timer\n(or pass with contenders left)
    bidding --> round_transition: Movie sold (online pause 1.6s)
    round_transition --> bidding: Next movie begins
    bidding --> completed: All players hit 5/5 OR\nauto-allocation finishes match
    round_transition --> completed: Remaining movies auto-allocated
    completed --> coin_toss: Rematch (all ready or Host starts)
```

### Step-by-Step Flow
1. **Setup & Mode Selection**
   - **Single-Hero Mode:** Everyone bids from one shared hero's filmography (requires `players × 5 < hero_movie_count`, so max 3 players on a 20-film hero like Prabhas and max 2 players on a 15-film hero like Ram Charan or Vijay Deverakonda).
   - **Multi-Hero Mode:** Combine 2 to all 16 heroes into one deduplicated pool (up to **303 unique films**, enough for the full 20-player room = `100` films).
2. **Start Validation**
   - The backend strictly checks:
     - `2 <= player_count <= 20`
     - `unique_pool_size > player_count * 5` (exact equality is rejected with `INSUFFICIENT_MOVIES` so there is always genuine random selection).
   - Once valid, `5 × players` unique canonical movies are drawn **uniformly at random** (`random.SystemRandom().sample`). No weighting favors popular films or high grades.
3. **Opening Draw / Coin Toss**
   - **2 players:** Fair Heads/Tails coin flip (Heads = Player 1, Tails = Player 2) decides who opens Movie 1.
   - **3–20 players:** Uniform random draw picks the starting player for Movie 1.
   - Each subsequent movie rotates the scheduled starter clockwise, skipping players who already own 5 movies or have `0` pts.
4. **Bidding Rounds**
   - See Section 4 below for the two bidding modes.
5. **Automatic Allocations & Completion**
   - See Section 5 below for the exact **2-player** vs **3–20 player** rules.
   - When the match finishes, the engine verifies **exact `5` movies per player in 2-player mode** and **`<= 5` movies per player in 3–20 player mode** (incomplete frozen collections are valid).
6. **Results Reveal & Rematch**
   - Only after `phase == "completed"` does the backend call `get_results()` to look up grades and scores, rank all players, and broadcast `game_results`.

---

## 4. The Two Bidding Modes

### A. 2-Player Sequential Mode (`30s` per turn)
- Starter automatically opens bidding at **`1 pt`**.
- The opponent has **`30 seconds`** to either:
  - Raise to at least `current_bid + 1` (up to their remaining budget), resetting the 30s clock and passing the turn back; or
  - Click **Pass** (or let the timer hit `0`), awarding the movie to the highest bidder (if nobody raises the opening bid, the starter wins at `1 pt`).
- If the player on turn cannot afford `current_bid + 1`, the UI disables bidding and prompts them to **Pass** (or wait for timeout).

### B. 3–20 Player Open Bidding Mode (`20s` going-once clock)
- Whenever a match starts with **more than 2 players**, `open_bidding = true` is enabled automatically.
- There is **no fixed turn order** (`current_turn_player_id = null`): **any eligible player can bid at any time**.
- A player is eligible to bid when:
  - They own fewer than `5` movies (`!is_full`)
  - They have not passed on the current movie (`!passed_this_round`)
  - They are **not** already the highest bidder (`player_id != leading_player_id` — prevents self-outbidding with `ALREADY_LEADING`)
  - They have `budget >= current_bid + 1`
- Every accepted bid immediately:
  - Raises `current_bid` and updates `leading_player_id`
  - Resets the **`20-second`** going-once countdown
- If two players submit a bid at the exact same millisecond, the room's `asyncio.Lock` processes them one at a time: the first succeeds at `X`, and the second is checked against `X + 1` (rejected with `BID_TOO_LOW` if `<= X`, accepted if `> X`).
- Passing in Open Bidding is **optional** (it marks you `Out` for that movie without resetting the 20s clock). If every remaining challenger passes, the leader wins immediately.
- When `20 seconds` pass with no higher bid, the leading player wins the movie at `current_bid`.
- **Shared-device Local Open Bidding:** With 3+ players on one device, the control bar shows tappable chips for every eligible bidder so anyone can tap their name and call out a bid at any moment.

---

## 5. Automatic Allocation, Freezing & Fallback Rules

Automatic allocation is strictly branched by player count in `_check_auto_allocations()` and `_start_current_round()` inside `backend/app/engine/auction.py`:

### A. 2-Player Mode (Exact 5 Movies Each)

| # | Condition | Price | What Happens | Reason Code |
|---:|---|---:|---|---|
| 1 | **Only 1 player still has empty slots** (`len(non_full) == 1`) | **`FREE` (`0 pt`)** | All remaining movies go immediately to that player with **full original grade & score**. Game completes. | `opponent_full_free` |
| 2 | **Neither player can afford `1 pt`** (`all(budget < 1)`) | **`FREE` (`0 pt`)** | Remaining movies are distributed via the isolated policy in `fallback.py` (default: fewest movies first, then alternating). Game completes. | `fallback_free` |
| 3 | **Only 1 non-full player has `≥ 1` pt** (`len(affordable) == 1`) | **TAKE (`1 pt`)** or **PASS (`FREE`)** | Eligible player must choose **TAKE** (pays `1 pt`) or **PASS** (immediately awards `FREE` to the zero-budget opponent, who cannot reject). Timeout resolves as PASS. | `solo_take` / `solo_pass_free` |

### B. 3–20 Player Mode (No TAKE/PASS · No Fallback · Permanent Freezing)

- **TAKE/PASS solo offers are completely disabled.** Calling `take` returns `NOT_SOLO_OFFER`.
- **Fallback allocation is never invoked** to give movies to zero-budget players.
- If a player reaches **`0` points before collecting 5 movies**, their collection is **permanently frozen** (`is_frozen = true`): they cannot bid, pass, receive free movies, or participate further.
- Only players who reach **`5` movies** leave the auction because their collection is **full** (`is_full = true`).
- If only **1 non-full player** remains (all others reached `5/5` full) and they are eligible (`budget >= 1`), remaining movies go **`FREE` (`opponent_full_free`)** to them until `5/5`.
- If only **1 eligible player** remains while other non-full players are frozen, that eligible player wins remaining movies uncontested at **`1 pt` (`uncontested_opening`)** until reaching `5/5` or hitting `0` pts.
- Once **0 eligible** (non-full, `budget >= 1`) players remain, the auction ends immediately. **Incomplete collections are valid in final results.**

> **Why is `fallback.py` isolated?** So an admin can switch `FALLBACK_POLICY` (`fewer_movies_then_alternate` vs `strict_alternate`) for 2-player mode without touching the core auction engine.

---

## 6. Movie Catalogue & Secret Grade Security

### Dataset Structure (Validated on Startup)
- **16 Heroes** · **310 hero-associated entries** · **303 unique canonical movies** · **19,360 total score**
- **Grade-to-point mapping** (`catalogue_summary.json`):

| Grade | Points | Entries in Catalogue |
|---|---:|---:|
| **S** | 100 | 43 |
| **A** | 80 | 87 |
| **B** | 60 | 90 |
| **C** | 40 | 42 |
| **D** | 25 | 36 |
| **E** | 10 | 12 |

### Duplicate & Same-Title Handling
- **7 shared films across heroes** are preserved under each hero's catalogue, assigned **one canonical ID**, and deduplicated in any combined Multi-Hero pool so a movie never appears twice in the same match:
  - `RRR` (Jr NTR, Ram Charan)
  - `Varsham` (Prabhas, Gopichand)
  - `Seethamma Vakitlo Sirimalle Chettu` (Mahesh Babu, Venkatesh)
  - `Yevade Subramanyam` (Nani, Vijay Deverakonda)
  - `Manam` (Nagarjuna, Naga Chaitanya)
  - `Bangarraju` (Nagarjuna, Naga Chaitanya)
  - `Venky Mama` (Venkatesh, Naga Chaitanya)
- **Distinct films that share a title** keep separate canonical IDs and their own grades:
  - `Kushi` — Pawan Kalyan (`S`, `100`) vs Vijay Deverakonda (`B`, `60`)
  - `Gang Leader` — Chiranjeevi (`A`, `80`) vs Nani (`C`, `40`)

### Startup Integrity Checks (`catalogue.py`)
Every time the backend boots, it verifies:
1. Public entries in `movies_public.json` contain **zero** `grade` or `score` fields.
2. Every secret grade in `movies_grades.json` matches the official grade-to-point scale.
3. No orphan grades, duplicate `entry_id`s, or conflicting shared metadata.
4. Every one of the 16 hero counts and score sums matches `catalogue_summary.json`.
5. Global totals equal `310` entries, `303` unique canonical movies, and `19,360` points.

If any check fails, the server **refuses to start** rather than silently altering grades.

### Grade-Leak Prevention
- During `waiting`, `coin_toss`, `bidding`, and `round_transition`, the server only serializes `AuctionPublicState`, which physically has **no `grade` or `score` fields**.
- Calling `GET /api/local/games/{id}/results` or `GET /api/rooms/{code}/results` before completion returns **`403 Forbidden` (`RESULTS_LOCKED`)**.
- Secret grades are never compiled into the frontend JavaScript bundle.

---

## 7. Online Multiplayer, Timers & Reconnects

- **Room codes:** 6-character uppercase alphanumeric codes omitting ambiguous characters (`I`, `O`, `0`, `1`).
- **Seats & Host:** Creator takes `player_1` (`is_host = true`). Joiners take `player_2` through `player_20`. Player #21 receives `409 ROOM_FULL`.
- **Starting:** Starts automatically when all joined players (≥ 2) click **I'm Ready**, OR early when the Host clicks **Start Now** (provided `players × 5 < unique pool`).
- **Hero Config Changes:** Changing Single/Multi-Hero mode or selected heroes in the lobby broadcasts the new pool size to everyone and resets all players' `ready` flags so everyone confirms the updated pool.
- **Reconnection Tokens:** Every seat gets a cryptographically random `player_token` stored in the browser's `sessionStorage`. If a player refreshes or loses Wi-Fi, the WebSocket reconnects automatically with exponential backoff using that token, restoring their exact seat, budget, movies, and live countdown while the server clock stays authoritative (preventing stall exploits).
- **Race-Condition & Cheat Guards:**
  - Per-room `asyncio.Lock` serializes every bid, pass, join, ready toggle, and timeout.
  - Timer tasks carry a `_timer_generation` counter and `(round_number, turn_seq)` check so canceled/stale timers exit harmlessly.
  - Every client bid includes a UUID `bid_id`; duplicates return `DUPLICATE_BID`.
  - Bids arriving at or past `turn_deadline_monotonic` return `LATE_BID` and trigger timeout resolution.
- **Rematch:** After `completed`, once all players click **Rematch** (or the Host clicks **Start Now**), a brand-new `AuctionEngine` draws a fresh random movie set and runs a new opening draw.
- **Housekeeping:** Idle rooms with no active WebSockets and local sessions older than 2 hours are cleaned up automatically.

---

## 8. Scoring & Tie-Breaking

At the end of the match, for every player:
- `total_score` = sum of scores of all 5 movies (including `FREE` movies at full score; max possible is **`500`**).
- `total_spent` = sum of acquisition prices (`0` for free movies).
- `remaining_budget` = `25 - total_spent` (verified against `player.budget`).
- `free_movies_count` = count of movies acquired free.

Ranking sorts all players descending by **`(total_score, remaining_budget)`**:
1. Higher **`total_score`** wins (`tie_break_reason = "score"`).
2. If tied on score, higher **`remaining_budget`** wins (`tie_break_reason = "remaining_budget"`).
3. If tied on both score and remaining budget, it is a **draw** (`is_draw = true`, `winner_ids` lists all tied `#1` players).

---

## 9. UI & Controls Reference

- **Theme:** Brushed light silver (`#D5D9E0` canvas, `#EEF1F5`→`#E5E9F0` satin cards), smoked graphite/burgundy/bronze cinema stage (`#18181B`), emerald (`Player 1` / `FREE`), ruby burgundy (`rose-800` primary actions), and a subtle **`made by kittynoir`** footer tag.
- **Auction Room:**
  - **2 players:** Classic 3-column desktop view (`Player 1` | `Stage + Bid Stepper` | `Player 2`), compact mobile top strip + ownership cards.
  - **3–20 players:** Scrollable left **Players** sidebar (desktop) / horizontal chip strip (mobile). **Click or tap any player's name** to expand a dropdown showing the movies they have won so far (grades remain sealed).
  - **Bid Controls:** `−` button, editable bid value (defaults to `current_bid + 1`), `+` button, **`Bid X pts`**, and **`Pass`**. Bottom-docked sticky on mobile with safe-area padding (`viewport-fit=cover`).
  - **Countdown Ring:** Displays whole integer seconds only (`Math.ceil`). Shifts amber at `≤ 10s` and crimson at `≤ 5s`.
  - **Desktop Keyboard Shortcuts:** `−`/`+` (or arrow keys) adjust bid, `Enter` submits, `P` passes.

---

## 10. Quick API & WebSocket Reference

### REST Endpoints (`/api`)
| Method & Path | Purpose |
|---|---|
| `GET /api/health` | Service health, catalogue status, room count |
| `GET /api/heroes` | List all 16 heroes with film counts (no grades) |
| `GET /api/catalogue/validation` | Aggregate validation summary (no per-movie grades) |
| `GET /api/catalogue/heroes/{hero_id}/movies` | Public movie list for a hero (no grades) |
| `POST /api/local/games` | Create a local 2–20p session & run opening draw |
| `POST /api/local/games/{id}/begin` | Move from `coin_toss` to Round 1 `bidding` |
| `POST /api/local/games/{id}/bid` | Submit validated bid (`bid_id`, `player_id`, `amount`) |
| `POST /api/local/games/{id}/take` | Solo player chooses TAKE (`1 pt`) when only they have points left |
| `POST /api/local/games/{id}/pass` | Submit pass (or give `FREE` in solo offer) |
| `POST /api/local/games/{id}/timeout` | Resolve expired timer on server clock |
| `GET /api/local/games/{id}/results` | Final grades & leaderboard (`403` if not completed) |
| `POST /api/rooms` | Create online room (returns `room_code`, `player_token`) |
| `POST /api/rooms/{code}/join` | Join room (`player_2`..`player_20`; `409` if full/started) |
| `GET /api/rooms/{code}` | Public room state snapshot (no tokens, no grades) |
| `GET /api/rooms/{code}/results` | Final grades & leaderboard (`403` if not completed) |

### WebSocket Messages (`/ws/rooms/{room_code}?token={player_token}`)
- **Client → Server:**
  - `{"type": "ready", "ready": true|false}`
  - `{"type": "start_game"}` *(host only)*
  - `{"type": "update_profile", "name": "...", "hero_mode": "single"|"multi", "selected_hero_ids": [...]}`
  - `{"type": "bid", "amount": 5, "round_number": 1, "turn_seq": 3, "bid_id": "..."}`
  - `{"type": "take", "round_number": 1, "turn_seq": 3}` *(solo TAKE/PASS offer)*
  - `{"type": "pass", "round_number": 1, "turn_seq": 3}`
  - `{"type": "sync"}` / `{"type": "ping"}`
- **Server → Client:**
  - `{"type": "connected", "room_code": "...", "player_id": "...", "state": {...}}`
  - `{"type": "state_update", "state": {...}}`
  - `{"type": "game_results", "results": {...}}` *(only after completion)*
  - `{"type": "error", "code": "...", "message": "..."}`
  - `{"type": "pong", "server_now_epoch_ms": ...}`

---

## 11. Where Each Piece Lives

| Area | File |
|---|---|
| Core rules & state machine | [auction.py](backend/app/engine/auction.py) |
| Fallback free-allocation policy | [fallback.py](backend/app/engine/fallback.py) |
| Catalogue loader, validator & sampler | [catalogue.py](backend/app/engine/catalogue.py) |
| Online rooms, locks & asyncio timers | [room_manager.py](backend/app/engine/room_manager.py) |
| Public & secret Pydantic schemas | [schemas.py](backend/app/models/schemas.py) |
| PostgreSQL-ready repository protocol | [repository.py](backend/app/models/repository.py) |
| REST endpoints | [routes.py](backend/app/api/routes.py) |
| WebSocket handler | [ws.py](backend/app/api/ws.py) |
| Config & env variables | [config.py](backend/app/config.py) |
| Public movie dataset (no grades) | [movies_public.json](backend/app/data/movies_public.json) |
| Secret server-only grades | [movies_grades.json](backend/app/data/movies_grades.json) |
| Validation constants | [catalogue_summary.json](backend/app/data/catalogue_summary.json) |
| Frontend orchestration & WS client | [App.tsx](frontend/src/App.tsx) |
| Auction room + player movie dropdowns | [AuctionRoomPage.tsx](frontend/src/pages/AuctionRoomPage.tsx) |
| Bid stepper & open-bidding controls | [BiddingControls.tsx](frontend/src/components/BiddingControls.tsx) |
| Movie stage & countdown ring | [MovieSpotlight.tsx](frontend/src/components/MovieSpotlight.tsx), [CountdownRing.tsx](frontend/src/components/CountdownRing.tsx) |
| Lobby & setup pages | [LocalSetupPage.tsx](frontend/src/pages/LocalSetupPage.tsx), [OnlineLobbyPage.tsx](frontend/src/pages/OnlineLobbyPage.tsx) |
| Results & leaderboard | [ResultsPage.tsx](frontend/src/pages/ResultsPage.tsx) |

For setup, local run commands, tests, environment variables, and Render deployment, see [README.md](README.md).
