/* ShlimpNote — everything you see. Plain JavaScript, no libraries.
   Her data lives in this browser's localStorage under KEY. */
"use strict";

const DEMO = /[?&]demo/.test(location.search); // ?demo shows made-up data, kept apart from hers
const KEY = DEMO ? "shlimpnote.demo" : "shlimpnote.v1";
const $ = (sel, root = document) => root.querySelector(sel);

/* ---------------- Dates ---------------- */
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000);
const fmtDay = (k, opts = { weekday: "short", day: "numeric", month: "short" }) =>
  parseDay(k).toLocaleDateString(undefined, opts);
const fmtTime = (t) => new Date(t).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/* ---------------- Store ---------------- */
const blank = () => ({
  meds: [], medLog: {},
  cycle: { flow: {} },
  notes: [],
  lists: { chores: [], work: [] },
  goals: [],
  journal: {},
  requests: [],
  fed: {},
  ui: {},
});
let S = load();
if (DEMO && !S.meds.length) S = demoData();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return Object.assign(blank(), JSON.parse(raw));
  } catch (e) { /* fall through to a fresh start */ }
  return blank();
}
let saveTimer = null;
function save(now = false) {
  clearTimeout(saveTimer);
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } };
  if (now) write(); else saveTimer = setTimeout(write, 250);
  if (typeof scheduleSync === "function") scheduleSync();
}
window.addEventListener("beforeunload", () => save(true));
window.addEventListener("pagehide", () => save(true));
// Ask the browser to never clear her data on its own.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------------- Pages ---------------- */
const PAGES = [
  { id: "today", name: "Today", color: "var(--lavender)" },
  { id: "daily", name: "Daily", color: "var(--mint)" },
  { id: "cycle", name: "Cycle", color: "var(--peri)" },
  { id: "notes", name: "Notes", color: "var(--butter)" },
  { id: "chores", name: "Chores", color: "var(--peach)" },
  { id: "work", name: "Work", color: "var(--sky)" },
  { id: "goals", name: "Goals", color: "var(--lilac)" },
  { id: "journal", name: "Journal", color: "var(--blush)" },
];
/* Profiles (his ask, 2026-11-18): which ShlimpNote opens depends on the PIN typed.
   Justus's PIN (S.lock) opens all of it; Christian's PIN (S.lock2) opens only FatChat,
   where they both tick off feeding the cats. Which one is in use is kept per device for
   this visit only (sessionStorage), never synced. */
const FATCHAT = { id: "fatchat", name: "FatChat", color: "var(--apricot)" };
PAGES.push(FATCHAT);
const NAMES = { justus: "Justus", christian: "Christian" };
const PROFILE_STORE = "shlimpnote.profile";
let profile = "justus";
try { profile = (DEMO ? (location.search.match(/profile=(\w+)/) || [])[1] : sessionStorage.getItem(PROFILE_STORE)) || "justus"; } catch (e) { /* stays Justus */ }
if (!NAMES[profile]) profile = "justus";
const pages = () => (profile === "christian" ? [FATCHAT] : PAGES);
function fixCurrent() {
  if (!pages().some((p) => p.id === current) && current !== "sync" && !(current === "ask" && profile !== "christian")) current = pages()[0].id;
}
function setProfile(who) {
  profile = who;
  try { sessionStorage.setItem(PROFILE_STORE, who); } catch (e) { /* just for this visit */ }
  current = S.ui.page = pages()[0].id; // a different person starts on their own first page
  save(); drawNav(); render(true);
}
const ASK = { id: "ask", name: "Ask for a change" };
const SYNC = { id: "sync", name: "Your devices", color: "var(--sky)" };
let current = (location.search.match(/page=(\w+)/) || [])[1] || S.ui.page || "today";
if (current === "meds") current = "daily"; // Meds became part of Daily (2026-11-16)
fixCurrent();

function counts(id) {
  if (id === "daily") { const t = medsToday(); return t.total ? `${t.taken}/${t.total}` : ""; }
  if (id === "chores" || id === "work") { const n = S.lists[id].filter((i) => !i.done).length; return n || ""; }
  if (id === "notes") return S.notes.length || "";
  if (id === "fatchat") return `${fedCount()}/2`;
  return "";
}

function drawNav() {
  $("#nav").innerHTML = pages().map((p) => `
    <button class="nav-item ${p.id === current ? "on" : ""}" data-go="${p.id}" style="--c:${p.color}">
      ${p.id === "fatchat" ? `<span class="nav-cat">${window.catChicken ? catChicken() : ""}</span>` : `<span class="nav-dot" style="background:${p.color}"></span>`}${p.name}
      <span class="nav-count">${counts(p.id)}</span>
    </button>`).join("");
  $("#ask-btn").classList.toggle("on", current === "ask");
  $("#ask-btn").hidden = profile === "christian";
  if (window.Squish) Squish.breathe($("#sidebar"));
}

function go(id) {
  if (id === "ask" && current !== "ask") { askFrom = current; S.ui.askKind = ""; sendRequests(); }
  if (id === "journal" && current !== "journal") { S.ui.jday = null; S.ui.jpick = false; }
  current = id;
  S.ui.page = id; save();
  drawNav();
  render(true);
  $("#main").scrollTop = 0;
}

function render(animate = false) {
  const page = pages().find((p) => p.id === current) || (current === "sync" ? SYNC : ASK);
  $("#page-title").textContent = page.id === "today" ? greeting() : page.name;
  $("#page-sub").textContent = page.id === "today" || page.id === "fatchat" ? fmtDay(dayKey(), { weekday: "long", day: "numeric", month: "long" }) : "";
  const el = $("#page");
  document.documentElement.style.setProperty("--tone", page.color || "var(--lavender)");
  el.innerHTML = "";
  (VIEWS[page.id] || VIEWS.today)(el);
  if (animate) { el.classList.remove("page-in"); void el.offsetWidth; el.classList.add("page-in"); }
  growAll(el);
  if (window.Squish) { Squish.breathe(document); if (animate) Squish.pop(el); }
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/* Re-draw the current page and the sidebar counts after a change. */
function refresh() { save(); drawNav(); const y = $("#main").scrollTop; render(); $("#main").scrollTop = y; }

/* ---------------- Little helpers ---------------- */
function h(html) { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; }

// Text boxes that grow with what's typed, so nothing hides off to the side.
function grow(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; }
function growAll(root) { root.querySelectorAll("textarea.grow, textarea.body-in").forEach(grow); }
document.addEventListener("input", (e) => { if (e.target.matches("textarea.grow, textarea.body-in")) grow(e.target); });

// A box where Enter adds the text (Shift+Enter for a new line).
function addBox(placeholder, onAdd, btnText = "Add", boxId = placeholder) {
  const wrap = h(`<div class="row"><textarea class="grow" rows="1" placeholder="${esc(placeholder)}"></textarea><button class="btn">${btnText}</button></div>`);
  const t = $("textarea", wrap);
  const add = () => { const v = t.value.trim(); if (!v) { t.focus(); return; } onAdd(v); t.value = ""; grow(t); setTimeout(() => { const n = [...document.querySelectorAll("[data-box]")].find((x) => x.dataset.box === boxId); (n || t).focus(); }, 0); };
  t.dataset.box = boxId;
  t.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); add(); } });
  $("button", wrap).addEventListener("click", add);
  return wrap;
}

// Click some text to change it in place. Enter saves, Esc puts it back.
function editable(el, value, onSave, multi = true) {
  el.addEventListener("click", () => {
    if (el.querySelector("textarea")) return;
    const old = el.innerHTML;
    const t = h(`<textarea class="grow inline-edit" rows="1"></textarea>`);
    t.value = value;
    el.innerHTML = ""; el.appendChild(t); grow(t); t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
    let done = false;
    const finish = (keep) => {
      if (done) return; done = true;
      const v = t.value.trim();
      if (keep && v && v !== value) onSave(v); else el.innerHTML = old;
    };
    t.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (!multi || !e.shiftKey)) { e.preventDefault(); finish(true); }
      if (e.key === "Escape") finish(false);
    });
    t.addEventListener("blur", () => finish(true));
  });
}

// Deleting never asks "are you sure?" — the item turns into an Undo line for a few seconds.
function removeWithUndo(rowEl, label, doRemove, doRestore) {
  doRemove(); save(); drawNav();
  const u = h(`<div class="undo">${esc(label)} removed <button>Undo</button></div>`);
  rowEl.replaceWith(u);
  // When the line fades, just take it away — redrawing the page would wipe whatever she's typing.
  const timer = setTimeout(() => { u.style.opacity = "0"; u.style.transition = "opacity .3s"; setTimeout(() => u.remove(), 300); }, 6000);
  $("button", u).addEventListener("click", () => { clearTimeout(timer); doRestore(); refresh(); });
}

/* ---------------- Checklist (Chores, Work) ---------------- */
const REPEATS = ["", "daily", "weekly"];
const REPEAT_WORD = { "": "Once", daily: "Every day", weekly: "Every week" };

// Repeating chores come back on their own once their day or week has passed.
function resetRepeats() {
  const today = dayKey();
  let changed = false;
  for (const it of S.lists.chores) {
    if (!it.done || !it.repeat || !it.doneOn) continue;
    const gap = daysBetween(it.doneOn, today);
    if ((it.repeat === "daily" && gap >= 1) || (it.repeat === "weekly" && gap >= 7)) { it.done = false; changed = true; }
  }
  if (changed) save();
}

function checklist(el, key, opts = {}) {
  const items = S.lists[key];
  el.appendChild(addBox(opts.placeholder || "Add something…", (v) => {
    items.unshift({ id: uid(), text: v, done: false, repeat: "" });
    refresh();
  }));
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const list = h(`<div class="list" style="margin-top:12px"></div>`);
  if (!open.length) list.appendChild(h(`<div class="empty">${done.length ? "All done. Lovely." : "Nothing here yet."}</div>`));
  open.forEach((it) => list.appendChild(itemRow(items, it, opts)));
  el.appendChild(list);
  if (done.length) {
    const openFold = !!S.ui["fold_" + key];
    const f = h(`<button class="fold">${openFold ? "▾" : "▸"} Done (${done.length})</button>`);
    f.addEventListener("click", () => { S.ui["fold_" + key] = !openFold; refresh(); });
    el.appendChild(f);
    if (openFold) {
      const dl = h(`<div class="list"></div>`);
      done.forEach((it) => dl.appendChild(itemRow(items, it, opts)));
      el.appendChild(dl);
    }
  }
  dragSort(list, items);
}

