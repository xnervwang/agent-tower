// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page has around its log and message box, as Codex's own page has it:
 *
 *   the header     the conversation's title, which opens Recent chats, then Chat actions (Rename, Copy › Copy deeplink /
 *                  Copy as Markdown / Copy working directory, Archive), Recent chats, Settings (Codex settings, Keyboard
 *                  shortcuts) and New chat. A sub-agent's page whose parent names its agent path ('parent' message,
 *                  `parent.agentName`) is headed as Codex's is, in one line: a back arrow, the sub-agent's dot
 *                  (codex-dots.js) and that name, which open the conversation that started it; the line chat.js draws
 *                  over the log for it then stays hidden
 *   a reply's …    Branch in new chat and Hook stats; the copies are the header's
 *   the meter      a click compacts the conversation; the box it opens on hover is Codex's: the model and the share in
 *                  use, a bar across the window with a mark where Codex compacts, a row per figure with where the window
 *                  comes from, this conversation's tokens, what the work plan has added, and "Click to compact now."
 *   the box        the placeholder Codex writes, the plan switch only while plan mode is on, the approval mode's menu
 *                  with its question and Learn more and its hover "Change permissions", Work locally over the box, IDE
 *                  context only while it is on, a click turning it off and /ide (in Codex's words) on again, with its
 *                  two-line hover; on a narrow page the approval mode only its icon, and on a
 *                  narrower one the model and IDE context only theirs too (codex-chrome.css), as Codex's composer;
 *                  the model named as "5.5 Medium" with the effort on a slider (the efforts Codex's model controls
 *                  offer, and the one in use; the arrow keys go on stepping) and Codex's hover ("Select model" or
 *                  "Select effort", Ctrl+Shift+M), Ctrl+Shift+M for the model popup; a
 *                  model Codex does not list named "Custom Medium" after the effort Codex runs the conversation with,
 *                  which the host sends ('cxChromeEffort'), and that effort on the slider; Reset to default in the
 *                  slider's corner while the choice is explicit, Codex's default slider and model as the host sends
 *                  them ('cxChromeDefault'); while the model and effort are a pair of that slider and the choice is not
 *                  explicit, the slider is that one's pairs, as on Codex's page
 *   the info box   Thread first, before the title
 *   slash menu     Compact says how full the context is, Branch chat and MCP open their own lists
 *
 * The host's side is chat/src/host/codex-chrome.js. The page loads this file as window.CodexChrome; chat.js creates it
 * for a Codex page only and calls it where it draws these. The logic that needs no DOM is exported for the tests.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  /* The page loads this file before Agent Tower's kit and the ring's file, whose formats it uses: it reads them when
     it first needs them. */
  const api = factory(node ? () => require('./kit.js') : () => root.agentTowerKit, node ? () => require('./context-ring.js') : () => root.ChatRing);
  if (node) module.exports = api;
  else root.CodexChrome = api;
}(typeof self !== 'undefined' ? self : this, (kitOf, ringOf) => {
  const kfmt = (n) => { const k = kitOf(); return k && typeof k.kfmt === 'function' ? k.kfmt(n) : String(Math.round(n)); };
  const pct = (n, of) => { const k = kitOf(); return k && typeof k.pct === 'function' ? k.pct(n, of) : ''; };
  const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);

  /* Codex's names for its efforts, as its composer writes them after the model. */
  const EFFORT_NAMES = Object.freeze({ none: 'None', minimal: 'Minimal', low: 'Light', medium: 'Medium', high: 'High', xhigh: 'Extra High',
    max: 'Max', ultra: 'Ultra', persistent: 'Persistent' });
  const effortName = (v) => EFFORT_NAMES[String(v || '').toLowerCase()] || (v ? String(v).charAt(0).toUpperCase() + String(v).slice(1) : '');

  /* A model's name as Codex's composer writes it, without its GPT prefix: "GPT-5.6-Sol" as "5.6 Sol", "GPT-5.5" as "5.5";
     each part after a dash starts with a capital, a GPT model's parts joined by spaces after its number; a name not
     starting with GPT as it is. */
  function shortName(name) {
    const n = String(name || '');
    if (!n.trimStart().toLowerCase().startsWith('gpt')) return n;
    const join = /^gpt-\d/i.test(n.trimStart()) ? ' ' : '-';
    const out = n.split(/(\s+)/).map((w) => (!w.trim().length ? w : w.split('-').map((p, i) => (p.toLowerCase() === 'gpt' ? 'GPT' : p.toLowerCase() === 'oai' ? 'OAI'
      : i > 0 && p.length ? `${p[0].toUpperCase()}${p.slice(1)}` : p)).join(join).replace(/^GPT (?=\d)/, 'GPT-'))).join('');
    return out.replace(/^GPT-/i, '');
  }
  /* The model as Codex's composer names it: a model Codex lists by its name (shortName), and one Codex does not list
     (configured in config.toml) as Custom. */
  function modelShort(id, known) {
    const bare = String(id || '').split('/').pop();
    if (!known) return bare ? 'Custom' : '';
    return shortName((known && known.name) || bare);
  }
  /* The model pill's two words: the model, then the effort's name ('' without one). */
  const modelWords = (id, known, effort) => ({ model: modelShort(id, known), effort: effort ? effortName(effort) : '' });

  /* The efforts Codex's composer offers a model it does not list, and of those the ones its slider shows by default. */
  const GIVEN_EFFORTS = Object.freeze(['minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
  const SHOWN_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh']);
  /* The effort of a model Codex does not list, as the page's effort option ({ values, value, name, fixed, given }), from
     the one Codex runs the conversation with: one of GIVEN_EFFORTS as it is, another as Medium, which Codex's composer
     falls back on; the slider has SHOWN_EFFORTS and that one. Null for a listed model, or with no effort. The
     conversation's options have no effort to set, so a pick on its slider goes to the host as 'cxChromeEffortPick'. */
  function givenOption(effort, known) {
    const e = typeof effort === 'string' ? effort.trim().toLowerCase() : '';
    if (known || !e) return null;
    const value = GIVEN_EFFORTS.includes(e) ? e : 'medium';
    const values = GIVEN_EFFORTS.filter((v) => SHOWN_EFFORTS.includes(v) || v === value).map((v) => ({ value: v, name: effortName(v) }));
    return { values, value, name: effortName(value), fixed: '', given: true };
  }

  /* The efforts Codex knows, lowest first, and those its model controls offer by default: a model's slider has those
     it offers and the effort in use, so Max only while it is the one in use. */
  const EFFORT_ORDER = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']);
  const OFFERED_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'ultra', 'persistent']);
  const offeredOf = (efforts, effort) => (Array.isArray(efforts) ? efforts : []).filter((v) => typeof v === 'string' && v && (OFFERED_EFFORTS.includes(v) || v === effort));
  /*
   * The effort a model picked from the list runs at, as Codex's composer picks it (a conversation's engine does the same,
   * src/engines/codex/effort-pick.js): the effort the composer shows, Medium for one the model in use does not offer,
   * stays when the new model offers it among OFFERED_EFFORTS, else the new model's default among them, else the first
   * of them, else its default; Persistent stands for the highest the new model has. `from` and `to` are models of the
   * list ({ efforts, defaultEffort }), `from` null for one Codex does not list.
   */
  function pickEffort({ from = null, effort = '', to = null } = {}) {
    if (!to) return String(effort || '');
    const known = (list) => (Array.isArray(list) ? list : []).filter((v) => EFFORT_ORDER.includes(v));
    const def = typeof to.defaultEffort === 'string' ? to.defaultEffort : '';
    const efforts = known(to.efforts);
    const was = effort || (from && from.defaultEffort) || '';
    let want = (from ? known(from.efforts) : GIVEN_EFFORTS).includes(was) ? was : 'medium';
    if (want === 'persistent') want = [...EFFORT_ORDER].reverse().find((v) => efforts.includes(v)) || want;
    const offered = efforts.filter((v) => OFFERED_EFFORTS.includes(v));
    if (offered.includes(want)) return want;
    if (offered.includes(def)) return def;
    return offered[0] || def;
  }

  /*
   * The effort box's Reset to default, as Codex's composer has it. Codex's default slider is a set of model and effort
   * pairs: 5.6 Terra Light and 5.6 Sol from Light to Ultra, else 5.6 Terra from Light to Extra High, each kept only
   * where Codex lists the model with that effort, and the set only with three pairs or more; without one there is
   * nothing to reset to. The choice is explicit, and the box has the button, while the conversation's model and effort
   * are no pair of the set or a model was picked from the list in this page; the button goes to the pair of the model
   * Codex marks as its default at its default effort, else the Sol pair of that effort, else Sol Medium, else any Sol
   * pair, else any Medium, else the set's first.
   */
  const SOL_SET = Object.freeze([['gpt-5.6-terra', 'low'], ['gpt-5.6-sol', 'low'], ['gpt-5.6-sol', 'medium'], ['gpt-5.6-sol', 'high'], ['gpt-5.6-sol', 'xhigh'], ['gpt-5.6-sol', 'ultra']]);
  const TERRA_SET = Object.freeze([['gpt-5.6-terra', 'low'], ['gpt-5.6-terra', 'medium'], ['gpt-5.6-terra', 'high'], ['gpt-5.6-terra', 'xhigh']]);
  const SOL = /(?:^|[-_.])sol(?:$|[-_.])/i;
  const slugOf = (id) => String(id || '').replace(/^codex\//, '');
  /* The default set from the models Codex lists ([{ id, efforts }]), as "model:effort" ids. */
  function defaultSet(models) {
    const list = Array.isArray(models) ? models.filter((m) => m && m.id) : [];
    const keep = (set) => set.filter(([model, effort]) => list.some((m) => slugOf(m.id) === model && Array.isArray(m.efforts) && m.efforts.includes(effort)))
      .map(([model, effort]) => `${model}:${effort}`);
    const sol = keep(SOL_SET);
    if (sol.length >= 3) return sol;
    const terra = keep(TERRA_SET);
    return terra.length >= 3 ? terra : [];
  }
  /* The pair Reset to default goes to, as { model, effort }, from the set and Codex's default model and effort; null
     without a set. */
  function resetTarget(set, def) {
    const ids = Array.isArray(set) ? set : [];
    if (!ids.length) return null;
    const want = def && def.model ? `${slugOf(def.model)}:${def.effort || ''}` : '';
    const effortOf = (id) => id.slice(id.lastIndexOf(':') + 1);
    const modelOf = (id) => id.slice(0, id.lastIndexOf(':'));
    const wantEffort = want ? effortOf(want) : '';
    const id = ids.find((x) => x === want) || ids.find((x) => SOL.test(modelOf(x)) && effortOf(x) === wantEffort)
      || ids.find((x) => SOL.test(modelOf(x)) && effortOf(x) === 'medium') || ids.find((x) => SOL.test(modelOf(x)))
      || ids.find((x) => effortOf(x) === 'medium') || ids[0];
    return { model: modelOf(id), effort: effortOf(id) };
  }
  /* Whether the box has Reset to default: a set to go back to, and the model and effort no pair of it or a model
     picked from the list. */
  function resetShown(set, { model = '', effort = '', picked = false } = {}) {
    const ids = Array.isArray(set) ? set : [];
    if (!ids.length) return false;
    return picked || !ids.includes(`${slugOf(model)}:${effort}`);
  }
  const RESET_WORDS = 'Reset to default';
  /*
   * The slider the effort box draws, as Codex's composer picks it: while the model and effort are a pair of the default
   * set and no model was picked from the list, the set's pairs, each named by its model and effort ("5.6 Sol Light",
   * the model by the name Codex gives it in `names`); otherwise the model's own efforts (`efforts`) that the model
   * controls offer (OFFERED_EFFORTS), with the one in use.
   *   { kind: 'default' | 'model', stops: [{ model, effort, name }], at }
   */
  function sliderOf({ set = [], names = {}, model = '', effort = '', picked = false, efforts = [] } = {}) {
    const ids = Array.isArray(set) ? set.filter((x) => typeof x === 'string' && x.includes(':')) : [];
    const slug = slugOf(model);
    const named = names && typeof names === 'object' ? names : {};
    if (!picked && ids.includes(`${slug}:${effort}`)) {
      const stops = ids.map((id) => {
        const m = id.slice(0, id.lastIndexOf(':')), e = id.slice(id.lastIndexOf(':') + 1);
        return { model: m, effort: e, name: `${shortName(named[m] || m)} ${effortName(e)}` };
      });
      return { kind: 'default', stops, at: ids.indexOf(`${slug}:${effort}`) };
    }
    const list = offeredOf(efforts, effort);
    return { kind: 'model', stops: list.map((v) => ({ model: slug, effort: v, name: effortName(v) })), at: Math.max(0, list.indexOf(effort)) };
  }

  /*
   * Persistent as Codex's slider draws it, apart from the track: of a model's slider `s` (sliderOf), { track, persistent,
   * on, at }: the stops of the track (all but Persistent), Persistent's stop or null, whether it is `effort`, and the
   * track's stop in use (its last while Persistent is). Codex's default slider has no Persistent.
   */
  function persistentApart(s, effort) {
    const stops = s && Array.isArray(s.stops) ? s.stops : [];
    if (!s || s.kind !== 'model') return { track: stops, persistent: null, on: false, at: s ? s.at : 0 };
    const persistent = stops.find((x) => x && x.effort === 'persistent') || null;
    const track = stops.filter((x) => x && x.effort !== 'persistent');
    const on = !!persistent && effort === 'persistent';
    return { track, persistent, on, at: on ? Math.max(0, track.length - 1) : Math.max(0, track.findIndex((x) => x.effort === effort)) };
  }
  /* Where a second click on Persistent goes, as on Codex's slider: the effort it was picked from while the track has it,
     else the track's last stop. */
  function persistentBack(track, from) {
    const list = Array.isArray(track) ? track : [];
    return list.find((x) => x && x.effort === from) || list[list.length - 1] || null;
  }
  /* Codex's infinity mark on Persistent's button. */
  const PERSISTENT_MARK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 8c-1.2-1.6-2.3-2.6-3.6-2.6a2.6 2.6 0 0 0 0 5.2C5.7 10.6 6.8 9.6 8 8zm0 0c1.2 1.6 2.3 2.6 3.6 2.6a2.6 2.6 0 0 0 0-5.2C10.3 5.4 9.2 6.4 8 8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* What sets the compaction point, in the words of the meter's own box (context-ring.js). */
  const sourceOf = (key) => { const r = ringOf(); return ((r && r.SOURCES) || { limit: 'model_auto_compact_token_limit in config.toml', window: "90% of the model's full window" })[key] || ''; };

  /*
   * The box over the meter, for a head (view-model.js head()) with a compaction point and a window; null without them,
   * where the page keeps its own box. `effort` is the conversation's effort ('' for none), `plan` what the work plan has
   * added to the context in the information box's words, `compact` whether a click on the meter compacts.
   *   { who, figures, share, mark, rows: [{ kind: 'row' | 'note' | 'head' | 'plan' | 'foot', name?, value?, share?, dim?, text? }] }
   */
  function meterModel(h, { effort = '', plan = '', compact = false } = {}) {
    const at = h ? num(h.compactAt) : 0;
    const window = h ? num(h.contextWindow) : 0;
    if (!at || !window) return null;
    const used = num(h.contextUsed);
    const share = Math.max(0, Math.min(100, (100 * used) / window));
    const model = h.model ? h.model.short || h.model.name || h.model.id || '' : '';
    /* The box's head names the model as Codex does, by its whole id without the provider before a slash. */
    const named = h.model ? String(h.model.id || h.model.name || '').split('/').pop() : '';
    const rows = [{ kind: 'row', name: 'Context window', value: kfmt(window) }];
    const ring = ringOf();
    const from = ring && typeof ring.windowNote === 'function' ? ring.windowNote(h.windowFrom, model) : '';
    if (from) rows.push({ kind: 'note', text: from });
    const free = Math.max(0, window - used);
    rows.push({ kind: 'row', name: 'In context', value: kfmt(used), share: pct(used, window) },
      { kind: 'row', name: 'Free', value: kfmt(free), share: pct(free, window), dim: true },
      { kind: 'row', name: 'Auto-compact at', value: kfmt(at), share: pct(at, window) },
      { kind: 'note', text: [used < at ? `${kfmt(at - used)} to go` : 'reached', sourceOf(h.compactSource)].filter(Boolean).join(' · ') });
    const t = h.totals;
    if (t && typeof t === 'object') {
      rows.push({ kind: 'head', text: 'This conversation' }, { kind: 'row', name: 'Input', value: kfmt(num(t.input)) },
        { kind: 'row', name: 'Cached input', value: kfmt(num(t.cacheRead)), dim: true }, { kind: 'row', name: 'Output', value: kfmt(num(t.output)) },
        { kind: 'row', name: 'Reasoning', value: kfmt(num(t.reasoning)), dim: true }, { kind: 'row', name: 'Total', value: kfmt(num(t.total)) });
    }
    if (typeof plan === 'string' && plan.trim()) rows.push({ kind: 'plan', text: `Work plan: ${plan.trim()}` });
    if (compact) rows.push({ kind: 'foot', text: 'Click to compact now.' });
    return {
      who: [named || model, typeof effort === 'string' ? effort : ''].filter(Boolean).join(' '),
      figures: `${kfmt(used)} / ${kfmt(window)} tokens (${Math.round(share)}%)`,
      share,
      mark: Math.min(100, (100 * at) / window),
      rows,
    };
  }

  /* What a click on the meter does: compact while no turn runs, else say why it does not. */
  const COMPACT_BUSY = 'Compact is disabled while a chat is in progress';
  const meterClick = (status) => (status === 'idle' ? 'compact' : 'busy');

  /* The information box's rows as Codex's own box has them: the conversation's id first, named Thread, then the rest. */
  function infoRows(rows) {
    const list = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.label === 'string');
    const thread = list.find((r) => r.label === 'Session' || r.label === 'Thread');
    if (!thread) return list;
    return [{ ...thread, label: 'Thread' }, ...list.filter((r) => r !== thread)];
  }

  /* The rows of a reply's … menu, from the page's (media/chat.js copyMenuRows): Branch in new chat, while the
     conversation can branch, greyed while this reply cannot; and Hook stats when the turn ran hooks. */
  function replyRows(rows, { branch = false, branchable = false } = {}) {
    const out = [];
    if (branch) out.push({ id: 'branch', label: 'Branch in new chat', title: 'A new conversation with everything up to this reply', icon: 'repo-forked', disabled: !branchable });
    for (const r of Array.isArray(rows) ? rows : []) if (r && r.id === 'hooks') out.push(r);
    return out;
  }

  /* The header's Chat actions: Rename and Archive where the page has those commands, and the copies. */
  function chatActions({ rename = false, archive = false, cwd = false, link = true } = {}) {
    const copy = [
      ...(link ? [{ id: 'deeplink', label: 'Copy deeplink', icon: 'copy' }] : []),
      { id: 'markdown', label: 'Copy as Markdown', icon: 'copy' },
      ...(cwd ? [{ id: 'cwd', label: 'Copy working directory', icon: 'copy' }] : []),
    ];
    return [
      ...(rename ? [{ id: 'rename', label: 'Rename', icon: 'edit' }] : []),
      { id: 'copy', label: 'Copy', icon: 'copy', sub: copy },
      ...(archive ? [{ id: 'archive', label: 'Archive', icon: 'archive' }] : []),
    ];
  }
  const SETTINGS_ROWS = Object.freeze([{ id: 'settings', label: 'Codex settings', icon: 'settings-gear' }, { id: 'shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard' }]);
  /* What a sub-agent's page with no message box turns away (create's noBox): text for its box and the focus. */
  const NO_BOX_TAKES = Object.freeze(['draftMessage', 'prefill', 'compose', 'focus']);

  /*
   * The lights that orbit Persistent's band while it is the effort, drawn as Codex's slider draws them: 29 lights, each
   * on an ellipse across the band at its own speed (53 degrees a second give or take 18), and one more on each stop of
   * the track; picked just now, the lights gather onto their ellipses within a few tenths of a second while a glow runs
   * along the stops from right to left, and their speed eases from 0.82 to 0.53 of a second's turn over the next second.
   * None are drawn while the system asks for less motion. orbitSparks(canvas, { joined, stops }) draws them on a canvas
   * laid over the band until the canvas leaves the page; `stops()` gives the stops' places as fractions of the band's
   * width, `joined` is true when Persistent was picked as the box was drawn. Returns a function that stops them.
   */
  const DEG = Math.PI / 180;
  const seeded = (i, k) => { const v = 43758.5453 * Math.sin((i + 1) * 12.9898 + 78.233 * k); return v - Math.floor(v); };
  const SPARKS = Object.freeze(Array.from({ length: 29 }, (_, i) => Object.freeze({ x: seeded(i, 1), y: seeded(i, 2), phase: 360 * seeded(i, 3),
    speed: 53 + 18 * Math.sin(75 * i * DEG), radius: 0.6 + seeded(i, 4) })));
  const SPARK_BAND = 24;
  const lessMotion = (win) => !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  /* Where each light is at `spin` (seconds of turning) with the band `width` wide: [{ x, y, r, alpha }]. `gather` goes
     from 0 to 1 as the lights take to their ellipses, `glowAt` is how far the glow has run in milliseconds. */
  function sparksAt({ width, stops = [], spin = 0, gather = 1, glowAt = Infinity }) {
    const out = [];
    const all = SPARKS.length + stops.length;
    for (let k = 0; k < all; k++) {
      const s = SPARKS[k % SPARKS.length];
      const tick = k >= SPARKS.length ? stops[k - SPARKS.length] : null;
      const home = tick == null ? s.x : tick;
      const turn = tick == null ? spin * s.speed : 180 + spin * (49 + 3 * (k - SPARKS.length));
      const a = (s.phase + turn) * DEG;
      const g = gather ** (0.7 + 0.6 * s.x);
      const across = 0.5 + Math.cos(a) * (0.3 + 0.18 * s.x);
      const lift = Math.sin(a) * (5 + 5 * s.y);
      const glow = Math.max(0, 1 - Math.abs(glowAt - (1 - home) * 300 - 50) / 80);
      out.push({ x: width * (home + (across - home) * g), y: SPARK_BAND / 2 + (tick == null ? (s.y - 0.5) * 16 * (1 - g) : 0) + lift * g,
        r: (tick == null ? s.radius : 1.8) * (1 + glow), alpha: Math.min(1, 3 * gather) * (0.4 + 0.4 * s.y + 0.2 * glow) });
    }
    return out;
  }
  function orbitSparks(canvas, { joined = false, stops = () => [] } = {}) {
    const win = canvas && canvas.ownerDocument && canvas.ownerDocument.defaultView;
    const g = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!win || !g || typeof win.requestAnimationFrame !== 'function' || lessMotion(win)) return () => {};
    let frame = 0;
    let last = 0;
    let since = joined ? null : -Infinity;
    let gather = joined ? 0 : 1;
    let spin = 0;
    let width = 0;
    let at = [];
    const tick = (now) => {
      frame = 0;
      if (!canvas.isConnected) return;
      const box = canvas.getBoundingClientRect();
      if (box.width !== width || !at.length) {
        width = box.width;
        const ratio = Math.min(2, win.devicePixelRatio || 1);
        canvas.width = Math.ceil(width * ratio);
        canvas.height = SPARK_BAND * ratio;
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        at = stops();
      }
      const step = last ? Math.max(0, Math.min(50, now - last)) : 0;
      last = now;
      if (since === null) since = now;
      const joinedFor = now - since;
      gather = 1 + (gather - 1) * Math.exp(-step / 90);
      const settle = Math.max(0, Math.min(1, (0.82 * joinedFor - 620) / 440));
      spin += 0.82 * (step / 1000) * (1 - 0.35 * settle);
      g.clearRect(0, 0, width, SPARK_BAND);
      g.fillStyle = '#fff';
      for (const p of sparksAt({ width, stops: at, spin, gather, glowAt: 0.82 * joinedFor })) {
        g.globalAlpha = p.alpha;
        g.beginPath();
        g.arc(p.x, p.y, p.r, 0, 2 * Math.PI);
        g.fill();
      }
      frame = win.requestAnimationFrame(tick);
    };
    frame = win.requestAnimationFrame(tick);
    return () => { if (frame) win.cancelAnimationFrame(frame); frame = 0; };
  }
  /* The places of a slider's stops across its row, as fractions of the row's width, for the lights on them. */
  function stopPlaces(row) {
    const r = row.getBoundingClientRect();
    if (!r.width) return [];
    return [...row.querySelectorAll('.cx-effort-stop, .home-effort-stop')].map((b) => { const s = b.getBoundingClientRect(); return (s.left + s.width / 2 - r.left) / r.width; });
  }
  /* Whether an effort stop is Codex's Ultra, which its slider highlights: the title in the theme's chart purple, the
     track filled with Codex's blue to purple, its stops faded out. */
  const isMax = (effort) => String(effort || '').toLowerCase() === 'ultra';
  /* Where along its track a slider's stop goes, `f` from 0 (the first) to 1 (the last), as a CSS left: Codex's slider
     puts its first and last stops STOP_INSET pixels inside the track's ends, so that its 28px knob sits on the track. The
     fill ends at the same place, under the knob. */
  const STOP_INSET = 13;
  const stopPlace = (f) => `calc(${STOP_INSET}px + (100% - ${2 * STOP_INSET}px) * ${Math.round(Math.max(0, Math.min(1, Number(f) || 0)) * 10000) / 10000})`;

  /*
   * The header of a sub-agent's page, from the page's 'parent' message ({ parent: { id, title, agentName?, nickname?,
   * ownTitle? }, open }), as Codex's page heads it: a back button to the conversation that started it, then, while the
   * conversation that started it lists the sub-agent, the sub-agent's dot and name (its agent path's, else its
   * nickname); once it does not (listed() false: its last turn was stopped or failed and it is not running), its own
   * title and after it the dot and its nickname. Codex keeps no title for such a sub-agent, so its own title is the
   * first message of the conversation that started it (`ownTitle`, cut as Codex cuts it). Null for a page that is no
   * sub-agent's, which keeps its title.
   */
  const clip = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  function childHead(m) {
    const p = m && m.parent && typeof m.parent === 'object' ? m.parent : null;
    if (!p || typeof p.id !== 'string' || !p.id) return null;
    const title = clip(p.title);
    return { name: clip(p.agentName) || clip(p.nickname), nickname: clip(p.nickname), ownTitle: clip(p.ownTitle) || title, open: m.open === true,
      tip: `Open the conversation that started this sub-agent${title ? `: ${title}` : ''}` };
  }
  /* What the header shows for `child` (childHead): { dotName } while the parent lists it, else { words, nick } with the
     nickname after its own title, or { words } alone without a nickname. */
  function childTitle(child, listed) {
    if (listed && child.name) return { dotName: child.name };
    return child.nickname ? { words: child.ownTitle, nick: child.nickname } : { words: child.ownTitle };
  }
  /* Whether the conversation that started a sub-agent still lists it, as Codex's agent list decides: not once the
     sub-agent's last turn was stopped or ended in an error while it runs nothing. `items` are the page's rows in order;
     a turn's figures row says how it ended. */
  function childListed(items, running) {
    if (running) return true;
    const list = Array.isArray(items) ? items : [];
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      if (it && it.kind === 'figures') return it.reason !== 'aborted' && it.reason !== 'error';
    }
    return true;
  }

  /* The message box's placeholder, as Codex's composer has it. */
  function placeholderOf({ plan = false, goal = false, started = false } = {}) {
    if (goal) return 'Describe your goal, define measurable outcomes for best results';
    if (plan) return 'Describe your task to generate a plan…';
    return started ? 'Ask for follow-up changes' : 'Ask Codex anything. @ to use plugins or mention files';
  }

  /* The approval mode's menu from the mode select's options ({ value, name, description }), the one in use first lit,
     with the icon of each as Codex's menu draws it, and the button's word: the mode's name, Custom for config.toml's. */
  const MODE_ICONS = Object.freeze({ ask: 'person', 'auto-review': 'shield', 'full-access': 'warning', custom: 'settings-gear' });
  function approvalRows(options, current) {
    return (Array.isArray(options) ? options : []).filter((o) => o && o.value).map((o) => ({
      value: o.value, name: String(o.name || o.value), description: String(o.description || ''), icon: MODE_ICONS[o.value] || 'circle-outline',
      current: o.value === current, warn: o.value === 'full-access',
    }));
  }
  const approvalWord = (name) => String(name || '').replace(/\s*\(config\.toml\)\s*$/, '').trim();
  const APPROVAL_TITLE = 'How should Codex actions be approved?';
  const APPROVAL_LEARN = 'https://developers.openai.com/codex/concepts/sandboxing#how-you-control-it';
  const IDE_HOVER = Object.freeze(['Include context from IDE such as selection state and open files', '/ide to toggle']);
  /* IDE context shows only while it is on, as on Codex's composer, where a click turns it off and /ide on again: the
     button's name, and the slash menu's words for /ide while IDE context is on and while it is off. */
  const IDE_OFF = 'Turn off IDE context';
  const ideSlashWords = (on) => (on ? 'Turn IDE context off' : 'Include current selection, open files, and other context from your IDE');
  /* The approval mode's hover and the model pill's, as Codex's composer has them. */
  const MODE_HOVER = Object.freeze(['Change permissions']);
  const MODEL_KEY = 'Ctrl+Shift+M';
  const modelHover = (explicit) => [explicit ? 'Select effort' : 'Select model', MODEL_KEY];

  /* The slash menu's description of /compact, with how full the context is when that is known. */
  const compactDescription = (share) => (typeof share === 'number' && isFinite(share) ? `Compact this chat's context (${Math.round(share)}% full)` : "Compact this chat's context");
  /* The commands whose rows open a list of their own (›), as Codex's composer has Branch chat and MCP. */
  const SUBMENUS = Object.freeze({ fork: 'Branch chat', mcp: 'MCP' });
  /* The rows of the slash menu Codex's own panel names by their title rather than by their command; the others keep
     their /command. */
  const SLASH_TITLES = Object.freeze({ fork: 'Branch chat', compact: 'Compact', feedback: 'Feedback', goal: 'Goal', ide: 'IDE context', init: 'Init',
    mcp: 'MCP', plan: 'Plan mode', status: 'Status' });
  const slashTitle = (it) => (it && typeof it.name === 'string' && Object.prototype.hasOwnProperty.call(SLASH_TITLES, it.name) ? SLASH_TITLES[it.name] : '');

  /* ---------- the page ---------- */

  function create(deps) {
    const { api, el, icon } = deps;
    if (typeof document !== 'object' || !document || !document.body) return null;
    document.body.classList.add('cx-chrome');
    const $ = (id) => document.getElementById(id);
    const has = (name) => (deps.hostCommands() || []).some((c) => c && c.name === name);

    /* ---- popups: one open at a time, with at most one submenu ---- */
    let pop = null;
    function closePop(refocus) {
      if (!pop) return;
      const was = pop;
      pop = null;
      for (const box of was.boxes) box.remove();
      if (was.anchor) was.anchor.setAttribute('aria-expanded', 'false');
      if (refocus && was.anchor && was.anchor.isConnected) was.anchor.focus({ preventScroll: true });
    }
    /* Closes the open submenu; returns the row it opened from. */
    function closeSub() {
      if (!pop || pop.boxes.length < 2) return null;
      pop.boxes.pop().remove();
      const open = pop.boxes[0].querySelector('.cx-pop-item.open');
      if (open) open.classList.remove('open');
      return open;
    }
    function menuBox(rows, onPick, cls) {
      const box = el('div', `cx-pop${cls ? ` ${cls}` : ''}`);
      box.setAttribute('role', 'menu');
      for (const r of rows) {
        if (r.kind === 'title') { box.append(r.el); continue; }
        const b = el('button', `cx-pop-item${r.warn ? ' warn' : ''}${r.current ? ' current' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        if (r.disabled) b.disabled = true;
        if (r.title) b.title = r.title;
        const words = el('span', 'cx-pop-words');
        words.append(el('span', 'cx-pop-name', r.label));
        if (r.description) words.append(el('span', 'cx-pop-desc', r.description));
        b.append(icon(r.icon || 'blank'), words);
        if (r.sub) b.append(icon('chevron-right'));
        else if (r.current) b.append(icon('check'));
        b._row = r;
        b.addEventListener('click', (e) => { e.stopPropagation(); if (!r.disabled) onPick(r, b); });
        if (r.sub) b.addEventListener('mouseenter', () => onPick(r, b, true));
        else b.addEventListener('mouseenter', () => { if (pop && pop.boxes[0] === box) closeSub(); });
        box.append(b);
      }
      /* Up and Down move along the rows; Right opens a row's submenu and Left closes it again. */
      box.addEventListener('keydown', (e) => {
        const items = [...box.querySelectorAll('.cx-pop-item:not(:disabled)')];
        const cur = document.activeElement;
        const i = items.indexOf(cur);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
          if (next) next.focus({ preventScroll: true });
        } else if (e.key === 'ArrowRight' && cur && cur._row && cur._row.sub) {
          e.preventDefault();
          onPick(cur._row, cur);
        } else if (e.key === 'ArrowLeft' && pop && pop.boxes[1] === box) {
          e.preventDefault();
          const open = closeSub();
          if (open) open.focus({ preventScroll: true });
        }
      });
      return box;
    }
    /* Puts `box` under `anchor`, its right edge at the anchor's when `right`, inside the window. */
    function place(box, anchor, { right = true, above = false } = {}) {
      document.body.append(box);
      const a = anchor.getBoundingClientRect();
      const w = box.offsetWidth, hgt = box.offsetHeight;
      const left = right ? a.right - w : a.left;
      box.style.left = `${Math.max(8, Math.min(left, window.innerWidth - w - 8))}px`;
      const top = above ? a.top - hgt - 6 : a.bottom + 6;
      box.style.top = `${Math.max(8, Math.min(top, window.innerHeight - hgt - 8))}px`;
    }
    /* A submenu beside its row, to the row's left when the menu is at the right edge, as Codex's Copy submenu opens. */
    function placeSide(box, row) {
      document.body.append(box);
      const r = row.getBoundingClientRect();
      const w = box.offsetWidth, hgt = box.offsetHeight;
      let left = r.left - w - 6;
      if (left < 8) left = Math.min(r.right + 6, window.innerWidth - w - 8);
      box.style.left = `${Math.max(8, left)}px`;
      box.style.top = `${Math.max(8, Math.min(r.top - 4, window.innerHeight - hgt - 8))}px`;
    }
    function openPop(anchor, rows, onPick, opts = {}) {
      const again = pop && pop.anchor === anchor;
      closePop(false);
      if (again && !opts.force) return;
      const pick = (r, row, hover) => {
        if (r.sub) {
          if (row.classList.contains('open') && pop.boxes.length > 1) {
            if (!hover) { const first = pop.boxes[1].querySelector('.cx-pop-item:not(:disabled)'); if (first) first.focus({ preventScroll: true }); }
            return;
          }
          closeSub();
          row.classList.add('open');
          const sub = menuBox(r.sub, (s) => { closePop(true); onPick(s); }, 'cx-sub');
          placeSide(sub, row);
          pop.boxes.push(sub);
          if (!hover) { const first = sub.querySelector('.cx-pop-item:not(:disabled)'); if (first) first.focus({ preventScroll: true }); }
          return;
        }
        closePop(true);
        onPick(r);
      };
      const box = menuBox(rows, pick, opts.cls || '');
      pop = { anchor, boxes: [box] };
      place(box, anchor, opts);
      anchor.setAttribute('aria-expanded', 'true');
      const first = box.querySelector('.cx-pop-item:not(:disabled)');
      if (first && opts.focus !== false) first.focus({ preventScroll: true });
    }
    document.addEventListener('mousedown', (e) => {
      if (pop && !pop.boxes.some((b) => b.contains(e.target)) && !(pop.anchor && pop.anchor.contains(e.target))) closePop(false);
    }, true);
    /* Esc closes the popup before the page takes it to stop a turn. */
    document.addEventListener('keydown', (e) => {
      if (pop && e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); closePop(true); }
    }, true);
    window.addEventListener('resize', () => closePop(false));

    /* ---- the hover boxes drawn in place of a native tooltip ---- */
    let tipBox = null;
    let tipTimer = 0;
    function hideTip() { clearTimeout(tipTimer); if (tipBox) { tipBox.remove(); tipBox = null; } }
    function tip(target, lines) {
      target.removeAttribute('title');
      target.addEventListener('mouseenter', () => {
        clearTimeout(tipTimer);
        tipTimer = setTimeout(() => {
          hideTip();
          /* A control drawn again meanwhile, as the effort box is after a pick, has no tip. */
          if (!target.isConnected) return;
          const words = typeof lines === 'function' ? lines() : lines;
          if (!words || !words.length) return;
          tipBox = el('div', 'cx-tip');
          tipBox.setAttribute('role', 'tooltip');
          words.forEach((w, i) => tipBox.append(el('div', i ? 'cx-tip-sub' : 'cx-tip-main', w)));
          place(tipBox, target, { right: false, above: true });
        }, 300);
      });
      target.addEventListener('mouseleave', hideTip);
      target.addEventListener('mousedown', hideTip);
    }

    /* ---- the header ---- */
    const bar = el('div', 'cx-head');
    bar.id = 'cxHead';
    /* A sub-agent's page has a back button before the title, to the conversation that started it. */
    const backBtn = el('button', 'cx-head-back');
    backBtn.type = 'button';
    backBtn.hidden = true;
    backBtn.setAttribute('aria-label', 'Back');
    backBtn.append(icon('arrow-left'));
    const titleBtn = el('button', 'cx-head-title');
    titleBtn.type = 'button';
    titleBtn.setAttribute('aria-haspopup', 'dialog');
    const acts = el('div', 'cx-head-acts');
    const headBtn = (name, label, act) => {
      const b = el('button', `cx-head-btn cx-${act}`);
      b.type = 'button';
      b.dataset.act = act;
      b.setAttribute('aria-label', label);
      b.append(icon(name));
      tip(b, [label]);
      return b;
    };
    const moreBtn = headBtn('ellipsis', 'Chat actions', 'actions');
    moreBtn.setAttribute('aria-haspopup', 'menu');
    const recentBtn = headBtn('history', 'Recent chats', 'recent');
    recentBtn.setAttribute('aria-haspopup', 'dialog');
    const gearBtn = headBtn('settings-gear', 'Settings', 'settings');
    gearBtn.setAttribute('aria-haspopup', 'menu');
    const newBtn = headBtn('edit', 'New chat', 'new');
    acts.append(moreBtn, recentBtn, gearBtn, newBtn);
    bar.append(backBtn, titleBtn, acts);
    const middle = $('middle');
    if (middle && middle.parentNode) middle.parentNode.insertBefore(bar, middle);
    /* A sub-agent's page (childHead), else null. */
    let child = null;
    tip(backBtn, () => [child ? child.tip : 'Back']);
    tip(titleBtn, () => ['Recent chats']);
    const dotOf = () => {
      /* The sub-agent's dot, picked by this page's conversation, the sub-agent's thread. */
      const own = document.body.dataset.conversation || '';
      return own && window.CodexDots ? [window.CodexDots.dotEl(document, own, 14)] : [];
    };
    function paintTitle() {
      backBtn.hidden = !child;
      if (child) {
        const h = deps.head();
        const items = typeof deps.items === 'function' ? deps.items() : [];
        const t = childTitle(child, childListed(items, !!h && h.status && h.status !== 'idle'));
        const key = JSON.stringify(t);
        if (titleBtn.dataset.child !== key) {
          if (t.dotName) titleBtn.replaceChildren(el('span', 'cx-head-named', ''));
          else titleBtn.replaceChildren(el('span', 'cx-head-words', t.words || ''));
          const named = titleBtn.firstChild;
          if (t.dotName) named.append(...dotOf(), el('span', 'cx-head-name', t.dotName));
          if (t.nick) {
            const nick = el('span', 'cx-head-nick');
            nick.append(...dotOf(), el('span', 'cx-head-name', t.nick));
            titleBtn.append(nick);
          }
          titleBtn.dataset.child = key;
        }
        backBtn.disabled = !child.open;
        return;
      }
      const h = deps.head();
      const title = (h && h.title) || '';
      if (titleBtn.dataset.child || titleBtn.textContent !== title) { delete titleBtn.dataset.child; titleBtn.textContent = title; }
    }
    /* A sub-agent that takes no message of its own ('readOnly' with `child`) has no message box on Codex's page, and no
       line saying why; a message another conversation or the user's pen puts in its box is not taken. */
    let noBox = false;
    window.addEventListener('message', (ev) => {
      const m = ev && ev.data;
      if (!m) return;
      if (m.type === 'readOnly') {
        noBox = m.child === true;
        document.body.classList.toggle('cx-child-ro', noBox);
        return;
      }
      if (m.type !== 'parent') return;
      child = childHead(m);
      document.body.classList.toggle('cx-child-head', !!child);
      paintTitle();
    });

    const page = (name) => api.postMessage({ type: 'pageCommand', name });
    /* The history list closes itself on a press outside it, before the click on the title or the button that would
       open it again: whether it was open is read at the press, in a listener the list's own (media/history-list.js,
       loaded after this file) comes after. */
    let recentWasOpen = false;
    const listOpen = () => !!(window.ChatHistory && typeof window.ChatHistory.isOpen === 'function' && window.ChatHistory.isOpen());
    document.addEventListener('pointerdown', (e) => {
      if (e.target && e.target.closest && e.target.closest('.cx-head-title, .cx-recent')) recentWasOpen = listOpen();
    }, true);
    function openRecent(e) {
      closePop(false);
      const H = window.ChatHistory;
      if (!H) { page('history'); return; }
      const was = e && e.detail > 0 ? recentWasOpen : listOpen();
      recentWasOpen = false;
      if (was) { if (listOpen()) H.close(); return; }
      H.open('top', { recent: true, top: Math.round(bar.getBoundingClientRect().bottom + 2) });
    }
    titleBtn.addEventListener('click', openRecent);
    backBtn.addEventListener('click', () => {
      closePop(false);
      if (child && child.open) api.postMessage({ type: 'openParent' });
    });
    recentBtn.addEventListener('click', openRecent);
    moreBtn.addEventListener('click', () => {
      const caps = deps.caps();
      openPop(moreBtn, chatActions({ rename: has('rename'), archive: has('archive'), cwd: caps.cwd === true }), (r) => {
        if (r.id === 'rename') page('rename');
        else if (r.id === 'archive') page('archive');
        else if (r.id === 'deeplink') api.postMessage({ type: 'cxChromeCopyLink' });
        else if (r.id === 'markdown') { api.postMessage({ type: 'copy', text: deps.markdown() }); deps.showNote('Copied'); }
        else if (r.id === 'cwd') { api.postMessage({ type: 'copyCwd' }); deps.showNote('Copied'); }
      });
    });
    gearBtn.addEventListener('click', () => openPop(gearBtn, SETTINGS_ROWS, (r) => {
      if (r.id === 'settings') page('settings');
      else if (r.id === 'shortcuts') api.postMessage({ type: 'cxChromeShortcuts' });
    }));
    newBtn.addEventListener('click', () => page('new'));

    /* ---- Work locally, over the message box ---- */
    const where = el('div', 'cx-where');
    const whereBtn = el('button', 'cx-where-btn');
    whereBtn.type = 'button';
    whereBtn.setAttribute('aria-haspopup', 'menu');
    whereBtn.append(icon('device-desktop'), el('span', '', 'Work locally'));
    where.append(whereBtn);
    if (deps.form && deps.form.parentNode) deps.form.parentNode.insertBefore(where, deps.form);
    const LOCAL = el('div', 'cx-pop-title', 'Continue in');
    whereBtn.addEventListener('click', () => openPop(whereBtn, [{ kind: 'title', el: LOCAL }, { id: 'local', label: 'Local', icon: 'device-desktop', current: true }], () => {}, { right: false, above: true }));

    /* ---- the approval mode's menu, in place of the select ---- */
    const modeSel = $('mode');
    const modeBtn = el('button', 'cx-mode');
    modeBtn.type = 'button';
    modeBtn.setAttribute('aria-haspopup', 'menu');
    modeBtn.hidden = true;
    tip(modeBtn, MODE_HOVER);
    const attach = $('attach');
    if (attach && attach.parentNode) attach.parentNode.insertBefore(modeBtn, attach.nextSibling);
    function modeOptions() {
      return modeSel ? [...modeSel.options].map((o) => ({ value: o.value, name: o.textContent, description: o.title || '' })) : [];
    }
    function paintMode() {
      if (!modeSel) return;
      const list = modeOptions();
      modeBtn.hidden = modeSel.hidden || !list.length;
      const now = list.find((o) => o.value === modeSel.value);
      /* Its icon, which alone shows on a narrow page (codex-chrome.css), then its word. */
      const word = approvalWord(now ? now.name : '');
      const shown = modeBtn.querySelector('.cx-mode-words');
      if (!shown || shown.textContent !== word || modeBtn.dataset.mode !== (now ? now.value : '')) {
        modeBtn.replaceChildren(icon(MODE_ICONS[now ? now.value : ''] || 'circle-outline'), el('span', 'cx-mode-words', word));
        modeBtn.dataset.mode = now ? now.value : '';
      }
      modeBtn.setAttribute('aria-label', `Approval mode: ${now ? now.name : ''}`);
      modeBtn.classList.toggle('warn', !!now && now.value === 'full-access');
    }
    modeBtn.addEventListener('click', () => {
      const learn = el('button', 'cx-pop-learn', 'Learn more');
      learn.type = 'button';
      learn.addEventListener('click', (e) => { e.stopPropagation(); api.postMessage({ type: 'codexOpenUrl', url: APPROVAL_LEARN }); });
      const head = el('div', 'cx-pop-title');
      head.append(el('span', '', APPROVAL_TITLE), learn);
      const rows = approvalRows(modeOptions(), modeSel.value).map((r) => ({ ...r, id: r.value, label: r.name }));
      openPop(modeBtn, [{ kind: 'title', el: head }, ...rows], (r) => {
        if (!modeSel || r.value === modeSel.value) return;
        modeSel.value = r.value;
        modeSel.dispatchEvent(new Event('change'));
        paintMode();
      }, { right: false, above: true, cls: 'cx-modes' });
    });

    /* ---- the switches and the model pill ---- */
    const planBtn = $('planToggle');
    const ideBtn = $('ideCtx');
    if (ideBtn) tip(ideBtn, IDE_HOVER);
    if (planBtn && planBtn.firstElementChild) planBtn.firstElementChild.className = 'codicon codicon-lightbulb';
    /* Called after chat.js has drawn its toolbar: the plan switch shows only while plan mode is on, as Codex's does. */
    function paint() {
      /* Hidden by its class, so that /plan, which lists the switch while it is not hidden, stays in the slash menu. */
      if (planBtn) planBtn.classList.toggle('cx-off', !planBtn.classList.contains('on'));
      /* IDE context too, the same way, so that /ide stays in the slash menu while it is off. */
      if (ideBtn) {
        ideBtn.removeAttribute('title');
        ideBtn.classList.toggle('cx-off', !ideBtn.classList.contains('on'));
        ideBtn.setAttribute('aria-label', IDE_OFF);
        ideBtn.removeAttribute('aria-pressed');
      }
      paintMode();
      paintTitle();
      const h = deps.head();
      /* While a turn runs, Recent chats turns into a spinner, as on Codex's page. */
      const busy = !!h && h.status !== 'idle';
      const ic = recentBtn.querySelector('.codicon');
      const cls = busy ? 'codicon codicon-loading codicon-modifier-spin' : 'codicon codicon-history';
      if (ic && ic.className !== cls) ic.className = cls;
    }
    /* The model pill: "5.5 Medium" after Codex's composer. `known` is the model of the list the pill names. */
    function paintModel(btn, { current = '', known = null, effort = null, loading = false } = {}) {
      if (loading || !current) return;
      if (pendingReset && current === `codex/${pendingReset.model}`) followReset(effort);
      const w = modelWords(current, known, effort && effort.value);
      const name = btn.querySelector('.model-name');
      const eff = btn.querySelector('.model-effort');
      if (name) name.textContent = w.model;
      if (eff) eff.textContent = w.effort ? ` ${w.effort}` : '';
      else if (w.effort) btn.append(el('span', 'model-effort', ` ${w.effort}`));
      /* Its icon, which alone shows on a narrow page; the hover is Codex's (modelTip) rather than the page's title. */
      if (!btn.querySelector('.cx-model-ico')) { const ico = icon('dashboard'); ico.classList.add('cx-model-ico'); btn.prepend(ico); }
      btn.removeAttribute('title');
      pillEffort = effort && typeof effort.value === 'string' ? effort.value : '';
    }
    /* The model pill's hover, as Codex's: "Select model", or "Select effort" while the choice is explicit, and its key. */
    const modelTip = () => {
      const s = sliderOf({ set: defaults.set, names: defaults.names, model: modelNow(), effort: pillEffort, picked: picked === true });
      return modelHover(s.kind !== 'default' || !defaults.set.length);
    };
    if ($('model')) tip($('model'), modelTip);
    /* Codex's default slider and default model, as the host last sent them ('cxChromeDefault'), and whether the choice
       is explicit: a model was picked from the list on this page since the last reset, or, as Codex's composer takes it
       the first time its popup opens, the model and effort were then no pair of the set (null until then). */
    let defaults = { set: [], model: '', effort: '', names: {} };
    let picked = null;
    /* The effort the pill names, as last painted. */
    let pillEffort = '';
    const modelNow = () => { const m = $('model'); return m ? m.dataset.current || '' : ''; };
    /* A model picked from the popup's list, by a click or Enter, makes the choice explicit, as on Codex's page. */
    const pickRow = (row) => { if (row && row.dataset.modelId !== modelNow()) picked = true; };
    const menuEl = $('modelMenu');
    if (menuEl) {
      menuEl.addEventListener('click', (ev) => pickRow(ev.target && ev.target.closest ? ev.target.closest('.menu-item[data-model-id]') : null), true);
      menuEl.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') pickRow(menuEl.querySelector('.menu-item.active[data-model-id]')); }, true);
    }
    /* Goes to `model` ('<id>') at `effort`: the model first, then its effort once the conversation offers that
       model's efforts (followReset). */
    function goTo(model, effort) {
      pendingReset = { model, effort, at: Date.now() };
      if (slugOf(modelNow()) !== model) api.postMessage({ type: 'setModel', id: `codex/${model}` });
    }
    function resetButton(e) {
      if (!resetShown(defaults.set, { model: modelNow(), effort: e.value, picked: picked === true })) return null;
      const b = el('button', 'cx-effort-reset');
      b.type = 'button';
      b.setAttribute('aria-label', RESET_WORDS);
      b.append(icon('discard'));
      tip(b, [RESET_WORDS]);
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        hideTip();
        const t = resetTarget(defaults.set, defaults);
        if (!t) return;
        picked = false;
        goTo(t.model, t.effort);
        followReset(e);
        if (typeof deps.repaintModel === 'function') deps.repaintModel();
      });
      return b;
    }
    /* A reset under way: once the model is the one reset to, its effort is set too. */
    let pendingReset = null;
    /* The effort Persistent was picked from, where its button goes back to; whether the box last drawn had Persistent. */
    let persistentFrom = '';
    let orbitWas = false;
    function followReset(e) {
      const r = pendingReset;
      if (!r) return;
      if (Date.now() - r.at > 20000) { pendingReset = null; return; }
      if (slugOf(modelNow()) !== r.model || !e || !Array.isArray(e.values)) return;
      pendingReset = null;
      if (e.value !== r.effort && e.values.some((v) => v && v.value === r.effort)) api.postMessage({ type: 'setOption', id: 'effort', value: r.effort });
    }
    /* The effort in the model popup as Codex's slider (sliderOf): the effort's name with the model under it and one stop
       per effort, or, on Codex's default slider, the pair in one line ("5.6 Sol Light") and a stop per pair of the set;
       Reset to default in the corner while the choice is explicit. */
    function paintEffort(box, e, modelName) {
      if (!e || !Array.isArray(e.values) || !e.values.length) return false;
      const current = slugOf(modelNow());
      /* The choice is explicit when, the first time the popup opens with the set known, it is no pair of the set. */
      if (picked === null && defaults.set.length) picked = !defaults.set.includes(`${current}:${e.value}`);
      const s = e.given ? { kind: 'model', stops: e.values.map((v) => ({ model: current, effort: v.value, name: effortName(v.value) })), at: Math.max(0, e.values.findIndex((v) => v.value === e.value)) }
        : sliderOf({ set: defaults.set, names: defaults.names, model: current, effort: e.value, picked: picked === true, efforts: e.values.map((v) => v.value) });
      /* Persistent is apart from the track, as on Codex's slider (persistentApart). */
      const apart = persistentApart(s, e.value);
      const stops = apart.track;
      const n = stops.length;
      const at = apart.at;
      const all = n + (apart.persistent ? 1 : 0);
      const max = !apart.on && !!stops[at] && isMax(stops[at].effort);
      const top = el('div', `cx-effort-head${s.kind === 'default' ? ' cx-effort-pair' : ''}`);
      if (s.kind === 'default') {
        const pair = el('span', 'cx-effort-pair-words');
        pair.append(el('span', 'cx-effort-pair-model', shortName(defaults.names[current] || current)), el('span', `cx-effort-pair-effort${max ? ' cx-max' : ''}`, ` ${effortName(e.value)}`));
        top.append(pair);
      } else top.append(el('span', `cx-effort-name${apart.on ? ' cx-orbit' : max ? ' cx-max' : ''}`, effortName(e.value)), el('span', 'cx-effort-model', modelName || ''));
      const reset = resetButton(e);
      if (reset) top.append(reset);
      const track = el('div', `cx-effort-track${max ? ' max' : ''}`);
      track.setAttribute('role', 'slider');
      track.setAttribute('aria-valuemin', '1');
      track.setAttribute('aria-valuemax', String(all));
      const place = apart.on ? all : at + 1;
      track.setAttribute('aria-valuenow', String(place));
      const said = s.kind === 'default' ? s.stops[at].name : `${modelName ? `${modelName} ` : ''}${effortName(e.value)}`;
      track.setAttribute('aria-label', `${said}, ${place} of ${all}. Use Left and Right arrow keys to adjust power`);
      track.tabIndex = 0;
      const fill = el('span', 'cx-effort-fill');
      fill.style.width = n > 1 ? stopPlace(at / (n - 1)) : '100%';
      track.append(fill);
      /* The stops before the knob are on the fill, which draws them lighter, as Codex's ticks. */
      stops.forEach((v, i) => {
        const b = el('button', `effort-step cx-effort-stop${apart.on ? '' : i === at ? ' current' : i < at ? ' filled' : ''}`);
        b.type = 'button';
        b.dataset.effort = v.effort;
        b.dataset.model = v.model;
        b.title = v.name;
        b.style.left = n > 1 ? stopPlace(i / (n - 1)) : '50%';
        track.append(b);
      });
      /* A stop of another model of the default slider goes to that model at that effort; a stop of this model sets its
         effort. */
      const pick = (stop) => {
        if (!stop || (stop.model === current && stop.effort === e.value)) return;
        if (stop.model !== current) { goTo(stop.model, stop.effort); return; }
        api.postMessage(e.given ? { type: 'cxChromeEffortPick', value: stop.effort } : { type: 'setOption', id: 'effort', value: stop.effort });
      };
      /* Escape closes the popup from the slider too, as from anywhere in Codex's: the model button opens and closes it,
         and takes the focus back. */
      const escape = (k) => {
        if (k.key !== 'Escape' || k.isComposing) return false;
        const m = $('model');
        if (!m || m.hidden) return false;
        k.preventDefault();
        k.stopPropagation();
        m.click();
        return true;
      };
      /* The arrow keys go along the track, up to its last stop as on Codex's slider; Persistent is picked by its button. */
      track.addEventListener('keydown', (k) => {
        if (escape(k)) return;
        if (k.key !== 'ArrowLeft' && k.key !== 'ArrowRight') return;
        k.preventDefault();
        if (apart.on && k.key === 'ArrowRight') return;
        pick(stops[apart.on ? n - 1 : Math.max(0, Math.min(n - 1, at + (k.key === 'ArrowRight' ? 1 : -1)))]);
      });
      /* The stops are picked here, before the page's own handler, which sets only an effort of the model in use. */
      if (e.given || s.kind === 'default') {
        track.addEventListener('click', (c) => {
          const b = c.target && c.target.closest ? c.target.closest('.cx-effort-stop') : null;
          if (!b) return;
          c.stopPropagation();
          pick(s.stops.find((x) => x.model === b.dataset.model && x.effort === b.dataset.effort));
        });
      }
      /* Persistent's button: a click goes to Persistent, and again back to the effort it came from (persistentBack). */
      let row = track;
      if (apart.persistent) {
        row = el('div', `cx-effort-row${apart.on ? ' orbit' : ''}`);
        const b = el('button', `cx-effort-persistent${apart.on ? ' current' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitemcheckbox');
        b.setAttribute('aria-checked', apart.on ? 'true' : 'false');
        b.setAttribute('aria-label', effortName('persistent'));
        b.innerHTML = PERSISTENT_MARK;
        b.addEventListener('keydown', escape);
        /* The slider keeps the focus, so that the arrow keys go on along the track once the box is drawn again. */
        b.addEventListener('click', (c) => {
          c.stopPropagation();
          track.focus({ preventScroll: true });
          if (apart.on) { pick(persistentBack(stops, persistentFrom)); return; }
          persistentFrom = e.value;
          pick(apart.persistent);
        });
        row.append(track, b);
        if (apart.on) {
          const sparks = el('canvas', 'cx-effort-sparks');
          sparks.setAttribute('aria-hidden', 'true');
          row.append(sparks);
          const joined = !orbitWas;
          setTimeout(() => orbitSparks(sparks, { joined, stops: () => stopPlaces(row) }), 0);
        }
      }
      orbitWas = apart.on;
      box.classList.add('cx-effort');
      /* The slider keeps the focus as the box is drawn again after a step, so that the arrow keys go on stepping, as on
         Codex's slider. */
      const had = document.activeElement;
      const focused = !!had && box.contains(had) && (had.classList.contains('cx-effort-track') || had.classList.contains('cx-effort-persistent'));
      box.replaceChildren(top, row);
      if (focused) track.focus({ preventScroll: true });
      return true;
    }
    /* Ctrl+Shift+M opens the model popup, as on Codex's page. */
    document.addEventListener('keydown', (e) => {
      if (e.key && e.key.toLowerCase() === 'm' && e.shiftKey && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const m = $('model');
        if (m && !m.hidden) { e.preventDefault(); m.click(); }
      }
    });

    /* ---- the effort Codex gives a model it does not list ---- */
    let given = '';
    const givenEffort = (known) => givenOption(given, known);

    /* ---- the meter ---- */
    function fillCtxBox(box, plan) {
      const h = deps.head();
      /* The box's head names the effort as Codex runs it, which the pill may name otherwise. */
      const m = meterModel(h, { effort: deps.effort() || given, plan, compact: deps.caps().compact === true });
      box.classList.toggle('cx-meter', !!m);
      if (!m) return false;
      const out = [];
      const top = el('div', 'cx-meter-top');
      top.append(el('span', 'cx-meter-who', m.who), el('span', 'cx-meter-figures', m.figures));
      out.push(top);
      const track = el('div', 'cx-meter-track');
      track.setAttribute('aria-hidden', 'true');
      const fill = el('span', 'cx-meter-fill');
      fill.style.width = `${m.share.toFixed(2)}%`;
      const mark = el('span', 'cx-meter-mark');
      mark.style.left = `calc(${m.mark.toFixed(2)}% - 1px)`;
      track.append(fill, mark);
      out.push(track);
      for (const r of m.rows) {
        if (r.kind === 'row') {
          const row = el('div', `cx-meter-row${r.dim ? ' dim' : ''}`);
          row.append(el('span', 'cx-meter-name', r.name), el('span', 'cx-meter-value', r.value), el('span', 'cx-meter-share', r.share || ''));
          out.push(row);
        } else out.push(el('div', `cx-meter-${r.kind}`, r.text));
      }
      box.replaceChildren(...out);
      return true;
    }
    /* A click on the meter compacts, as on Codex's page; the box still opens on hover. True when it took the click. */
    function ringClick(e) {
      if (deps.caps().compact !== true) return false;
      e.stopPropagation();
      deps.closeCtxBox();
      const h = deps.head();
      if (meterClick(h ? h.status : 'idle') === 'busy') { deps.showNote(COMPACT_BUSY); return true; }
      api.postMessage({ type: 'compact' });
      return true;
    }

    /* ---- the slash menu's lists ---- */
    let mcpSeq = 0;
    let mcpAnchor = null;
    function slashRow(it, row) {
      if (it.name === 'compact') {
        const h = deps.head();
        const share = h && num(h.contextWindow) && typeof h.contextUsed === 'number' ? (100 * h.contextUsed) / h.contextWindow : null;
        const d = row.querySelector('.menu-desc');
        if (d) d.textContent = compactDescription(share);
      }
      if (it.name === 'ide') {
        const d = row.querySelector('.menu-desc');
        if (d) d.textContent = ideSlashWords(!!ideBtn && ideBtn.classList.contains('on'));
      }
      if (SUBMENUS[it.name] && it.page) row.append(icon('chevron-right'));
    }
    /* Branch chat and MCP open their own lists over the message box, as the slash menu closes; true when the pick was
       one of them. */
    function slashPick(it) {
      if (!it || !it.page || !SUBMENUS[it.name]) return false;
      const anchor = deps.form;
      if (it.name === 'fork') {
        openPop(anchor, [{ id: 'branch', label: 'Branch chat', description: 'Branch this chat in the current workspace', icon: 'repo-forked' }], () => page('fork'), { right: false, above: true, force: true });
        return true;
      }
      mcpAnchor = anchor;
      const loading = [{ id: 'loading', label: 'Loading MCP status…', icon: 'loading', disabled: true }];
      openPop(anchor, loading, () => {}, { right: false, above: true, force: true, focus: false });
      api.postMessage({ type: 'cxChromeMcp', seq: ++mcpSeq });
      return true;
    }
    function showMcp(m) {
      if (m.seq !== mcpSeq || !mcpAnchor || !mcpAnchor.isConnected) return;
      const list = Array.isArray(m.servers) ? m.servers : [];
      const rows = m.error ? [{ id: 'error', label: 'Unable to load MCP status', description: m.error, icon: 'error', disabled: true }]
        : !list.length ? [{ id: 'empty', label: 'No MCP servers configured', icon: 'server', disabled: true }]
          : list.map((s) => ({ id: s.name, label: s.name, description: [s.state, s.how].filter(Boolean).join(' · '), icon: 'server' }));
      rows.push({ id: 'open', label: 'Show MCP server status', icon: 'output' });
      openPop(mcpAnchor, rows, (r) => { if (r.id !== 'error' && r.id !== 'empty') page('mcp'); }, { right: false, above: true, force: true });
    }

    /* ---- what the host sends ---- */
    function onMessage(m) {
      /* A page with no message box takes no text for it: the host says why to whoever sent it. */
      if (m.type === 'draftMessage') { api.postMessage({ type: 'messageDrafted', id: m.id, ok: false, noBox: true }); return; }
      if (m.type === 'prefill') { api.postMessage({ type: 'prefilled', id: m.id, ok: false, noBox: true }); return; }
      if (m.type === 'compose' || m.type === 'focus') return;
      if (m.type === 'cxChromeEffort') {
        const e = typeof m.effort === 'string' ? m.effort.slice(0, 40) : '';
        if (e === given) return;
        given = e;
        if (typeof deps.repaintModel === 'function') deps.repaintModel();
      } else if (m.type === 'cxChromeDefault') {
        const names = {};
        for (const [k, v] of Object.entries(m.names && typeof m.names === 'object' ? m.names : {}).slice(0, 40)) if (typeof v === 'string') names[String(k).slice(0, 200)] = v.slice(0, 200);
        defaults = { set: (Array.isArray(m.set) ? m.set : []).filter((x) => typeof x === 'string' && x.includes(':')).slice(0, 40),
          model: typeof m.model === 'string' ? m.model.slice(0, 200) : '', effort: typeof m.effort === 'string' ? m.effort.slice(0, 40) : '', names };
        if (typeof deps.repaintModel === 'function') deps.repaintModel();
      } else if (m.type === 'cxChromeCopied') deps.showNote('Copied');
      else if (m.type === 'cxChromePicked') {
        const paths = Array.isArray(m.paths) ? m.paths.filter((p) => typeof p === 'string' && p) : [];
        if (paths.length) api.postMessage({ type: 'dropFiles', paths });
        for (const img of Array.isArray(m.images) ? m.images : []) addImage(img);
      } else if (m.type === 'cxChromeMcp') showMcp(m);
    }
    /* The page's content security policy lets it fetch nothing, so the data: URL is decoded here. */
    function addImage(img) {
      const m = img && typeof img.dataUrl === 'string' ? /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(img.dataUrl) : null;
      if (!m || typeof deps.addImageFile !== 'function') return;
      let bin = '';
      try { bin = atob(m[2]); } catch (_) { return; }
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      deps.addImageFile(new File([bytes], String(img.name || 'image').slice(0, 200), { type: m[1] }));
    }

    /* A reply's … menu as chat.js filled it (copyMenuRows), made Codex's: Branch in new chat, then Hook stats. */
    function replyMenu(box, opts) {
      const rows = [...box.querySelectorAll('.menu-item')];
      const keep = replyRows(rows.map((b) => ({ id: b.dataset.copy })), opts);
      const out = [];
      for (const r of keep) {
        if (r.id !== 'branch') { const b = rows.find((x) => x.dataset.copy === r.id); if (b) out.push(b); continue; }
        const b = el('button', 'menu-item');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.dataset.copy = 'branch';
        b.title = r.title;
        b.disabled = !!r.disabled;
        b.append(icon(r.icon), el('span', 'menu-name', r.label));
        out.push(b);
      }
      box.replaceChildren(...out);
    }

    return {
      paint, paintModel, paintEffort, givenEffort, fillCtxBox, ringClick, infoRows, replyRows, replyMenu, slashRow, slashPick, slashTitle,
      placeholder: (o) => placeholderOf(o),
      pickFiles: () => api.postMessage({ type: 'cxChromePick' }),
      handles: (type) => /^cxChrome[A-Z]/.test(String(type || '')) || (noBox && NO_BOX_TAKES.includes(type)),
      onMessage,
      closePopups: () => closePop(false),
    };
  }

  return { EFFORT_NAMES, effortName, shortName, modelShort, modelWords, GIVEN_EFFORTS, SHOWN_EFFORTS, givenOption, EFFORT_ORDER, OFFERED_EFFORTS, offeredOf, pickEffort, SOL_SET, TERRA_SET, defaultSet, resetTarget, resetShown, RESET_WORDS, sliderOf, persistentApart, persistentBack, PERSISTENT_MARK, meterModel, meterClick, COMPACT_BUSY, infoRows, replyRows, chatActions, SETTINGS_ROWS, childHead, childTitle, childListed, NO_BOX_TAKES, SPARKS, sparksAt, orbitSparks, stopPlaces, isMax, STOP_INSET, stopPlace,
    placeholderOf, approvalRows, approvalWord, APPROVAL_TITLE, APPROVAL_LEARN, IDE_HOVER, IDE_OFF, ideSlashWords, MODE_HOVER, MODEL_KEY, modelHover, MODE_ICONS, compactDescription, SUBMENUS, SLASH_TITLES, slashTitle, create };
}));
