# Active Teams — Tracy Bebel Workshop Feedback: Project Plan

| | |
|---|---|
| **Source** | "Tracy Bebel Workshop", exported 18 Nov 2026 — 11 records (6 Change, 4 Fix, 1 Suggestion) |
| **Prepared** | 24 Nov 2026 |
| **Scope repos** | `Active-teams-frontend` (React 18 / Vite 7 / MUI 7) + `activeteamsbackend` (FastAPI / Supabase, deployed at `teams-backend-core.onrender.com`) |
| **Planning window** | Tue 24 Nov 2026 → Fri 11 Dec 2026 (UAT/hardening to Mon 14 Dec 2026) |
| **Total estimated effort** | **~21 person-days** (Frontend 10.25, Backend 10.5, shared decisions 0.25) |

---

## 1. Planning assumptions

These assumptions drive every deadline in this plan. If any change, re-baseline the dates.

1. **Team:** 1 Frontend engineer + 1 Backend engineer, each ~6 productive hours/day, Mon–Fri. No shared engineer. (Two FE engineers would pull the final date forward by ~3 working days.)
2. **Day-1 decisions are made on Tue 24 Nov** and do not slip — several items are blocked by them (see §5). 30 minutes each with the product owner:
   - Which headcount figure is authoritative (`event_sessions.total_headcounts` vs `checked_in_count`) and the sign convention for missing/excess.
   - Canonical "task count" semantics (period-bound vs all-time) used everywhere.
   - Canonical field-name convention for the event modals (camelCase request vs snake_case DB).
   - How a **term** is represented (new `events.term` column vs a terms lookup table vs deriving from `event_name`/dates).
   - How **Encounter** is marked (session number 5 of 9 vs an explicit flag on `event_sessions`).
3. **Backend deploys same-day** to Render after merge to `main`; frontend deploys after its dependent backend change is live. No change-window or client-approval delays.
4. **No new infrastructure**: reuse existing Supabase tables, the existing `/cache/people` status endpoints, existing `authFetch` API client, and existing MUI Skeleton/CircularProgress patterns.
5. Estimates exclude formal QA sign-off, which is folded into the 14 Dec hardening day.

**Effort key:** person-days. "Minimum deadline" = earliest credible completion date under the assumptions above; it is not a padded deadline.

---

## 2. Summary — all 11 items

| # | Feedback item (workshop wording) | Type | FE (d) | BE (d) | Total | Start | **Minimum deadline** | Depends on |
|---|---|---|---|---|---|---|---|---|
| 1 | Headcount UI next to total people; calculate missing/excess people | Change | 1.0 | 1.0 | 2.0 | 24 Nov | **Fri 27 Nov 2026** | D1 (headcount source) |
| 2 | Organization id under people caption | Fix | 0.25 | 0.25 | 0.5 | 24 Nov | **Wed 25 Nov 2026** | — |
| 3 | Ladder-of-success colours don't watch badges in people's grid | Fix | 0.5 | 0 | 0.5 | 24 Nov | **Wed 25 Nov 2026** | — |
| 4 | Add loaders in specific screens | Change | 1.5 | 0.5 | 2.0 | 25 Nov | **Tue 1 Dec 2026** | — |
| 5 | Field names in event type modal & create event modal | Change | 1.0 | 1.0 | 2.0 | 26 Nov | **Wed 2 Dec 2026** | D3 (field convention) |
| 6 | "All people" field in stats screen should be a textbox/search field | Change | 1.0 | 0.5 | 1.5 | 1 Dec | **Fri 4 Dec 2026** | — |
| 7 | "This month" filter on stats has long delay | Fix | 1.0 | 1.5 | 2.5 | 1 Dec | **Mon 7 Dec 2026** | — |
| 8 | Number of tasks in stats doesn't match number on badge | Fix | 0.5 | 1.0 | 1.5 | 30 Nov | **Thu 3 Dec 2026** | D2 (task semantics) |
| 9 | Filter cells by leader *(Suggestion)* | Suggestion | 1.5 | 0.75 | 2.25 | 3 Dec | **Wed 9 Dec 2026** | shares dialog with #10 |
| 10 | Filters for life class — should filter by term | Change | 1.0 | 2.0 | 3.0 | 4 Dec | **Thu 10 Dec 2026** | D4 (term model) |
| 11 | Life class should include encounter to determine a pass/fail | Change | 1.0 | 2.0 | 3.0 | 8 Dec | **Fri 11 Dec 2026** | D5, #10 (schema migration) |