function itemRow(items, it, opts) {
  const row = h(`
    <div class="item ${it.done ? "done" : ""}" data-id="${it.id}" ${it.done ? "" : 'draggable="true"'}>
      ${it.done || opts.plain ? "" : '<span class="grip" title="Drag to move">⠿</span>'}
      <button class="check ${it.done ? "on" : ""}" aria-label="Done"></button>
      <div class="text">${esc(it.text)}</div>
      <div class="tools">
        ${opts.repeat ? `<button class="chip ${it.repeat ? "on" : ""}" data-repeat title="Click to change">${REPEAT_WORD[it.repeat || ""]}</button>` : ""}
        <button class="x" title="Remove">×</button>
      </div>
    </div>`);
  if (opts.repeat && it.repeat) $(".tools", row).style.opacity = "1";
  $(".check", row).addEventListener("click", () => {
    it.done = !it.done;
    it.doneOn = it.done ? dayKey() : null;
    $(".check", row).classList.toggle("on", it.done);
    setTimeout(refresh, 420); // let the tick bounce before the row moves
  });
  editable($(".text", row), it.text, (v) => { it.text = v; refresh(); });
  const rep = $("[data-repeat]", row);
  if (rep) rep.addEventListener("click", () => { it.repeat = REPEATS[(REPEATS.indexOf(it.repeat || "") + 1) % 3]; refresh(); });
  $(".x", row).addEventListener("click", () => {
    const i = items.indexOf(it);
    removeWithUndo(row, `"${it.text.slice(0, 40)}"`, () => items.splice(i, 1), () => items.splice(i, 0, it));
  });
  return row;
}

// Drag a row by its grip to put things in her own order.
function dragSort(list, items) {
  let dragEl = null;
  list.addEventListener("dragstart", (e) => {
    dragEl = e.target.closest(".item"); if (!dragEl) return;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", "");
    requestAnimationFrame(() => dragEl && dragEl.classList.add("dragging"));
  });
  list.addEventListener("dragover", (e) => {
    if (!dragEl) return;
    e.preventDefault();
    const over = e.target.closest(".item");
    if (!over || over === dragEl) return;
    const r = over.getBoundingClientRect();
    list.insertBefore(dragEl, e.clientY > r.top + r.height / 2 ? over.nextSibling : over);
  });
  // Touch: hold the grip and slide.
  list.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || !e.target.closest(".grip")) return;
    dragEl = e.target.closest(".item"); if (!dragEl) return;
    e.preventDefault();
    dragEl.classList.add("dragging");
    const move = (ev) => {
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".item");
      if (!over || over === dragEl || over.parentElement !== list) return;
      const r = over.getBoundingClientRect();
      list.insertBefore(dragEl, ev.clientY > r.top + r.height / 2 ? over.nextSibling : over);
    };
    const end = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); finish(); };
    addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end);
  });
  list.addEventListener("dragend", () => finish());
  function finish() {
    if (!dragEl) return;
    dragEl.classList.remove("dragging"); dragEl = null;
    const order = [...list.querySelectorAll(".item")].map((n) => n.dataset.id);
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    const rest = items.filter((i) => !order.includes(i.id));
    items.splice(0, items.length, ...order.map((id) => byId[id]), ...rest);
    save();
  }
}

/* ---------------- Meds ---------------- */
const TIMES = ["Once", "Morning", "Midday", "Evening", "Bedtime"];
const TIME_WORD = { Once: "Once a day" };
function medsToday(k = dayKey()) {
  const log = S.medLog[k] || {};
  let total = 0, taken = 0;
  for (const m of S.meds) for (const t of m.times) { total++; if (log[m.id + "|" + t]) taken++; }
  return { total, taken };
}
function toggleDose(m, t, k = dayKey()) {
  const log = (S.medLog[k] = S.medLog[k] || {});
  const id = m.id + "|" + t;
  if (log[id]) delete log[id]; else log[id] = Date.now();
}
// When it was ticked (his ask 2026-12-07: "tell her what time she took her meds, just like fatchat").
// Ticks store Date.now(); very old ticks stored 1, which shows no time.
const doseAt = (m, t, k) => { const v = (S.medLog[k] || {})[m.id + "|" + t]; return v > 1e12 ? clock(v) : ""; };
// A once-a-day button said "Done" before it was tapped, which read as already done (her
// request #4, 2026-12-14). His pick: "Not yet" → "Taken" (a med, has a dose) / "Done".
const doseWord = (m, t, on) => (t !== "Once" ? esc(t) : !on ? "Not yet" : m.dose ? "Taken" : "Done");
function doseButton(m, t, k = dayKey()) {
  const on = !!(S.medLog[k] || {})[m.id + "|" + t];
  const b = h(`<button data-key="dose-${m.id}-${t}-${k}" class="dose ${on ? "on" : ""}"><span class="check ${on ? "on" : ""}"></span><span class="dose-word">${doseWord(m, t, on)}</span><span class="dose-at">${doseAt(m, t, k)}</span></button>`);
  b.addEventListener("click", () => {
    toggleDose(m, t, k);
    b.classList.toggle("on"); $(".check", b).classList.toggle("on");
    $(".dose-word", b).innerHTML = doseWord(m, t, !!(S.medLog[k] || {})[m.id + "|" + t]);
    $(".dose-at", b).textContent = doseAt(m, t, k);
    save(); drawNav(); dayCount(k);
  });
  return b;
}
// The "3/5" under a day on the Daily calendar.
function countText(k) { const t = medsToday(k); return t.total && (t.taken || k === dayKey()) ? `${t.taken}/${t.total}` : ""; }
function dayCount(k) {
  const c = document.querySelector(`[data-key="day-${k}"] .count`); if (!c) return;
  const t = medsToday(k);
  c.textContent = countText(k); c.classList.toggle("all", t.total > 0 && t.taken === t.total);
}
// Everything she ticks for one day: each thing (shower, teeth, a med) with a button per time.
function dailyRows(k) {
  const rows = h(`<div class="stack"></div>`);
  for (const m of S.meds) {
    const r = h(`<div><div style="font-weight:600;margin-bottom:6px">${esc(m.name)} <span class="muted small">${esc(m.dose || "")}</span></div><div class="dose-row"></div></div>`);
    m.times.forEach((t) => $(".dose-row", r).appendChild(doseButton(m, t, k)));
    rows.appendChild(r);
  }
  return rows;
}
// Shower and teeth are added once (synced flag; fixed ids so two devices can't double them).
// Called after the first sync, so a removal on her other device isn't undone here.
// His note (2026-11-18): the first FatChat marks, made on his computer before it knew who
// was who, were him. Any mark from before then that says Justus becomes Christian.
function fixFirstMarks() {
  for (const day of Object.values(S.fed || {})) for (const f of Object.values(day)) if (f && f.by === "Justus" && f.at < 1794993457000) { f.by = "Christian"; save(); }
}
function seedDaily() {
  fixFirstMarks();
  if (S.dailySeeded) return;
  const add = [{ id: "h-shower", name: "Shower", dose: "", times: ["Once"] }, { id: "h-teeth", name: "Brush teeth", dose: "", times: ["Morning", "Bedtime"] }];
  S.meds.unshift(...add.filter((a) => !S.meds.some((m) => m.id === a.id)));
  S.dailySeeded = true;
  refresh();
}

/* A month of day buttons (Mon first) — used by Cycle and Daily. */
function monthGrid(grid, shown, makeCell) {
  const monday = (d) => (d.getDay() + 6) % 7;
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => grid.appendChild(h(`<div class="dow">${d}</div>`)));
  let d = addDays(shown, -monday(shown));
  for (let i = 0; i < 42; i++) {
    grid.appendChild(makeCell(dayKey(d), d.getMonth() !== shown.getMonth(), d.getDate()));
    d = addDays(d, 1);
    if (i === 34 && d.getMonth() !== shown.getMonth()) break;
  }
}
function shownMonth(uiKey) { return S.ui[uiKey] ? parseDay(S.ui[uiKey]) : new Date(new Date().getFullYear(), new Date().getMonth(), 1); }
function monthArrows(card, shown, uiKey) {
  const move = (n) => { S.ui[uiKey] = dayKey(new Date(shown.getFullYear(), shown.getMonth() + n, 1)); refresh(); };
  $("[data-prev]", card).addEventListener("click", () => move(-1));
  $("[data-next]", card).addEventListener("click", () => move(1));
}

/* ---------------- Cycle ---------------- */
function cycleInfo() {
  const days = Object.keys(S.cycle.flow).filter((k) => S.cycle.flow[k]).sort();
  const starts = days.filter((k) => !S.cycle.flow[dayKey(addDays(parseDay(k), -1))]);
  // Period lengths: run of marked days from each start.
  const lens = starts.map((s) => { let n = 0, d = parseDay(s); while (S.cycle.flow[dayKey(d)]) { n++; d = addDays(d, 1); } return n; });
  const gaps = [];
  for (let i = 1; i < starts.length; i++) { const g = daysBetween(starts[i - 1], starts[i]); if (g >= 15 && g <= 60) gaps.push(g); }
  const recent = (a) => a.slice(-6);
  const avg = (a, d) => (a.length ? Math.round(recent(a).reduce((x, y) => x + y, 0) / recent(a).length) : d);
  const cycleLen = avg(gaps, 28), periodLen = avg(lens, 5);
  const last = starts[starts.length - 1] || null;
  const today = dayKey();
  let next = null, dayOf = null;
  if (last) {
    dayOf = daysBetween(last, today) + 1;
    let n = addDays(parseDay(last), cycleLen);
    while (dayKey(n) <= today && daysBetween(last, dayKey(n)) < 400 && !S.cycle.flow[today]) n = addDays(n, cycleLen);
    next = dayKey(n);
  }
  return { starts, cycleLen, periodLen, last, next, dayOf, learned: gaps.length };
}
function predicted(info) {
  const set = new Set();
  if (!info.next) return set;
  for (let c = 0; c < 3; c++) {
    const s = addDays(parseDay(info.next), c * info.cycleLen);
    for (let i = 0; i < info.periodLen; i++) set.add(dayKey(addDays(s, i)));
  }
  return set;
}

/* ---------------- Views ---------------- */
const VIEWS = {};

