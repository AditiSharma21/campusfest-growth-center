# CampusFest Growth Center — RISA Labs Growth APM assignment

**Author: Aditi Sharma**

**Challenge A: Attendee growth.** City: **Bengaluru**. Next edition: **CampusFest 2027, 13–14 March 2027**.

| Deliverable | Where |
|---|---|
| 3-slide strategy PDF | `RISA_Growth_APM_Slides.pdf` (source: `slides.html` + `render.py`) |
| Working product (dashboard + campaign/task management + AI copilot) | Live demo: **`<add your Vercel URL here>`** · code: this repo |
| Model with formulas | `growth_model.xlsx` (also `model.py`, `ladder.py`) |
| Tests | `npm test` (17 unit/integration tests) · `e2e_playwright.py` (browser workflow) |

---

## 1. What the 2025 data actually says

All numbers below are recomputed from the supplied *Attendee Dataset* (synthetic CampusFest 2025), applying the source rules:

| Rule from the dataset's Read me / Field guide | How it is applied (`engine.js`) |
|---|---|
| A selected date = end of that day, IST | every table filtered to `timestamp <= YYYY-MM-DDT23:59:59` |
| Exact repeated IDs are import copies | dedupe by `activity_id`, `history_id`, `event_id`, … (2 daily, 4 history, 20 check-in duplicates) |
| Latest eligible full-state version | latest `effective_at` per `registration_id` at the snapshot |
| Attendance = admitted + verified + external | denied (50), pending/unverified (30), internal/staff/test (40) excluded; distinct `person_id` |
| Targets change over time | target version in force at the snapshot (budget ₹2.4L → ₹3.0L on 15 Mar) |
| Anonymous counts are not people | impressions/clicks/reach/sessions/form starts kept in a separate funnel layer |
| Attribution is a recorded source relationship | single-touch: registration `campaign_id` (= person's first campaign here); walk-ins "Unattributed" |

**Final snapshot (20 Apr 2025):** 2,050 unique verified external visitors (goal 2,200, 93.2%) · 2,800 external registrants (goal 3,200) · 3,625 identified external people (goal 3,600 ✓) · ₹2,74,000 net spend of ₹3,00,000 · ₹134 per visitor · show rate 68.75% of registrants (875 no-shows) · 125 walk-ins · 725 came both days · 165 visitors recorded only by *manual* check-in.

| Channel | Spend | Regs | Visitors | Show | ₹/visitor | Opt-outs |
|---|---:|---:|---:|---:|---:|---:|
| Student Referrals | 19,000 | 350 | 275 | 78.6% | 69 | 3.4% |
| Organic Search | 14,000 | 250 | 195 | 78.0% | 72 | 3.8% |
| College Partnerships | 31,000 | 450 | 385 | 85.6% | 81 | 3.2% |
| Community Groups | 16,000 | 200 | 165 | 82.5% | 97 | 4.0% |
| Campus Ambassadors | 42,000 | 520 | 390 | 75.0% | 108 | 3.0% |
| Paid Social | 93,000 | 680 | 340 | 50.0% | 274 | 12.2% |
| Creator Partners | 59,000 | 350 | 175 | 50.0% | 337 | 8.8% |

Other findings: registrants who downloaded the brochure showed up at 74.7% vs 61.9% (asked a question: 79.4% vs 68.0%); nurture email opens/clicks show no lift (68.9% vs 68.7%); 88 waitlisted and 29 "interested" registrants never attended; 700 identified people never registered (280 from Paid Social). Traps the tests guard against: 40 *internal* people are tagged to Organic Search (external count is 290, not 330); raw manual admissions are 307 but 305 after dedupe.

## 2. Why Bengaluru

- **1,148 colleges** in Bengaluru Urban, the highest of any district in India; next is Jaipur with 742 (AISHE 2023-24, reported by Free Press Journal and Zee News).
- Karnataka's average enrolment is **433 students per college** (AISHE 2023-24, Deccan Herald) → ≈ 1,148 × 433 ≈ **5.0 lakh** college students in reach (estimate: excludes universities/standalone institutes).
- The cheapest 2025 channels were peer and college channels; dense, metro-connected college clusters are where those work best.
- 13–14 March: before even-semester exams, outside monsoon.

## 3. Target model (Slide 1) — `growth_model.xlsx`

Per channel *c*: `regs_c = regs2025_c × (spend_c / spend2025_c)^0.7` (organic is demand-led: regs × factor) and `visitors_c = regs_c × min(show2025_c + uplift, 0.92)`. Plus Lead Rescue (`pool = 0.25 × channel regs`, rescue 15%/25%, show 65%/70%) and walk-ins (150/175).

| | Status quo (2025 mix at ₹3.0L) | **Base** | **Stretch** |
|---|---:|---:|---:|
| Spend | ₹3,00,000 | ₹3,00,000 | ₹3,53,000 (gated) |
| Registrations | 2,967 | 3,056 | 3,704 |
| Blended show rate | 68.7% | 79.5% | 83.8% |
| Unique verified visitors | 2,163 | **2,579** | **3,278** |
| ₹ per visitor | 139 | 116 | 108 |

Budget split (base): referrals 50k, college 60k, ambassadors 42k, paid social 33k, creators 35k, community 16k, organic 14k, Show-Up Engine 20k, Lead Rescue 15k, test reserve 15k.

**Capacity:** busier day held 69.8% of unique visitors in 2025 → stretch ≈ 2,290 on day 1 vs an assumed 3,000/day venue (76% utilised). ~5,200 admissions → add scanner lanes.

**Assumptions (labelled everywhere they appear):** elasticity 0.7; show uplift +5pp base / +9pp stretch (Show-Up Engine), +4/+6pp more for ambassadors; organic ×1.2 in stretch; walk-ins; venue capacity; audience pool sizes on slide 1 (e.g. referral pool ≈ 3,000 registrants × 4 friends ≈ 12k; partner colleges 80 × 433 ≈ 34.6k; ambassadors ≈ 120 × 150 contacts ≈ 18k) are planning estimates. Benchmarks: PheedLoop Event Data Lab #05 (free events ~28% median no-show, 500+ events ~24%); WhatsApp utility messages in India ≈ ₹0.115–0.145 each (Meta pricing coverage, 2026).

## 4. Prioritization (Slide 2)

**Score = (expected incremental visitors ÷ ₹ thousands) × confidence**, averaging base and stretch; zero-budget ideas are charged ₹5k of team time. Contributions come from a *sequential* waterfall (`ladder.py`): kill list → S1 → S2 → S3 → S4 → S5 → venue effects, so overlaps are not double-counted.

| Rank | Bet | +Visitors base / stretch | Budget | Confidence | Score |
|---|---|---:|---:|---:|---:|
| 1 | Show-Up Engine (reminders, reconfirm, waitlist release, deposit A/B) | 120 / 209 | 20–25k | 0.9 | 6.6 |
| 2 | Squad Pass referral loop | 264 / 475 | 50–75k | 0.7 | 6.2 |
| 3 | College Club Captains (80 colleges) | 213 / 398 | 60–85k | 0.7 | 5.5 |
| 4 | Lead Rescue (700 unregistered leads) | 72 / 150 | 15–20k | 0.5 | 3.2 |
| 5 | Ambassadors paid per verified check-in | 21 / 35 | 0 | 0.5 | 2.8 |
| Cut | Broad paid prospecting + macro creators | −299 / −248 | −₹1.05L | — | funds 2 & 3 |

Rejected: more nurture email (no attendance lift), celebrity headliner and OOH (cost/measurability), paid tickets (tested only as a refundable deposit).

## 5. Experimentation (Slide 3)

Each bet has a leading indicator, scale/change/stop thresholds and a test design (stored in the app under Execute → Ranked bets). Portfolio guardrails: reallocate the test reserve if the 14-day registration run-rate trails the required rate for 2 weeks; release stretch budget only if blended ₹/registration ≤ 95 and reconfirm ≥ 65% at week 6. **Back-test:** replaying 2025 in the app, the rules flag Paid Social and Creators on 28 Feb, and on 15 Mar the run-rate (29.9/day) is half of what the revised target needs (58.5/day), projecting 1,720 visitors vs 2,200 — four weeks before the event.

## 6. The product

**Stack:** React 18 + Vite, Recharts, SheetJS, idb-keyval; Vercel serverless function for the AI proxy; optional Supabase.

- **Timeline scrubber** — replay any date (15 Jan–20 Apr 2025); every metric, rule and copilot answer uses that snapshot with no later outcomes.
- **Overview** — KPIs vs the target version in force, pacing vs goal with run-rate projection (assumption-labelled), funnel split into anonymous vs identified layers, decision alerts, overdue tasks.
- **Campaigns** — sortable KPI table, cost-vs-show-rate bubble chart, Scale/Keep/Fix/Stop with evidence and bottleneck; drawer to edit status/budget/owner/notes, **log daily activity** (adds a Daily Marketing row → all analytics recompute) and create a task from a recommendation.
- **Diagnose** — stage-conversion heatmap vs portfolio, status mix, leading indicators, attendance audit, data hygiene.
- **Execute** — the 5 ranked bets with owners/status/thresholds, kanban task board (drag-drop, edit, delete, filters), overdue flags, activity log of every change (copilot actions tagged).
- **Data** — browse/edit/add/delete any source table row, edit target versions, edit projection assumptions and decision thresholds, import a whole workbook (same sheet names) or one table from CSV, export current data as .xlsx, backup/restore workspace, reset to original.

**Persistence:** workspace (tasks, budgets, initiatives, assumptions, log) and any edited dataset are saved to IndexedDB on every change and survive reloads. With `VITE_SUPABASE_*` set, the workspace is also synced to a shared Supabase row (`supabase.sql`).

### AI Growth Analyst & Copilot

- **Grounded:** 17 tools run the *same engine functions* as the dashboard on the current in-app data (edits included): overview, campaign metrics, funnel, decision rules, time series, period comparison, leading indicators, data quality, tasks, initiatives, data dictionary, a generic `query_data` over all tables (filters, group-by, distinct counts, date buckets), and an exact `calculate` tool (the prompt forbids mental arithmetic).
- **Honest about gaps:** the data dictionary lists what the data cannot answer (demographics, colleges of attendees, revenue/sponsorship, causal uplift, creative-level data, dates outside coverage); unknown fields and out-of-range dates return explicit errors the model must relay.
- **Execution with confirmation:** `propose_*` tools never write. They render a card (with warnings, e.g. "allocations would exceed the approved budget"); only **Confirm** creates/updates the task, campaign or initiative, and the confirmation is passed back to the model on the next turn.
- **Transparency:** every answer shows expandable chips with the exact tool inputs/outputs used.
- **Follow-ups:** full conversation history (including tool results) is kept and persisted; Gemini thought signatures are replayed verbatim.
- **Provider-agnostic:** OpenAI-compatible Chat Completions via `/api/chat` (Gemini default; Groq, OpenAI, OpenRouter allow-listed). Keys stay server-side.

**Demo workflow (try in this order):**
1. "Why did we miss the visitor goal? Separate evidence from assumptions."
2. Follow-up: "Which of those campaigns should we cut, and where should the money go?"
3. "Create a task for Arjun to cap Paid Social prospecting at ₹33k, due next Friday." → **Confirm** → Execute board shows it tagged *copilot*; Overview/Execute counts update.
4. "What was the gender split of attendees?" → it says the data cannot answer and why.
5. Drag the timeline to 15 Mar 2025 → "Were we on track?" (pre-event: show rate unobservable, projection flagged as assumption-based).
6. Change data (Campaign drawer → log ₹10,000 spend on 18 Apr, or edit a row in Data) → ask "What is total spend now?" → new number.

## Repository layout

The project is intentionally flat so it can be uploaded through GitHub's web uploader. The only folder is `api/`, which Vercel requires for the serverless AI proxy (`api/chat.js`).

| Files | Purpose |
|---|---|
| `engine.js`, `query.js` | Analytics engine (all business rules) and generic query/calculator |
| `agent.js`, `tools.js`, `llmProxy.js`, `api/chat.js` | AI copilot: prompt + tool loop, 17 tools, server-side LLM proxy |
| `App.jsx`, `Overview.jsx`, `Campaigns.jsx`, `Diagnose.jsx`, `Execute.jsx`, `Data.jsx`, `Copilot.jsx`, `ui.jsx`, `styles.css`, `main.jsx`, `index.html` | User interface |
| `store.jsx`, `seed.js`, `normalize.js` | Persistence, simulated management seed, workbook importer |
| `campusfest_2025.json`, `Attendee_Dataset.xlsx`, `build-data.mjs` | Original data (xlsx) and the converted copy the app loads |
| `*.test.mjs`, `e2e_playwright.py` | Tests |
| `growth_model.xlsx`, `model.py`, `ladder.py`, `slides.html`, `render.py`, `RISA_Growth_APM_Slides.pdf` | Model and slides |

## 7. Setup

```bash
npm install
cp .env.example .env        # add GEMINI_API_KEY (free: https://aistudio.google.com/apikey)
npm run dev                 # http://localhost:5173  (/api/chat served by the same handler as Vercel)
npm test                    # 17 tests vs pandas ground truth
npm run build:data          # regenerate campusfest_2025.json from Attendee_Dataset.xlsx
```

**Deploy (Vercel):** push to GitHub → vercel.com → *Add New Project* → import repo (framework Vite auto-detected) → *Environment Variables*: `GEMINI_API_KEY` (and optionally `LLM_MODEL`, default `gemini-flash-latest`) → Deploy. Model names change over time; if the default is rejected, set `LLM_MODEL` to a current model from Google AI Studio or pick one in Copilot → Settings.

**Push to GitHub:**
```bash
git init && git add . && git commit -m "CampusFest Growth Center"
git branch -M main
git remote add origin https://github.com/<your-username>/campusfest-growth-center.git
git push -u origin main
```

**Slides:** `NAME="Aditi Sharma" python3 render.py` (needs Python Playwright + Chromium).

## 8. Testing

- `engine.test.mjs` — headline metrics, per-campaign attribution, dedupe counts, target switching, no leakage, decision rules, time-series sums, all matched to an independent pandas computation.
- `query.test.mjs` — generic query layer, snapshot-aware status, unknown-field errors, calculator safety.
- `agent.test.mjs` — full tool loop with a scripted model: read → calculate → propose → confirmation pending; thought signatures replayed; edited data flows into answers; budget-overrun warning.
- `e2e_playwright.py` — in a real browser with `/api/chat` mocked: KPIs render, scrubber works, copilot proposal → Confirm → task on board → persists after reload.

## 9. Tools used

Claude (Anthropic) was used to analyse the data, build the model and write the code, slides and README; all numbers were verified against independent pandas calculations and automated tests. Libraries: React, Vite, Recharts, SheetJS (`xlsx` 0.18.5 from npm), idb-keyval; Playwright for rendering/tests; openpyxl + LibreOffice for the model workbook. Runtime LLM: Google Gemini via its OpenAI-compatible endpoint (free tier). Hosting: Vercel (free). Optional: Supabase (free).

## 10. Known limitations

- The live LLM could not be exercised from the build environment; the agent loop, tools and UI were tested with a scripted model. Answer quality depends on the model chosen; run the demo workflow after deploying.
- Without Supabase, persistence is per browser (IndexedDB); a reviewer on another machine sees the seed state.
- Attribution is single-touch and observational; per-campaign show rates are correlational. Elasticity, uplifts, pools and capacity are assumptions, not observations.
- Pre-event projections use a flat run-rate and an assumed show rate; per-campaign allocated budgets, tasks and initiatives are simulated management data.
- `xlsx` 0.18.5 (npm) has known advisories for untrusted files; imports are user-initiated and parsed client-side only.
- Only campaign-day aggregates exist, so creative/ad-set analysis is impossible.

## Sources

- AISHE 2023-24 district college counts: Free Press Journal, "The AISHE Report: Institutional Network Of Higher Education"; Zee News, "50 districts, 30% of India's colleges".
- Karnataka average enrolment per college (433): Deccan Herald, "Karnataka continues to record highest college density in India".
- No-show benchmarks: PheedLoop Event Data Lab Report #05.
- WhatsApp Business pricing in India: Meta developer docs and 2026 coverage (Telecomtalk, MyOperator).