**Final release-ready:** **Mon 14 Dec 2026** (UAT, regressions, deploy).

---

## 3. Work breakdown by item

### #1 — Headcount UI next to total people; calculate missing/excess people
- **Frontend (1.0 d)** — `src/Pages/People.jsx`: add a headcount stat card adjacent to the "Total People" card (`statCards` ~L1363–1400), compute `missing/excess = stageCounts.total - headcount` in the `stageCounts` memo (~L1120–1131), fetch the aggregate alongside people data (`fetchAllPeople` ~L739–923). Reuse `resolveHeadcount()` from `src/utils/attendanceLogic.js`. Optionally mirror the card on `src/Pages/Admin.jsx` "Total People" (~L633).
- **Backend (1.0 d)** — `supabase_helpers/supabase_stats.py`: add canonical `headcount`, `missing`, `excess` to `sb_get_stats_overview()` and `sb_get_reporting_dashboard()`; extend `reporting_core/envelope.py::dashboard_envelope()` KPIs. Settle the authoritative source first (D1); `event_sessions.total_headcounts` is manually maintained and may be stale.
- **Acceptance:** People screen shows Total People, Headcount and signed missing/excess figure; values reconcile with the stats API on the same org and period.
- **Risk:** Stale `total_headcounts` values. Mitigation: display the source/"as of" date next to the card.

### #2 — Organization id under people caption
- **Frontend (0.25 d)** — `src/Pages/People.jsx` caption (~L1530–1560): append the raw `org_id` from `user?.org_id` / `cacheInfo.org` alongside the org title and loaded-count.
- **Backend (0.25 d)** — `people.py::map_person()` (~L88–111) currently drops `org_id`/`Organization`; add them, add `org_id` to `auth/models.py::PeopleResponse` (~L472), and ensure `/cache/people` typed responses include it (`PEOPLE_CACHE_COLUMNS` already has it).
- **Acceptance:** Caption renders e.g. "Grace Church · org_123 · 1,204 people loaded".

### #3 — Ladder-of-success colours don't watch badges in people's grid
- **Frontend (0.5 d)** — Three conflicting palettes exist: `getStageColor` (~L316–329), hard-coded black `Badge` in `DragDropBoard` (~L581–591), and `statCards` hex colours (~L1364–1400). Create one shared `src/utils/stageColors.js` and consume it in all three plus `src/Pages/PeopleListView.jsx` stage chip.
- **Backend (0 d)** — No change required; backend already returns `Stage` and leader levels. Only if colours must be org-configurable would a settings endpoint be needed — out of scope for the minimum deadline.
- **Acceptance:** A person's stage colour is identical in the grid badge, stat card, list view and drag-drop board.

### #4 — Add loaders in specific screens
- **Frontend (1.5 d)** — Wire loaders into screens that lack them: `PeopleListView` (ignores the `loading` prop passed at People.jsx L1698), `EventTypesModal` (Save only swaps text at ~L281), `CreateEventModal` (no loading during `fetchEventTypes`/submit), `EventsModal`, `EventDetails`, the inline "Create New Event" dialog in `Stats.jsx` (~L2292), and spinner-less Login/Signup buttons. Reuse existing MUI Skeleton/CircularProgress/LoadingButton patterns.
- **Backend (0.5 d)** — Reuse `/cache/people/status` (`people.py::673`, `main.py::790/999/1034`) fields `is_loading`, `load_progress`, `is_complete`; align the duplicated caches in `main.py` and `people.py`. Only add a lightweight status field to `/reporting/dashboard` if progress is required there.
- **Acceptance:** No screen shows blank/unchanging content for >300 ms without a skeleton or spinner; buttons are disabled while submitting.