VIEWS.today = (el) => {
  const grid = h(`<div class="grid"></div>`);
  // Meds
  const meds = h(`<div class="card" style="--tone:var(--mint)"><h2><span class="nav-dot" style="background:var(--mint)"></span>Daily</h2></div>`);
  if (!S.meds.length) meds.appendChild(emptyLink("Nothing to tick yet.", "Add something", "daily"));
  else meds.appendChild(dailyRows(dayKey()));
  grid.appendChild(meds);

  // Cycle
  const info = cycleInfo();
  const cyc = h(`<div class="card" style="--tone:var(--peri)"><h2><span class="nav-dot" style="background:var(--peri)"></span>Cycle</h2></div>`);
  if (!info.last) cyc.appendChild(emptyLink("Mark your period on the calendar to start tracking.", "Open calendar", "cycle"));
  else {
    const onPeriod = !!S.cycle.flow[dayKey()];
    const until = daysBetween(dayKey(), info.next);
    cyc.appendChild(h(`<div>
      <div class="big-num">${onPeriod ? "On your period" : until <= 0 ? "Due today" : until === 1 ? "Tomorrow" : `${until} days`}</div>
      <div class="muted">${onPeriod ? `Day ${info.dayOf}` : `until your next period · ${fmtDay(info.next)}`}</div>
    </div>`));
  }
  grid.appendChild(cyc);

  // Chores + Work
  for (const [key, name, color] of [["chores", "Chores", "var(--peach)"], ["work", "Work", "var(--sky)"]]) {
    resetRepeats();
    const open = S.lists[key].filter((i) => !i.done);
    const c = h(`<div class="card" style="--tone:${color}"><h2><span class="nav-dot" style="background:${color}"></span>${name}</h2></div>`);
    if (!open.length) c.appendChild(emptyLink("Nothing to do.", "Add something", key));
    else {
      const l = h(`<div class="list"></div>`);
      open.slice(0, 5).forEach((it) => l.appendChild(itemRow(S.lists[key], it, { plain: true })));
      c.appendChild(l);
      if (open.length > 5) c.appendChild(emptyLink(`and ${open.length - 5} more`, "See all", key));
    }
    grid.appendChild(c);
  }

  // Journal
  const j = S.journal[dayKey()];
  const jc = h(`<div class="card" style="--tone:var(--blush)"><h2><span class="nav-dot" style="background:var(--blush)"></span>Journal ${feelingOf(j)}</h2></div>`);
  jc.appendChild(j && j.text
    ? emptyLink(j.text.slice(0, 120) + (j.text.length > 120 ? "…" : ""), "Keep writing", "journal", openToday)
    : emptyLink("How are you today?", "Write", "journal", openToday));
  grid.appendChild(jc);

  // Goals
  const gc = h(`<div class="card" style="--tone:var(--lilac)"><h2><span class="nav-dot" style="background:var(--lilac)"></span>Goals</h2></div>`);
  if (!S.goals.length) gc.appendChild(emptyLink("No goals yet.", "Set one", "goals"));
  else {
    const st = h(`<div class="stack"></div>`);
    [...S.goals.filter((x) => !x.done), ...S.goals.filter((x) => x.done)].slice(0, 6).forEach((g) => {
      const r = h(`<div class="item goal-tick ${g.done ? "done" : ""}" data-id="${g.id}"><button class="check ${g.done ? "on" : ""}" aria-label="Done"></button><div class="text">${esc(g.title)}</div></div>`);
      r.addEventListener("click", () => tickGoal(g, r));
      st.appendChild(r);
    });
    gc.appendChild(st);
  }
  grid.appendChild(gc);

  // FatChat
  const fc = h(`<div class="card" style="--tone:var(--apricot)"><h2><span class="nav-cat">${catChicken()}</span>FatChat</h2></div>`);
  fc.appendChild(emptyLink(MEALS.map(([m, name, icon]) => { const f = (S.fed[dayKey()] || {})[m]; return `${icon} ${name}: ${f ? f.by + " " + clock(f.at) : "not yet"}`; }).join("  ·  "), "Open", "fatchat"));
  grid.appendChild(fc);
  el.appendChild(grid);
};

/* ---------------- FatChat ----------------
   His ask (2026-11-18): keep track of whether the cats were fed, and when. Two buttons a
   day, Morning and Night; whoever ticks one, it shows for the other (synced like the rest,
   in S.fed = { day: { morning: {by, at}, night: {by, at} } }). Tap again to untick. */
const MEALS = [["morning", "Morning", "☀️"], ["night", "Night", "🌙"]];
const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const fedCount = (k = dayKey()) => MEALS.filter(([m]) => (S.fed[k] || {})[m]).length;
const fedLine = (f) => (f ? `Fed by ${f.by} · ${clock(f.at)}` : "Not yet");

VIEWS.fatchat = (el) => {
  const k = dayKey();
  const card = h(`<div class="card fat-card"><div class="fat-pic">${catChicken()}</div><div class="feed-row"></div></div>`);
  for (const [m, name, icon] of MEALS) {
    const on = () => (S.fed[k] || {})[m];
    const b = h(`<button class="btn feed ${on() ? "on" : ""}" data-key="feed-${m}-${k}"><span class="feed-icon">${icon}</span><span class="feed-name">${name}</span><span class="feed-by">${esc(fedLine(on()))}</span></button>`);
    b.addEventListener("click", () => {
      const day = (S.fed[k] = S.fed[k] || {});
      if (day[m]) delete day[m]; else day[m] = { by: NAMES[profile], at: Date.now() };
      if (!Object.keys(day).length) delete S.fed[k];
      b.classList.toggle("on", !!on());
      $(".feed-by", b).textContent = fedLine(on());
      save(); drawNav(); scheduleSync(400); // the other person sees it as soon as possible
    });
    $(".feed-row", card).appendChild(b);
  }
  el.appendChild(card);
  const past = h(`<div class="card stack"><h2>Past days</h2></div>`);
  for (let i = 1; i <= 7; i++) {
    const d = dayKey(addDays(new Date(), -i)), day = S.fed[d] || {};
    past.appendChild(h(`<div class="side-row fed-past"><b>${fmtDay(d)}</b>${MEALS.map(([m, , icon]) => `<span class="${day[m] ? "" : "muted"}">${icon} ${day[m] ? `${esc(day[m].by)} ${clock(day[m].at)}` : "—"}</span>`).join("")}</div>`));
  }
  el.appendChild(past);
};
// While FatChat is open, check for the other person's ticks every 20 s.
setInterval(() => { if (current === "fatchat" && document.visibilityState === "visible" && $("#lock").hidden) syncNow(); }, 20000);

function emptyLink(text, btn, page, then) {
  const d = h(`<div class="row" style="justify-content:space-between"><span class="muted">${esc(text)}</span><button class="link">${esc(btn)} ›</button></div>`);
  $("button", d).addEventListener("click", () => { go(page); if (then) then(); });
  return d;
}
const openToday = () => { S.ui.jday = dayKey(); refresh(); };

VIEWS.daily = (el) => {
  // Showers, teeth and meds on one calendar: each day shows how many ticks of the total.
  const today = dayKey();
  let pick = S.ui.dailyDay && S.ui.dailyDay <= today ? S.ui.dailyDay : today;
  const shown = shownMonth("dailyMonth");
  const wrap = h(`<div class="split cycle-split daily-split"></div>`);

  const cal = h(`<div class="card">
      <div class="cal-head"><button class="link" data-prev>‹</button><h2>${shown.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2><button class="link" data-next>›</button></div>
      <div class="cal daily-cal"></div>
      <div class="muted small" style="margin-top:8px">Click a day to see or tick what you did that day.</div>
    </div>`);
  monthGrid($(".cal", cal), shown, (k, out, n) => {
    const t = medsToday(k);
    const cell = h(`<button data-key="day-${k}" class="day ${out ? "out" : ""} ${k === today ? "today" : ""} ${k === pick ? "picked" : ""} ${k > today ? "future" : ""}">${n}<span class="count ${t.total && t.taken === t.total ? "all" : ""}">${k > today ? "" : countText(k)}</span></button>`);
    cell.addEventListener("click", () => { if (k > today) return; S.ui.dailyDay = k; refresh(); });
    return cell;
  });
  monthArrows(cal, shown, "dailyMonth");
  wrap.appendChild(cal);

  const day = h(`<div class="card"><h2>${pick === today ? "Today" : fmtDay(pick)}</h2></div>`);
  if (!S.meds.length) day.appendChild(h(`<div class="muted">Add something below and it will show here, with a tick for each time.</div>`));
  else day.appendChild(dailyRows(pick));
  wrap.appendChild(day);
  el.appendChild(wrap);

  // The things she ticks: add, rename, change dose and times, reorder, remove.
  const box = h(`<div class="card stack" style="margin-top:18px"><h2>Things to tick</h2></div>`);
  const sel = new Set(["Once"]);
  const add = h(`<div class="stack">
      <div class="row">
        <input class="field" data-name placeholder="e.g. Shower, a medicine, skincare" style="flex:2">
        <input class="field" data-dose placeholder="Dose (meds only)" style="flex:1">
      </div>
      <div class="row"><span class="muted">When:</span><span class="row" data-times></span><button class="btn" style="margin-left:auto">Add</button></div>
    </div>`);
  TIMES.forEach((t) => {
    const c = h(`<button data-key="time-${t}" class="chip ${sel.has(t) ? "on" : ""}">${TIME_WORD[t] || t}</button>`);
    c.addEventListener("click", () => { sel.has(t) ? sel.delete(t) : sel.add(t); c.classList.toggle("on"); });
    $("[data-times]", add).appendChild(c);
  });
  const doAdd = () => {
    const name = $("[data-name]", add).value.trim();
    if (!name) { $("[data-name]", add).focus(); return; }
    const times = TIMES.filter((t) => sel.has(t));
    S.meds.push({ id: uid(), name, dose: $("[data-dose]", add).value.trim(), times: times.length ? times : ["Once"] });
    refresh();
  };
  $(".btn", add).addEventListener("click", doAdd);
  add.querySelectorAll("input").forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") doAdd(); }));
  box.appendChild(add);

  const list = h(`<div class="list"></div>`);
  for (const m of S.meds) {
    const row = h(`<div class="item thing" data-id="${m.id}" draggable="true">
        <span class="grip" title="Drag to move">⠿</span>
        <div class="text"><div><span class="med-name">${esc(m.name)}</span> <span class="med-dose">${esc(m.dose || "+ dose")}</span></div><div class="row thing-times"></div></div>
        <div class="tools"><button class="x" title="Remove">×</button></div>
      </div>`);
    TIMES.forEach((t) => {
      const c = h(`<button data-key="t-${m.id}-${t}" class="chip ${m.times.includes(t) ? "on" : ""}">${TIME_WORD[t] || t}</button>`);
      c.addEventListener("click", () => {
        const next = m.times.includes(t) ? m.times.filter((x) => x !== t) : TIMES.filter((x) => x === t || m.times.includes(x));
        if (!next.length) return; // always at least one time
        m.times = next; refresh();
      });
      $(".thing-times", row).appendChild(c);
    });
    editable($(".med-name", row), m.name, (v) => { m.name = v; refresh(); }, false);
    editable($(".med-dose", row), m.dose || "", (v) => { m.dose = v; refresh(); }, false);
    $(".x", row).addEventListener("click", () => {
      const i = S.meds.indexOf(m);
      removeWithUndo(row, m.name, () => S.meds.splice(i, 1), () => S.meds.splice(i, 0, m));
    });
    list.appendChild(row);
  }
  box.appendChild(list);
  dragSort(list, S.meds);
  el.appendChild(box);
};

VIEWS.cycle = (el) => {
  const info = cycleInfo();
  const guess = predicted(info);
  const shown = shownMonth("calMonth");
  const wrap = h(`<div class="split cycle-split"></div>`);

  const cal = h(`<div class="card">
      <div class="cal-head"><button class="link" data-prev>‹</button><h2>${shown.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2><button class="link" data-next>›</button></div>
      <div class="cal"></div>
      <div class="legend"><span><i style="background:#8f98ec"></i>Light</span><span><i style="background:#6f79e0"></i>Medium</span><span><i style="background:#4f5acc"></i>Heavy</span><span><i style="border:1.5px dashed var(--peri-line)"></i>Expected</span></div>
      <div class="muted small" style="margin-top:8px">Click a day to mark it. Click again for heavier; a fourth click clears it.</div>
    </div>`);
  const today = dayKey();
  monthGrid($(".cal", cal), shown, (k, out, n) => {
    const f = S.cycle.flow[k] || 0;
    const cell = h(`<button data-key="day-${k}" class="day ${out ? "out" : ""} ${k === today ? "today" : ""} ${f ? "f" + f : ""} ${!f && guess.has(k) ? "guess" : ""}">${n}</button>`);
    cell.addEventListener("click", () => {
      const v = ((S.cycle.flow[k] || 0) + 1) % 4;
      if (v) S.cycle.flow[k] = v; else delete S.cycle.flow[k];
      refresh();
    });
    return cell;
  });
  monthArrows(cal, shown, "calMonth");
  wrap.appendChild(cal);

  const side = h(`<div class="stack"></div>`);
  if (info.last) {
    const onPeriod = !!S.cycle.flow[today];
    const until = daysBetween(today, info.next);
    side.appendChild(h(`<div class="card"><div class="muted small">${onPeriod ? "Period" : "Next period"}</div><div class="big-num">${onPeriod ? "Day " + (daysBetween(info.starts.filter((s) => s <= today).pop(), today) + 1) : until <= 0 ? "Today" : until + (until === 1 ? " day" : " days")}</div><div class="muted">${onPeriod ? "" : fmtDay(info.next)}</div></div>`));
    side.appendChild(h(`<div class="card"><div class="muted small">Cycle day</div><div class="big-num">${info.dayOf}</div></div>`));
    side.appendChild(h(`<div class="card"><div class="muted small">Usual cycle</div><div class="big-num">${info.cycleLen} days</div><div class="muted small">${info.learned ? `from your last ${Math.min(info.learned, 6)} cycle${info.learned > 1 ? "s" : ""}` : "a guess until two periods are marked"}</div><div class="muted small" style="margin-top:6px">Period usually ${info.periodLen} days</div></div>`));
  } else {
    side.appendChild(h(`<div class="card muted">Mark the days of your last period and ShlimpNote will work out when the next one is due. It gets better the more you mark.</div>`));
  }
  wrap.appendChild(side);
  el.appendChild(wrap);
};

VIEWS.notes = (el) => {
  const q = S.ui.noteSearch || "";
  const wrap = h(`<div class="split"></div>`);
  const side = h(`<div class="stack">
      <div class="row"><button class="btn" data-new style="flex:1">New note</button></div>
      <input class="field" data-q placeholder="Search notes" value="${esc(q)}">
      <div class="side-list"></div>
    </div>`);
  const listEl = $(".side-list", side);
  const drawList = () => {
    const needle = ($("[data-q]", side).value || "").toLowerCase();
    const notes = [...S.notes].sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated))
      .filter((n) => !needle || (n.title + " " + n.body).toLowerCase().includes(needle));
    listEl.innerHTML = "";
    if (!notes.length) listEl.appendChild(h(`<div class="empty">${S.notes.length ? "No notes match." : "No notes yet."}</div>`));
    notes.forEach((n) => {
      const r = h(`<button data-key="note-${n.id}" class="side-row ${n.id === S.ui.note ? "on" : ""}"><b>${n.pinned ? "📌 " : ""}${esc(n.title || "Untitled")}</b><span>${esc(n.body.split("\n")[0] || fmtTime(n.updated))}</span></button>`);
      r.addEventListener("click", () => { S.ui.note = n.id; refresh(); });
      listEl.appendChild(r);
    });
  };
  $("[data-q]", side).addEventListener("input", (e) => { S.ui.noteSearch = e.target.value; save(); drawList(); });
  $("[data-new]", side).addEventListener("click", () => {
    const n = { id: uid(), title: "", body: "", updated: Date.now(), pinned: false };
    S.notes.push(n); S.ui.note = n.id; refresh();
    setTimeout(() => $(".title-in") && $(".title-in").focus(), 0);
  });
  drawList();
  wrap.appendChild(side);

  const note = S.notes.find((n) => n.id === S.ui.note) || null;
  const ed = h(`<div class="card editor"></div>`);
  if (!note) ed.appendChild(h(`<div class="empty">Pick a note, or press New note.</div>`));
  else {
    ed.appendChild(h(`<div class="row" style="justify-content:space-between">
        <span class="saved">Saved</span>
        <span class="row"><button class="link" data-pin>${note.pinned ? "Unpin" : "Pin to top"}</button><button class="x" data-del title="Remove">×</button></span>
      </div>`));
    const title = h(`<input class="title-in" placeholder="Title">`); title.value = note.title;
    const body = h(`<textarea class="body-in" placeholder="Write anything…"></textarea>`); body.value = note.body;
    ed.appendChild(title); ed.appendChild(body);
    const changed = () => {
      note.title = title.value; note.body = body.value; note.updated = Date.now();
      save(); $(".saved", ed).textContent = "Saved"; drawList(); drawNav();
    };
    title.addEventListener("input", changed);
    title.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); body.focus(); } });
    body.addEventListener("input", changed);
    $("[data-pin]", ed).addEventListener("click", () => { note.pinned = !note.pinned; refresh(); });
    $("[data-del]", ed).addEventListener("click", () => {
      const i = S.notes.indexOf(note);
      S.ui.note = null;
      removeWithUndo(ed, `"${note.title || "Untitled"}"`, () => S.notes.splice(i, 1), () => { S.notes.splice(i, 0, note); S.ui.note = note.id; });
      drawList();
    });
  }
  wrap.appendChild(ed);
  el.appendChild(wrap);
};

VIEWS.chores = (el) => {
  resetRepeats();
  const c = h(`<div class="card"></div>`);
  checklist(c, "chores", { placeholder: "Add a chore…", repeat: true });
  el.appendChild(c);
  el.appendChild(h(`<div class="muted small" style="margin-top:10px">Click “Once” on a chore to make it come back every day or every week.</div>`));
};

VIEWS.work = (el) => {
  const c = h(`<div class="card"></div>`);
  checklist(c, "work", { placeholder: "Add a work task…" });
  el.appendChild(c);
};

// A goal is just a box she ticks off (her ask, 2026-11-13: no percentages).
function tickGoal(g, row) {
  g.done = !g.done;
  g.doneOn = g.done ? dayKey() : null;
  $(".check", row).classList.toggle("on", g.done);
  row.classList.toggle("done", g.done);
  setTimeout(refresh, 420); // let the tick bounce before it moves
}

VIEWS.goals = (el) => {
  el.appendChild(addBox("A new goal…", (v) => { S.goals.unshift({ id: uid(), title: v, steps: [] }); refresh(); }, "Add goal"));
  const st = h(`<div class="stack" style="margin-top:18px"></div>`);
  if (!S.goals.length) st.appendChild(h(`<div class="empty">Add a goal, then tick it off when it's done.</div>`));
  // Finished goals sink to the bottom (her own order is kept otherwise).
  for (const g of [...S.goals.filter((x) => !x.done), ...S.goals.filter((x) => x.done)]) {
    const card = h(`<div class="card stack goal ${g.done ? "goal-done" : ""}" data-id="${g.id}">
        <div class="row"><button class="check ${g.done ? "on" : ""}" aria-label="Done" title="${g.done ? "Not done yet" : "Tick it off"}"></button><span class="goal-title">${esc(g.title)}</span><button class="x" title="Remove">×</button></div>
        <div class="list"></div>
      </div>`);
    $(".check", card).addEventListener("click", () => tickGoal(g, card));
    editable($(".goal-title", card), g.title, (v) => { g.title = v; refresh(); }, false);
    $(".x", card).addEventListener("click", () => {
      const i = S.goals.indexOf(g);
      removeWithUndo(card, `"${g.title}"`, () => S.goals.splice(i, 1), () => S.goals.splice(i, 0, g));
    });
    const l = $(".list", card);
    g.steps.forEach((s) => l.appendChild(itemRow(g.steps, s, {})));
    dragSort(l, g.steps);
    card.appendChild(addBox("Add a step…", (v) => { g.steps.push({ id: uid(), text: v, done: false }); refresh(); }, "Add", "step-" + g.id));
    st.appendChild(card);
  }
  el.appendChild(st);
};

/* Journal: each day starts with her picking an emoji for how she feels (her ask,
   2026-11-10), then the writing box opens. Click the big emoji later to change it. */
const FEELINGS = [
  ["🥰", "Loved"], ["😊", "Happy"], ["🤩", "Excited"], ["😌", "Calm"], ["🙂", "Fine"],
  ["😐", "Meh"], ["🥱", "Tired"], ["😴", "Sleepy"], ["😔", "Low"], ["😢", "Sad"],
  ["😣", "Stressed"], ["😤", "Grumpy"], ["🤒", "Unwell"], ["🌸", "Peaceful"], ["🍄", "Cosy"],
];
const OLD_MOOD_EMOJI = { Great: "🤩", Good: "😊", Okay: "🙂", Low: "😔", Rough: "😣" };
const feelingOf = (e) => (e && (e.emoji || OLD_MOOD_EMOJI[e.mood])) || "";

/* His ask (2026-12-20): like the Notes app on a phone. Journal opens on a list of her
   entries (feeling, date, a preview of what she wrote); tapping one opens it, "‹ All
   entries" goes back. S.ui.jday = the open day, null = the list. */
const jDate = (d) => {
  const today = dayKey(), n = daysBetween(d, today);
  if (n === 0) return "Today";
  if (n === 1) return "Yesterday";
  return fmtDay(d, { weekday: "long", day: "numeric", month: "long", ...(d.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) });
};

function journalList(el) {
  const today = dayKey();
  const keys = Object.keys(S.journal).filter((d) => (S.journal[d].text || "").trim() || feelingOf(S.journal[d])).sort().reverse();
  const top = h(`<div class="stack j-top">
      <button class="btn j-new" data-key="j-today">${keys.includes(today) ? "Open today's entry" : "Write today's entry"}</button>
      ${keys.length > 3 ? `<input class="field" data-q placeholder="Search your journal" value="${esc(S.ui.jsearch || "")}">` : ""}
    </div>`);
  $(".j-new", top).addEventListener("click", () => { S.ui.jday = today; S.ui.jpick = false; refresh(); $("#main").scrollTop = 0; });
  el.appendChild(top);
  const list = h(`<div class="j-list"></div>`);
  const draw = () => {
    const needle = (S.ui.jsearch || "").toLowerCase();
    list.innerHTML = "";
    const shown = keys.filter((d) => !needle || (S.journal[d].text || "").toLowerCase().includes(needle));
    if (!shown.length) list.appendChild(h(`<div class="empty">${keys.length ? "Nothing matches." : "No entries yet. Tap the button above to write your first one."}</div>`));
    let month = "";
    shown.forEach((d) => {
      const e = S.journal[d];
      const m = fmtDay(d, { month: "long", year: "numeric" });
      if (m !== month) { month = m; list.appendChild(h(`<div class="j-month">${m}</div>`)); }
      const f = feelingOf(e), word = (FEELINGS.find((x) => x[0] === f) || ["", ""])[1];
      const text = (e.text || "").trim();
      const r = h(`<button class="card j-row" data-key="jday-${d}">
          <span class="j-row-emoji">${f || "📝"}</span>
          <span class="j-row-body"><b>${jDate(d)}</b>${word ? `<small class="muted">${word}</small>` : ""}<span class="j-preview">${text ? esc(text) : "<i>Nothing written yet</i>"}</span></span>
        </button>`);
      r.addEventListener("click", () => { S.ui.jday = d; S.ui.jpick = false; refresh(); $("#main").scrollTop = 0; });
      list.appendChild(r);
    });
    if (window.Squish) Squish.breathe(list);
  };
  const qi = $("[data-q]", top);
  if (qi) qi.addEventListener("input", () => { S.ui.jsearch = qi.value; draw(); });
  draw();
  el.appendChild(list);
}