### #5 — Field names in event type modal & create event modal
- **Frontend (1.0 d)** — `src/Pages/EventTypesModal.jsx`: replace developer-style labels/keys (`isGlobal`, `isTicketed`, `isTraining`, `name`) with readable, consistent names and align the payload (~L113–121). `src/Pages/CreateEventModal.jsx` / `src/Pages/CreateEvents.jsx` (labels ~L1104–1705) and `src/Pages/EditEventModal.jsx` (~L120–168) must stay consistent.
- **Backend (1.0 d)** — `auth/models.py::EventTypeCreate` (~L104) and `EventBase/EventCreate` (~L133): add Pydantic aliases so one convention is canonical; reconcile `event_category` vs `event_type_category` in `admin.py::event_type_router` (~L1633–1907) and the legacy Mongo `/event-types` handlers in `events.py` (~L1675–2000). Add the missing column via migration only if D3 requires it.
- **Acceptance:** Create/edit event type and create event work end-to-end with the new labels, with no silent field drops.

### #6 — "All people" field in stats screen should be a textbox/search field
- **Frontend (1.0 d)** — `src/Pages/Stats.jsx`: `stats.allUsers` is fetched (~L272, L618) but never rendered. Add a `TextField`/`Autocomplete` in the dashboard header (~L1520) wired to `GET /people/search-fast`, and filter `groupedTasks`/`allUsers` by name/email. Mirror People.jsx search pattern (~L1007–1072, L1621–1663).
- **Backend (0.5 d)** — `supabase_helpers/supabase_stats.py::sb_get_dashboard_comprehensive()` (~L1456) has no search parameter; add `person`/`search` and filter tasks by `assignedfor`/`person_id` and users by name/email. The `/people/search-fast` endpoint already exists (`people.py::181`).
- **Acceptance:** Typing a name narrows the "All Tasks by Person" list and the people count without a page reload.

### #7 — "This month" filter on stats has long delay
- **Frontend (1.0 d)** — `src/Pages/Stats.jsx`: `fetchOverdueCells` (~L415–554) crawls **all pages** at 90/page with a 100 s per-page timeout and is re-fired on every period change (~L665–673). Replace with a bounded request, drop the 100 s timeout, debounce period changes, and stop re-fetching unfiltered calendar events (~L384–413, ~L950).
- **Backend (1.5 d)** — `supabase_helpers/supabase_stats.py`: push `events.event_date` date filtering into the Supabase query instead of filtering all events in Python (~L503–533, L554–565); add indexes on `event_date`/`org_id`; use an RPC as precedent (`get_overdue_sessions` at ~L1181); de-duplicate the three `/stats/dashboard-quick` routes (`stats.py`, `main.py`, `daily_tasks.py`).
- **Acceptance:** Switching to "This Month" renders results in <2 s on production data; no full-table crawl in network log.
- **Risk:** Highest technical risk in the plan. Mitigation: implement backend query pushdown first and measure before UI tuning.

### #8 — Number of tasks in stats doesn't match number on badge
- **Frontend (0.5 d)** — `src/Pages/Stats.jsx`: single source of truth for the count. Today "Total Tasks" = `filteredTasks.length` (~L1584–1593), tab badge = same (~L1606), but header mixes `groupedTasks.length` people with `allTasks.length` tasks (~L1897), and per-person `totalCount` sums can diverge (~L140–146). Align all displays to one field.
- **Backend (1.0 d)** — Define one canonical task count and use it in `sb_get_dashboard_quick` (~L1126), `sb_get_stats_overview` (~L898), `sb_get_dashboard_comprehensive` (~L1411), the duplicate in `daily_tasks.py::962`, and `reporting_core/envelope.py` (~L52–54). Align `EXCLUDED_TASK_TYPES` across `supabase_stats.py`, `stats.py`, `daily_tasks.py`.
- **Acceptance:** Stat card, tab badge and header report the same number for the same period/org.

### #9 — Filter cells by leader *(Suggestion)*
- **Frontend (1.5 d)** — `src/Pages/AddPersonToEvents.jsx` is an **11-line stub** but is imported as the `Eventsfilter` dialog (`Events.jsx` L39). Build the real filter dialog with a leader autocomplete (pattern: `AttendanceModal.jsx::fetchLeaders` ~L1044–1128) and apply it to `filteredOverdueCells` in `Stats.jsx` (~L675–685) and to `/events/cells` params in `Events.jsx::fetchEventsFilters` (~L1518–1594).
- **Backend (0.75 d)** — Add `leader_id` (and `scope=downline|direct`) to `sb_get_stats_cells()` (~L668–745) and the `/reporting/reports/cells_graph/leader/*` endpoints (`reporting_core/router.py` ~L313/340); resolve free-text `event_leader` to `People._id` using `cells_drilldown.py::build_leader_index`.
- **Acceptance:** Selecting a leader filters cells on both the Events and Stats screens; downline scope works where the user's role permits.
- **Note:** Build this dialog once — item #10 adds the term filter into the same dialog (avoids ~0.25 d rework).