VIEWS.journal = (el) => {
  if (!S.ui.jday) { journalList(el); return; }
  const today = dayKey();
  const k = S.ui.jday;
  const wrap = h(`<div class="stack j-open"></div>`);
  const back = h(`<div><button class="link" data-key="j-back">‹ All entries</button></div>`);
  $("button", back).addEventListener("click", () => { S.ui.jday = null; S.ui.jpick = false; refresh(); $("#main").scrollTop = 0; });
  wrap.appendChild(back);

  const entry = S.journal[k] || { text: "" };
  const feeling = feelingOf(entry);
  const picking = !feeling || S.ui.jpick;
  const date = fmtDay(k, { weekday: "long", day: "numeric", month: "long" });

  if (picking) {
    // Big squishy emoji to choose from — right on the page, never a pop-up.
    const pick = h(`<div class="card feel-pick">
        <div class="muted">${date}</div>
        <h2 class="feel-q">How are you feeling${k === today ? " right now" : ""}?</h2>
        <div class="feel-grid"></div>
        ${feeling ? '<button class="link" data-keep>Keep ' + feeling + "</button>" : ""}
      </div>`);
    FEELINGS.forEach(([emo, word]) => {
      const b = h(`<button class="feel" data-key="feel-${word}" title="${word}"><span>${emo}</span><small>${word}</small></button>`);
      b.addEventListener("click", () => {
        entry.emoji = emo; delete entry.mood;
        S.journal[k] = entry; S.ui.jpick = false;
        setTimeout(() => { refresh(); setTimeout(() => { const t = $(".body-in"); if (t) t.focus(); }, 30); }, 260); // let it boing first
      });
      $(".feel-grid", pick).appendChild(b);
    });
    const keep = $("[data-keep]", pick);
    if (keep) keep.addEventListener("click", () => { S.ui.jpick = false; refresh(); });
    wrap.appendChild(pick);
    el.appendChild(wrap);
    return;
  }

  const ed = h(`<div class="card editor">
      <div class="row j-head">
        <button class="j-emoji" title="Change how you feel">${feeling}</button>
        <div style="flex:1"><b style="font-size:1.2rem">${date}</b><div class="muted small">${esc((FEELINGS.find((f) => f[0] === feeling) || ["", ""])[1])}</div></div>
        <span class="saved"></span>
      </div>
      <textarea class="body-in" placeholder="Write about your day…"></textarea>
    </div>`);
  $(".j-emoji", ed).addEventListener("click", () => { S.ui.jpick = true; setTimeout(refresh, 200); });
  const body = $(".body-in", ed);
  body.value = entry.text || "";
  body.addEventListener("input", () => { entry.text = body.value; S.journal[k] = entry; save(); $(".saved", ed).textContent = "Saved"; });
  wrap.appendChild(ed);
  el.appendChild(wrap);
};

/* ---------------- Ask for a change ----------------
   Her requests become issues in a private GitHub repo that only he (and Claude) can see.
   The repo and key come from config.js. Until a key is there, requests wait here and
   go out by themselves the next time the app is opened with one. */
/* ---------------- Sync between her devices ----------------
   Her data lives on each device AND in data.json in the private repo, so her phone and
   computer show the same things. It syncs when the app opens, when she comes back to it,
   when the internet comes back, and a few seconds after every change.
   Merging is three-way: the last synced copy (`base`) tells which side changed what, so a
   change on the phone and a different change on the computer both survive. If both changed
   the very same thing, this device wins. `ui` (which page is open, etc.) is never synced. */
const CFG = window.SHLIMP_CONFIG || {};
const KEY_STORE = "shlimpnote.key", BASE_STORE = DEMO ? "shlimpnote.demo.base" : "shlimpnote.base";
// The built-in key wins (his ask 2026-11-18: sync by itself); a code pasted on this device is only a fallback,
// so an old or wrong pasted code can never stop a device syncing.
const BUILTIN_KEY = (() => { try { const k = (window.SHLIMP_CONFIG || {}).key; return k ? atob(k).split("").reverse().join("") : ""; } catch (e) { return ""; } })();
// ?demo never touches her data.
const deviceKey = () => { if (DEMO) return ""; let k = ""; try { k = localStorage.getItem(KEY_STORE) || ""; } catch (e) {} return BUILTIN_KEY || k; };
const gh = (path, opts = {}) => fetch(`https://api.github.com/repos/${CFG.repo}${path}`, {
  cache: "no-store", ...opts,
  headers: { Authorization: "Bearer " + deviceKey(), Accept: "application/vnd.github+json", ...(opts.headers || {}) },
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = (o) => o && typeof o === "object" && !Array.isArray(o);
const idList = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => plain(x) && x.id);

function merge3(base, mine, theirs) {
  if (same(mine, theirs)) return mine;
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  if (plain(mine) && plain(theirs)) {
    const out = {}, b = plain(base) ? base : {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const v = merge3(b[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if ((idList(mine) || idList(theirs)) && Array.isArray(mine) && Array.isArray(theirs)) {
    const by = (a) => Object.fromEntries((Array.isArray(a) ? a : []).filter(plain).map((x) => [x.id, x]));
    const B = by(base), M = by(mine), T = by(theirs);
    const ids = [...mine.map((x) => x.id), ...theirs.map((x) => x.id).filter((id) => !(id in M))];
    return ids.map((id) => merge3(B[id], M[id], T[id])).filter((x) => x !== undefined);
  }
  if (mine === undefined) return theirs; // deleted here but changed there: the edit wins
  return mine; // both changed the same thing: this device wins
}

const shareable = () => { const d = JSON.parse(JSON.stringify(S)); delete d.ui; return d; };
const toB64 = (s) => btoa(unescape(encodeURIComponent(s)));
const fromB64 = (s) => decodeURIComponent(escape(atob(s.replace(/\s/g, ""))));
let syncState = { busy: false, again: false, at: 0, ok: null, timer: null };

function scheduleSync(ms = 2500) {
  if (!deviceKey()) return;
  clearTimeout(syncState.timer);
  syncState.timer = setTimeout(syncNow, ms);
}
async function syncNow() {
  if (!deviceKey() || !CFG.repo || !navigator.onLine) { drawSync(); return; }
  if (syncState.busy) { syncState.again = true; return; }
  syncState.busy = true;
  try {
    let remote = null, sha = null;
    const res = await gh("/contents/data.json");
    if (res.status === 401 || res.status === 403) { syncState.ok = "key"; return; }
    if (res.ok) { const j = await res.json(); sha = j.sha; remote = JSON.parse(fromB64(j.content)); }
    else if (res.status !== 404) throw new Error("GitHub said " + res.status);
    const mine = shareable();
    let base = null;
    try { base = JSON.parse(localStorage.getItem(BASE_STORE) || "null"); } catch (e) { /* none yet */ }
    // First sync on this device (no base yet): GitHub wins where they disagree, so a device that
    // was never connected can't overwrite her PINs/settings (lists and days still combine).
    const merged = !remote ? mine : base ? merge3(base, mine, remote) : merge3({}, remote, mine);
    if (!same(merged, mine)) {
      // New things from her other device. Never swap data out from under a box she's typing in.
      const a = document.activeElement;
      if (a && a.matches("textarea, input")) { syncState.again = true; setTimeout(syncNow, 3000); return; }
      const ui = S.ui; S = Object.assign(blank(), merged, { ui }); save(true); refresh();
    }
    if (!remote || !same(merged, remote)) {
      const put = await gh("/contents/data.json", {
        method: "PUT",
        body: JSON.stringify({ message: "ShlimpNote sync", content: toB64(JSON.stringify(merged, null, 1)), ...(sha ? { sha } : {}) }),
      });
      if (put.status === 409 || put.status === 422) { syncState.again = true; return; } // the other device saved first: merge again
      if (!put.ok) throw new Error("GitHub said " + put.status);
    }
    try { localStorage.setItem(BASE_STORE, JSON.stringify(merged)); } catch (e) { /* storage blocked */ }
    syncState.ok = true; syncState.at = Date.now();
    seedDaily();
  } catch (e) {
    syncState.ok = false;
  } finally {
    syncState.busy = false;
    drawSync();
    if (syncState.again) { syncState.again = false; setTimeout(syncNow, 800); }
  }
}

// A little line under "Ask for a change" saying whether her devices are in step.
function drawSync() {
  const el = $("#sync-line"); if (!el) return;
  const k = deviceKey();
  el.textContent = !k ? "Not connected — tap to connect"
    : syncState.ok === "key" ? "Connect code not working — tap"
    : syncState.ok === false || !navigator.onLine ? "Offline — saved on this device"
    : syncState.at ? "Synced ✓" : "Syncing…";
  el.classList.toggle("warn", !k || syncState.ok === "key");
}

function connect(code) {
  code = (code || "").trim();
  if (!code) return false;
  try { localStorage.setItem(KEY_STORE, code); } catch (e) { return false; }
  syncState.ok = null; drawSync(); syncNow(); sendRequests();
  return true;
}
// The connect link: ...shlimpnote/#connect=CODE — saves the code and tidies the address.
(() => {
  const m = location.hash.match(/connect=([^&]+)/);
  if (m) { connect(decodeURIComponent(m[1])); history.replaceState(null, "", location.pathname + location.search); }
})();

VIEWS.sync = (el) => {
  const k = deviceKey();
  const card = h(`<div class="card stack" style="--tone:var(--sky)">
      <h2>Keep your devices in step</h2>
      <div>${k ? "This device is connected. Everything you write here also shows on your other devices when you open or refresh ShlimpNote." : "Paste your connect code here once, on each device you use (computer and phone). Then they all show the same notes."}</div>
      <div class="row"><input class="field" data-code placeholder="${k ? "Paste a new connect code" : "Paste your connect code"}" autocomplete="off"><button class="btn">Connect</button></div>
      <div class="muted small" data-msg>${k ? (syncState.at ? "Last synced " + fmtTime(syncState.at) : "") : ""}</div>
      ${k ? '<div class="row"><button class="link" data-now>Sync now</button></div>' : ""}
    </div>`);
  const go = () => { if (connect($("[data-code]", card).value)) { $("[data-msg]", card).textContent = "Connected — syncing…"; setTimeout(refresh, 2500); } };
  $(".btn", card).addEventListener("click", go);
  $("[data-code]", card).addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  const now = $("[data-now]", card); if (now) now.addEventListener("click", () => { syncNow(); $("[data-msg]", card).textContent = "Syncing…"; setTimeout(refresh, 2500); });
  el.appendChild(card);
  // His ask (2026-11-11): she can change her PIN whenever she wants.
  if (!DEMO) {
    const me = profile === "christian" ? "lock2" : "lock";
    const pin = h(`<div class="card stack" style="--tone:var(--lilac)">
        <h2>Your PIN</h2>
        <div>${S[me] ? "ShlimpNote asks for your 4-number PIN each time it opens, on all your devices." : "No PIN yet."}</div>
        <div class="row"><button class="btn" data-pin>Change PIN</button></div>
      </div>`);
    $("[data-pin]", pin).addEventListener("click", () => Lock.change(profile));
    el.appendChild(pin);
    // His ask (2026-11-18): Christian's own PIN opens a ShlimpNote with only FatChat.
    if (profile === "justus") {
      const his = h(`<div class="card stack" style="--tone:var(--apricot)">
          <h2>Christian's PIN</h2>
          <div>${S.lock2 ? "Typing Christian's PIN opens a ShlimpNote with only FatChat." : "Make a PIN for Christian. Typing it opens a ShlimpNote with only FatChat."}</div>
          <div class="row"><button class="btn" data-pin2>${S.lock2 ? "Change Christian's PIN" : "Make Christian's PIN"}</button></div>
        </div>`);
      $("[data-pin2]", his).addEventListener("click", () => Lock.change("christian"));
      el.appendChild(his);
    }
  }
};


let sending = null;
function sendRequests() {
  // One run at a time, so a request can never be sent twice; a call during a run runs again after it.
  if (sending) { sending.again = true; return sending.p; }
  sending = { again: false };
  sending.p = sendRequestsOnce().finally(() => { const again = sending.again; sending = null; if (again) sendRequests(); });
  return sending.p;
}
async function sendRequestsOnce() {
  if (!CFG.repo || !deviceKey() || !navigator.onLine) return;
  let changed = false;
  const cur = (r) => S.requests.find((x) => x.id === r.id) || r; // a sync may have replaced her data meanwhile
  for (const r of S.requests.filter((r) => r.status === "waiting")) {
    try {
      const res = await gh("/issues", {
        method: "POST",
        body: JSON.stringify({
          title: (KINDS[r.kind] ? `[${KINDS[r.kind].tag}] ` : "") + r.text.replace(/\s+/g, " ").slice(0, 70) + (r.text.length > 70 ? "…" : ""),
          body: r.text + "\n\n— sent from ShlimpNote, " + new Date(r.at).toLocaleString() +
            (KINDS[r.kind] ? `\nKind: ${KINDS[r.kind].tag}` : "") + (r.page ? `\nShe was on: ${r.page}` : "") + (r.device ? `\nOn her: ${r.device}` : ""),
          labels: ["from-shlimpnote"],
        }),
      });
      if (res.ok) { const j = await res.json(); const c = cur(r); c.status = "sent"; c.issue = j.number; changed = true; }
    } catch (e) { break; }
  }
  // Her own ticks: close (or reopen) the issue on GitHub.
  for (const r of S.requests.filter((r) => r.push && r.issue)) {
    try {
      const res = await gh(`/issues/${r.issue}`, { method: "PATCH", body: JSON.stringify({ state: r.push }) });
      if (res.ok) { const c = cur(r); if (c.push === r.push) delete c.push; changed = true; }
    } catch (e) { break; }
  }
  // Has he finished any? A closed issue means done.
  for (const r of S.requests.filter((r) => r.status === "sent" && r.issue && !r.push)) {
    try {
      const res = await gh(`/issues/${r.issue}`);
      if (res.ok) { const j = await res.json(); const c = cur(r); if (j.state === "closed" && c.status === "sent" && !c.push) { c.status = "done"; changed = true; } }
    } catch (e) { break; }
  }
  // His replies (like Principia's "Claude: what changed"): the newest comment on the issue
  // shows under her request. A done one is looked at once more after it closes, then left.
  for (const r of S.requests.filter((r) => r.issue && (r.status !== "done" || !r.replyDone)).slice(0, 15)) {
    try {
      const res = await gh(`/issues/${r.issue}/comments?per_page=100`);
      if (!res.ok) continue;
      const list = await res.json(), last = list[list.length - 1];
      const c = cur(r);
      if (last && c.reply !== last.body) { c.reply = last.body; changed = true; }
      if (c.status === "done" && !c.replyDone) { c.replyDone = true; changed = true; }
    } catch (e) { break; }
  }
  if (changed) { save(); if (current === "ask") refresh(); }
}

/* Her request kinds (his ask, 2026-12-20: "a request function similar to how principia rpg
   does it": Report a bug / Feature request / Give feedback, each with its own hint). */
const KINDS = {
  broken: { icon: "🐞", btn: "Something's broken", tag: "Broken", hint: "What happened, and what did you expect? The page you were just on is sent with it.", ph: "e.g. When I tick Shower on my phone it un-ticks itself" },
  idea: { icon: "💡", btn: "I have an idea", tag: "Idea", hint: "Something new you'd like ShlimpNote to do, or a page you'd like changed. Say it however you like.", ph: "e.g. Could the journal let me add a photo?" },
  feedback: { icon: "💬", btn: "Just some feedback", tag: "Feedback", hint: "What you like, what feels off, what's annoying. Anything at all.", ph: "e.g. I love the jelly buttons but the jungle is a bit busy" },
};
let askFrom = ""; // the page she was on before opening Ask for a change

VIEWS.ask = (el) => {
  const kind = KINDS[S.ui.askKind] ? S.ui.askKind : "";
  if (!kind) {
    const pick = h(`<div class="card stack">
        <div>Something not working, or something you'd like ShlimpNote to do? It goes straight to the person who makes it, and his answer shows up here.</div>
        <div class="kind-row"></div>
        ${S.ui.askSent ? `<div class="muted">Thank you — it's on its way.</div>` : ""}
      </div>`);
    S.ui.askSent = false;
    Object.entries(KINDS).forEach(([k, v]) => {
      const b = h(`<button class="btn kind" data-key="kind-${k}"><span class="kind-icon">${v.icon}</span>${v.btn}</button>`);
      b.addEventListener("click", () => { S.ui.askKind = k; refresh(); setTimeout(() => { const t = $("#page textarea"); if (t) t.focus(); }, 30); });
      $(".kind-row", pick).appendChild(b);
    });
    el.appendChild(pick);
  } else {
    const K = KINDS[kind];
    const card = h(`<div class="card stack">
        <div class="row" style="gap:12px"><span class="kind-icon big">${K.icon}</span><b style="font-size:1.2rem">${K.btn}</b></div>
        <div class="muted">${K.hint}</div>
        <textarea class="grow" rows="3" placeholder="${esc(K.ph)}"></textarea>
        <div class="row"><button class="btn" data-send>Send</button><button class="link" data-back>‹ Back</button></div>
      </div>`);
    const t = $("textarea", card);
    t.value = S.ui.askDraft || "";
    t.addEventListener("input", () => { S.ui.askDraft = t.value; save(); });
    $("[data-back]", card).addEventListener("click", () => { S.ui.askKind = ""; refresh(); });
    $("[data-send]", card).addEventListener("click", () => {
      const v = t.value.trim();
      if (!v) { t.focus(); return; }
      const from = pages().find((p) => p.id === askFrom);
      const phone = matchMedia("(max-width: 760px), (hover: none)").matches;
      S.requests.unshift({ id: uid(), kind, text: v, at: Date.now(), status: "waiting", page: from ? from.name : "", device: phone ? "phone" : "computer" });
      S.ui.askKind = ""; S.ui.askDraft = ""; S.ui.askSent = true;
      refresh();
      sendRequests();
    });
    el.appendChild(card);
  }

  if (S.requests.length) {
    const words = { waiting: "Waiting to send", sent: "Sent", done: "Done" };
    const past = h(`<div class="card" style="margin-top:18px"><h2>Your requests</h2><div></div></div>`);
    // His ask (2026-11-11): she ticks a request off herself once it's done; that also
    // closes it on GitHub (untick opens it again).
    S.requests.forEach((r) => {
      const row = h(`<div class="req" data-id="req-${r.id}"><button class="check ${r.status === "done" ? "on" : ""}" aria-label="Done"></button><div class="req-body"><div><span class="tag ${r.status}">${words[r.status]}</span>${KINDS[r.kind] ? ` <span class="tag kind-tag">${KINDS[r.kind].icon} ${KINDS[r.kind].tag}</span>` : ""} <span class="muted small">${fmtTime(r.at)}</span></div><div style="white-space:pre-wrap">${esc(r.text)}</div>${r.reply ? `<div class="req-reply"><b>His answer</b><div>${esc(r.reply)}</div></div>` : ""}</div></div>`);
      $(".check", row).addEventListener("click", () => {
        if (r.status === "done") { r.status = r.issue ? "sent" : "waiting"; if (r.issue) r.push = "open"; }
        else { r.status = "done"; if (r.issue) r.push = "closed"; }
        refresh(); sendRequests();
      });
      past.lastElementChild.appendChild(row);
    });
    el.appendChild(past);
  }
};

function demoData() {
  const d = blank(), k = (n) => dayKey(addDays(new Date(), n));
  d.meds = [{ id: "h-shower", name: "Shower", dose: "", times: ["Once"] }, { id: "h-teeth", name: "Brush teeth", dose: "", times: ["Morning", "Bedtime"] }, { id: "m1", name: "Vitamin D", dose: "1000 IU", times: ["Morning"] }, { id: "m2", name: "Sertraline", dose: "50 mg", times: ["Morning", "Evening"] }, { id: "m3", name: "Bupropion", dose: "300 mg", times: ["Once"] }];
  d.dailySeeded = true;
  d.medLog[k(0)] = { "h-shower|Once": new Date().setHours(9, 3, 0, 0), "m1|Morning": new Date().setHours(8, 14, 0, 0), "h-teeth|Morning": new Date().setHours(7, 52, 0, 0) };
  for (let i = 1; i < 12; i++) d.medLog[k(-i)] = { "m1|Morning": 1, "m2|Morning": 1, "h-teeth|Morning": 1, ...(i % 2 ? { "m2|Evening": 1, "h-shower|Once": 1, "h-teeth|Bedtime": 1 } : {}) };
  for (const s of [-60, -31, -3]) for (let i = 0; i < 5; i++) d.cycle.flow[k(s + i)] = i < 2 ? 3 - i : 1;
  d.lists.chores = [{ id: "c1", text: "Water the plants", repeat: "weekly" }, { id: "c2", text: "Laundry" }, { id: "c3", text: "Wipe the counters", repeat: "daily" }, { id: "c4", text: "Take the bins out", done: true, doneOn: k(0) }];
  d.lists.work = [{ id: "w1", text: "Reply to Sam about Thursday" }, { id: "w2", text: "Finish the monthly report\nCharts on page 3 still need labels" }];
  d.goals = [{ id: "g1", title: "Read 12 books this year", steps: [{ id: "s1", text: "Pick the first three", done: true }, { id: "s2", text: "Finish book one", done: true }, { id: "s3", text: "Join the library" }] }, { id: "g3", title: "Ask about a bigger place", steps: [] }, { id: "g2", title: "Learn to make sourdough", done: true, steps: [{ id: "s4", text: "Feed the starter", done: true }] }];
  d.notes = [{ id: "n1", title: "Gift ideas", body: "Candle from that shop on 5th\nThe blue scarf", updated: Date.now() - 4e6, pinned: true }, { id: "n2", title: "Recipes to try", body: "Lemon orzo\nMiso soup", updated: Date.now() - 9e7 }];
  d.ui.note = "n1";
  d.requests = [
    { id: "r2", kind: "broken", text: "The journal moves sideways on my phone", at: Date.now() - 3e5, status: "sent", issue: 1, page: "Journal", device: "phone" },
    { id: "r1", kind: "idea", text: "Could the meds buttons show what time I took them?", at: Date.now() - 9e8, status: "done", issue: 2, reply: "Done! Each ticked button now shows the time, like 8:14 AM." },
  ];
  d.journal[k(-1)] = { text: "Quiet day. Went for a long walk.", mood: "Good" };
  d.journal[k(0)] = { emoji: "😊", text: "Slept in, made pancakes and finally finished the book I've been reading for weeks, the ending was so much better than I expected and I cried a little bit on the couch\nThen the cats knocked over the plant." };
  d.journal[k(-3)] = { emoji: "🥱", text: "Long shift. Too tired to write much." };
  d.journal[k(-6)] = { emoji: "🍄", text: "Rainy and cosy. Tea, blanket, the cats on my lap all afternoon." };
  d.journal[k(-40)] = { emoji: "🌸", text: "First day of the new routine." };
  const at = (n, hr, mi) => { const x = addDays(new Date(), n); x.setHours(hr, mi, 0, 0); return +x; };
  d.fed[k(0)] = { morning: { by: "Christian", at: at(0, 8, 14) } };
  for (let i = 1; i < 6; i++) d.fed[k(-i)] = { morning: { by: i % 2 ? "Justus" : "Christian", at: at(-i, 7, 40 + i) }, ...(i !== 3 ? { night: { by: i % 2 ? "Christian" : "Justus", at: at(-i, 20, 10 + i * 3) } } : {}) };
  return d;
}

/* ---------------- Staying up to date ----------------
   The service worker already gives her the newest files whenever ShlimpNote is opened.
   This notices a newer version while the app stays open in the background. */
const Updates = (() => {
  const FILES = ["index.html", "app.js", "style.css", "scene.js"];
  const sig = async () => (await Promise.all(FILES.map((f) => fetch(f, { cache: "no-cache" }).then((r) => (r.ok ? r.text() : ""))))).join("\u0000");
  let first = null;
  const ready = () => { if (!first && navigator.onLine && location.protocol !== "file:") first = sig().catch(() => null); };
  ready();
  async function newer() {
    if (!navigator.onLine || !first) { ready(); return false; }
    try { const [a, b] = await Promise.all([first, sig()]); return !!a && !!b && a !== b; } catch (e) { return false; }
  }
  return { newer };
})();

/* ---------------- PIN lock ----------------
   His ask (2026-11-11): a 4-digit PIN, asked every time ShlimpNote opens and again after
   5 minutes away. She must make one the first time (no skipping); one PIN for her phone
   and computer — it travels with her synced data as S.lock = "salt:hash" (one string, so
   the merge can never mix two PINs). Only a salted PBKDF2 hash is kept, never the PIN.
   The lock is a full screen in the page itself (no pop-up). Change it on "Your devices";
   "Forgot it?" lets her make a new one with this device's connect code. ?demo skips it. */
const Lock = (() => {
  const AWAY = 5 * 60 * 1000;
  const el = $("#lock");
  let mode = "enter", typed = "", first = "", from = null, hiddenAt = 0, who = "justus";
  const slot = (w) => (w === "christian" ? "lock2" : "lock");
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  async function hash(pin, salt) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
    return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 150000 }, k, 256));
  }
  async function matches(pin, w = "justus") {
    const [salt, h] = String(S[slot(w)] || "").split(":");
    return !!salt && (await hash(pin, salt)) === h;
  }
  // Whose PIN was typed: that decides which ShlimpNote opens (his ask, 2026-11-18).
  async function whose(pin) {
    for (const w of ["justus", "christian"]) if (await matches(pin, w)) return w;
    return null;
  }
  async function setPin(pin, w) {
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    S[slot(w)] = salt + ":" + (await hash(pin, salt));
    save(true);
  }
  const TEXT = {
    wait: ["Getting ready…", ""],
    who: ["Who are you?", "Pick your name, then type your PIN."],
    enter: ["Enter your PIN", ""],
    make: ["Make a PIN", "Pick 4 numbers. You'll type them each time you open ShlimpNote, on your phone and computer."],
    again: ["Type it again", "Just to be sure."],
    old: ["Your PIN now", "Type the PIN you use now, then pick a new one."],
  };
  function draw(msg = "") {
    let [title, sub] = TEXT[mode];
    if (who !== profile && (mode === "make" || mode === "again")) title = mode === "make" ? `Make ${NAMES[who]}'s PIN` : "Type it again";
    if (mode === "enter" && known() === who && NAMES[who]) title = `Hi ${NAMES[who]}! Enter your PIN`;
    if (who !== profile && mode === "old") { title = "Type a PIN"; sub = `Your PIN or ${NAMES[who]}'s, then pick ${NAMES[who]}'s new one.`; }
    $("[data-title]", el).textContent = title;
    $("[data-sub]", el).textContent = msg || sub;
    $("[data-sub]", el).classList.toggle("warn", !!msg);
    el.querySelectorAll(".pin-dot").forEach((d, i) => d.classList.toggle("on", i < typed.length));
    $("[data-pad]", el).hidden = mode === "wait";
    $("[data-forgot]", el).hidden = mode !== "enter";
    $("[data-pick]", el).hidden = mode !== "who";
    $("[data-notyou]", el).hidden = mode !== "enter";
    $(".pin-dots", el).hidden = mode === "who";
    if (mode === "who") $("[data-pad]", el).hidden = true;
    $("[data-reset]", el).hidden = true;
    $("[data-who]", el).hidden = true;
    $("[data-cancel]", el).hidden = !from;
  }
  function show(m, back = null, w = profile) {
    mode = m; typed = ""; first = ""; from = back; who = w;
    document.documentElement.classList.add("locked");
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    el.hidden = false;
    draw();
    if (window.Squish) Squish.breathe(el);
  }
  function open() {
    document.documentElement.classList.remove("locked");
    el.hidden = true;
    if (from) { const back = from; from = null; go(back); }
  }
  function wobble() {
    if (window.Squish) el.querySelectorAll(".pin-dot").forEach((d) => Squish.push(d, 1.4, false));
  }
  async function done() {
    const pin = typed; typed = "";
    if (mode === "enter") {
      const w = await whose(pin);
      if (w) { remember(w); open(); if (w !== profile) setProfile(w); } else { wobble(); draw("That's not it — try again"); }
    } else if (mode === "old") {
      if ((await matches(pin, who)) || (await matches(pin, profile))) { mode = "make"; draw(); } else { wobble(); draw("That's not it — try again"); }
    } else if (mode === "make") {
      first = pin; mode = "again"; draw();
    } else if (mode === "again") {
      if (pin === first) {
        await setPin(pin, who);
        const w = who, fresh = !from; if (fresh) remember(w); open();
        if (fresh && w !== profile) setProfile(w); // a new PIN made on the lock screen opens that person's ShlimpNote
      }
      else { mode = "make"; first = ""; wobble(); draw("Those didn't match — pick 4 numbers again"); }
    }
  }
  function key(k) {
    if (mode === "wait") return;
    if (k === "back") typed = typed.slice(0, -1);
    else if (typed.length < 4) typed += k;
    draw();
    if (typed.length === 4) setTimeout(done, 160);   // let the 4th dot fill in first
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]"); if (b) return key(b.dataset.k);
    if (e.target.closest("[data-cancel]")) { const back = from; from = null; document.documentElement.classList.remove("locked"); el.hidden = true; go(back); return; }
    const pk = e.target.closest("[data-who-is]"); if (pk) return picked(pk.dataset.whoIs);
    if (e.target.closest("[data-notyou]")) return show("who");
    const nw = e.target.closest("[data-new]"); if (nw) return show("make", null, nw.dataset.new);
    if (e.target.closest("[data-forgot]")) { $("[data-reset]", el).hidden = false; $("[data-forgot]", el).hidden = true; $("[data-reset] input", el).focus(); }
  });
  const reset = () => {
    const f = $("[data-reset] input", el), code = f.value.trim();
    if (code && code === deviceKey()) { f.value = ""; $("[data-reset]", el).hidden = true; $("[data-who]", el).hidden = false; }
    else draw(deviceKey() ? "That's not this device's connect code" : "This device isn't connected — ask for a new connect code to make a new PIN");
  };
  $("[data-reset] button", el).addEventListener("click", reset);
  $("[data-reset] input", el).addEventListener("keydown", (e) => { if (e.key === "Enter") reset(); });
  document.addEventListener("keydown", (e) => {
    if (el.hidden || (e.target.matches && e.target.matches("input"))) return;
    if (/^[0-9]$/.test(e.key)) key(e.key);
    else if (e.key === "Backspace") key("back");
    else if (e.key === "Escape" && from) $("[data-cancel]", el).click();
  });
  document.addEventListener("visibilitychange", async () => {
    if (DEMO || !S.lock) return;
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); save(true); }
    else if (hiddenAt && Date.now() - hiddenAt >= AWAY && el.hidden) {
      show("enter");
      // An app left open on her phone never reloads by itself, so check for a new version
      // while the lock is up anyway, and reload into it (his ask: she always gets the newest).
      if (await Updates.newer()) { save(true); location.reload(); }
    } else if (document.visibilityState === "visible") quietUpdate();
  });
  // His ask (2026-11-12): "make sure that [she] has this version when she opens her phone".
  // Coming back after a short break, or every 10 minutes while it's open, a newer version
  // is loaded straight away — without asking for the PIN again (she was already in), and
  // never while she's typing.
  const RESUME = "shlimpnote.resume";
  async function quietUpdate() {
    if (DEMO || !el.hidden || document.visibilityState !== "visible") return;
    const a = document.activeElement;
    if (a && a.matches("textarea, input")) return;
    if (!(await Updates.newer())) return;
    save(true);
    try { sessionStorage.setItem(RESUME, String(Date.now())); } catch (e) { /* then she types her PIN once */ }
    location.reload();
  }
  setInterval(quietUpdate, 10 * 60 * 1000);
  // His ask (2026-11-18): a new device first asks who you are, then for that person's PIN —
  // or, if that person has no PIN yet, has them make one. The device remembers who it is.
  const WHO = "shlimpnote.who";
  const remember = (w) => { try { localStorage.setItem(WHO, w); } catch (e) { /* asks again next time */ } };
  const known = () => { try { return localStorage.getItem(WHO); } catch (e) { return null; } };
  async function picked(w) {
    remember(w);
    if (!S[slot(w)] && deviceKey() && navigator.onLine) {
      show("wait", null, w); // their PIN may be on another device
      await Promise.race([syncNow(), new Promise((r) => setTimeout(r, 8000))]);
    }
    if (w !== profile) setProfile(w);
    show(S[slot(w)] ? "enter" : "make", null, w);
  }
  async function start() {
    if (DEMO) { document.documentElement.classList.remove("locked"); return; }
    let resumed = 0;
    try { resumed = +sessionStorage.getItem(RESUME) || 0; sessionStorage.removeItem(RESUME); } catch (e) { /* none */ }
    if (S.lock && Date.now() - resumed < 15000) { document.documentElement.classList.remove("locked"); el.hidden = true; return; }
    const w = known() || (S.lock ? profile : null); // a device that already had a PIN skips "Who are you?"
    if (!w) return show("who");
    if (S[slot(w)]) return show("enter", null, w);
    picked(w);
  }
  // Changing a PIN: ask for the old one first, unless that person has none yet.
  return { start, change: (w = profile) => show(S[slot(w)] ? "old" : "make", current, w) };
})();

/* ---------------- Start ---------------- */
document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); });
resetRepeats();
drawNav();
render();
drawSync();
if (!deviceKey()) seedDaily(); // not connected: no other device to wait for
sendRequests();
Lock.start().then(() => syncNow());
window.addEventListener("online", () => { sendRequests(); syncNow(); });
// Coming back to the app on a new day: refresh Today so ticks and chores are for the right day.
let lastDay = dayKey();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") syncNow();
  if (document.visibilityState === "visible" && dayKey() !== lastDay) { lastDay = dayKey(); resetRepeats(); refresh(); }
});