### #10 — Filters for life class — should filter by term
- **Backend (2.0 d)** — **No `term` column exists** (`schema_snapshot.json`). Per D4: add `term` to `events` (or a terms table) via Supabase migration, update `schema_snapshot.json`, add a `term` query param to `/reporting/reports/life_class`, its `/export` route, the legacy route in `Reports/reports_routes.py`, and `fetch_life_class()` in `reporting_core/fetchers.py` (currently an unimplemented stub). Filter events in `report_exports/training_exports.py::load_training()` and `Reports/supabase_lifeclass_data.py`.
- **Frontend (1.0 d)** — Add a term selector to the shared filter dialog (#9) and to `Events.jsx` event-type selection (~L1078–1080, L1664–1705), passing `term` through `fetchEventsFilters`. `CreateEvents.jsx` captures the term on new events if it becomes event metadata.
- **Acceptance:** Choosing "Term 2" shows only Term 2 life-class events/reports; export honours the same term.

### #11 — Life class should include encounter to determine a pass/fail
- **Backend (2.0 d)** — Encounter is currently only *implicit* as session slot 5 of 9 (`report_exports/life_class.py:23`, `training_exports.py:21`, `Reports/supabase_lifeclass_data.py:51`). Per D5 add an explicit marker (`is_encounter` / `session_number` on `event_sessions`, or `encounter_session_id` per cohort), change `training_exports.py::_status()` (~L183–190) so Life Class passes only when Encounter is attended (currently `attended >= 8` of 9), and expose encounter presence/pass status in `build_training_view()` KPIs and `reporting_core/envelope.py::training_envelope()`.
- **Frontend (1.0 d)** — Surface the Encounter flag and pass/fail on the Life Class report/Stats UI (likely a new stat card or column in the Overdue Cells tab, `Stats.jsx` ~L1727–1851). Cross-reference the Encounter registration source `src/components/EventRegistrationForm.jsx:8`.
- **Acceptance:** A person who attended 8 sessions but missed Encounter is shown as **Not completed**; the report shows Encounter attendance explicitly.
- **Risk:** Depends on #10's migration; ship them in one deploy to avoid two schema changes.

---

## 4. Timeline (working days, Mon–Fri)

| Date | Frontend | Backend | Milestone |
|---|---|---|---|
| **Tue 24 Nov** | #2, #3 quick wins | #2 | Day-1 decisions D1–D5 locked |
| **Wed 25 Nov** | #1 | #1, #4 (0.5) | Org id + colours live; headcount in API |
| **Thu 26 Nov** | #1 finish, #4 (start) | #4 done, #5 (start) | Headcount UI live |
| **Fri 27 Nov** | #4 (finish) | #5 done | **M1: Quick wins + headcount + loaders** |
| **Mon 30 Nov** | #4 done, #8 start | #8 | |
| **Tue 1 Dec** | #5 | #6 (0.5), #7 (start) | Field-name convention live |
| **Wed 2 Dec** | #8 done, #6 (start) | #7 done | **M2: Task counts + field names** |
| **Thu 3 Dec** | #6 done | #9 | |
| **Fri 4 Dec** | #7 | #10 (start, migration) | **M3: People search + stats perf** |
| **Mon 7 Dec** | #7 done | #10 done | Term schema live |
| **Tue 8 Dec** | #9 | #11 (start) | |
| **Wed 9 Dec** | #9 done | #11 done | **M4: Cell leader filter** |
| **Thu 10 Dec** | #10 | integration | Term filter live |
| **Fri 11 Dec** | #11 | integration | **M5: Life Class term + Encounter pass/fail** |
| **Mon 14 Dec** | UAT, regressions, prod deploy | UAT, hotfixes | **Release-ready** |

**Milestone summary**
- **M1 — Fri 27 Nov:** #1, #2, #3, #4 (visual/quick wins)
- **M2 — Wed 2 Dec:** #5, #8 (consistency fixes)
- **M3 — Fri 4 Dec:** #6, #7 (stats usability + performance)
- **M4 — Wed 9 Dec:** #9 (cell leader filtering)
- **M5 — Fri 11 Dec:** #10, #11 (Life Class term + Encounter)
- **GA — Mon 14 Dec:** full workshop feedback resolved

---

## 5. Dependencies & sequencing

1. **D1–D5 decisions (Tue 24 Nov) gate the plan.** In particular, a wrong headcount/task-count definition causes rework in #1 and #8, and the term/encounter data model must be chosen before the migration in #10/#11.
2. **Backend before frontend verification.** Items #2, #5, #6, #7, #8, #9, #10, #11 each need the backend change deployed to Render before the UI can be validated end-to-end. The schedule already front-loads backend work on each item.
3. **#10 → #11 share one migration.** Do not ship the `term` column and the Encounter marker separately; combine into a single Supabase migration and one `schema_snapshot.json` update.
4. **#9 → #10 share one filter dialog.** `#9` builds `AddPersonToEvents.jsx`; `#10` extends it with the term selector. Keep one engineer on both to avoid merge conflicts.
5. **De-duplication tasks are embedded, not separate.** The duplicate stats routes, caches and event-type handlers noted in §3 are folded into #4, #7 and #5 respectively — do not treat them as extra scope.

---

## 6. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| "This month" root cause is broad Python-side filtering (#7) | High — deadline slip | Backend query pushdown first, measure, then UI tuning; keep scope to cells + dashboard endpoints only |
| `total_headcounts` stale (#1) | Medium — wrong numbers | Choose authoritative source on Day 1; show "as of" date |
| Term/Encounter model chosen late (#10/#11) | High — rework + second migration | Lock D4/D5 on Tue 24 Nov; one combined migration |
| AddPersonToEvents stub hides broken filter UI (#9/#10) | Medium | Build once, reuse for both filters; component-level test |
| Duplicate routes/caches cause inconsistent fixes (#4/#7/#8) | Medium | Explicit de-dupe tasks inside those items; single canonical count |
| Render deploy or Supabase migration delay | Medium | Backend changes merged to `main` as they pass local tests; no change-window dependency assumed |

---

## 7. Definition of done (per item)

- Code merged to `main` in both repos where applicable; backend deployed to Render and frontend build passing (`npm run build`).
- Unit/component tests added or updated where logic changed (`npm test`; backend `pytest`). Headcount resolution, task-count semantics and pass/fail logic must have tests.
- Acceptance criterion in §3 demonstrated on the staging/production URL with real org data.
- No new console errors or regressions in the touched screens; loaders present for all async actions.
- `schema_snapshot.json` updated for any new DB column (#10, #11).

---

## 8. Effort derivation (from the two codebases)

The FE/BE split above is based on an actual file-level survey of both repositories, not a generic guess:

- **Frontend** — routes in `src/App.jsx`; API calls via `AuthContext::authFetch`; main screens `People.jsx`, `Stats.jsx`, `Events.jsx`, `DailyTasks.jsx`, modals `EventTypesModal.jsx`, `CreateEventModal.jsx`, `CreateEvents.jsx`, `EditEventModal.jsx`; shared helpers `src/utils/attendanceLogic.js`; loader patterns (Skeleton/CircularProgress/LinearProgress) already exist and were reused in estimates. Key discovery: `AddPersonToEvents.jsx` is an empty stub, and `stats.allUsers` is unused — both add work to #9 and #6 respectively.
- **Backend** — FastAPI routers (`main.py`, `people.py`, `events.py`, `admin.py`, `daily_tasks.py`, `reporting_core/router.py`), Supabase query layer `supabase_helpers/supabase_stats.py`, colour/pass-fail logic in `report_exports/training_exports.py` and `report_exports/life_class.py`, and models in `auth/models.py`. Key discoveries: no `term` or `encounter` column exists (schema migration required for #10/#11), `map_person()` drops `org_id` (#2), and three duplicate `/stats/dashboard-quick` implementations disagree on task counts (#8).

**Total: 21 person-days → ~10.5 working days of parallel FE/BE effort → 24 Nov start, 11 Dec last item, 14 Dec release-ready.**