// Keep the app up to date: the service worker always fetches the newest version from GitHub when online.
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

/* ---------------- Squish ----------------
   His ask (2026-11-10): clicking squeezes things, they bounce and jiggle, and clicking
   again never restarts the animation — every click just adds a push to a spring that is
   already moving, so repeated clicks blend smoothly. Soft rings ripple out from the click
   and give nearby things a little wobble as the ripple passes them. */
window.Squish = (() => {
  const SEL = "button, .card, .item, .dose, .day, .brand img, .side-row, .bar, .feel, .j-emoji";
  const NEAR = ".card, .item, .dose, .day, .nav-item, .chip, .check, .side-row, .btn, .link, .ask, .brand img";
  const springs = new Map(); // element -> its spring
  let raf = 0, last = 0;
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // On her phone ("laggy ... makes it hot", 2026-11-11) a tap still squishes and sends
  // out one soft ring, but skips the extra rings and the nudge of everything nearby.
  const PHONE = matchMedia("(max-width: 760px), (hover: none)").matches;

  // A way to find "the same" element again after a page redraw replaces it.
  function keyOf(el) {
    for (const a of ["id", "go", "key"]) if (el.dataset && el.dataset[a]) return `[data-${a}="${CSS.escape(el.dataset[a])}"]`;
    const anc = el.parentElement && el.parentElement.closest("[data-id],[data-go],[data-key]");
    return anc && el.classList[0] ? `${keyOf(anc)} .${el.classList[0]}` : null;
  }
  function spring(el) {
    let s = springs.get(el);
    if (!s) {
      const r = el.getBoundingClientRect();
      // Small things squish a lot, big cards just a little.
      const amp = Math.max(0.45, Math.min(1.15, 90 / Math.sqrt(Math.max(1, r.width * r.height))));
      s = { u: 1, uv: 0, ut: 1, j: 0, jv: 0, amp, key: keyOf(el), held: false };
      springs.set(el, s);
      el.classList.add("sq");
    }
    return s;
  }
  function run() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } }
  function step(t) {
    const dt = Math.min(0.033, (t - last) / 1000); last = t;
    for (let [el, s] of [...springs]) {
      if (!el.isConnected) {               // redrawn: carry the wobble over to the new copy
        springs.delete(el);
        const n = s.key && document.querySelector(s.key);
        if (!n || springs.has(n)) continue;
        el = n; springs.set(n, s); n.classList.add("sq");
      }
      s.uv += (-420 * (s.u - s.ut) - 19 * s.uv) * dt; s.u += s.uv * dt;   // squeeze
      s.jv += (-260 * s.j - 5.5 * s.jv) * dt; s.j += s.jv * dt;            // jelly wobble (loose, so it jiggles longer)
      s.j = Math.max(-1.3, Math.min(1.3, s.j));
      const w = 0.16 * s.j;
      el.style.transform = `scale(${(s.u * (1 + w)).toFixed(4)}, ${(s.u * (1 - w)).toFixed(4)})`;
      if (!s.held && Math.abs(s.u - 1) < 4e-4 && Math.abs(s.uv) < 4e-3 && Math.abs(s.j) < 1e-3 && Math.abs(s.jv) < 1e-2) {
        el.style.transform = ""; springs.delete(el);
      }
    }
    raf = springs.size ? requestAnimationFrame(step) : 0;
  }
  function push(el, power, hold) {
    const s = spring(el);
    s.jv = Math.max(-40, Math.min(40, s.jv + 11 * power * s.amp));
    if (hold) { s.held = true; s.ut = 1 - 0.14 * s.amp; } else s.uv -= 1.6 * power * s.amp;
    run();
  }
  function ringColour(el) {
    if (el.closest(".day")) return "rgba(156, 163, 234, .55)";
    if (el.closest(".dose")) return "rgba(122, 79, 196, .55)";
    const nav = el.closest(".nav-item"); if (nav) return getComputedStyle($(".nav-dot", nav)).backgroundColor;
    return "rgba(184, 156, 224, .55)";
  }
  function ripple(x, y, size, colour) {
    (PHONE ? [[0, ""]] : [[0, ""], [120, ""], [240, ""], [0, "fill"]]).forEach(([delay, kind], i) => {
      const r = document.createElement("div");
      r.className = "ripple " + kind;
      const d = size + i * 70;
      r.style.cssText = `left:${x}px;top:${y}px;width:${d}px;height:${d}px;--ring:${colour};animation-delay:${delay}ms`;
      if (delay) r.style.opacity = "0", r.style.animationFillMode = "both";
      r.addEventListener("animationend", () => r.remove());
      document.body.appendChild(r);
    });
  }
  document.addEventListener("pointerdown", (e) => {
    if (calm() || e.button > 0) return;
    if (e.target.closest("input, textarea, .ripple")) return;
    const hit = e.target.closest(SEL) || e.target.closest(".nav-item, .ask");
    if (!hit) return;
    // The thing pressed squeezes; the things it sits inside wobble a little.
    const chain = [];
    for (let n = hit; n && chain.length < 3; n = n.parentElement && n.parentElement.closest(SEL)) chain.push(n);
    chain.forEach((n, i) => push(n, [1, 0.45, 0.2][i], i === 0));
    const r = hit.getBoundingClientRect();
    const size = Math.min(420, Math.max(r.width, r.height) + 110);
    ripple(e.clientX, e.clientY, size, ringColour(hit));
    // The ripple nudges what's around it as it passes.
    if (PHONE) return;
    const R = size * 0.9 + 120;
    for (const n of document.querySelectorAll(NEAR)) {
      if (chain.includes(n) || n.contains(hit)) continue;
      const b = n.getBoundingClientRect();
      if (b.bottom < 0 || b.top > innerHeight || !b.width) continue;
      const dx = Math.max(b.left - e.clientX, 0, e.clientX - b.right), dy = Math.max(b.top - e.clientY, 0, e.clientY - b.bottom);
      const d = Math.hypot(dx, dy);
      if (d < R) setTimeout(() => n.isConnected && push(n, 0.8 * (1 - d / R), false), d * 1.5);
    }
  }, { passive: true });
  const release = () => {
    for (const s of springs.values()) if (s.held) { s.held = false; s.ut = 1; s.uv += 2.5 * s.amp; s.jv -= 9 * s.amp; }
    run();
  };
  document.addEventListener("pointerup", release);
  document.addEventListener("pointercancel", release);
  window.addEventListener("blur", release);
  // Hovering gives things a little wobble.
  document.addEventListener("pointerover", (e) => {
    if (calm() || e.pointerType === "touch") return;
    const n = e.target.closest(".btn, .link, .chip, .check, .nav-item, .day, .dose, .ask, .x, .brand img, .side-row");
    if (!n || (e.relatedTarget && n.contains(e.relatedTarget))) return;
    push(n, 0.35, false);
  });
  // Scrolling sloshes the cards like jelly in a bowl.
  let lastSlosh = 0;
  document.addEventListener("wheel", (e) => {
    if (calm() || performance.now() - lastSlosh < 70) return;
    lastSlosh = performance.now();
    const p = Math.max(-0.7, Math.min(0.7, e.deltaY / 250));
    for (const n of document.querySelectorAll("#page .card")) {
      const b = n.getBoundingClientRect();
      if (b.bottom > 0 && b.top < innerHeight) push(n, p, false);
    }
  }, { passive: true });
  // A freshly opened page pops in with a boing, one card after another.
  function pop(root) {
    if (calm()) return;
    [...root.querySelectorAll(".card, .item, .day, .side-row")].slice(0, PHONE ? 8 : 60).forEach((n, i) => {
      const s = spring(n);
      s.u = 0.82; s.uv = 0; s.j = -0.6; s.jv = 4;
      n.style.transform = "scale(.82)";
      setTimeout(run, 0);
      if (i) { s.u = 0.82; s.ut = 0.82; setTimeout(() => { s.ut = 1; run(); }, Math.min(i * 28, 420)); }
    });
    run();
  }
  // Everything breathes a tiny bit on its own, each at its own pace.
  function breathe(root) {
    root.querySelectorAll(".card, .nav-dot, .check, .day, .btn, .link, .chip, .dose, .feel, .nav-item, .ask, .side-row, .j-emoji, .x").forEach((n) => {
      if (n.dataset.goo) return;                       // keep its pace across redraws of the same element
      n.dataset.goo = 1;
      n.style.animationDelay = (-Math.random() * 12).toFixed(2) + "s";
      n.style.setProperty("--md", (5.5 + Math.random() * 6).toFixed(2) + "s");
    });
  }
  return { push, pop, breathe };
})();
