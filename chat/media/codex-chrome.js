// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page has around its log and message box, as Codex's own page has it:
 *
 *   the header     the conversation's title, which opens Recent chats (New chat, no button, before Codex names it), then
 *                  Chat actions (Rename, Copy › Copy deeplink / Copy as Markdown / Copy working directory, Archive),
 *                  Recent chats, which turns and reads out the count while any of Codex's conversations is in progress,
 *                  Settings (how Codex is signed in, Codex settings, Keyboard shortcuts, Log out) and New chat, each
 *                  with Codex's hover and name. A sub-agent's page whose parent names its agent path ('parent' message,
 *                  `parent.agentName`) is headed as Codex's is, in one line: a back arrow, the sub-agent's dot
 *                  (codex-dots.js) and that name, which open the conversation that started it; the line chat.js draws
 *                  over the log for it then stays hidden
 *   a reply's …    Branch in new chat, Auto-review stats, Hook stats and the turn's memory citations; the copies are the
 *                  header's
 *   the foot       first, a heading only a screen reader sees, "Latest response", whose focus goes to the latest reply,
 *                  once the log has a row
 *   the meter      a click compacts the conversation; the box it opens on hover is Codex's: the model and the share in
 *                  use, a bar across the window with a mark where Codex compacts, a row per figure with where the window
 *                  comes from, this conversation's tokens, what the work plan has added, and "Click to compact now."
 *   the box        the placeholder Codex writes, the plan switch only while plan mode is on, the approval mode's menu
 *                  with its question and Learn more and its hover "Change permissions", Work locally over the box, IDE
 *                  context only while it is on, a click turning it off and /ide (in Codex's words) on again, with its
 *                  two-line hover; on a narrow page the approval mode only its icon, and on a
 *                  narrower one the model and IDE context only theirs too (codex-chrome.css), as Codex's composer;
 *                  where the row has no room for every part whole, IDE context, Plan and the approval mode show
 *                  their words whole where they fit, the mode's first, else their icons alone (wordsOff);
 *                  the model named as "5.5 Medium" and Codex's hover ("Select model" or "Select effort",
 *                  Ctrl+Shift+M), Ctrl+Shift+M for the model popup, which is the page's own as every agent's page
 *                  draws it, with Codex's parts in it: in its list Default, the recommended set of Codex's default
 *                  slider and model as the host sends them ('cxChromeDefault'), which a pick goes back to as Codex's
 *                  Reset to default does, then the models by Codex's names, the experimental ones under Experiments;
 *                  in its efforts' row the stops of Codex's slider by Codex's names with Persistent after them and,
 *                  Ultra or Persistent picked while the choice is explicit, "Consumes usage limits faster" under them
 *                  for a while (usageNote); Codex's speed control in a row of its own (speedControl); the model in use
 *                  that model/list marks hidden, which the host sends ('cxChromeModel'), named by its name with its
 *                  own efforts in the row and no row of the list, as Codex's composer adds it to the list it names
 *                  models from (pillKnown, hiddenOption); a model Codex
 *                  does not have named by its id, cut short with an ellipsis where it is long and shown in full on
 *                  the hover (pillName), after Codex's
 *                  Custom, with the effort Codex runs the conversation with, which the host sends ('cxChromeEffort'),
 *                  after it ("openai.gpt-oss-120b-1:0 Light") and in the row; and the pill while the models load or,
 *                  after Codex's own asks again (modelRetries), could not be listed (modelPillState), with the bolt
 *                  of the speed in use before the model's name
 *   slash menu     Codex's titles and words for its rows (Compact says how full the context is, as Codex counts it);
 *                  Branch chat, MCP, and where Codex's composer lists them Model (Recent models) and Reasoning open
 *                  their own lists
 *   the meter's click  what came of it said over the meter for a while
 *   Work locally   its hover, Work in or Continue in over Local, whose hover at its right names the branch; not drawn
 *                  over a conversation that has not started outside a git repository
 *
 * The host's side is chat/src/host/codex-chrome.js. The page loads this file as window.CodexChrome; chat.js creates it
 * for a Codex page only and calls it where it draws these. The logic that needs no DOM is exported for the tests.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  /* The page loads this file before Agent Tower's kit and the ring's file, whose formats it uses, so this file looks up
     their APIs only when it first needs them. The same goes for the background agents panel's file, whose test for a
     stopped sub-agent agentsShown reuses; the sidebar's home page does not load that one. */
  const api = factory(node ? () => require('./kit.js') : () => root.agentTowerKit, node ? () => require('./context-ring.js') : () => root.ChatRing,
    node ? () => require('./codex-agents.js') : () => root.CodexAgents);
  if (node) module.exports = api;
  else root.CodexChrome = api;
}(typeof self !== 'undefined' ? self : this, (kitOf, ringOf, agentsOf) => {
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
  /* How the conversation's model pill names a model: a listed one as Codex's composer does (modelShort), and one
     Codex does not list by its own name, as config.toml or the conversation's record gives it, where Codex's composer
     says Custom: a model of another provider's (a Bedrock one, a gateway's) is then named, not one Custom among them. */
  const pillName = (id, known) => (known ? modelShort(id, known) : String(id || '').replace(/^codex\//, ''));
  const pillWords = (id, known, effort) => ({ model: pillName(id, known), effort: effort ? effortName(effort) : '' });
  /* The model the pill names for model `id`: `known`, the window's list's, else `hidden`, the model in use that
     model/list marks hidden ({ id, name, efforts, defaultEffort }, the host's 'cxChromeModel'), which Codex's composer
     adds to the list it names models from; null for a model Codex does not have, which is Custom. */
  const pillKnown = (id, known, hidden) => known || (hidden && id && hidden.id === id ? hidden : null);
  /* The host's 'cxChromeModel' model, every field checked, or null. */
  function hiddenOf(m) {
    const s = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');
    if (!m || typeof m !== 'object' || !s(m.id) || !s(m.name)) return null;
    return { id: s(m.id), name: s(m.name), efforts: (Array.isArray(m.efforts) ? m.efforts : []).filter((v) => s(v, 40)).slice(0, 20).map((v) => s(v, 40)),
      defaultEffort: s(m.defaultEffort, 40) };
  }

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
  /* The effort of the hidden model in use (`hidden`, pillKnown's) as the page's effort option, as Codex's composer
     takes a model's efforts from its catalog: the effort Codex runs the conversation with while the model takes it,
     else the model's default, else the first it offers; the row has the efforts the model controls offer
     (OFFERED_EFFORTS) and that one. The conversation's options have no effort for a model the window's list leaves
     out, so a pick goes to the host as 'cxChromeEffortPick' (`given`). Null for a model with no efforts. */
  function hiddenOption(effort, hidden) {
    const efforts = hidden && Array.isArray(hidden.efforts) ? hidden.efforts.filter((v) => EFFORT_ORDER.includes(v)) : [];
    if (!efforts.length) return null;
    const e = typeof effort === 'string' ? effort.trim().toLowerCase() : '';
    const value = efforts.includes(e) ? e : efforts.includes(hidden.defaultEffort) ? hidden.defaultEffort : offeredOf(efforts, '')[0] || efforts[0];
    const values = offeredOf(efforts, value).map((v) => ({ value: v, name: effortName(v) }));
    return { values, value, name: effortName(value), fixed: '', given: true };
  }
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
  const PERSISTENT_MARK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path pathLength="100" d="M8 8c-1.2-1.6-2.3-2.6-3.6-2.6a2.6 2.6 0 0 0 0 5.2C5.7 10.6 6.8 9.6 8 8zm0 0c1.2 1.6 2.3 2.6 3.6 2.6a2.6 2.6 0 0 0 0-5.2C10.3 5.4 9.2 6.4 8 8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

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

  /* The rows of a reply's … menu, from the page's (media/chat.js copyMenuRows): Branch in new chat, while the
     conversation can branch, greyed while this reply cannot, named for a screen reader and with no hover, as Codex's;
     and Hook stats when the turn ran hooks. */
  function replyRows(rows, { branch = false, branchable = false } = {}) {
    const out = [];
    if (branch) out.push({ id: 'branch', label: 'Branch in new chat', aria: 'Branch in new chat', icon: 'repo-forked', disabled: !branchable });
    for (const r of Array.isArray(rows) ? rows : []) if (r && r.id === 'hooks') out.push(r);
    return out;
  }

  /* The header's Chat actions: Rename and Archive where the conversation can be, and the copies; Copy working
     directory greyed while the conversation has no folder, as on Codex's page. */
  function chatActions({ rename = false, archive = false, cwd = false, link = true } = {}) {
    const copy = [
      ...(link ? [{ id: 'deeplink', label: 'Copy deeplink', icon: 'copy' }] : []),
      { id: 'markdown', label: 'Copy as Markdown', icon: 'copy' },
      { id: 'cwd', label: 'Copy working directory', icon: 'copy', disabled: !cwd },
    ];
    return [
      ...(rename ? [{ id: 'rename', label: 'Rename', icon: 'edit' }] : []),
      { id: 'copy', label: 'Copy', icon: 'copy', sub: copy },
      ...(archive ? [{ id: 'archive', label: 'Archive', icon: 'archive' }] : []),
    ];
  }
  /* The Chat actions menu as Codex's page draws it: a line between each two of its rows. */
  const chatMenu = (opts) => chatActions(opts).flatMap((r, i) => (i ? [{ kind: 'sep', id: `sep${i}` }, r] : [r]));
  const SETTINGS_ROWS = Object.freeze([{ id: 'settings', label: 'Codex settings', icon: 'settings-gear' }, { id: 'shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard' }]);
  /* What a sub-agent's page with no message box turns away (create's noBox): text for its box and the focus. */
  const NO_BOX_TAKES = Object.freeze(['prefill', 'compose', 'focus']);

  /*
   * The header's buttons as Codex's page words them: each one's hover (`tip`, none for Chat actions, which has none on
   * Codex's page) and the name a screen reader reads (`label`). Recent chats reads out how many of Codex's conversations
   * are in progress (recentLabel) and says it again in a live region inside the button as the count changes (recentLive).
   */
  const HEAD_WORDS = Object.freeze({
    more: Object.freeze({ tip: '', label: 'Chat actions' }),
    recent: Object.freeze({ tip: 'Chat history', label: 'Recent chats' }),
    settings: Object.freeze({ tip: 'Settings', label: 'Settings' }),
    new: Object.freeze({ tip: 'New chat', label: 'New chat' }),
  });
  const countOf = (n) => Math.max(0, Math.floor(Number(n) || 0));
  const recentLabel = (n) => `${HEAD_WORDS.recent.label}. ${countOf(n)} in progress`;
  const recentLive = (n) => { const k = countOf(n); return k === 0 ? 'No chats in progress' : k === 1 ? '1 chat in progress' : `${k} chats in progress`; };
  /* The header's title: a conversation Codex has not named yet is New chat, as Codex's page heads one. */
  const titleWords = (title) => (String(title || '').trim() ? String(title) : 'New chat');
  /*
   * How many of Codex's conversations are in progress, as the header's Recent chats counts them to say so and to turn:
   * those of the history list's rows (the session list's, src/session-history.js) of the page's own agent, Codex's when
   * the page's own conversation is not listed yet, that run a turn or work left running or wait on their user; the page's
   * own conversation counts by whether its own turn runs (`busy`), which the page knows before the list does.
   */
  function runningCount(list, busy) {
    const rows = list && Array.isArray(list.rows) ? list.rows : [];
    const self = list && typeof list.self === 'string' ? list.self : '';
    const own = rows.find((r) => r && r.id === self);
    const source = own && own.s ? own.s : 'codex';
    return rows.filter((r) => r && r.s === source && r.id !== self && (r.runs || r.needs)).length + (busy ? 1 : 0);
  }

  /*
   * The header's Settings menu, as Codex's profile menu has it on its VS Code page. `auth` is what the host sends
   * ('cxChromeAuth', the engine's authState()), or null before Codex has answered. First how Codex is signed in: with
   * ChatGPT the email, a click on which copies the user ID, then the workspace or else Personal account, then Upgrade
   * for higher limits while the plan is a free or Go one (UPGRADE_PLANS), which opens ChatGPT's pricing page; with an API key
   * or Amazon Bedrock a greyed "Logged in with ..."; Sign in with ChatGPT where Codex needs an OpenAI sign-in and has no
   * ChatGPT, API key or token sign-in nor an OpenAI one kept. Then a line, Codex settings and Keyboard shortcuts, then
   * Log out while Codex needs an OpenAI sign-in. A provider of config.toml that needs no OpenAI sign-in, and Vertex AI,
   * have the two rows. Codex's menu has Log out for Amazon Bedrock too; here it has none, as its Log out takes the
   * Bedrock provider out of config.toml (the engine's logOutOf()).
   */
  const AUTH_WORDS = Object.freeze({ apiKey: 'Logged in with API key', amazonBedrock: 'Logged in with Amazon Bedrock' });
  const OPENAI_KINDS = Object.freeze(['chatgpt', 'apiKey', 'personalAccessToken']);
  /* The ChatGPT plans Codex's profile menu offers its upgrade for, and the row's words, icon and link icon. */
  const UPGRADE_PLANS = Object.freeze(['free', 'go']);
  const UPGRADE_ROW = Object.freeze({ id: 'upgrade', label: 'Upgrade for higher limits', icon: 'sparkle-filled', external: true });
  function settingsRows(auth) {
    const a = auth && typeof auth === 'object' && auth.read === true ? auth : null;
    const top = [];
    if (a && a.kind === 'chatgpt') {
      if (a.email) top.push({ id: 'email', label: String(a.email), icon: 'account', dim: true, ariaLabel: `Copy user ID for ${a.email}`, disabled: !a.userId });
      top.push({ id: 'account', label: a.workspace ? String(a.workspace) : 'Personal account', icon: 'organization', disabled: true });
      if (UPGRADE_PLANS.includes(String(a.plan || '').toLowerCase())) top.push({ ...UPGRADE_ROW });
    }
    if (a && Object.prototype.hasOwnProperty.call(AUTH_WORDS, a.kind)) top.push({ id: 'auth', label: AUTH_WORDS[a.kind], icon: 'account', disabled: true });
    if (a && a.required && !OPENAI_KINDS.includes(a.kind) && !a.openAIAuth) top.push({ id: 'signin', label: 'Sign in with ChatGPT', icon: 'sign-in' });
    const out = [...top, ...(top.length ? [{ kind: 'sep', id: 'sep' }] : []), ...SETTINGS_ROWS];
    if (a && a.required && a.kind !== 'amazonBedrock') out.push({ id: 'logout', label: 'Log out', icon: 'sign-out' });
    return out;
  }
  /* The host's 'cxChromeAuth', every field checked. */
  function authOf(m) {
    const s = (v, n = 200) => (typeof v === 'string' && v ? v.slice(0, n) : null);
    return { read: m.read === true, kind: ['apiKey', 'chatgpt', 'personalAccessToken', 'amazonBedrock', 'gcp'].includes(m.kind) ? m.kind : '', openAIAuth: m.openAIAuth === true,
      required: m.required === true, email: s(m.email), userId: s(m.userId), plan: s(m.plan, 40), workspace: s(m.workspace) };
  }

  /* What a copy says once the host has written it ('copied' { tag, ok }, its tag the page's name for what it copied), in
     Codex's words: '' where Codex's page says nothing, as of a link it could not copy, and for a tag not named here. */
  const COPIED_WORDS = Object.freeze({ markdown: ['Copied conversation as Markdown', 'Failed to copy conversation as Markdown'],
    cwd: ['Copied working directory', 'Unable to copy working directory'], deeplink: ['Link copied!', ''], userId: ['Copied user ID', ''] });
  const copiedNote = (what, ok) => (Object.prototype.hasOwnProperty.call(COPIED_WORDS, what) ? COPIED_WORDS[what][ok ? 0 : 1] : '');

  /* The heading only a screen reader sees before the message box, which takes the focus to the latest reply. */
  const LATEST_WORDS = Object.freeze({ heading: 'Latest response', none: 'No response available' });

  /* A reply's … menu with the rows Codex's adds for its turn, after replyRows: Auto-review stats after Branch in new chat
     while the turn's auto-review rejected nothing, and its memory citations last. Codex's page draws no Skills row. */
  const memoryWords = (n) => (countOf(n) === 1 ? '1 memory citation' : `${countOf(n)} memory citations`);
  /* The button before a reply's … while its turn's auto-review rejected any, in place of the menu's row. */
  const reviewWords = (n) => `Auto-review stats (${countOf(n)} rejected)`;
  function replyMenuRows(rows, opts = {}) {
    const out = replyRows(rows, opts);
    const review = opts && opts.autoReview;
    if (review && typeof review === 'object' && review.rejectedCount === 0) out.splice(out[0] && out[0].id === 'branch' ? 1 : 0, 0, { id: 'autoReview', label: 'Auto-review stats', icon: 'shield' });
    const cites = opts && Array.isArray(opts.memories) ? opts.memories.length : 0;
    if (cites) out.push({ id: 'memories', label: memoryWords(cites), icon: 'book' });
    return out;
  }
  const HEADER_PARTS = { HEAD_WORDS, recentLabel, recentLive, titleWords, runningCount, AUTH_WORDS, UPGRADE_PLANS, settingsRows, authOf, COPIED_WORDS, copiedNote, LATEST_WORDS,
    memoryWords, reviewWords, replyMenuRows };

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
    return { name: clip(p.agentName) || clip(p.nickname), nickname: clip(p.nickname), ownTitle: clip(p.ownTitle) || title, open: m.open === true };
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

  /* The message box's placeholder, as Codex's composer has it, also while a turn works, when the box takes a
     follow-up: a conversation under way asks for a follow-up, and also for an agent to tag while its background agents
     show over the message box (`agents`); a new one asks for anything, in the words of Codex's home page where that
     page stands in the sidebar (`home`). */
  function placeholderOf({ plan = false, goal = false, started = false, agents = false, home = false } = {}) {
    if (goal) return 'Describe your goal, define measurable outcomes for best results';
    if (plan) return 'Describe your task to generate a plan...';
    if (started && agents) return 'Ask for follow up changes or @ to tag an agent';
    if (started) return 'Ask for follow-up changes';
    return home ? 'Do anything' : 'Ask Codex anything. @ to use plugins or mention files';
  }
  /* Whether a question of Codex's that has just come in, or the suggestion of Approve for me, takes the focus on its
     first answer, so that Enter answers with it: only from what takes no typed text, such as the page itself, the log
     or a button, or with nothing focused. The focus in the message box, or in another field (an input, a text box or an
     editable part), stays where it is; except in the empty message box when the page put the focus there itself once
     the request before was answered and nothing was typed since (`putBack`). `active` is the focused element, `box`
     the message box. */
  const TYPED_FIELD = 'input, textarea, [contenteditable]:not([contenteditable="false" i])';
  function askTakesFocus(active, box, putBack = false) {
    if (!active) return true;
    if (active === box) return putBack === true && !box.value;
    return typeof active.closest !== 'function' || !active.closest(TYPED_FIELD);
  }
  /* Whether an approval that has just come in takes the focus on its first answer, Allow once, so that Enter allows
     it, as on Codex's own page: from the message box too, whatever is typed there, which stays in the box for after
     the approval; not from another field the user may be typing in, such as the Find in session bar's. */
  function approvalTakesFocus(active, box) {
    if (!active || active === box) return true;
    return typeof active.closest !== 'function' || !active.closest(TYPED_FIELD);
  }
  /* Set on the bar while a request's card stands in for the message box (chat.js coverBox). Codex's own page removes
     its box while a request waits (an approval, a question, Implement this plan?) and restores it once the request is
     answered; codex-chrome.css hides the box and its row of buttons while this attribute is set, keeping their contents
     and the caret. The model's questions (codex-ask.js) do not count: Codex's page keeps its box under them. */
  const APPROVAL_COVERS = 'data-cx-approval';
  /* Whether approval `entry`, the one the page's keys answer (chat.js openPermission: the oldest still waiting, not
     answered here, its card shown), takes the message box's place: while its card is open; folded to its title, it
     leaves the box. Questions and the suggestion of Approve for me do not count as approvals here. */
  function approvalCovers(entry) {
    return !!entry && !!entry.el && !(entry.el.classList && entry.el.classList.contains('folded'));
  }
  /* Set on the bar while Work locally gives way to the card of an approval that stands in for the message box
     (whereGivesWay); codex-chrome.css takes Work locally out of the page while the bar has this and APPROVAL_COVERS. */
  const WHERE_GIVES = 'data-cx-where-gives';
  /* Whether Work locally gives way to such a card: whether all the card holds, `card` px high (what it shows and what
     it scrolls past its foot), would not show under the page's header with Work locally under it. `room` is the height from the
     page's header (or the log's top, where that is lower) down to the bar's top as the page is laid out now; `where` is
     the height Work locally takes in the bar under a card; `away` whether it has given way already, when `room` has that
     height in it. Codex's own page keeps its run location under a request at any height; this page takes it away only
     where the card has not the room for what it holds, and brings it back once the card would have it with Work locally
     there. What a card holds grows, if at all, with the room it is given, so the same page gives the same answer either
     way, and the row does not come and go as the bar's height changes with it. */
  function whereGivesWay({ card, room, where, away }) {
    const c = Number(card);
    const r = Number(room);
    if (!(c > 0) || !Number.isFinite(r)) return false;
    return c > r - (away ? Math.max(0, Number(where) || 0) : 0) + 0.5;
  }
  /* Whether question `ask`, the one waiting over the box (chat.js dockedAsk: unanswered, and not answered from this
     page either), stands in for the message box. Codex's page removes its box under a question's card too; here that
     holds while the card shows, and a folded card leaves the box in place. */
  function questionCovers(ask) {
    return !!ask && !!ask.el && !ask.askFolded && !ask.el.hidden;
  }
  /* The rule that ends the log's scrollbar over the bottom bar, `h` px tall, as Codex's page ends its scrollbar over its
     message box: the log runs down behind the bar (chat.css #log), so its track keeps clear of the bar's height. */
  /* The space kept clear at the bottom of the log's scrollbar track. */
  const TRACK_MAX = 2000;
  const trackPx = (h) => Math.min(TRACK_MAX, Math.max(0, Math.round(Number(h) || 0)));
  const trackFootRule = (h) => `body[data-look="codex"] #log[data-cx-foot="${trackPx(h)}"]::-webkit-scrollbar-track { margin-bottom: ${trackPx(h)}px; }`;
  /* One rule per height from 0 to TRACK_MAX; trackFoot picks one by setting an attribute on the log. */
  const trackFootRules = () => Array.from({ length: TRACK_MAX + 1 }, (_, k) => trackFootRule(k)).join('\n');
  /* The host's latest 'codexAgents' message about the conversation's sub-agents, which the background agents panel also
     gets; null until one arrives. */
  let hostAgents = null;
  const heardAgents = (m) => ({
    agents: (Array.isArray(m && m.agents) ? m.agents : []).filter((a) => a && typeof a.id === 'string' && a.id)
      .map((a) => ({ id: a.id, name: String(a.name || '').trim(), status: a.status === 'active' ? 'active' : 'done' })),
    canStop: !!m && m.canStop === true,
  });
  /* Whether the conversation's background agents show over the message box, from its log's items and the host's latest
     message about its sub-agents (`host`, by default the last one received). With a host message, the panel's own rule
     decides (codex-agents.js panelOf): a sub-agent the host reports as running shows even if the log last recorded it
     as stopped. Without a host message, the panel shows when the log's latest turn started a sub-agent (a call's
     `child`, or a row of its own) that the log has not since recorded as stopped, interrupted or failed (the panel
     leaves those out too, codex-agents.js cutShort), and when no approval or question is waiting for the user in that
     turn. */
  function agentsShown(items, host = hostAgents) {
    const list = (Array.isArray(items) ? items : []).filter(Boolean);
    const agents = agentsOf();
    if (host && agents && typeof agents.panelOf === 'function') return agents.panelOf(host.agents, list, host.canStop).shown;
    let latest = null;
    for (const it of list) if (it.turn != null) latest = it.turn;
    if (latest == null || list.some((it) => (it.kind === 'permission' || it.kind === 'question') && !it.decision)) return false;
    const cut = agents && typeof agents.cutShort === 'function' ? agents.cutShort(list) : new Set();
    const started = (it) => (it.child && it.child.childId ? String(it.child.childId) : it.kind === 'subagent' && it.childId ? String(it.childId) : '');
    return list.some((it) => it.turn === latest && started(it) && !cut.has(started(it)));
  }

  /*
   * The approval mode's menu from the mode select's options ({ value, name, description, kind?, disabledBy?, listed? }),
   * the one in use first, highlighted and marked with Codex's check, and each with the icon Codex's menu draws for it:
   * a named permission profile of
   * config.toml's (`kind` 'profile') with the description Codex gives one without its own, and a mode Codex rules out
   * (`disabledBy` 'requirements', 'sandbox' or 'required') greyed, with the reason in place of its description where
   * there is one, as Codex's menu has them. An option
   * `listed: false` is the conversation's own mode where Codex's menu has no row for it: the button names it, the menu
   * leaves it out.
   */
  const MODE_ICONS = Object.freeze({ ask: 'person', 'auto-review': 'shield', 'full-access': 'warning', custom: 'settings-gear' });
  const KIND_ICONS = Object.freeze({ profile: 'workspace-trusted' });
  /* Codex's icons for the modes in the approval menu, drawn in place of the codicons above: a hand for Ask for
     approval, a shield with a prompt in it for Approve for me, a shield with an exclamation mark for Full access, and a
     gear for Custom and for a named profile. Each keeps Codex's own frame and is drawn at 18px (codex-chrome.css
     .cx-pop-mark). */
  const MODE_MARKS = Object.freeze({
    ask: '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.6683 4.16699C12.6683 3.84391 12.4065 3.58203 12.0834 3.58203C11.7603 3.58203 11.4984 3.84391 11.4984 4.16699V7.91699L11.4847 8.05078C11.4227 8.35375 11.1547 8.58203 10.8334 8.58203C10.4662 8.58203 10.1685 8.28411 10.1683 7.91699V3.75C10.1683 3.42691 9.90646 3.16504 9.58337 3.16504C9.26029 3.16504 8.99841 3.42691 8.99841 3.75V7.91699C8.99824 8.28411 8.70053 8.58203 8.33337 8.58203C7.96621 8.58203 7.66851 8.28411 7.66833 7.91699V5C7.66833 4.67691 7.40646 4.41504 7.08337 4.41504C6.76029 4.41504 6.49841 4.67691 6.49841 5V9.30371C6.53326 9.3429 6.56715 9.38359 6.59998 9.42578L8.02478 11.2588C8.25005 11.5486 8.19821 11.9659 7.90857 12.1914C7.6187 12.4169 7.20048 12.365 6.97498 12.0752L5.55017 10.2432C5.15812 9.7391 4.41813 9.73637 4.01501 10.1924C4.04396 10.426 4.11486 10.8323 4.25525 11.3486C4.44664 12.0525 4.75404 12.9113 5.21619 13.7383C6.14103 15.3931 7.62465 16.835 10.0004 16.835C12.8545 16.8348 15.1682 14.5211 15.1683 11.667V6.25C15.1683 5.92691 14.9065 5.66504 14.5834 5.66504C14.2603 5.66504 13.9984 5.92691 13.9984 6.25V9.16699C13.9982 9.53411 13.7005 9.83203 13.3334 9.83203C12.9662 9.83203 12.6685 9.53411 12.6683 9.16699V4.16699ZM13.9984 4.42578C14.1828 4.36671 14.3794 4.33496 14.5834 4.33496C15.641 4.33496 16.4984 5.19237 16.4984 6.25V11.667C16.4982 15.2557 13.589 18.1649 10.0004 18.165C6.95953 18.165 5.10939 16.2734 4.05505 14.3867C3.52774 13.4431 3.1843 12.4787 2.97205 11.6982C2.76447 10.9349 2.66834 10.2954 2.66833 10C2.66833 9.87959 2.70117 9.76148 2.76306 9.6582C3.28988 8.78018 4.26555 8.40372 5.16833 8.56152V5C5.16833 3.94237 6.02575 3.08496 7.08337 3.08496C7.31706 3.08496 7.54039 3.12845 7.74744 3.20508C7.98218 2.41297 8.7151 1.83496 9.58337 1.83496C10.1836 1.83496 10.7186 2.11176 11.0697 2.54395C11.3639 2.35978 11.7107 2.25195 12.0834 2.25195C13.141 2.25195 13.9984 3.10937 13.9984 4.16699V4.42578Z" fill="currentColor"/></svg>',
    'auto-review': '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M9.06543 1.95123C9.66107 1.69076 10.3389 1.69071 10.9346 1.95123L15.9346 4.13873C16.7832 4.51008 17.3311 5.34917 17.3311 6.27545V10.5528C17.3309 14.6017 14.0489 17.8847 10 17.8848C5.95108 17.8846 2.66813 14.6017 2.66797 10.5528V6.27545C2.66797 5.34924 3.21695 4.51012 4.06543 4.13873L9.06543 1.95123ZM10.4014 3.16998C10.1456 3.05814 9.85444 3.05819 9.59863 3.16998L4.59863 5.35748C4.23427 5.51708 3.99805 5.87764 3.99805 6.27545V10.5528C3.99821 13.8671 6.68563 16.5546 10 16.5547C13.3144 16.5546 16.0008 13.8671 16.001 10.5528V6.27545C16.001 5.87756 15.7658 5.51703 15.4014 5.35748L10.4014 3.16998Z" fill="currentColor"/><path d="M13.4678 11.4318L13.333 11.4182H10.833C10.466 11.4183 10.1682 11.7162 10.168 12.0832C10.168 12.4504 10.4659 12.7481 10.833 12.7482H13.333L13.4678 12.7346C13.7706 12.6724 13.9981 12.4044 13.9981 12.0832C13.9979 11.7621 13.7706 11.494 13.4678 11.4318Z" fill="currentColor"/><path d="M7.65336 12.426C7.46431 12.7406 7.05607 12.8424 6.74125 12.6535C6.42646 12.4646 6.32395 12.0563 6.51274 11.7414L7.55668 10.0002L6.51274 8.25899C6.32395 7.94412 6.42646 7.53583 6.74125 7.34688C7.05607 7.15799 7.46431 7.25975 7.65336 7.57442L8.90336 9.6584C9.0296 9.86893 9.0296 10.1315 8.90336 10.342L7.65336 12.426Z" fill="currentColor"/></svg>',
    'full-access': '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M9.06543 1.95123C9.66107 1.69076 10.3389 1.69071 10.9346 1.95123L15.9346 4.13873C16.7832 4.51008 17.3311 5.34917 17.3311 6.27545V10.5528C17.3309 14.6017 14.0489 17.8847 10 17.8848C5.95108 17.8846 2.66813 14.6017 2.66797 10.5528V6.27545C2.66797 5.34924 3.21695 4.51012 4.06543 4.13873L9.06543 1.95123ZM10.4014 3.16998C10.1456 3.05814 9.85444 3.05819 9.59863 3.16998L4.59863 5.35748C4.23427 5.51708 3.99805 5.87764 3.99805 6.27545V10.5528C3.99821 13.8671 6.68563 16.5546 10 16.5547C13.3144 16.5546 16.0008 13.8671 16.001 10.5528V6.27545C16.001 5.87756 15.7658 5.51703 15.4014 5.35748L10.4014 3.16998Z" fill="currentColor"/><path d="M10.8883 13.1116C10.8883 13.6025 10.4903 14.0005 9.99936 14.0005C9.50844 14.0005 9.11047 13.6025 9.11047 13.1116C9.11047 12.6207 9.50844 12.2227 9.99936 12.2227C10.4903 12.2227 10.8883 12.6207 10.8883 13.1116Z" fill="currentColor"/><path d="M10.5169 10.8949L11.1135 7.31519C11.2283 6.62672 10.6974 6 9.99941 6C9.30145 6 8.77053 6.62672 8.88528 7.31519L9.4819 10.8949C9.52406 11.1479 9.74294 11.3333 9.99941 11.3333C10.2559 11.3333 10.4748 11.1479 10.5169 10.8949Z" fill="currentColor"/></svg>',
    custom: '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M9.99944 7.24939C11.5169 7.2495 12.7473 8.47995 12.7475 9.99744C12.7475 11.5151 11.517 12.7454 9.99944 12.7455C8.48176 12.7455 7.2514 11.5151 7.2514 9.99744C7.25155 8.47988 8.48186 7.24939 9.99944 7.24939ZM9.99944 8.57947C9.2164 8.57947 8.58163 9.21442 8.58148 9.99744C8.58148 10.7806 9.2163 11.4154 9.99944 11.4154C10.7825 11.4153 11.4174 10.7805 11.4174 9.99744C11.4173 9.21449 10.7824 8.57958 9.99944 8.57947Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M10.6391 1.67517C11.2939 1.67532 11.8991 2.02577 12.226 2.59314L13.2485 4.36755H15.2963C15.9505 4.36758 16.555 4.71709 16.8823 5.28357L17.5219 6.39001C17.8489 6.95668 17.8481 7.65542 17.5209 8.22205L16.4975 9.99451L17.5239 11.7689C17.8519 12.3357 17.8521 13.0347 17.5248 13.6019L16.8862 14.7084C16.559 15.2747 15.9543 15.6243 15.3002 15.6244H13.2514L12.2299 17.3988C11.9029 17.9663 11.297 18.3168 10.642 18.3168L9.3637 18.3158C8.71064 18.3155 8.10718 17.9678 7.77972 17.4027L6.74847 15.6234L4.69964 15.6244C4.04558 15.6242 3.44087 15.2747 3.1137 14.7084L2.47503 13.6019C2.14791 13.0349 2.14836 12.3366 2.47601 11.7699L3.50237 9.99548L2.47894 8.22205C2.15175 7.65533 2.15174 6.95673 2.47894 6.39001L3.11761 5.28259C3.44458 4.71663 4.04894 4.36813 4.70257 4.36755L6.75042 4.36658L7.77581 2.59119C8.10301 2.02476 8.7076 1.67527 9.36175 1.67517H10.6391ZM9.36273 3.00623C9.1835 3.00623 9.01679 3.10199 8.92718 3.2572L7.82659 5.16345C7.63652 5.49253 7.28473 5.69529 6.90472 5.69568L4.70355 5.69763C4.52451 5.69782 4.3585 5.79355 4.26898 5.94861L3.6303 7.05505C3.54091 7.2102 3.54077 7.40192 3.6303 7.55701L4.73089 9.46326C4.92108 9.7929 4.92135 10.1992 4.73089 10.5287L3.62737 12.4359C3.5378 12.591 3.53792 12.7817 3.62737 12.9369L4.26605 14.0433C4.35567 14.1982 4.52067 14.2932 4.69964 14.2933L6.90276 14.2943C7.28242 14.2946 7.63335 14.497 7.82366 14.8256L8.93011 16.7357C9.01984 16.8905 9.18578 16.9857 9.36468 16.9857H10.642C10.8213 16.9857 10.987 16.89 11.0766 16.7347L12.1752 14.8275C12.3653 14.4975 12.7182 14.2943 13.0991 14.2943H15.3002C15.4794 14.2942 15.6452 14.1985 15.7348 14.0433L16.3725 12.9379C16.4621 12.7826 16.4621 12.5911 16.3725 12.4359L15.27 10.5287C15.1032 10.2404 15.0808 9.89331 15.2055 9.59021L15.269 9.46326L16.3696 7.55701C16.4591 7.40189 16.459 7.21022 16.3696 7.05505L15.7309 5.94861C15.6412 5.79363 15.4754 5.69863 15.2963 5.69861L13.0951 5.69763L12.9535 5.68884C12.6751 5.65158 12.4217 5.50519 12.2504 5.28259L12.1723 5.16443L11.0737 3.2572C10.9841 3.10175 10.8175 3.00525 10.6381 3.00525L9.36273 3.00623Z" fill="currentColor"/></svg>',
  });
  const KIND_MARKS = Object.freeze({ profile: MODE_MARKS.custom });
  const TICK_MARK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M12.725 3c0.1625-0.2375 0.4875-0.3 0.725-0.1375 0.2375 0.1625 0.3 0.4875 0.1375 0.725l-6.3875 9.2625c-0.225 0.3125-0.675 0.3625-0.95 0.0875l-3.7875-3.7625c-0.2125-0.2-0.2125-0.525 0-0.7375 0.2-0.2 0.5375-0.2 0.7375 0l3.425 3.4 6.1-8.8375z" fill="currentColor"/></svg>';
  /* Codex's medium checkmark, which its slash menu uses for the selected row of a submenu; here it marks the effort in
     use in Reasoning's list, at full strength. The approval menu and the Work in menu use the large one, dimmed
     (TICK_MARK). */
  const REASONING_TICK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M11.5625 4.0375c0.1625-0.2375 0.4875-0.3125 0.725-0.1375 0.25 0.1625 0.3 0.4875 0.1375 0.725l-4.8875 7.1875c-0.2375 0.35-0.7375 0.4-1.0375 0.1l-2.875-2.875c-0.2-0.2125-0.2-0.5375 0-0.75 0.2125-0.2 0.5375-0.2 0.75 0l2.55 2.5625 4.6375-6.8125z" fill="currentColor"/></svg>';
  const LOCAL_MARK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M12.6625 2.475c1.025 0 1.8625 0.8375 1.8625 1.8625v5.8125c0.5 0.0375 0.85 0.4625 0.85 0.9375v0.85c0 0.9625-0.75 1.8-1.7375 1.8h-11.2875c-0.9875 0-1.7375-0.8375-1.7375-1.8v-0.85c0-0.475 0.3625-0.9125 0.8625-0.9375v-5.8125c0-1.025 0.8375-1.8625 1.8625-1.8625h9.325zM1.6625 11.9375c0 0.4375 0.3375 0.75 0.6875 0.75h11.2875c0.3625 0 0.6875-0.3125 0.6875-0.75v-0.75h-12.6625v0.75zM3.3375 3.525c-0.45 0-0.8125 0.3625-0.8125 0.8125v5.8h10.95v-5.8c0-0.45-0.3625-0.8125-0.8125-0.8125h-9.325z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/></svg>';
  /* Codex's brain, the icon of Reasoning in the slash menu and of each row in Reasoning's list, in the row's text
     colour. */
  const BRAIN_MARK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 1.475c0.6125 0 1.2375 0.1875 1.725 0.6 0.4125 0.35 0.6875 0.8375 0.775 1.45 1.875 0.5625 2.6 2.8875 1.5 4.425 1 1.4 0.525 3.475-1.05 4.2625-0.375 1.325-1.4625 2.2-2.625 2.3-0.6125 0.0625-1.225-0.1-1.75-0.5125-0.225-0.1625-0.4125-0.3875-0.575-0.625-0.1625 0.2375-0.3625 0.4625-0.575 0.625-0.525 0.4125-1.1375 0.575-1.75 0.5125-1.1625-0.1-2.25-0.975-2.625-2.3-1.575-0.7875-2.05-2.8625-1.05-4.2625-1.1-1.5375-0.375-3.8625 1.5-4.425 0.0875-0.6125 0.3625-1.1 0.775-1.45 0.4875-0.4125 1.1125-0.6 1.725-0.6 0.6125 0.0125 1.2375 0.2125 1.725 0.6375 0.1 0.0875 0.1875 0.1875 0.275 0.3 0.0875-0.1125 0.175-0.2125 0.275-0.3 0.4875-0.425 1.1125-0.625 1.725-0.6375zM7.475 3.975c0-0.5-0.1875-0.85-0.45-1.075-0.2625-0.2375-0.65-0.375-1.0375-0.375-0.3875 0-0.7625 0.125-1.0375 0.35-0.25 0.2125-0.4375 0.55-0.4375 1.05 0 0.2875-0.2125 0.5125-0.475 0.55-1.375 0.2125-1.9875 1.9625-1.0875 3 0.2375 0.275 0.2375 0.6875 0 0.9625-0.775 0.9-0.45 2.4 0.6625 2.875 0.175 0.075 0.325 0.225 0.3875 0.4125l0.025 0.0875 0.05 0.1875c0.275 0.8875 1.0125 1.4125 1.7 1.475 0.35 0.025 0.7125-0.0625 1-0.3 0.2875-0.225 0.55-0.6125 0.7-1.225v-7.975zM8.525 11.95c0.15 0.6125 0.4125 1 0.7 1.225 0.2875 0.2375 0.65 0.325 1 0.3 0.7375-0.075 1.5125-0.6625 1.75-1.6625l0.025-0.0875c0.0625-0.1875 0.2125-0.3375 0.3875-0.4125l0.2-0.1c0.95-0.5625 1.1875-1.925 0.4625-2.775-0.2375-0.275-0.2375-0.6875 0-0.9625l0.075-0.1c0.7875-1.05 0.175-2.7-1.175-2.9-0.25-0.0375-0.4625-0.2625-0.4625-0.55 0-0.5-0.1875-0.8375-0.45-1.05-0.2625-0.225-0.6375-0.35-1.025-0.35-0.4 0-0.775 0.1375-1.0375 0.375-0.225 0.2-0.4 0.4875-0.4375 0.9l-0.0125 0.175v7.975z" fill="currentColor"/></svg>';
  /* The icon on the approval mode's button, which Codex's permissions button shows only when there is no room for the
     mode's name (codex-chrome.css): Codex's own 16px hand for Ask for approval, and the mode's menu icon for every
     other mode. */
  const HAND_MARK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M7.8 0.875c0.525 0 1 0.2625 1.2875 0.65 0.2625-0.175 0.575-0.275 0.9125-0.275 0.9 0 1.625 0.725 1.625 1.625v0.3125c0.175-0.075 0.375-0.1125 0.575-0.1125 0.9 0 1.625 0.7375 1.625 1.625v4.7625c0 1.525-0.475 2.9375-1.4375 3.9875-0.975 1.05-2.4 1.675-4.225 1.675-1.2 0-2.125-0.3-2.9375-0.875-0.8-0.5625-1.4625-1.375-2.175-2.35 0-0.0125-0.0125-0.025-0.025-0.0375-0.275-0.4375-0.7375-1.175-1.1375-1.8-0.2-0.3-0.3875-0.5875-0.5125-0.7875-0.075-0.1125-0.125-0.1875-0.1625-0.25l-0.05-0.075c0-0.0125-0.0125-0.0125-0.0125-0.0125l0 0c0 0 0-0.0125-0.0125-0.025-0.275-0.475-0.3625-0.975-0.2375-1.4125 0.1125-0.4375 0.4-0.775 0.7625-0.9625 0.7-0.3875 1.7-0.25 2.2375 0.6375l0.075 0.1125v-3.6875c0-0.8875 0.7375-1.625 1.625-1.625 0.225 0 0.4375 0.05 0.625 0.125 0.1875-0.7 0.8125-1.225 1.575-1.225zM7.8 1.9375c-0.3125 0-0.575 0.25-0.575 0.5625v4.3375c0 0.2875-0.2375 0.525-0.525 0.525-0.2875 0-0.525-0.2375-0.525-0.525v-3.2375c0-0.3125-0.2625-0.575-0.575-0.575-0.3125 0-0.575 0.2625-0.575 0.575v5.3875c0 0.225-0.15 0.4375-0.3625 0.5-0.225 0.075-0.4625-0.0125-0.5875-0.2l-1.05-1.525c0-0.0125-0.0125-0.025-0.0125-0.0375-0.225-0.375-0.5875-0.4125-0.85-0.275-0.125 0.075-0.2125 0.1875-0.25 0.3125-0.0375 0.125-0.025 0.3375 0.1375 0.625 0 0 0 0 0 0 0.0125 0.0125 0.025 0.0375 0.0375 0.075 0.0375 0.05 0.1 0.1375 0.1625 0.2375 0.1375 0.2 0.3125 0.4875 0.5125 0.8 0.4 0.6125 0.8625 1.3375 1.15 1.7875 0.7 0.9625 1.275 1.65 1.9125 2.1125 0.625 0.4375 1.325 0.675 2.3375 0.675 1.5625 0 2.7-0.5375 3.45-1.3375 0.75-0.8125 1.1625-1.9625 1.1625-3.275v-4.7625c0-0.3125-0.2625-0.575-0.575-0.575-0.3125 0-0.575 0.25-0.575 0.5625v2.575c0 0.3-0.2375 0.525-0.525 0.525-0.2875 0-0.525-0.225-0.525-0.525v-4.3875c0-0.325-0.2625-0.575-0.575-0.575-0.3125 0-0.575 0.25-0.575 0.575v3.3c0 0 0 0 0 0v0.6625c0 0.2875-0.2375 0.525-0.525 0.525-0.2875 0-0.525-0.2375-0.525-0.525v-4.3375c0-0.3125-0.2625-0.5625-0.575-0.5625z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/></svg>';
  function modeButtonMark(value, kind) {
    if (value === 'ask') return HAND_MARK;
    return (MODE_MARKS[value] || KIND_MARKS[kind] || MODE_MARKS.custom).replace('<svg width="18" height="18" ', '<svg width="16" height="16" ');
  }
  const PROFILE_LINE = 'Uses the permissions defined by this profile';
  const DISABLED_WORDS = Object.freeze({ requirements: 'Disabled by requirements.toml',
    sandbox: 'Requires default sandboxed permissions in this workspace', required: '' });
  function approvalRows(options, current) {
    return (Array.isArray(options) ? options : []).filter((o) => o && o.value && o.listed !== false).map((o) => {
      const kind = o.kind === 'profile' ? o.kind : '';
      const off = Object.prototype.hasOwnProperty.call(DISABLED_WORDS, o.disabledBy);
      const why = off ? DISABLED_WORDS[o.disabledBy] : '';
      const own = String(o.description || '');
      return { value: o.value, name: String(o.name || o.value), description: why || own || (kind === 'profile' ? PROFILE_LINE : ''),
        icon: MODE_ICONS[o.value] || KIND_ICONS[kind] || 'circle-outline', mark: MODE_MARKS[o.value] || KIND_MARKS[kind] || '', current: o.value === current,
        tick: TICK_MARK, warn: o.value === 'full-access', disabled: off };
    });
  }
  /* The button's word: the mode's name, and Custom for config.toml's, as Codex's button names them. */
  const approvalWord = (name) => String(name || '').replace(/\s*\(config\.toml\)\s*$/, '').trim();
  /*
   * The words Codex's own buttons in the row under the message box give up where the row has no room for every part of
   * it whole. The approval mode keeps its words where they fit with the others' given up, then Plan where its words
   * fit beside those kept, then IDE context in the room left: Codex's composer footer keeps the words of its
   * permissions and of its Plan down to a fixed width, and shows IDE context's by the room it has after them, the mode
   * first as the other pages' mode keeps its words longest. A button whose words do not fit shows its icon alone,
   * never its words cut short. `fits(off)` lays the row out with the words `off` given up and says whether every part
   * of it fits on its line whole; `shown(word)` whether that button shows its words now (WORDS_GIVE_WAY's names).
   * Returns the words given up: none where the row fits as it is, and all that show where none of them fits, the
   * model's name then cut short as on the other pages.
   */
  const WORDS_GIVE_WAY = Object.freeze(['ide', 'plan', 'mode']);
  function wordsOff(fits, shown = () => true) {
    if (fits([])) return [];
    const off = WORDS_GIVE_WAY.filter((w) => shown(w));
    for (const w of [...WORDS_GIVE_WAY].reverse()) {
      if (!off.includes(w)) continue;
      const kept = off.filter((x) => x !== w);
      if (fits(kept.slice())) off.splice(off.indexOf(w), 1);
    }
    return off;
  }
  /* Whether IDE context keeps its words in the narrow box (fitWords footerFits): the widths of the parts Codex's
     composer footer holds on its one line, IDE context's with its words, the row's gap between each two and `keep`
     between the footer's two groups, inside `room`, give or take `grain`. */
  function footerWordsFit(widths, room, gap, keep, grain = 0) {
    const shown = widths.filter((w) => w > 0);
    return shown.reduce((t, w) => t + w, 0) + gap * Math.max(0, shown.length - 1) + keep <= room + grain;
  }
  /*
   * Lays out the row under a message box wider than 400px, as Codex's composer footer keeps its controls on one line
   * by dropping their labels as it narrows. A row that does not fit first drops the labels of Codex's own buttons
   * (wordsOff). If it still does not fit with all of them dropped, the information, Focus view and sound buttons,
   * the context ring and the agent map's pill move to a line of their own under it (codex-chrome.css
   * data-cx-line), so that the buttons do not wrap onto another line and grow the message box as the page narrows or
   * as the pill comes and goes. `fits(line, off)` lays the row out, with that second line when `line` is true and the
   * labels in `off` hidden, and says whether the row fits.
   */
  function rowLayout(fits, shown = () => true) {
    /* The result of wordsOff's first try, with no labels hidden. */
    let whole = null;
    const off = wordsOff((o) => { const ok = fits(false, o); if (whole === null) whole = ok; return ok; }, shown);
    if (whole) return { line: false, off: [] };
    if (off.length && fits(false, off.slice())) return { line: false, off };
    return { line: true, off: wordsOff((o) => fits(true, o), shown) };
  }
  /* The least room, in pixels, the official panel keeps between the controls on either side of the spacer in Codex's
     composer footer before it moves controls to a second line under the row. */
  const ROW_KEEP = 8;
  const ringShareWords = (pct) => (typeof pct === 'number' && isFinite(pct) ? `${Math.round(Math.max(0, Math.min(100, pct)))}%` : '');
  /*
   * The channel select while the conversation moves to another channel (the host's `moving` on its options): it names
   * the channel it goes to Moving… and takes no pick until the move has ended, when the next options paint it again.
   */
  const MOVING_WORD = 'Moving…';
  function channelMoving(sel, moving) {
    if (!sel) return;
    const to = moving && moving.id === 'channel' ? String(moving.value || '') : '';
    const opt = to ? [...(sel.options || [])].find((o) => o.value === to) : null;
    sel.disabled = !!opt;
    sel.classList.toggle('cx-moving', !!opt);
    if (!opt) return;
    sel.value = to;
    opt.textContent = MOVING_WORD;
    sel.title = `Moving this conversation to channel ${to}`;
  }
  const APPROVAL_TITLE = 'How should Codex actions be approved?';
  const APPROVAL_LEARN = 'https://developers.openai.com/codex/concepts/sandboxing#how-you-control-it';
  /* Where Learn more in the Full access dialog links to: the sandboxing page, as in the approval menu, or for a Cyber
     model the auto-review configuration, as Codex's dialog links them. */
  const FULL_ACCESS_LEARN = Object.freeze({ plain: APPROVAL_LEARN, cyber: 'https://learn.chatgpt.com/docs/sandboxing/auto-review#configuration' });
  /* Codex's drawings for the Full access dialog: the coloured icons of its capabilities and the warning sign before its
     title and on Confirm. The home page (media/codex-home.js) draws the same ones. */
  const FULL_ACCESS_MARKS = Object.freeze({
    files: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.3l2 2h7.7A2.5 2.5 0 0 1 21 9.5V10H3z" fill="#2E9EFF"/><path d="M3 10h18v6.5A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5z" fill="#68C4FF"/></svg>',
    terminal: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="#8A8A8A"/><path d="M8 9.5l2.5 2.5L8 14.5M12.5 15h3.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    internet: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#34C759"/><path d="M3.5 12h17M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" fill="none" stroke="#fff" stroke-width="1.3"/></svg>',
    warning: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M7.1 2.6a1 1 0 0 1 1.8 0l5.6 9.8a1 1 0 0 1-.9 1.5H2.4a1 1 0 0 1-.9-1.5zM8 6v3.2M8 11.2v.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  });
  /* The texts the host sends for that dialog ('cxChromeFullAccess' words, media/codex-home.js FULL_ACCESS_WORDS); null
     unless they include a title, Confirm and Cancel. */
  function fullAccessWords(w) {
    if (!w || typeof w !== 'object') return null;
    const str = (v) => (typeof v === 'string' ? v.slice(0, 400) : '');
    const out = {};
    for (const k of ['title', 'cyberTitle', 'cyberRisk', 'text', 'risk', 'canTurnOff', 'cyberAdvice', 'learn', 'cancel', 'confirm']) out[k] = str(w[k]);
    out.caps = (Array.isArray(w.caps) ? w.caps : []).filter((c) => c && typeof c === 'object' && FULL_ACCESS_MARKS[c.icon] && c.icon !== 'warning').slice(0, 3)
      .map((c) => ({ icon: c.icon, title: str(c.title), description: str(c.description) }));
    return out.title && out.confirm && out.cancel ? out : null;
  }
  const IDE_HOVER = Object.freeze(['Include context from IDE such as selection state and open files', '/ide to toggle']);
  /* The same hover as Codex's conversation page lays it out: centred over the button, 4px from it, its first line
     broken after "such as", and /ide as a key under it. */
  const IDE_TIP = Object.freeze({ lines: Object.freeze(['Include context from IDE such as', 'selection state and open files']), key: '/ide', after: 'to toggle' });
  /* IDE context shows only while it is on, as on Codex's composer, where a click turns it off and /ide on again: the
     button's name, and the slash menu's words for /ide while IDE context is on and while it is off. */
  const IDE_OFF = 'Turn off IDE context';
  const ideSlashWords = (on) => (on ? 'Turn IDE context off' : 'Include current selection, open files, and other context from your IDE');
  /* The / button's tooltip on a Codex page, the Claude Code panel's text. */
  const SLASH_HOVER = 'Show command menu (/)';
  /* Codex's own 16px icons for IDE context (a pointer with the rays of a click), Plan (a light bulb with rays) and Goal
     (a target with an arrow in it), in the row under the box. */
  const svg16 = (body) => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`;
  const IDE_MARK = svg16('<path d="M7.8625 9.3125c-0.2875-0.9 0.575-1.75 1.475-1.4375l5.025 1.75c0.975 0.3375 1.0375 1.7 0.0875 2.125l-1.825 0.825c-0.025 0.0125-0.0375 0.025-0.05 0.05l-0.95 1.9c-0.45 0.9125-1.8 0.8125-2.1125-0.1625l-1.65-5.05zM8.9875 8.8625c-0.075-0.025-0.15 0.05-0.125 0.125l1.65 5.05c0.0125 0.025 0.025 0.0375 0.025 0.05 0.0125 0.0125 0.0375 0.0125 0.0625 0.0125 0.0125 0.0125 0.0375 0 0.05 0 0.0125-0.0125 0.025-0.025 0.0375-0.05l0.95-1.9c0.125-0.2375 0.3125-0.425 0.55-0.5375l1.8375-0.8125c0.025-0.0125 0.0375-0.025 0.0375-0.0375 0.0125-0.0125 0.0125-0.0375 0.0125-0.0625 0-0.025 0-0.0375-0.0125-0.05-0.0125-0.0125-0.025-0.025-0.05-0.0375l-5.025-1.75z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/><path d="M4.3625 10.025c0.2125-0.2125 0.5375-0.2125 0.75 0 0.2 0.2 0.2 0.5375 0 0.7375l-1.425 1.4125c-0.2 0.2125-0.5375 0.2125-0.7375 0-0.2-0.2-0.2-0.5375 0-0.7375l1.4125-1.4125z" fill="currentColor"/><path d="M1.9 5.5l1.9375 0.525c0.275 0.075 0.45 0.3625 0.375 0.6375-0.075 0.2875-0.3625 0.45-0.65 0.375l-1.925-0.5125c-0.2875-0.075-0.45-0.375-0.375-0.65 0.075-0.275 0.3625-0.45 0.6375-0.375z" fill="currentColor"/><path d="M11.4375 2.95c0.2-0.2 0.5375-0.2 0.7375 0 0.2125 0.2 0.2125 0.5375 0 0.7375l-1.4125 1.425c-0.2 0.2-0.5375 0.2-0.7375 0-0.2125-0.2125-0.2125-0.5375 0-0.75l1.4125-1.4125z" fill="currentColor"/><path d="M5.875 1.2625c0.275-0.075 0.575 0.0875 0.65 0.375l0.5125 1.925c0.075 0.2875-0.0875 0.575-0.375 0.65-0.275 0.075-0.5625-0.1-0.6375-0.375l-0.525-1.9375c-0.075-0.275 0.1-0.5625 0.375-0.6375z" fill="currentColor"/>');
  const PLAN_MARK = svg16('<path d="M8 3.8125c1.075 0 2.1 0.3375 2.8625 1.025 0.7625 0.6875 1.2375 1.6875 1.2375 2.925 0 1.25-0.475 2.1125-0.9125 2.7875-0.2125 0.35-0.4 0.625-0.5375 0.9-0.1375 0.25-0.2 0.475-0.2 0.7125v0.55c0 0.6875-0.2625 1.2875-0.725 1.7-0.45 0.4-1.0625 0.6125-1.725 0.6125-0.6625 0-1.275-0.2125-1.725-0.6125-0.4625-0.4125-0.725-1.0125-0.725-1.7v-0.55c0-0.2375-0.0625-0.4625-0.2-0.7125-0.1375-0.275-0.325-0.55-0.5375-0.9-0.4375-0.675-0.9125-1.5375-0.9125-2.7875 0-1.2375 0.475-2.2375 1.2375-2.925 0.7625-0.6875 1.7875-1.025 2.8625-1.025zM6.6 12.7125c0 0.4125 0.15 0.7125 0.375 0.9125 0.2375 0.2125 0.5875 0.35 1.025 0.35 0.4375 0 0.7875-0.1375 1.025-0.35 0.225-0.2 0.375-0.5 0.375-0.9125v-0.1625h-2.8v0.1625zM8 4.8625c-0.85 0-1.6125 0.275-2.1625 0.75-0.525 0.4875-0.8875 1.2-0.8875 2.15 0 0.95 0.35 1.6125 0.75 2.2375 0.1875 0.3 0.4125 0.6375 0.5875 0.975 0.0875 0.1625 0.1625 0.3375 0.2125 0.525h3c0.05-0.1875 0.125-0.3625 0.2125-0.525 0.175-0.3375 0.4-0.675 0.5875-0.975 0.4-0.625 0.75-1.2875 0.75-2.2375 0-0.95-0.3625-1.6625-0.8875-2.15-0.55-0.475-1.3125-0.75-2.1625-0.75z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/><path d="M2 7.1375c0.2875 0 0.525 0.2375 0.525 0.525 0 0.3-0.2375 0.525-0.525 0.525h-1.1625c-0.3 0-0.525-0.225-0.525-0.525 0-0.2875 0.225-0.525 0.525-0.525h1.1625z" fill="currentColor"/><path d="M15.1625 7.1375c0.3 0 0.525 0.2375 0.525 0.525 0 0.3-0.225 0.525-0.525 0.525h-1.1625c-0.2875 0-0.525-0.225-0.525-0.525 0-0.2875 0.2375-0.525 0.525-0.525h1.1625z" fill="currentColor"/><path d="M2.5625 2.225c0.2-0.2 0.5375-0.2 0.75 0l0.775 0.775c0.2 0.2125 0.2 0.5375 0 0.75-0.2125 0.2-0.5375 0.2-0.75 0l-0.775-0.775c-0.2-0.2125-0.2-0.5375 0-0.75z" fill="currentColor"/><path d="M12.6875 2.225c0.2125-0.2 0.55-0.2 0.75 0 0.2 0.2125 0.2 0.5375 0 0.75l-0.775 0.775c-0.2125 0.2-0.5375 0.2-0.75 0-0.2-0.2125-0.2-0.5375 0-0.75l0.775-0.775z" fill="currentColor"/><path d="M8 0.475c0.2875 0 0.525 0.2375 0.525 0.525v1.1625c0 0.3-0.2375 0.525-0.525 0.525-0.2875 0-0.525-0.225-0.525-0.525v-1.1625c0-0.2875 0.2375-0.525 0.525-0.525z" fill="currentColor"/>');
  const GOAL_MARK = svg16('<path d="M8 0.8125c0.2875 0 0.525 0.2375 0.525 0.525 0 0.2875-0.2375 0.525-0.525 0.525-3.3875 0-6.1375 2.75-6.1375 6.1375 0 3.3875 2.75 6.1375 6.1375 6.1375 3.3875 0 6.1375-2.75 6.1375-6.1375 0-0.2875 0.2375-0.525 0.525-0.525 0.3 0 0.525 0.2375 0.525 0.525 0 3.975-3.2125 7.1875-7.1875 7.1875-3.975 0-7.1875-3.2125-7.1875-7.1875 0-3.975 3.2125-7.1875 7.1875-7.1875z" fill="currentColor"/><path d="M6.875 3.9375c0.2875-0.0875 0.575 0.075 0.65 0.35 0.0875 0.2875-0.075 0.575-0.35 0.65-1.3 0.375-2.25 1.575-2.25 2.9875 0 1.725 1.4 3.1125 3.1125 3.1125 1.4 0 2.575-0.9125 2.975-2.175 0.075-0.2875 0.375-0.4375 0.65-0.35 0.275 0.0875 0.4375 0.375 0.35 0.6625-0.525 1.6875-2.1125 2.9125-3.975 2.9125-2.3 0-4.1625-1.8625-4.1625-4.1625 0-1.8875 1.275-3.4875 3-3.9875z" fill="currentColor"/><path d="M11.375 0.95c0.5-0.3625 1.2375-0.0125 1.225 0.6375l-0.0125 1.8125 1.8-0.025 0.125 0.0125c0.6125 0.0875 0.9 0.85 0.4375 1.3125l-2.025 2.025c-0.1875 0.1875-0.45 0.3-0.725 0.3h-2.5l-1.325 1.325c-0.2125 0.2-0.5375 0.2-0.75 0-0.2-0.2125-0.2-0.5375 0-0.75l1.3375-1.325v-2.5c0-0.2625 0.1125-0.525 0.3-0.725l2.0125-2.0125 0.1-0.0875zM10.0125 3.7875v2.1875h2.175l1.5375-1.5375-2.2 0.025 0.025-2.2125-1.5375 1.5375z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/>');
  /* A button's icon and the round × that replaces it on hover or keyboard focus (codex-chrome.css .cx-swap), as Codex's
     IDE context, Plan and Goal buttons show what a click does. Both sit in one cell so that the button keeps its width.
     `clear` is the × the home page draws (codex-home.js CLEAR_MARK), which the host puts in the page (#cxClearMark,
     src/ui/chat-panel.js). */
  const swapMark = (own, clear) => `<span class="cx-swap-own">${own}</span><span class="cx-swap-x">${clear || ''}</span>`;
  /* The approval mode's hover and the model pill's, as Codex's composer has them. */
  const MODE_HOVER = Object.freeze(['Change permissions']);
  const MODEL_KEY = 'Ctrl+Shift+M';
  const modelHover = (explicit) => [explicit ? 'Select effort' : 'Select model', MODEL_KEY];
  /* How far Codex's tooltip is from the control it describes: its default side offset, which the header's buttons and
     the composer's dropdowns (the approval mode, the model) have. */
  const TIP_GAP_MENU = 2;
  /* A goal bar button's tooltip ends 6px above the bar's top edge, as on Codex's panel. goalTipGap(buttonTop, barTop)
     gives the gap to leave above the button for that, or 6px when the bar's top is not known. */
  const GOAL_TIP_GAP = 6;
  const goalTipGap = (buttonTop, barTop) => (Number.isFinite(buttonTop) && Number.isFinite(barTop) ? Math.max(0, buttonTop - barTop) : 0) + GOAL_TIP_GAP;
  /* Puts the id of a hover box in `node`'s aria-describedby (`on`), or takes it out, keeping the ids already there: a
     control that its own words describe (the speed switch's) is described by its hover box as well while that shows. */
  function describedBy(node, id, on) {
    const ids = String(node.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== id);
    if (on) ids.push(id);
    if (ids.length) node.setAttribute('aria-describedby', ids.join(' '));
    else node.removeAttribute('aria-describedby');
  }
  /* Esc on a running turn, as Codex's composer takes it: with nothing else for it to close, the first press arms the
     stop button for STOP_ARM_MS, which then shows "Esc" in place of its mark, and a second press within that time stops
     the turn. Presses that Codex's composer ignores are taken here and do nothing: a held key (`repeat`); one with a
     modifier, Shift included (`mods`); one within ESC_QUIET_MS of an Esc that something open over the page or a waiting
     card handled, or of another ignored press (`soon`); and, while a request's card stands in for the message box
     (`covered`), any Esc the card does not handle, since Codex's page then has no box to stop the turn from. After the
     page answers an approval and until the host says it is over (`settling`), Esc does nothing, as on Codex's own page,
     where the focus is still on the answered card at that point. Returns 'arm', 'stop' (which the page carries out as
     chat.js's escapeAction does), 'hold' for a press taken that does nothing, or '' when the key is not this function's
     to handle. */
  const STOP_ARM_MS = 2000;
  const ESC_QUIET_MS = 500;
  /* Elements that handle Esc themselves: the model's question card (codex-ask.js), a docked question, a request's card
     (codex-timeline.js), Implement this plan? and Find in session. Codex's composer likewise leaves Esc to its request
     cards (their request-navigation boundary) and to its find field. */
  const ESC_OWN = '.cx-ask-card, .cc-ask.docked, .cx-asking, #implementAsk, #claudeFind';
  function escapeStep({ key, repeat = false, composing = false, mods = false, running = false, stops = true, open = false, armed = false, settling = false, soon = false,
    covered = false } = {}) {
    if (key !== 'Escape' || composing || open) return '';
    if (settling) return 'hold';
    if (covered) return running && stops !== false ? 'hold' : '';
    if (!running || stops === false) return '';
    if (mods || repeat || soon) return 'hold';
    return armed ? 'stop' : 'arm';
  }
  /* Ctrl+Shift+M opens the model popup on both pages: Codex's key is Ctrl itself, also on a Mac, where Cmd+Shift+M
     stays VS Code's. */
  const modelKey = (e) => !!e && typeof e.key === 'string' && e.key.toLowerCase() === 'm' && !!e.shiftKey && !!e.ctrlKey && !e.metaKey && !e.altKey;

  /* The slash menu's description of /compact, with how full the context is when that is known. */
  const compactDescription = (share) => (typeof share === 'number' && isFinite(share) ? `Compact this chat's context (${Math.round(share)}% full)` : "Compact this chat's context");
  /* How full the context is for /compact, as Codex's composer counts it: the last call's input and output (Codex's
     totalTokens of the call) out of the window; the context in use where the head has no last call. Null without a
     window. */
  function compactShare(h) {
    const window = h ? num(h.contextWindow) : 0;
    if (!window) return null;
    const c = h.lastCall && typeof h.lastCall === 'object' ? h.lastCall : null;
    const used = c ? num(c.input) + num(c.output) : typeof h.contextUsed === 'number' ? Math.max(0, h.contextUsed) : null;
    return used === null ? null : (100 * Math.min(used, window)) / window;
  }
  /* The descriptions of the slash menu's rows Codex's composer words its own way; /plan's and /ide's say what a pick
     does now. */
  const SLASH_WORDS = Object.freeze({ fork: 'Branch this chat', mcp: 'Show MCP server status' });
  const planSlashWords = (on) => (on ? 'Turn plan mode off' : 'Turn plan mode on');
  /* The commands whose rows open a list of their own (›), as Codex's composer has Branch chat, MCP, Model and
     Reasoning. */
  const SUBMENUS = Object.freeze({ fork: 'Branch chat', mcp: 'MCP', model: 'Model', reasoning: 'Reasoning' });
  /* The rows of the slash menu Codex's own panel names by their title rather than by their command; the others keep
     their /command. Model is Codex's own row only where its composer lists it (create's slashTitle); the speeds' rows
     are titled by their names, Fast and Ultrafast. */
  const SLASH_TITLES = Object.freeze({ fork: 'Branch chat', compact: 'Compact', feedback: 'Feedback', goal: 'Goal', ide: 'IDE context', init: 'Init',
    mcp: 'MCP', plan: 'Plan mode', status: 'Status', new: 'New chat', review: 'Code review', reasoning: 'Reasoning', persistent: 'Persistent mode',
    approve: 'Approve', memories: 'Memories', fast: 'Fast', ultrafast: 'Ultrafast', sketch: 'Sketch' });
  const slashTitle = (it) => (it && typeof it.name === 'string' && Object.prototype.hasOwnProperty.call(SLASH_TITLES, it.name) ? SLASH_TITLES[it.name] : '');
  /* Icons for the slash menu rows of Codex's own commands. */
  const SLASH_ICONS = Object.freeze({ compact: 'circle-large-outline', init: 'file' });
  const slashIcon = (it) => (it && !it.page && typeof it.name === 'string' && Object.prototype.hasOwnProperty.call(SLASH_ICONS, it.name) ? SLASH_ICONS[it.name] : '');
  /* Codex's id of a speed's row, which its slash menu scores the words on with the row's title: service-tier:<tier>,
     the tier being the one of `speeds` (the host's 'codexSpeeds' tiers) whose command the row is; '' for any other. */
  function slashIdOf(it, speeds) {
    const t = it && it.page && typeof it.name === 'string' && speeds && Array.isArray(speeds.tiers)
      ? speeds.tiers.find((x) => x && x.command && x.command === it.name) : null;
    return t && typeof t.id === 'string' && t.id ? `service-tier:${t.id}` : '';
  }
  /*
   * The rows of Model's Recent models, from the host's 'cxChromeRecent' { rows: [{ model, name, effort, tier, tierName }] }
   * (media/recent-models.js recentRows): the model's name with the effort's name under it, the speed on the right and,
   * for the first three rows as in Codex, the number key that picks it.
   */
  function recentMenuRows(rows) {
    return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.model === 'string' && r.model).slice(0, 3).map((r, i) => ({
      id: `${r.model}:${r.effort || ''}:${r.tier || ''}`, label: shortName(String(r.name || r.model)), description: r.effort ? effortName(r.effort) : '',
      lead: String(i + 1), trail: r.tier ? String(r.tierName || r.tier) : '', model: r.model, effort: r.effort || '', tier: r.tier || null,
    }));
  }
  /* The rows of Reasoning: the efforts of the effort option ({ value, values: [{ value, name }] }), by Codex's names, the
     one in use marked with Codex's check, and each led by Codex's brain. */
  function reasoningRows(o) {
    const values = o && Array.isArray(o.values) ? o.values.filter((v) => v && typeof v.value === 'string' && v.value) : [];
    return values.map((v) => ({ id: v.value, label: effortName(v.value), icon: 'lightbulb', mark: BRAIN_MARK, current: v.value === o.value, tick: REASONING_TICK, effort: v.value }));
  }
  /* The key over Recent models that opens it, as Codex has it: Ctrl+Cmd+M on a Mac, Alt+M elsewhere. */
  const RECENT_KEY = (mac) => (mac ? 'Ctrl+Cmd+M' : 'Alt+M');
  const recentKey = (e, mac) => !!e && typeof e.key === 'string' && e.key.toLowerCase() === 'm' && !e.shiftKey
    && (mac ? !!e.ctrlKey && !!e.metaKey && !e.altKey : !!e.altKey && !e.ctrlKey && !e.metaKey);
  /* The menu Work locally opens and the button's hover, as Codex's: Work in for a conversation that has not started, else
     Continue in; Local's hover names the branch checked out, or "your branch" where there is none to name. */
  const WHERE_HOVER = 'Select where to run the chat';
  const whereTitle = (started) => (started ? 'Continue in' : 'Work in');
  const localHover = (branch) => `Work on ${typeof branch === 'string' && branch.trim() ? branch.trim() : 'your branch'}`;
  /* Whether Work locally shows: not over a conversation that has not started in a folder outside any git repository,
     as Codex's draws no such button there. */
  const whereShown = ({ started = false, git = true } = {}) => started || git;
  /* Where the conversation's folder is, from the page's HTML (body data-cx-where, src/host/codex-chrome.js whereOf). */
  function whereBoot(body) {
    let v = null;
    try { v = JSON.parse((body && body.dataset && body.dataset.cxWhere) || 'null'); } catch (_) { v = null; }
    if (!v || typeof v !== 'object') return null;
    return { git: v.git !== false, ...(typeof v.started === 'boolean' ? { started: v.started } : {}) };
  }
  /* What a click on the meter says over it once Codex answers, and after how long a click Codex has not answered says
     so. */
  const COMPACT_SAID = Object.freeze({ started: 'Compaction started', busy: 'Compact is disabled while a chat is in progress',
    sent: 'Asked Codex to compact this conversation; it has not answered yet' });
  const COMPACT_WAIT_MS = 8000;
  const FLASH_MS = 3000;
  const compactSaid = (outcome, reason = '') => COMPACT_SAID[outcome] || `Could not compact: ${String(reason || '').slice(0, 200) || 'Codex refused'}`;
  /* The MCP submenu's rows from the host's 'cxChromeMcp' ({ servers: [{ name, state, how }], error? }), as Codex's:
     each server by name, with Enabled or Disabled beside it and how it signs in under it. */
  function mcpMenuRows(m) {
    if (!m) return [{ id: 'loading', label: 'Loading MCP status…', icon: 'loading', disabled: true }];
    if (m.error) return [{ id: 'error', label: 'Unable to load MCP status', icon: false, disabled: true }];
    const list = (Array.isArray(m.servers) ? m.servers : []).filter((s) => s && typeof s.name === 'string' && s.name);
    if (!list.length) return [{ id: 'empty', label: 'No MCP servers configured', icon: false, disabled: true }];
    return list.map((s) => ({ id: `mcp-server:${s.name}`, label: s.name, side: String(s.state || ''), secondary: String(s.how || ''), icon: false, disabled: true }));
  }

  /*
   * The model popup, as Codex's composer has it on a conversation's page and on the home page alike: a box of two views
   * that flip in place. The first is the effort's slider under a head that names the effort and the model; the head is
   * the "Select model" button, which flips to the second, the list of models. A model picked there flips back to the
   * slider; the box stays open until Escape, a click outside it or its button closes it, and opens on the slider again.
   */
  const PICKER_WORDS = Object.freeze({ toggle: 'Select model', heading: 'Select model', defaultName: 'Default', defaultLine: 'Recommended set of models',
    unavailable: 'Could not load models', retry: 'Retry loading models', speed: 'Speed', experiments: 'Experiments' });
  /* The box's width, and how far its list may grow before it scrolls, as Codex's. */
  const PICKER_WIDTH = 254;
  const PICKER_LIST_MAX = 316;
  /* The box's bottom PICKER_GAP pixels over its button, its right edge at the button's, and PICKER_EDGE pixels from
     the page's sides at the least. */
  const PICKER_GAP = 8;
  const PICKER_EDGE = 7;
  /*
   * The rows of the list, as Codex's list has them: Default, the recommended set (Codex's default slider), while there
   * is one, checked while the choice is not explicit; then each model in the order Codex lists them, by the name its
   * composer gives it, the one in use checked while the choice is explicit. A model Codex does not list has no row. An
   * experimental model (its id starting EXPERIMENT_PREFIX) is of the group 'experiment', which the list keeps in its
   * Experiments section, as Codex's.
   *   [{ kind: 'default' | 'model', id, name, line?, checked, group? }]
   */
  const EXPERIMENT_PREFIX = 'codex_experiment:';
  function pickerRows({ models = [], model = '', effort = '', set = [], explicit = false } = {}) {
    const ids = Array.isArray(set) ? set.filter((x) => typeof x === 'string' && x.includes(':')) : [];
    const onDefault = !explicit && ids.includes(`${slugOf(model)}:${effort}`);
    const rows = ids.length ? [{ kind: 'default', id: '', name: PICKER_WORDS.defaultName, line: PICKER_WORDS.defaultLine, checked: onDefault }] : [];
    for (const m of Array.isArray(models) ? models : []) {
      if (!m || typeof m.id !== 'string' || !m.id) continue;
      const row = { kind: 'model', id: m.id, name: shortName(m.name || slugOf(m.id)), checked: !onDefault && m.id === model };
      if (slugOf(m.id).startsWith(EXPERIMENT_PREFIX)) row.group = 'experiment';
      rows.push(row);
    }
    return rows;
  }
  /*
   * Where the box goes against its button `a` (a client rect), at `size` ({ w, h }) in a page of `page` ({ w, h }):
   * over the button while it fits there or there is more room over it than under it, else under it; `room` is the height
   * the box may take on that side. { left, side: 'top', bottom, room } or { left, side: 'bottom', top, room }.
   */
  function pickerPlace(a, size, page) {
    const w = Math.min(size.w, page.w - 2 * PICKER_EDGE);
    const left = Math.max(PICKER_EDGE, Math.min(a.right - w, page.w - w - PICKER_EDGE));
    const over = a.top - PICKER_GAP - PICKER_EDGE;
    const under = page.h - a.bottom - PICKER_GAP - PICKER_EDGE;
    if (size.h <= over || over >= under) return { left, side: 'top', bottom: page.h - (a.top - PICKER_GAP), room: Math.max(0, over) };
    return { left, side: 'bottom', top: a.bottom + PICKER_GAP, room: Math.max(0, under) };
  }
  /* Where the focus goes from item `i` of `n` for `key`, as in Codex's popup: Down and Tab forward, Up and Shift+Tab back,
     round both ways, Home and End to the ends where `ends`; from no item (-1) forward to the first, back to the last.
     -1 for a key that does not move it. */
  function pickerStep(i, n, key, { shift = false, ends = false } = {}) {
    if (!n) return -1;
    const back = key === 'ArrowUp' || (key === 'Tab' && shift);
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Tab') return i < 0 ? (back ? n - 1 : 0) : (i + (back ? n - 1 : 1)) % n;
    if (ends && key === 'Home') return 0;
    if (ends && key === 'End') return n - 1;
    return -1;
  }
  /* How long the letters typed in the popup add up before they start again, as in Codex's menus. */
  const TYPE_MS = 1000;
  /*
   * The control letters typed in the popup go to, as in Codex's menus: of `values`, the words of the popup's controls in
   * their order, the first from `current` (the words of the one with the focus, undefined for none) on that starts with
   * `search`, whatever the case. One letter, or one letter typed again and again ("666"), goes on from the control after
   * `current`, so that the letter goes round the controls it starts; more letters ("6.2") may stay on `current`. A
   * `current` without words starts from the first. The index of the first control with those words, or -1 for none
   * and for `current` itself.
   */
  function pickerMatch(values, search, current) {
    const list = Array.isArray(values) ? values.map((v) => String(v == null ? '' : v)) : [];
    const typed = String(search || '');
    if (!list.length || !typed) return -1;
    const want = (typed.length > 1 && [...typed].every((c) => c === typed[0]) ? typed[0] : typed).toLowerCase();
    const from = Math.max(current ? list.indexOf(current) : -1, 0);
    let order = list.map((_, i) => list[(from + i) % list.length]);
    if (want.length === 1) order = order.filter((v) => v !== current);
    const hit = order.find((v) => v.toLowerCase().startsWith(want));
    return hit === undefined || hit === current ? -1 : list.indexOf(hit);
  }
  /* Codex's marks in the popup: the arrow after the model's name and the check on the row in use. */
  const CHEVRON_MARK = '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHECK_MARK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHECK_IMAGE = CHECK_MARK.replace(' aria-hidden="true"', ' role="img"');
  /* The controls of a view the keys move along, in their order. */
  const PICKER_FOCUS = '.cx-mp-toggle, .cx-mp-reset, .cx-effort-track, .home-effort-track, .cx-effort-persistent, .home-effort-persistent, .cx-mp-row, .cx-mp-more';
  /*
   * The slider as a screen reader gets it, as Codex's: the track is a menu item named Power, described by a live line
   * that says the stop in use (powerSaid) and by the words for its keys; Persistent's button is described by the same
   * two; the stops are drawn for the eye alone. The live line stays the same element as the slider is drawn again, so
   * that a screen reader reads each new stop.
   */
  const POWER_WORDS = Object.freeze({ name: 'Power', keys: 'ArrowLeft ArrowRight', how: 'Use Left and Right arrow keys to adjust power' });
  /* The efforts as that line names them, in the words of Codex's slider: Medium is Standard, High is Extended. */
  const SAID_NAMES = Object.freeze({ medium: 'Standard', high: 'Extended' });
  const saidName = (effort) => SAID_NAMES[String(effort || '').toLowerCase()] || effortName(effort);
  /* The live line for the stop at `place` of `all`: the model and the effort ("6.3 Astra Standard, 2 of 6."). */
  const powerSaid = ({ model = '', effort = '', place = 1, all = 1 } = {}) => `${model ? `${model} ` : ''}${saidName(effort)}, ${place} of ${all}.`;
  /* What Codex's list says of a locked model and of one whose usage is used up, under its heading for a screen reader. */
  const LIST_SAID = Object.freeze({ locked: 'Locked, opens access options', limited: 'Usage limit reached' });
  const tagged = (doc, tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  /*
   * The slider view's head: the "Select model" button and, where given, Reset to default (`reset`, an element) in its
   * top right corner. While the choice is explicit (`pair` false) the button holds the effort's name over the model
   * and its arrow, else, on Codex's default slider, the model, its effort after it and the arrow in one line; either
   * way the model comes first, as a screen reader reads Codex's ("6.3 Astra Light"), the page's style placing them.
   * The button's words describe it, as Codex's do. `effort` is { text, cls } for the effort's words, `model` the
   * model's words; `usage` puts USAGE_WORDS in the model's place, without the arrow (usageNote), as `note` puts its words
   * there (KEEP_WORDS, while the pointer holds towards Persistent, pickerDrag); `speed` is the speed control
   * (speedControl) for its left. The button and Reset
   * to default are menu items, as Codex's are. { top, toggle }
   */
  let headSeq = 0;
  function pickerHead(doc, { pair = false, effort = { text: '', cls: '' }, model = '', reset = null, usage = false, note = '', speed = null } = {}) {
    const top = tagged(doc, 'div', 'cx-mp-top');
    top.dataset.explicit = pair ? 'false' : 'true';
    const toggle = tagged(doc, 'button', 'cx-mp-toggle');
    toggle.type = 'button';
    toggle.setAttribute('role', 'menuitem');
    toggle.setAttribute('aria-label', PICKER_WORDS.toggle);
    const inner = tagged(doc, 'span', 'cx-mp-toggle-in');
    inner.id = `cx-mp-head-${++headSeq}`;
    toggle.setAttribute('aria-describedby', inner.id);
    const eff = tagged(doc, 'span', `cx-mp-effort${effort.cls ? ` ${effort.cls}` : ''}`, effort.text || '');
    const mod = tagged(doc, 'span', 'cx-mp-model', model || '');
    mod.dataset.model = model || '';
    inner.append(mod, eff);
    toggle.append(inner);
    top.append(toggle);
    /* The speed control (speedControl) at the head's left, after the button for a screen reader, as Codex's. */
    if (speed) { top.append(speed); top.dataset.speed = 'true'; }
    if ((usage || note) && !pair) {
      top.dataset.usage = 'true';
      mod.textContent = note || USAGE_WORDS;
    } else inner.append(chevron(doc));
    if (reset) { reset.classList.add('cx-mp-reset'); reset.setAttribute('role', 'menuitem'); top.append(reset); }
    return { top, toggle };
  }
  const chevron = (doc) => { const c = tagged(doc, 'span', 'cx-mp-chev'); c.innerHTML = CHEVRON_MARK; return c; };
  /* The head `top` (pickerHead's) as it is without USAGE_WORDS: the model's words and the arrow back. */
  function pickerHeadPlain(top) {
    if (!top || !top.dataset || top.dataset.usage !== 'true') return false;
    delete top.dataset.usage;
    const mod = top.querySelector('.cx-mp-model');
    const inner = top.querySelector('.cx-mp-toggle-in');
    if (mod) mod.textContent = mod.dataset.model || '';
    if (inner && !inner.querySelector('.cx-mp-chev')) inner.append(chevron(top.ownerDocument));
    return true;
  }
  /*
   * The words Codex's head has for a while once Ultra or Persistent is picked: picked on the slider while the choice is
   * explicit and the model stays the one in use, the head says USAGE_WORDS in the model's place, without the arrow, for
   * USAGE_MS from the pick, then the model again, with no motion either way; another pick ends it at once, as does
   * the popup closing. usageNote({ win, end }): pick(model, effort, explicit) as a stop is picked, true when it starts;
   * shows(model, effort) whether the head drawn for them says the words; active() whether they are on for any;
   * clear() ends it, true when it was on; `end()` when the time is up, to draw the head without the words
   * (pickerHeadPlain).
   */
  const USAGE_WORDS = 'Consumes usage limits faster';
  const USAGE_MS = 2000;
  const USAGE_EFFORTS = Object.freeze(['ultra', 'persistent']);
  function usageNote({ win = typeof window === 'object' ? window : null, end = () => {} } = {}) {
    let on = null;
    let timer = null;
    const stop = () => { if (timer !== null && win && typeof win.clearTimeout === 'function') win.clearTimeout(timer); timer = null; };
    function clear() { const was = !!on; on = null; stop(); return was; }
    function pick(model, effort, explicit) {
      clear();
      if (!explicit || !USAGE_EFFORTS.includes(effort)) return false;
      on = { model: slugOf(model), effort };
      if (win && typeof win.setTimeout === 'function') timer = win.setTimeout(() => { timer = null; on = null; end(); }, USAGE_MS);
      return true;
    }
    const shows = (model, effort) => !!on && on.model === slugOf(model) && on.effort === effort;
    return { pick, shows, active: () => !!on, clear };
  }
  /*
   * The two views in `box` (the popup's element, shown and hidden by its page): pickerShell(box, { doc, win, close })
   * gives { root, simple, list, open(anchor), flip(view, { keyboard }), fill(rows, { pick, extra, error, retry }), view() }.
   * The page puts the slider's view in `simple`; fill() puts the list's rows in `list`. `close(refocus)` closes the box,
   * for Escape and for the page losing the focus. The box takes its height from the view in front and changes it as Codex's does, the views fading and
   * sliding 10px as they go; while the system asks for less motion nothing moves. The keys: Tab, Down and Up go round
   * the view's controls, Home and End to the ends of the list, letters to the control their words start with, Escape
   * closes; the "Select model" button flips to the list, where the focus goes to the row in use (else the first) when a
   * key pressed it and to the box when the mouse did. The box is named by the button it opens from.
   */
  let saidSeq = 0;
  /*
   * Whether the keys gave a slider's track its focus, as Codex's slider tells it, on the track as data-keyboard-focused
   * (the knob's ring shows only then, codex-chrome.css): on focus, whether the focus is one the keys show and the
   * pointer is not over it; true at an arrow key, Home or End; false at a press or a move of the pointer, and once the
   * track loses the focus. Each track is marked once.
   */
  const FOCUS_KEYS = Object.freeze(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);
  function keyboardFocus(track) {
    if (!track || typeof track.addEventListener !== 'function' || track.dataset.cxKeysMarked === 'true') return;
    track.dataset.cxKeysMarked = 'true';
    const mark = (on) => track.setAttribute('data-keyboard-focused', on ? 'true' : 'false');
    mark(false);
    track.addEventListener('focus', () => {
      let keys = false;
      try { keys = track.matches(':focus-visible:not(:hover)'); } catch (_) { keys = false; }
      mark(keys);
    });
    track.addEventListener('blur', () => mark(false));
    track.addEventListener('keydown', (e) => { if (e && FOCUS_KEYS.includes(e.key)) mark(true); });
    track.addEventListener('pointerdown', () => mark(false));
    track.addEventListener('pointermove', () => mark(false));
  }

  function pickerShell(box, { doc = box.ownerDocument, win = doc && doc.defaultView, close = () => {} } = {}) {
    const root = tagged(doc, 'div', 'cx-mp');
    /* Both views in one group, as Codex's menu has them. */
    root.setAttribute('role', 'group');
    /* The slider's live line and the words for its keys (POWER_WORDS), the same two elements for every slider drawn. */
    const said = tagged(doc, 'span', 'cx-mp-said');
    said.id = `cx-mp-said-${++saidSeq}`;
    said.setAttribute('role', 'status');
    said.setAttribute('aria-live', 'polite');
    const how = tagged(doc, 'span', 'cx-mp-said', POWER_WORDS.how);
    how.id = `cx-mp-how-${saidSeq}`;
    const tracks = [tagged(doc, 'div', 'cx-mp-track'), tagged(doc, 'div', 'cx-mp-track')];
    const simple = tagged(doc, 'div', 'cx-mp-panel cx-mp-simple');
    const listPanel = tagged(doc, 'div', 'cx-mp-panel');
    const motion = tagged(doc, 'div', 'cx-mp-list-motion');
    const list = tagged(doc, 'div', 'cx-mp-list');
    motion.append(list);
    listPanel.append(motion);
    tracks[0].append(simple);
    tracks[1].append(listPanel);
    root.append(...tracks);
    let view = 'simple';
    const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
    const hasSimple = () => [...simple.children].some((c) => !c.hidden && c.childElementCount > 0);
    const front = () => tracks[view === 'simple' ? 0 : 1];
    function size() { root.style.height = `${(view === 'simple' ? simple : listPanel).offsetHeight}px`; }
    function setView(v) {
      view = v === 'advanced' ? 'advanced' : 'simple';
      box.dataset.cxView = view;
      tracks.forEach((t, i) => {
        const on = (i === 0) === (view === 'simple');
        t.dataset.active = on ? 'true' : 'false';
        t.inert = !on;
        if (on) t.removeAttribute('aria-hidden');
        else t.setAttribute('aria-hidden', 'true');
      });
      size();
    }
    if (win && typeof win.ResizeObserver === 'function') {
      const ro = new win.ResizeObserver(() => size());
      ro.observe(simple);
      ro.observe(listPanel);
    }
    const items = () => [...front().querySelectorAll(PICKER_FOCUS)].filter((e) => shown(e) && !e.disabled);
    /* The Tab order of the box's controls, as in Codex's menu: the "Select model" button always in it, of the others the
       one with the focus alone. */
    function rove(at) {
      for (const e of root.querySelectorAll(PICKER_FOCUS)) e.setAttribute('tabindex', e.classList.contains('cx-mp-toggle') || e === at ? '0' : '-1');
    }
    if (typeof box.addEventListener === 'function') box.addEventListener('focusin', (e) => { if (e.target && root.contains(e.target)) rove(e.target); });
    const focus = (e, scroll = false) => { if (e && typeof e.focus === 'function') { if (root.contains(e)) rove(e); e.focus({ preventScroll: !scroll }); } };
    /*
     * The slider's view in `into`: the head `top`, the live line and the words for the keys, then `slide`, which holds
     * the `track` and, where the model has it, `persistent`'s button. The track is the Power menu item those two
     * describe, its stops hidden from a screen reader; `words` is the live line's (powerSaid), changed in place.
     */
    function slider(into, top, slide, { track, persistent = null, words = '' } = {}) {
      if (track) {
        track.setAttribute('role', 'menuitem');
        track.setAttribute('aria-label', POWER_WORDS.name);
        for (const k of ['aria-valuemin', 'aria-valuemax', 'aria-valuenow']) track.removeAttribute(k);
        for (const s of track.querySelectorAll('.cx-effort-stop, .home-effort-stop')) { s.setAttribute('aria-hidden', 'true'); s.setAttribute('tabindex', '-1'); }
        keyboardFocus(track);
      }
      for (const e of [track, persistent]) {
        if (!e) continue;
        e.setAttribute('aria-describedby', `${said.id} ${how.id}`);
        e.setAttribute('aria-keyshortcuts', POWER_WORDS.keys);
      }
      if (said.textContent !== words) said.textContent = words;
      if (said.parentNode === into && how.parentNode === into) {
        for (const c of [...into.children]) if (c !== said && c !== how) c.remove();
        into.insertBefore(top, said);
        into.append(slide);
      } else into.replaceChildren(top, said, how, slide);
      const had = doc.activeElement;
      rove(had && root.contains(had) ? had : null);
    }
    /* Into the list: the row in use or the first when a key flipped it, else the box itself. */
    function flip(to, { keyboard = false } = {}) {
      setView(to);
      if (view === 'advanced') {
        list.scrollTop = 0;
        const rows = [...list.querySelectorAll('.cx-mp-row')];
        focus(keyboard ? rows.find((r) => r.getAttribute('aria-checked') === 'true') || rows[0] : box, keyboard);
      } else focus(box);
    }
    function place(anchor) {
      const a = anchor.getBoundingClientRect();
      const p = pickerPlace(a, { w: PICKER_WIDTH, h: simple.offsetHeight || 95 }, { w: win.innerWidth, h: win.innerHeight });
      box.style.left = `${p.left}px`;
      box.style.right = 'auto';
      if (p.side === 'top') { box.style.bottom = `${p.bottom}px`; box.style.top = 'auto'; }
      else { box.style.top = `${p.top}px`; box.style.bottom = 'auto'; }
      box.dataset.cxSide = p.side;
      root.style.setProperty('--cx-mp-room', `${Math.round(p.room)}px`);
    }
    function open(anchor) {
      box.classList.add('cx-mp-box');
      box.setAttribute('role', 'menu');
      /* Named by its button, as Codex's menu is ("6.3 Astra Medium"). */
      box.removeAttribute('aria-label');
      if (anchor && anchor.id) box.setAttribute('aria-labelledby', anchor.id);
      box.tabIndex = -1;
      typed = '';
      opened = new Set();
      if (root.parentNode !== box) box.append(root);
      root.dataset.ready = 'false';
      setView(hasSimple() ? 'simple' : 'advanced');
      if (anchor) place(anchor);
      size();
      /* The height and the views move only once the box is drawn where it opens. */
      if (win && typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(() => win.requestAnimationFrame(() => { root.dataset.ready = 'true'; }));
      if (view === 'simple') focus(simple.querySelector('.cx-effort-track, .home-effort-track') || items()[0] || box);
      else flip('advanced', { keyboard: true });
    }
    /* Which of the list's sections are open: as they were while the box stays open, all closed when it opens. */
    let opened = new Set();
    const lessMotion = () => !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    function section(name, rowEls) {
      const head = tagged(doc, 'button', 'cx-mp-row cx-mp-group');
      head.type = 'button';
      head.dataset.kind = 'group';
      head.setAttribute('role', 'menuitem');
      const words = tagged(doc, 'span', 'cx-mp-row-words');
      words.append(tagged(doc, 'span', 'cx-mp-row-name', name));
      const turn = tagged(doc, 'span', 'cx-mp-group-chev');
      turn.setAttribute('aria-hidden', 'true');
      turn.innerHTML = CHEVRON_MARK;
      head.append(words, turn);
      const under = tagged(doc, 'div', 'cx-mp-group-rows');
      const draw = (open, animate) => {
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
        head.dataset.state = open ? 'open' : 'closed';
        /* Its rows come at once and go with the section shrinking and fading, as Codex's. */
        if (open) under.replaceChildren(...rowEls);
        else if (animate && !lessMotion() && typeof under.animate === 'function' && under.childElementCount) {
          const a = under.animate([{ height: `${under.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 150, easing: 'ease-in' });
          a.onfinish = () => { if (head.getAttribute('aria-expanded') === 'false') under.replaceChildren(); };
        } else under.replaceChildren();
      };
      draw(opened.has(name), false);
      head.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = !opened.has(name);
        if (open) opened.add(name); else opened.delete(name);
        draw(open, true);
        focus(head);
      });
      return [head, under];
    }
    /* rows: pickerRows' rows; pick(row, { keyboard }) for a click or Enter on one; `extra` more rows after them (each an
       element), `error` the reason the models could not be listed, with `retry` for the row that asks again. */
    function fill(rows, { pick = () => {}, extra = [], error = '', retry = null } = {}) {
      /* The heading, then what Codex's list says of a locked model and of one whose usage is used up, for a screen
         reader alone, as Codex's list has them under its heading. */
      const out = [tagged(doc, 'div', 'cx-mp-heading', PICKER_WORDS.heading), tagged(doc, 'span', 'cx-mp-said', LIST_SAID.locked), tagged(doc, 'span', 'cx-mp-said', LIST_SAID.limited)];
      if (error) {
        out.push(tagged(doc, 'div', 'cx-mp-status', PICKER_WORDS.unavailable));
        if (retry) {
          const b = tagged(doc, 'button', 'cx-mp-row cx-mp-more');
          b.type = 'button';
          b.setAttribute('role', 'menuitem');
          b.title = String(error).slice(0, 300);
          b.append(tagged(doc, 'span', 'cx-mp-row-words', PICKER_WORDS.retry));
          b.addEventListener('click', (e) => { e.stopPropagation(); retry(); });
          out.push(b);
        }
      }
      const all = Array.isArray(rows) ? rows : [];
      const rowOf = (r) => {
        const b = tagged(doc, 'button', 'cx-mp-row');
        b.type = 'button';
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', r.checked ? 'true' : 'false');
        b.dataset.kind = r.kind;
        if (r.id) b.dataset.modelId = r.id;
        const words = tagged(doc, 'span', 'cx-mp-row-words');
        words.append(tagged(doc, 'span', 'cx-mp-row-name', r.name));
        if (r.line) words.append(tagged(doc, 'span', 'cx-mp-row-line', r.line));
        b.append(words);
        /* The check is an image to a screen reader, as on Codex's row. */
        if (r.checked) { const c = tagged(doc, 'span', 'cx-mp-check'); c.innerHTML = CHECK_IMAGE; b.append(c); }
        if (r.group) b.dataset.group = r.group;
        b.addEventListener('click', (e) => { e.stopPropagation(); pick(r, { keyboard: e.detail === 0 }); });
        return b;
      };
      out.push(...all.filter((r) => !r.group).map(rowOf));
      /* The experimental models in their section after the others, as Codex's list has them in the editor: a row
         named Experiments whose arrow turns as it opens them in place under it, and closes them again; it stays as it
         is while the box is open, and the focus stays on it. */
      const exp = all.filter((r) => r.group === 'experiment');
      if (exp.length) out.push(...section(PICKER_WORDS.experiments, exp.map(rowOf)));
      for (const x of Array.isArray(extra) ? extra : []) if (x) out.push(x);
      const had = doc.activeElement && list.contains(doc.activeElement) ? doc.activeElement.dataset.modelId || doc.activeElement.dataset.kind || '' : null;
      list.replaceChildren(...out);
      if (had !== null) focus([...list.querySelectorAll('.cx-mp-row')].find((b) => (b.dataset.modelId || b.dataset.kind || '') === had) || box);
    }
    /* A row the pointer moves over takes the focus, as Codex's do, so that the keys go on from it; a row the list brings
       under a pointer that stays still does not, nor one a section opening or closing moves there (the pointer's own
       events, not the mouse's the browser makes up as the page changes under it). */
    list.addEventListener('pointermove', (e) => {
      const r = e.target && e.target.closest ? e.target.closest('.cx-mp-row, .cx-mp-more, .menu-item') : null;
      if (r && doc.activeElement !== r) focus(r);
    });
    /* Where the pointer last moved to: a leave at that very spot is the list scrolling under a pointer that stays still,
       as it does while a section closes. */
    let still = null;
    if (typeof doc.addEventListener === 'function') doc.addEventListener('pointermove', (e) => { still = [e.clientX, e.clientY]; }, true);
    /* The mouse leaving the row that has the focus gives the focus back to the box, as Codex's rows do, so that the
       keys then start from the first row; a row the list moves away from under it keeps it, as Codex's Experiments row
       does once it is closed by the keys. */
    list.addEventListener('pointerout', (e) => {
      const r = e.target && e.target.closest ? e.target.closest('.cx-mp-row, .cx-mp-more, .menu-item') : null;
      if (!r || doc.activeElement !== r || (e.relatedTarget && r.contains(e.relatedTarget))) return;
      if (still && still[0] === e.clientX && still[1] === e.clientY) return;
      focus(box);
    });
    /* The page losing the focus, to a click outside it among others, closes the box, as Codex's. */
    if (win && typeof win.addEventListener === 'function') win.addEventListener('blur', () => { if (!box.hidden && root.parentNode === box) close(false); });
    /*
     * Letters typed in the box go to the control whose words start with them (pickerMatch), as in Codex's menu: what is
     * typed within TYPE_MS of the last key adds up, over the controls of both views in their order, so that one of the
     * view behind (which takes no focus) stops it there, as on Codex's; a space while something is typed is part of it
     * rather than a press. The page's own keys (a comma or a full stop goes along the messages, a digit answers a card)
     * do not get them.
     */
    let typed = '';
    let typedTimer = null;
    function typeKey(e) {
      if (doc.activeElement !== box && !box.contains(doc.activeElement)) return;
      e.stopPropagation();
      if (e.key === ' ' && typed) e.preventDefault();
      typed += e.key;
      if (win && typeof win.clearTimeout === 'function') win.clearTimeout(typedTimer);
      if (win && typeof win.setTimeout === 'function') typedTimer = win.setTimeout(() => { typed = ''; }, TYPE_MS);
      const all = [...box.querySelectorAll(PICKER_FOCUS)].filter((x) => !x.disabled);
      const words = (x) => (x.textContent || '').trim();
      const i = pickerMatch(all.map(words), typed, all.includes(doc.activeElement) ? words(doc.activeElement) : undefined);
      if (i >= 0) focus(all[i], true);
    }
    /* While the box is open its keys are its own, before the page's: Escape would otherwise stop a turn. */
    doc.addEventListener('keydown', (e) => {
      if (box.hidden || root.parentNode !== box || e.isComposing || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close(true);
        return;
      }
      if (typeof e.key === 'string' && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { typeKey(e); return; }
      if (!['Tab', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (doc.activeElement !== box && !box.contains(doc.activeElement)) return;
      const ctl = items();
      const at = ctl.indexOf(doc.activeElement);
      const next = pickerStep(at, ctl.length, e.key, { shift: e.shiftKey, ends: view === 'advanced' });
      if (next < 0) return;
      e.preventDefault();
      e.stopPropagation();
      focus(ctl[next], view === 'advanced');
    }, true);
    return { root, simple, list, open, flip, fill, place, slider, said, how, view: () => view };
  }

  /*
   * The slider under the pointer and the wheel, as Codex's. A press on the knob takes it, a press elsewhere on the track
   * jumps it to the stop nearest; dragged, the knob follows the pointer between the first stop and the last, and the
   * stop nearest is the one shown. Where the choice is explicit and the model has Persistent (`pull`), the stops passed
   * are only shown until the pointer is let go, which picks the last one shown; past the track's last stop the knob stays
   * there and the pull is towards Persistent, which keyboard and wheel never reach: PULL.distance pixels past it the head
   * says KEEP_WORDS, and let go after PULL.ms of that Persistent is picked; back within PULL.retreat of the distance the
   * hold starts again. Elsewhere (`pull` false, as on Codex's default slider) each stop passed is picked at once. A press
   * on the knob let go without a move confirms the stop in use, which closes the popup on Codex's (`confirm`). Escape,
   * the page losing the focus or going out of sight, or the pointer taken away cancel a drag: what was only shown goes.
   * Over the slider each WHEEL_NOTCH pixels of the wheel go one stop, picked at once.
   *   pickerDrag(track, { doc, win, persistent, at, on, pull, start, show(i), pick(i), pickPersistent(), confirm(),
   *     hold(state), end() }) -> { dragging() }
   * `track` holds the stops (.cx-effort-stop or .home-effort-stop, in order) and the fill; `persistent` is Persistent's
   * button or null; `at` the stop in use, `on` whether Persistent is. show(i, picked) draws stop i in the head, `picked`
   * where it was picked at once (pull false, its live line too), show(null) the one in use again; hold(state) is null,
   * 'holding' or 'ready'; after pick() or pickPersistent() on letting go the page draws what was picked; start() once
   * the knob moves or jumps, as the usage words go then; end() once the pointer is let go.
   */
  const PULL = Object.freeze({ distance: 80, retreat: 7, ms: 1000, unlock: 15 });
  const DRAG_SLOP = 4;
  const WHEEL_NOTCH = 30;
  const WHEEL_GAP_MS = 160;
  const KEEP_WORDS = 'Keep holding to enable';
  /* Where `x` falls among the stops' centres `c` (left to right): 0 at the first, c.length - 1 at the last, a fraction
     between two, as Codex's slider reads it. */
  function stopAt(c, x) {
    const list = Array.isArray(c) ? c : [];
    if (!list.length) return 0;
    const n = list.findIndex((v) => v >= x);
    if (n < 0) return list.length - 1;
    if (n === 0) return 0;
    const a = list[n - 1];
    return n - 1 + Math.max(0, Math.min(1, (x - a) / ((list[n] - a) || 1)));
  }
  /* The wheel's turn of an event as Codex's slider takes it: the larger of its two, up as right, lines as WHEEL_NOTCH
     pixels each. */
  const wheelTurn = (e) => {
    let t = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
    if (e.webkitDirectionInvertedFromDevice === true) t *= -1;
    return e.deltaMode === 0 ? t : WHEEL_NOTCH * Math.sign(t);
  };
  /*
   * The model button while Codex has not listed its models, as Codex's composer has it: while they load the button is
   * off, busy and named MODEL_STATE_WORDS.loading, a shimmering bar alone in place of its icon and words, its hover the
   * same words; once they could not be listed it is "Retry loading models", its hover "Could not load models", and a
   * click asks for them again. modelPillState(btn, state, { icon }) draws `state` ('loading', 'failed' or 'ready', which
   * takes back what the other two put on it) and returns whether the button is its own (not 'ready'); `icon` is an
   * element kept before the words of Retry, the icon a page that shows the button as its icon alone shows (RETRY_MARK
   * on the home page), and `words` a class the bar and the words take too, as the page's own words have it.
   */
  const MODEL_STATE_WORDS = Object.freeze({ loading: 'Loading model…', unavailable: 'Could not load models', retry: 'Retry loading models' });
  /* The model button's text in the page's HTML (src/ui/chat-panel.js), which chat.js also gives it while the models
     load. */
  const MODEL_LOADING_WORDS = 'Loading models…';
  /* The model button's name for a screen reader once the models are listed, the Claude Code panel's. */
  const MODEL_BUTTON_NAME = 'Switch model or effort';
  /* Codex's arrows going round, the icon of Retry loading models where the button shows its icon alone. */
  const RETRY_MARK = '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M17.53125 10.26563c0.35938 0.04687 0.625 0.39062 0.57813 0.75-0.5 4.03125-3.95313 7.14062-8.125 7.14062-2.32813 0-4.46875-0.96875-5.98438-2.53125v1.875c0 0.35938-0.29687 0.65625-0.67187 0.65625-0.35938 0-0.65625-0.29687-0.65625-0.65625v-3.25c0-0.64062 0.51562-1.17187 1.15625-1.17187h3.25c0.375 0 0.67187 0.29687 0.67187 0.67187 0 0.35938-0.29687 0.65625-0.67187 0.65625h-2.39063c1.28125 1.48438 3.20313 2.42188 5.29688 2.42188 3.5 0 6.375-2.60938 6.79687-5.98438 0.04688-0.35937 0.375-0.625 0.75-0.57812z" fill="currentColor"/><path d="M16.67188 1.82813c0.35937 0 0.65625 0.3125 0.65625 0.67187v3.25c0 0.64063-0.51563 1.17188-1.15625 1.17188h-3.25c-0.375 0-0.67188-0.29688-0.67188-0.67188 0-0.375 0.29688-0.67187 0.67188-0.67187h2.375c-1.26563-1.46875-3.1875-2.40625-5.28125-2.40625-3.5 0-6.375 2.60937-6.79688 5.96875-0.04687 0.375-0.375 0.625-0.75 0.57812-0.35937-0.04687-0.60937-0.375-0.57812-0.73437 0.51562-4.03125 3.95312-7.14063 8.125-7.14063 2.32812 0 4.48437 0.96875 5.98437 2.53125v-1.875c0-0.375 0.29688-0.67187 0.67188-0.67187z" fill="currentColor"/></svg>';
  /*
   * The asks Codex's composer makes before it says the models could not be listed: its query asks again 1s, 2s and
   * then 4s after each failure (MODEL_RETRY_MS), the button loading meanwhile, and only the fourth failure in a row
   * is one; Retry asks the four again. modelRetries({ ask, win }) -> { failed(), listed(), again() }: failed() is
   * called for each answer without the models and returns the state to draw, 'loading' while an ask is to come (made
   * by `ask` once its wait is over; an answer heard while one waits counts for nothing) and 'failed' after the last;
   * listed() for an answer with them; again() for Retry, which asks at once.
   */
  const MODEL_RETRY_MS = Object.freeze([1000, 2000, 4000]);
  function modelRetries({ ask = () => {}, win } = {}) {
    let failures = 0;
    let timer = null;
    const stop = () => { if (timer !== null) { win.clearTimeout(timer); timer = null; } };
    return {
      failed() {
        if (timer !== null) return 'loading';
        if (failures >= MODEL_RETRY_MS.length) return 'failed';
        timer = win.setTimeout(() => { timer = null; ask(); }, MODEL_RETRY_MS[failures++]);
        return 'loading';
      },
      listed() { stop(); failures = 0; },
      again() { stop(); failures = 0; ask(); },
    };
  }
  function modelPillState(btn, state, { icon = null, words = '' } = {}) {
    if (!btn) return false;
    const doc = btn.ownerDocument;
    const was = btn.dataset.cxModelState || '';
    if (state !== 'loading' && state !== 'failed') {
      if (was) {
        delete btn.dataset.cxModelState;
        btn.removeAttribute('aria-busy');
        btn.removeAttribute('aria-disabled');
        if (btn.getAttribute('aria-label') === MODEL_STATE_WORDS.loading) btn.removeAttribute('aria-label');
      }
      return false;
    }
    btn.dataset.cxModelState = state;
    const kids = [];
    if (state === 'loading') {
      btn.setAttribute('aria-busy', 'true');
      btn.setAttribute('aria-disabled', 'true');
      btn.setAttribute('aria-label', MODEL_STATE_WORDS.loading);
      kids.push(tagged(doc, 'span', `cx-model-shimmer${words ? ` ${words}` : ''}`));
    } else {
      if (icon) kids.push(icon);
      btn.removeAttribute('aria-busy');
      btn.removeAttribute('aria-disabled');
      btn.removeAttribute('aria-label');
      kids.push(tagged(doc, 'span', `cx-model-retry${words ? ` ${words}` : ''}`, MODEL_STATE_WORDS.retry));
    }
    btn.replaceChildren(...kids);
    return true;
  }
  /*
   * The speed control at the left of the slider's head, as Codex's where the sign-in has speeds for the model in use
   * ({ tiers: [{ id, name, description }], selected }, null for standard speed): with one fast speed (speedKind 'fast')
   * a switch, a bolt drawn hollow while off and filled while on, named "Enable fast mode" or "Enable standard mode",
   * described as costing more, its hover "1.5x speed" and "More usage"; with others a button named "Speed Standard" (or
   * the speed in use) that opens a menu over it of Standard and each speed with its line, the one in use checked. A pick
   * leaves the popup open. speedControl(doc, { speeds, set(tier), tip(el, lines), win }) -> element or null.
   */
  const SPEED_WORDS = Object.freeze({ off: 'Enable fast mode', on: 'Enable standard mode', more: 'More usage', times: '1.5x speed', speed: 'Speed', standard: 'Standard', standardLine: 'Default speed' });
  const BOLT_MARK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8.3375 1.7125c0.7-0.7 1.9125-0.0375 1.675 0.95l-0.6875 2.8375h3.275c0.975 0 1.5 1.1375 0.875 1.8875l-5.75 6.825c-0.6875 0.8125-1.9875 0.15-1.7375-0.875l0.6875-2.8375h-3.2625c-0.9875 0-1.5125-1.1375-0.8875-1.8875l5.75-6.825 0.0625-0.075zM3.325 9.2875c-0.05 0.0625 0 0.1625 0.0875 0.1625h3.6125c0.5 0 0.8625 0.475 0.75 0.9625l-0.7125 2.9625 5.6125-6.6625c0.05-0.0625 0-0.1625-0.075-0.1625h-3.625c-0.5 0-0.8625-0.475-0.75-0.9625l0.7125-2.9625-5.6125 6.6625z" fill="currentColor"/></svg>';
  const BOLT_FILLED = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8.3375 1.7125c0.7-0.6875 1.9125-0.0375 1.675 0.95l-0.6875 2.8375h3.2625c0.9875 0 1.5125 1.1375 0.8875 1.8875l-5.75 6.825c-0.6875 0.8125-1.9875 0.15-1.7375-0.875l0.6875-2.8375h-3.275c-0.975 0-1.5-1.1375-0.875-1.8875l5.75-6.825 0.0625-0.075z" fill="currentColor"/></svg>';
  /* Codex's double bolt, the face of the speed control while Ultrafast is the speed in use. */
  const ULTRA_MARK = '<svg width="16" height="16" viewBox="-1 -1 22 22" aria-hidden="true"><path d="M12.496 1.55042C13.3266 0.810781 14.6664 1.57948 14.3945 2.70277L13.3867 6.86097H18.0634C19.0535 6.86124 19.5922 8.01841 18.955 8.77601L11.248 17.9284C11.0114 18.2091 10.5914 18.2449 10.3105 18.0084C10.0297 17.7718 9.99389 17.3518 10.2304 17.0709L17.7089 8.19105H15.206C15.199 8.46403 15.1069 8.74127 14.9043 8.98206L7.24312 18.0797C6.45061 19.0208 4.92981 18.25 5.21968 17.0543L6.1689 13.1383H1.7607C0.663874 13.1383 0.0668853 11.8562 0.773392 11.0172L8.43453 1.91956C9.22701 0.978906 10.7474 1.74955 10.458 2.94495L9.50874 6.86097H12.0175L12.956 2.98987L12.7773 3.17933C12.5246 3.44588 12.1034 3.45737 11.8369 3.20472C11.5706 2.95204 11.5599 2.53172 11.8125 2.26527L12.4169 1.62659L12.496 1.55042Z" fill="currentColor"/></svg>';
  /* Codex's bolt before the model's name on the model button while Fast is the speed in use (its double bolt,
     ULTRA_MARK, for Ultrafast): tierMark(kind) -> the mark, '' for standard speed and for a speed of another kind. */
  const FAST_PILL_MARK = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M11.9125 21.4125C11.5292 21.8625 11.0292 22.0958 10.4125 22.1125C9.79586 22.1291 9.29586 21.9208 8.91252 21.4875C8.53752 21.0541 8.45836 20.4541 8.67503 19.6875L9.68752 16H4.57502C4.00836 16 3.56669 15.8375 3.25002 15.5125C2.93336 15.1791 2.77502 14.7791 2.77502 14.3125C2.77502 13.8375 2.92919 13.4125 3.23752 13.0375L12.1375 2.47497C12.5209 2.02497 13.0209 1.79164 13.6375 1.77497C14.2542 1.75831 14.75 1.96664 15.125 2.39997C15.5084 2.83331 15.5917 3.43331 15.375 4.19997L14.3125 7.99998H19.425C19.9917 7.99998 20.4334 8.16664 20.75 8.49997C21.075 8.83331 21.2375 9.23748 21.2375 9.71247C21.2375 10.1791 21.0792 10.5958 20.7625 10.9625L11.9125 21.4125Z" fill="currentColor"/></svg>';
  const tierMark = (kind) => (kind === 'fast' ? FAST_PILL_MARK : kind === 'ultrafast' ? ULTRA_MARK : '');
  /* What kind of speed a tier is, as Codex tells them: 'fast' (priority, fast), 'ultrafast', or '' for another. */
  function speedKind(t) {
    const id = String((t && t.id) || '').toLowerCase();
    const name = String((t && t.name) || '').trim().toLowerCase();
    if (id === 'priority' || id === 'fast' || name === 'fast' || name === 'priority') return 'fast';
    if (id === 'ultrafast' || name === 'ultrafast') return 'ultrafast';
    return '';
  }
  /* The control the speeds call for: 'switch' (one fast speed), 'menu' (any other), or '' (none). */
  function speedShape(speeds) {
    const tiers = speeds && Array.isArray(speeds.tiers) ? speeds.tiers.filter((t) => t && t.id) : [];
    if (!tiers.length) return '';
    return tiers.some((t) => speedKind(t) !== 'fast') ? 'menu' : 'switch';
  }
  function speedControl(doc, { speeds = null, set = () => {}, tip = null, win = doc && doc.defaultView } = {}) {
    const shape = speedShape(speeds);
    if (!shape) return null;
    const tiers = speeds.tiers.filter((t) => t && t.id);
    const selected = speeds.selected || null;
    const on = !!selected && tiers.some((t) => t.id === selected);
    const b = tagged(doc, shape === 'switch' ? 'button' : 'button', 'cx-mp-speed');
    b.type = 'button';
    const face = tagged(doc, 'span', 'cx-mp-speed-in');
    /* The bolt hollow at standard speed and filled at another, Codex's double bolt for Ultrafast. */
    const inUse = on ? tiers.find((t) => t.id === selected) : null;
    face.innerHTML = inUse && speedKind(inUse) === 'ultrafast' ? ULTRA_MARK : on ? BOLT_FILLED : BOLT_MARK;
    b.dataset.on = on ? 'true' : 'false';
    if (shape === 'switch') {
      const fast = tiers[0];
      b.setAttribute('role', 'menuitemcheckbox');
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.setAttribute('aria-label', on ? SPEED_WORDS.on : SPEED_WORDS.off);
      const said = tagged(doc, 'span', 'cx-mp-said', ` ${SPEED_WORDS.more}`);
      said.id = `cx-mp-speed-${++saidSeq}`;
      b.setAttribute('aria-describedby', said.id);
      b.append(said, face);
      if (typeof tip === 'function') tip(b, [SPEED_WORDS.times, SPEED_WORDS.more]);
      b.addEventListener('click', (e) => { e.stopPropagation(); set(on ? null : fast.id); });
      return b;
    }
    const now = inUse;
    b.setAttribute('role', 'menuitem');
    b.setAttribute('aria-label', `${SPEED_WORDS.speed} ${now ? now.name || now.id : SPEED_WORDS.standard}`);
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', 'false');
    b.append(face);
    let menu = null;
    const close = (refocus) => {
      if (!menu) return;
      menu.remove();
      menu = null;
      SPEED_MENUS.delete(entry);
      b.setAttribute('aria-expanded', 'false');
      if (refocus) b.focus();
    };
    const entry = { close, holds: (e) => !!menu && menu.contains(e) };
    const open = ({ keyboard = false } = {}) => {
      if (menu) { close(false); return; }
      menu = tagged(doc, 'div', 'cx-mp-speeds');
      menu.setAttribute('role', 'menu');
      menu.tabIndex = -1;
      const rows = [{ id: null, name: SPEED_WORDS.standard, line: SPEED_WORDS.standardLine }, ...tiers.map((t) => ({ id: t.id, name: t.name || t.id, line: t.description || '' }))];
      for (const r of rows) {
        const row = tagged(doc, 'button', 'cx-mp-row cx-mp-speed-row');
        row.type = 'button';
        row.setAttribute('role', 'menuitemradio');
        const checked = (r.id || null) === (on ? selected : null);
        row.setAttribute('aria-checked', checked ? 'true' : 'false');
        const words = tagged(doc, 'span', 'cx-mp-row-words');
        words.append(tagged(doc, 'span', 'cx-mp-row-name', r.name));
        if (r.line) words.append(tagged(doc, 'span', 'cx-mp-row-line', r.line));
        row.append(words);
        if (checked) { const c = tagged(doc, 'span', 'cx-mp-check'); c.innerHTML = CHECK_IMAGE; row.append(c); }
        row.addEventListener('click', (e) => { e.stopPropagation(); close(true); set(r.id); });
        row.addEventListener('pointermove', () => { if (doc.activeElement !== row) row.focus({ preventScroll: true }); });
        menu.append(row);
      }
      /* Clicks in it are the popup's own, not one outside it that closes the popup. */
      for (const t of ['mousedown', 'pointerdown']) menu.addEventListener(t, (e) => e.stopPropagation());
      menu.addEventListener('keydown', (e) => {
        const list = [...menu.querySelectorAll('.cx-mp-row')];
        const i = list.indexOf(doc.activeElement);
        const next = pickerStep(i, list.length, e.key, { shift: e.shiftKey, ends: true });
        if (e.key === 'Escape' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); close(true); return; }
        if (next >= 0) { e.preventDefault(); e.stopPropagation(); list[next].focus({ preventScroll: true }); }
      });
      (doc.body || b.parentNode).append(menu);
      /* Above the button, 1px in from its left and 5px above it. Where the menu's right end would pass the page's, it
         moves left to stay PICKER_EDGE inside the page, as Codex's menu shifts along its button to stay in view. */
      const a = b.getBoundingClientRect();
      const h = menu.offsetHeight;
      const vw = (win && win.innerWidth) || (doc.documentElement && doc.documentElement.clientWidth) || 0;
      menu.style.left = `${speedMenuLeft(a.left, menu.offsetWidth, vw)}px`;
      menu.style.top = `${Math.max(PICKER_EDGE, Math.round(a.top - 5 - h))}px`;
      b.setAttribute('aria-expanded', 'true');
      SPEED_MENUS.add(entry);
      menusHeard(win, doc);
      /* Opened by the keys the focus goes to the speed in use, by the mouse to the menu itself, no row lit, as Codex's. */
      const first = keyboard ? menu.querySelector('[aria-checked="true"]') || menu.querySelector('.cx-mp-row') : menu;
      if (first) first.focus({ preventScroll: true });
    };
    b.addEventListener('click', (e) => { e.stopPropagation(); open({ keyboard: e.detail === 0 }); });
    b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); if (!menu) open({ keyboard: true }); } });
    b.closeMenu = () => close(false);
    return b;
  }
  /* The left edge for a speed menu over a button: 1px in from the button's left (`left`), moved left so that a menu
     `width` wide ends PICKER_EDGE inside a page `view` wide, but never nearer the page's left than PICKER_EDGE. With no
     known page width it stays at the button. */
  function speedMenuLeft(left, width, view) {
    const at = Math.round(left + 1);
    const most = view > 0 ? Math.round(view - PICKER_EDGE - width) : at;
    return Math.max(PICKER_EDGE, Math.min(at, most));
  }
  /* The speed menus open: Escape while the focus is in one closes it alone, before the popup hears it; the page losing
     the focus closes them. Heard once a page. */
  const SPEED_MENUS = new Set();
  const menusHeardBy = new WeakSet();
  function menusHeard(win, doc) {
    if (!win || typeof win.addEventListener !== 'function' || menusHeardBy.has(win)) return;
    menusHeardBy.add(win);
    win.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const m = [...SPEED_MENUS].find((x) => x.holds(doc.activeElement));
      if (!m) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      m.close(true);
    }, true);
    win.addEventListener('blur', () => { for (const m of [...SPEED_MENUS]) m.close(false); });
  }
  /* The drags under way, cancelled by Escape, the page losing the focus or going out of sight: heard once a page. */
  const DRAGS = new Set();
  const heard = new WeakSet();
  function dragsHeard(win, doc) {
    if (!win || typeof win.addEventListener !== 'function' || heard.has(win)) return;
    heard.add(win);
    const all = () => { for (const fn of [...DRAGS]) fn(); };
    win.addEventListener('keydown', (e) => { if (e.key === 'Escape') all(); }, true);
    win.addEventListener('blur', all);
    if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', () => { if (doc.hidden) all(); });
  }
  function pickerDrag(track, { doc = track.ownerDocument, win = doc && doc.defaultView, persistent = null, at = 0, on = false, pull = false,
    start = () => {}, show = () => {}, pick = () => {}, pickPersistent = () => {}, confirm = () => {}, hold = () => {}, end = () => {} } = {}) {
    const stops = () => [...track.querySelectorAll('.cx-effort-stop, .home-effort-stop')];
    const centre = (e) => { const b = e.getBoundingClientRect(); return b.left + b.width / 2; };
    const now = () => (win && win.performance && typeof win.performance.now === 'function' ? win.performance.now() : Date.now());
    const fillEl = () => track.querySelector('.cx-effort-fill, .home-effort-fill');
    const row = track.parentNode && track.parentNode.classList && (track.parentNode.classList.contains('cx-effort-row') || track.parentNode.classList.contains('home-effort-row')) ? track.parentNode : null;
    let d = null;
    /* A click the pointer already handled. */
    let swallow = false;
    let wheel = { sum: 0, at: 0 };
    /* The knob drawn at `o` stops along the track, its fill with it, the stops before it on the fill. */
    function place(o) {
      const list = stops();
      const n = list.length;
      const f = n > 1 ? Math.max(0, Math.min(1, o / (n - 1))) : 0.5;
      if (d && d.knob) d.knob.style.left = stopPlace(f);
      const fill = fillEl();
      if (fill) fill.style.width = n > 1 ? stopPlace(f) : '100%';
      list.forEach((s, i) => { if (s !== (d && d.knob)) s.classList.toggle('filled', i < Math.round(o)); });
    }
    function setHold(state) {
      if (!d || d.holding === state) return;
      d.holding = state;
      if (row) { row.classList.toggle('holding', state === 'holding'); row.classList.toggle('held', state === 'ready'); }
      hold(state);
    }
    function pulling(on2) {
      if (!d || d.pulling === on2) return;
      d.pulling = on2;
      if (row) row.classList.toggle('pulling', on2);
    }
    function stopHold() {
      if (d && d.timer !== null && win && typeof win.clearTimeout === 'function') win.clearTimeout(d.timer);
      if (d) { d.timer = null; d.since = null; }
      setHold(null);
    }
    /* The drag over: what was only shown goes when it was cancelled; end() lets the page draw again. */
    function finish(cancel) {
      if (!d) return;
      const was = d;
      /* Let go after a pick, the page draws what was picked: the hold goes without its own head. */
      if (cancel) stopHold();
      else {
        if (d.timer !== null && win && typeof win.clearTimeout === 'function') win.clearTimeout(d.timer);
        d.timer = null;
        d.since = null;
        if (row) { row.classList.remove('holding'); row.classList.remove('held'); }
      }
      pulling(false);
      track.removeAttribute('data-dragging');
      track.removeAttribute('data-pointer-down');
      d = null;
      DRAGS.delete(cancelled);
      if (was.captured && typeof track.releasePointerCapture === 'function') { try { track.releasePointerCapture(was.id); } catch (_) { /* gone */ } }
      if (cancel && pull) show(null);
      end();
    }
    const cancelled = () => { if (d) finish(true); };
    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.pointerType === 'touch' && e.isPrimary === false) || d) return;
      const list = stops();
      const n = list.length;
      if (!n) return;
      const onPersistent = !!persistent && persistent.contains(e.target);
      /* Persistent's button, not in use, is its own click. */
      if (onPersistent && !on) return;
      const c = list.map(centre);
      const grabbed = onPersistent || (!on && e.target === list[at]);
      let from = on ? n : at;
      let cur = from;
      let grab = onPersistent ? centre(persistent) : c[Math.min(from, n - 1)];
      let knob = on ? null : list[at];
      if (!grabbed) {
        start();
        cur = Math.round(stopAt(c, e.clientX));
        grab = c[cur];
        if (!knob) { knob = list[cur]; knob.classList.add('current'); if (persistent) persistent.classList.remove('current'); }
        if (cur !== from) { if (pull) show(cur, false); else { pick(cur); show(cur, true); from = cur; } }
      }
      d = { id: e.pointerId, x0: e.clientX, grab, from, cur, moved: false, grabbed, onPersistent, knob, holding: null, pulling: false, timer: null, since: null, captured: false };
      DRAGS.add(cancelled);
      track.setAttribute('data-pointer-down', 'true');
      if (typeof track.setPointerCapture === 'function') { try { track.setPointerCapture(e.pointerId); d.captured = true; } catch (_) { d.captured = false; } }
      if (!grabbed) place(cur);
      e.preventDefault();
    });
    track.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.id || !e.buttons) return;
      const dx = e.clientX - d.x0;
      if (Math.abs(dx) > DRAG_SLOP && !d.moved) { d.moved = true; if (d.grabbed) start(); }
      const list = stops();
      const n = list.length;
      const c = list.map(centre);
      /* From Persistent the knob leaves it only past PULL.unlock, back onto the track. */
      if (d.from === n) {
        if (dx > -PULL.unlock) return;
        if (!d.knob) { d.knob = list[n - 1]; d.knob.classList.add('current'); if (persistent) persistent.classList.remove('current'); }
      }
      if (d.moved) track.setAttribute('data-dragging', 'true');
      const pos = d.grab + dx;
      let o = stopAt(c, pos);
      if (pull && d.from !== n) {
        const past = pos - c[n - 1];
        pulling(past > 0);
        if (past <= PULL.distance - PULL.retreat) stopHold();
        else if (past >= PULL.distance && d.since === null) {
          d.since = now();
          setHold('holding');
          if (win && typeof win.setTimeout === 'function') d.timer = win.setTimeout(() => { if (d) { d.timer = null; setHold('ready'); } }, PULL.ms);
        }
        o = Math.min(o, n - 1);
      }
      if (d.knob) place(o);
      const i = Math.max(0, Math.min(n - 1, Math.round(o)));
      if (i !== d.cur) { d.cur = i; if (pull) show(i, false); else { pick(i); show(i, true); } }
    });
    track.addEventListener('pointerup', (e) => {
      if (!d || e.pointerId !== d.id) return;
      const was = d;
      const held = was.since !== null && now() - was.since >= PULL.ms;
      /* The click that follows is the pointer's, handled here; one on Persistent in use, let go without a move, is
         Persistent's own (back to the effort it came from). */
      swallow = !(was.onPersistent && !was.moved);
      if (win && typeof win.setTimeout === 'function') win.setTimeout(() => { swallow = false; }, 0);
      if (held) pickPersistent();
      else if (pull && was.cur !== was.from) pick(was.cur);
      else if (!was.moved && was.grabbed && !was.onPersistent) confirm();
      finish(false);
    });
    track.addEventListener('pointercancel', cancelled);
    track.addEventListener('lostpointercapture', () => { if (d) cancelled(); });
    track.addEventListener('click', (e) => { if (!swallow) return; swallow = false; e.stopPropagation(); e.preventDefault(); }, true);
    dragsHeard(win, doc);
    /* The wheel: a stop per notch, picked at once, never Persistent. */
    track.addEventListener('wheel', (e) => {
      if (e.ctrlKey) return;
      const n = stops().length;
      if (n < 2 && !on) return;
      e.preventDefault();
      e.stopPropagation();
      const t = wheelTurn(e);
      if (!t) return;
      const stamp = typeof e.timeStamp === 'number' ? e.timeStamp : now();
      if (stamp - wheel.at > WHEEL_GAP_MS || Math.sign(t) !== Math.sign(wheel.sum)) wheel.sum = 0;
      wheel.at = stamp;
      wheel.sum += t;
      if (Math.abs(wheel.sum) < WHEEL_NOTCH) return;
      const step = Math.sign(wheel.sum);
      wheel.sum -= WHEEL_NOTCH * step;
      const from = on ? n : at;
      const i = Math.max(0, Math.min(n - 1, from + step));
      if (i === from || (on && step > 0)) { wheel.sum = 0; return; }
      at = i;
      on = false;
      pick(i);
    }, { passive: false });
    return { dragging: () => !!d };
  }

  /* ---------- the page ---------- */

  /* What in `box` takes the keyboard's focus, in the order Tab goes through it: its buttons, links, fields and anything
     else given a tab stop, but for what is disabled, out of the tab order or not drawn. */
  const FOCUSABLE = 'button, a[href], [tabindex], input, select, textarea';
  function focusables(box) {
    if (!box || typeof box.querySelectorAll !== 'function') return [];
    return [...box.querySelectorAll(FOCUSABLE)].filter((n) => !n.disabled && !(n.tabIndex < 0) && (typeof n.getClientRects !== 'function' || n.getClientRects().length > 0));
  }
  /* The modal dialogs: Esc goes to them before it can stop a turn (escapeTaken). */
  const held = new Set();

  /*
   * The keys of a dialog over a Codex page while it is open, as Codex's dialogs take them: the focus stays among its
   * controls, Tab from the last going on to the first and Shift+Tab from the first back to the last, and Esc dismisses
   * it wherever the focus is; focus moved outside it some other way goes back to the control that had it last.
   * holdDialog(doc, box, { controls, dismiss, modal }): `controls()` gives the dialog's controls in their order (by
   * default what in `box` takes the focus, focusables), `dismiss()` is run for Esc. With `modal` false, as Codex's
   * Share feedback dialog, which leaves the page under it usable, Tab, Shift+Tab and Esc are the dialog's only while
   * the focus is in it, and the focus may leave it. Returns the function that lets the keys and the focus go, to run as
   * it closes.
   */
  function holdDialog(doc, box, { controls, dismiss, modal = true } = {}) {
    if (!doc || typeof doc.addEventListener !== 'function') return () => {};
    let last = null;
    const usable = () => (typeof controls === 'function' ? controls() : focusables(box)).filter((c) => c && !c.disabled && !c.hidden && c.isConnected !== false);
    const onKey = (e) => {
      if (!modal && !(doc.activeElement && box.contains(doc.activeElement))) return;
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof dismiss === 'function') dismiss();
        return;
      }
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
      const list = usable();
      if (!list.length) return;
      e.preventDefault();
      e.stopPropagation();
      const at = list.indexOf(doc.activeElement);
      const next = at < 0 ? (e.shiftKey ? list.length - 1 : 0) : (at + (e.shiftKey ? list.length - 1 : 1)) % list.length;
      list[next].focus();
    };
    const onIn = (e) => {
      const t = e && e.target;
      if (t && box.contains(t)) { last = t; return; }
      const back = last && box.contains(last) && usable().includes(last) ? last : usable()[0];
      if (back) back.focus();
    };
    doc.addEventListener('keydown', onKey, true);
    if (modal) {
      doc.addEventListener('focusin', onIn, true);
      held.add(box);
    }
    return () => {
      held.delete(box);
      if (typeof doc.removeEventListener !== 'function') return;
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('focusin', onIn, true);
    };
  }
  const dialogHeld = () => held.size > 0;

  function create(deps) {
    const { api, el, icon } = deps;
    if (typeof document !== 'object' || !document || !document.body) return null;
    document.body.classList.add('cx-chrome');
    /* Ctrl+F opens the page's Find in session bar here, as on the other agents' pages (media/claude-find.js), and with
       the keyboard on a Codex tab's title Find in Conversation's key does (src/host/find-bar-tab.js). */
    const $ = (id) => document.getElementById(id);
    const has = (name) => (deps.hostCommands() || []).some((c) => c && c.name === name);
    /* The host's word on the sub-agents, which the background agents panel draws from (codex-composer.js hands it the
       message), kept for the message box's placeholder (agentsShown). */
    hostAgents = null;
    if (typeof window === 'object' && window && typeof window.addEventListener === 'function') {
      window.addEventListener('message', (e) => { const m = e && e.data; if (m && m.type === 'codexAgents') hostAgents = heardAgents(m); });
    }

    /* ---- Esc on a running turn: the armed stop and the quiet period after some presses (escapeStep's `soon`) ---- */
    let stopArmed = 0;
    /* After an Esc that closed something open over the page or was handled by a card, or one held down or pressed in
       the quiet period, a further Esc within ESC_QUIET_MS neither arms nor stops the turn, as in Codex's composer. The
       listener captures on the window, so it sees the Esc before a popup's own listener stops it. */
    const escQuiet = { until: -Infinity, ev: null, soon: false };
    if (typeof window === 'object' && window && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', (e) => {
        if (!e || e.key !== 'Escape') return;
        const t = typeof e.timeStamp === 'number' ? e.timeStamp : 0;
        escQuiet.ev = e;
        escQuiet.soon = t < escQuiet.until;
        if (escQuiet.soon || e.repeat || escOverlay() || inEscOwn(e.target)) escQuiet.until = t + ESC_QUIET_MS;
      }, true);
    }
    /* Whether something open over the page gets Esc first: a popup, a dialog that holds the keys, one of the message
       box's lists or boxes, the agent map or the outline; or the focus is inside a dialog, menu or list. */
    function escOverlay() {
      if (pop || dialogHeld()) return true;
      for (const id of ['menu', 'modelMenu', 'infoBox', 'subMenu', 'ctxBox', 'outline']) { const n = $(id); if (n && !n.hidden) return true; }
      const bg = $('background');
      if (bg && bg.open) return true;
      const a = document.activeElement;
      return !!(a && a !== document.body && a !== $('input') && typeof a.closest === 'function' && a.closest('[role="dialog"], [role="menu"], [role="listbox"], [role="alertdialog"]'));
    }
    const inEscOwn = (t) => !!t && typeof t.closest === 'function' && !!t.closest(ESC_OWN);
    const escBusy = () => typeof deps.busy === 'function' && deps.busy() === true;
    function disarm() {
      clearTimeout(stopArmed);
      stopArmed = 0;
      const b = $('stop');
      if (b) b.classList.remove('cx-stop-armed');
    }

    /* ---- popups: one open at a time, with at most one submenu ---- */
    let pop = null;
    function closePop(refocus) {
      if (!pop) return;
      const was = pop;
      pop = null;
      /* A row's hover goes with its menu. */
      if (tipFor && was.boxes.some((b) => b.contains(tipFor))) hideTip();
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
    /* A row's icon or check drawn as Codex draws it (`mark`, `tick`, an SVG of this file's own) in place of a codicon. */
    const markOf = (svg, cls = 'cx-pop-mark') => { const m = el('span', cls); m.innerHTML = svg; return m; };
    /* A menu row: its icon or the key that picks it (`lead`), its name and description (side by side with `side`, a
       second line under both with `secondary`), what it shows at its right (`trail`), and a check or a submenu's arrow.
       `mark` and `tick` draw Codex's icon and check in place of codicons; `icon` false leaves the icon out. */
    function menuBox(rows, onPick, cls) {
      const box = el('div', `cx-pop${cls ? ` ${cls}` : ''}`);
      box.setAttribute('role', 'menu');
      for (const r of rows) {
        if (r.kind === 'title') { box.append(r.el); continue; }
        if (r.kind === 'sep') { const line = el('div', 'cx-pop-sep'); line.setAttribute('role', 'separator'); box.append(line); continue; }
        const b = el('button', `cx-pop-item${r.warn ? ' warn' : ''}${r.current ? ' current' : ''}${r.dim ? ' dim' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        if (r.disabled) b.disabled = true;
        if (r.title) b.title = r.title;
        /* A row's `hover` is Codex's tooltip for a menu item, at the row's side (showTip `beside`). */
        if (r.hover) tip(b, [r.hover], { beside: true });
        if (r.aria || r.ariaLabel) b.setAttribute('aria-label', r.aria || r.ariaLabel);
        const words = el('span', 'cx-pop-words');
        if (r.side) {
          const line = el('span', 'cx-pop-line');
          line.append(el('span', 'cx-pop-name', r.label), el('span', 'cx-pop-side', r.side));
          words.append(line);
        } else words.append(el('span', 'cx-pop-name', r.label));
        if (r.description) words.append(el('span', 'cx-pop-desc', r.description));
        if (r.secondary) words.append(el('span', 'cx-pop-desc', r.secondary));
        if (r.lead) b.append(el('span', 'cx-pop-key', r.lead));
        else if (r.mark) b.append(markOf(r.mark));
        else if (r.icon !== false) b.append(icon(r.icon || 'blank'));
        b.append(words);
        if (r.trail) b.append(el('span', 'cx-pop-trail', r.trail));
        /* A row that opens a page in the browser ends in Codex's link icon, faint until the row is pointed at. */
        if (r.external) { const ext = icon('link-external'); ext.classList.add('cx-pop-ext'); b.append(ext); }
        if (r.sub) b.append(icon('chevron-right'));
        else if (r.current) b.append(r.tick ? markOf(r.tick, 'cx-pop-tick') : icon('check'));
        b._row = r;
        b.addEventListener('click', (e) => { e.stopPropagation(); if (!r.disabled) onPick(r, b); });
        if (r.sub) b.addEventListener('mouseenter', () => onPick(r, b, true));
        else b.addEventListener('mouseenter', () => { if (pop && pop.boxes[0] === box) closeSub(); });
        box.append(b);
      }
      /* Up and Down move along the rows; Right opens a row's submenu and Left closes it again; a row's key (`lead`)
         picks it. */
      box.addEventListener('keydown', (e) => {
        const items = [...box.querySelectorAll('.cx-pop-item:not(:disabled)')];
        const cur = document.activeElement;
        const i = items.indexOf(cur);
        const keyed = !e.ctrlKey && !e.metaKey && !e.altKey ? items.find((b) => b._row && b._row.lead && b._row.lead === e.key) : null;
        if (keyed) {
          e.preventDefault();
          onPick(keyed._row, keyed);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const next = i < 0 ? items[e.key === 'ArrowDown' ? 0 : items.length - 1] : items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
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
    /* A resize can hide a hover box's control (the narrow page's rules do), and the box then goes as well
       (watchTip). */
    window.addEventListener('resize', () => { closePop(false); if (tipFor && !tipTargetShown(tipFor)) hideTip(); });

    /* ---- the hover boxes drawn in place of a native tooltip ---- */
    let tipBox = null;
    let tipTimer = 0;
    let tipFor = null;
    let tipSeq = 0;
    let tipWatch = null;
    function hideTip() {
      clearTimeout(tipTimer);
      if (tipWatch) { tipWatch.disconnect(); tipWatch = null; }
      if (tipBox) { tipBox.remove(); tipBox = null; }
      if (tipFor && tipFor.dataset.cxTipId) describedBy(tipFor, tipFor.dataset.cxTipId, false);
      tipFor = null;
    }
    /* Whether `target` is still in the page and rendered. */
    function tipTargetShown(target) {
      if (!target || !target.isConnected) return false;
      return typeof target.getClientRects !== 'function' || target.getClientRects().length > 0;
    }
    /* While a hover box shows, removes it when a change to the page removes or hides its control, as happens to a
       reply's Auto-review stats button when the log is redrawn. A removed control fires no mouseleave or blur that
       would hide the box. */
    function watchTip() {
      if (tipWatch || typeof MutationObserver !== 'function' || !document.body) return;
      tipWatch = new MutationObserver(() => { if (tipFor && !tipTargetShown(tipFor)) hideTip(); });
      tipWatch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    }
    /* Puts a hover box over `target`, its middle over the target's and `gap` pixels above it, inside the window. */
    function placeCentred(box, target, gap) {
      document.body.append(box);
      const a = target.getBoundingClientRect();
      const w = box.offsetWidth, hgt = box.offsetHeight;
      box.style.left = `${Math.max(8, Math.min(a.left + a.width / 2 - w / 2, window.innerWidth - w - 8))}px`;
      box.style.top = `${Math.max(8, a.top - hgt - gap)}px`;
    }
    /* Puts a hover box `gap` pixels from `target`, its middle over the target's, under it where the window has room for
       it there (`side` 'bottom'), else over it, and the other way round for `side` 'top', inside the window: Codex's
       tooltip, whose side Radix flips. */
    function placeAround(box, target, gap, side) {
      document.body.append(box);
      const a = target.getBoundingClientRect();
      const w = box.offsetWidth, hgt = box.offsetHeight;
      box.style.left = `${Math.max(8, Math.min(a.left + a.width / 2 - w / 2, window.innerWidth - w - 8))}px`;
      const under = a.bottom + gap, over = a.top - gap - hgt;
      const fitsUnder = under + hgt <= window.innerHeight - 8, fitsOver = over >= 8;
      const below = side === 'top' ? !fitsOver && fitsUnder : fitsUnder || !fitsOver;
      box.dataset.side = below ? 'bottom' : 'top';
      box.style.top = `${Math.max(8, below ? under : over)}px`;
    }
    /* Puts a hover box `gap` pixels from `target` at its right, its middle level with the target's, at its left where
       the window has no room for it at the right, inside the window: Codex's tooltip for a menu item, whose side Radix
       flips. */
    function placeBeside(box, target, gap) {
      document.body.append(box);
      const a = target.getBoundingClientRect();
      const w = box.offsetWidth, hgt = box.offsetHeight;
      const right = a.right + gap, left = a.left - gap - w;
      const atRight = right + w <= window.innerWidth - 8 || left < 8;
      box.dataset.side = atRight ? 'right' : 'left';
      box.style.left = `${Math.max(8, Math.min(atRight ? right : left, window.innerWidth - w - 8))}px`;
      box.style.top = `${Math.max(8, Math.min(a.top + a.height / 2 - hgt / 2, window.innerHeight - hgt - 8))}px`;
    }
    /* The gap between `target` and its tooltip, as Codex spaces its tooltips: GOAL_TIP_GAP from the goal bar's top edge
       for a goal bar button (goalTipGap), else TIP_GAP_MENU. */
    function aroundGap(target) {
      const bar = target.closest ? target.closest('.goal-bar') : null;
      if (!bar) return TIP_GAP_MENU;
      return goalTipGap(target.getBoundingClientRect().top, bar.getBoundingClientRect().top);
    }
    /* A line of a hover: its words, or, given as a list, its words with a key after them drawn as Codex's keyboard badge
       ({ kbd }), in a row. */
    function tipLine(w, i) {
      if (!Array.isArray(w)) return el('div', i ? 'cx-tip-sub' : 'cx-tip-main', w);
      const row = el('div', `${i ? 'cx-tip-sub' : 'cx-tip-main'} cx-tip-row`);
      for (const p of w) row.append(p && typeof p === 'object' && p.kbd ? el('span', 'cx-tip-key cx-tip-key-tooltip', String(p.kbd)) : document.createTextNode(String(p)));
      return row;
    }
    /* The box by `target`, which it describes while it shows, as Codex's tooltips do, in their look (cx-tip-codex);
       `plus` for the words drawn after a click on the meter, in the look of the meter's own box. `lines` are its lines,
       the first its main one (tipLine); IDE_TIP's shape ({ lines, key, after }) is drawn as Codex's IDE context hover,
       centred 4px over it (`centre`). `around` puts it as Codex's tooltip, centred `gap` px under the control or over
       it (placeAround), `beside` at a menu row's side (placeBeside), else it goes over the control at its left. */
    function showTip(target, lines, opts = {}) {
      hideTip();
      /* No tip for a control redrawn (as the effort box is after a pick) or hidden while the tip waited. */
      if (!tipTargetShown(target)) return;
      const words = typeof lines === 'function' ? lines() : lines;
      if (!words || (Array.isArray(words) && !words.length)) return;
      tipBox = el('div', `cx-tip${opts.plus ? '' : ' cx-tip-codex'}${opts.centre ? ' cx-tip-centre' : ''}`);
      tipBox.setAttribute('role', 'tooltip');
      tipBox.id = `cx-tip-${++tipSeq}`;
      if (Array.isArray(words)) words.forEach((w, i) => tipBox.append(tipLine(w, i)));
      else {
        const main = el('div', 'cx-tip-main');
        (words.lines || []).forEach((w, i) => { if (i) main.append(el('br')); main.append(w); });
        const sub = el('div', 'cx-tip-sub cx-tip-keyline');
        sub.append(el('kbd', 'cx-tip-key', words.key || ''), el('span', '', words.after || ''));
        tipBox.append(main, sub);
      }
      if (opts.centre) placeCentred(tipBox, target, 4);
      else if (opts.around) placeAround(tipBox, target, opts.gap == null ? aroundGap(target) : opts.gap, opts.side || 'bottom');
      else if (opts.beside) placeBeside(tipBox, target, TIP_GAP_MENU);
      else place(tipBox, target, { right: false, above: true });
      target.dataset.cxTipId = tipBox.id;
      describedBy(target, tipBox.id, true);
      tipFor = target;
      watchTip();
    }
    function tip(target, lines, opts = {}) {
      target.removeAttribute('title');
      target.addEventListener('mouseenter', () => {
        clearTimeout(tipTimer);
        tipTimer = setTimeout(() => showTip(target, lines, opts), 300);
      });
      target.addEventListener('mouseleave', hideTip);
      target.addEventListener('mousedown', hideTip);
      /* The focus come from the keys shows it at once, as Codex's: back on the pill after its popup closes, among others. */
      target.addEventListener('focus', () => {
        let keys = false;
        try { keys = target.matches(':focus-visible'); } catch (_) { keys = false; }
        if (keys) showTip(target, lines, opts);
      });
      target.addEventListener('blur', () => { if (tipFor === target) hideTip(); });
    }
    /* A few words over `target` for FLASH_MS after a click, in the hover box's look: what a click on the meter did. */
    let flashTimer = 0;
    function flash(target, text) {
      if (!target || !target.isConnected) return;
      clearTimeout(flashTimer);
      showTip(target, [text], { plus: true });
      const box = tipBox;
      flashTimer = setTimeout(() => { if (tipBox === box) hideTip(); }, FLASH_MS);
    }

    /* The log's scrollbar ends over the bottom bar (trackFootRule), given the bar's height each time chat.js lays the bar
       out (floatH): an adopted sheet holds all of trackFootRules(), and a new height only changes the log's
       data-cx-foot attribute, which redraws just the scrollbar. Writing the sheet again for each
       height had the browser match it against the whole page, about 100 ms on a log of ten thousand rows; a custom
       property set on the log would be inherited by every row and restyle them all. */
    let trackSheet = null;
    let trackH = -1;
    function trackFoot(h) {
      const px = trackPx(h);
      if (px === trackH) return;
      try {
        const log = document.getElementById('log');
        if (!log) return;
        if (!trackSheet) {
          if (typeof CSSStyleSheet !== 'function' || !Array.isArray(document.adoptedStyleSheets)) return;
          trackSheet = new CSSStyleSheet();
          trackSheet.replaceSync(trackFootRules());
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, trackSheet];
        }
        log.setAttribute('data-cx-foot', String(px));
        trackH = px;
      } catch (_) { /* a page that cannot adopt a sheet keeps the scrollbar the length of the log */ }
    }

    /* ---- the header ---- */
    /* In a tab the page has the header every page has there (#pageHead, src/ui/chat-panel.js), as the Claude Code panel
       has one: the header's title and Bookmarks are the page's own (chat.js), and Codex's More and Settings, which that
       panel has no counterpart of, go first among the header's buttons. Codex's Recent chats and New chat have no place
       there: the conversation list shows Codex's conversations, including those in progress, and can start a new one. A
       sub-agent's page has the back button before its title there, and the title is the sub-agent's mark and name.
       Elsewhere (the sidebar) the page draws Codex's own header, with all four of its buttons. */
    const shared = $('pageHead');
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
    /* The conversation's title goes in a box of its own inside the button, so that a title too long to fit ends with an
       ellipsis, as in Codex's header: the button lays out a row (a sub-agent's dot and name), and words put straight in
       it would be cut mid-letter, with no ellipsis. */
    const titleWordsEl = el('span', 'cx-head-words');
    const acts = el('div', 'cx-head-acts');
    /* Each button with its hover and its name for a screen reader (HEAD_WORDS); no hover while its menu is open, as on
       Codex's page. */
    const headBtn = (name, words, act) => {
      const b = el('button', `${shared ? 'head-btn' : 'cx-head-btn'} cx-${act}`);
      b.type = 'button';
      b.dataset.act = act;
      b.setAttribute('aria-label', words.label);
      b.append(icon(name));
      /* In the shared header each button has the hover its neighbours have there; one with no tip has none. */
      if (shared) { if (words.tip) b.title = words.tip; } else if (words.tip) tip(b, () => (b.getAttribute('aria-expanded') === 'true' ? [] : [words.tip]), { around: true });
      return b;
    };
    const moreBtn = headBtn('ellipsis', HEAD_WORDS.more, 'actions');
    moreBtn.setAttribute('aria-haspopup', 'menu');
    const recentBtn = headBtn('history', HEAD_WORDS.recent, 'recent');
    recentBtn.setAttribute('aria-haspopup', 'dialog');
    /* Says how many of Codex's conversations are in progress as the count changes, inside the button (recentLive). */
    const recentSaid = el('span', 'cx-sr-only');
    recentSaid.setAttribute('aria-live', 'polite');
    recentSaid.setAttribute('aria-atomic', 'true');
    recentBtn.append(recentSaid);
    const gearBtn = headBtn('settings-gear', HEAD_WORDS.settings, 'settings');
    gearBtn.setAttribute('aria-haspopup', 'menu');
    const newBtn = headBtn('edit', HEAD_WORDS.new, 'new');
    /* A sub-agent's title in the shared header, in place of the conversation's (codex-chrome.css). */
    const childTitleEl = el('span', 'page-title cx-page-child');
    childTitleEl.hidden = true;
    const sharedActs = shared ? shared.querySelector('.page-acts') : null;
    const sharedTitle = shared ? shared.querySelector('.page-title') : null;
    if (shared && sharedActs) {
      sharedActs.insertBefore(gearBtn, sharedActs.firstChild);
      sharedActs.insertBefore(moreBtn, gearBtn);
      shared.insertBefore(backBtn, sharedTitle || shared.firstChild);
      if (sharedTitle) sharedTitle.after(childTitleEl); else backBtn.after(childTitleEl);
    } else {
      acts.append(moreBtn, recentBtn, gearBtn, newBtn);
      bar.append(backBtn, titleBtn, acts);
      const middle = $('middle');
      if (middle && middle.parentNode) middle.parentNode.insertBefore(bar, middle);
    }
    /* A sub-agent's page (childHead), else null. */
    let child = null;
    tip(backBtn, () => ['Back'], { around: true });
    /* The history list's rows as the host last sent them ('historyRows', which a Codex page gets while its list is
       closed too), for Recent chats' count of the conversations in progress (runningCount). */
    let historyRows = null;
    function paintRecent() {
      if (shared && sharedActs) return;
      const h = deps.head();
      const n = runningCount(historyRows, !!h && h.status !== 'idle');
      if (recentBtn.getAttribute('aria-label') !== recentLabel(n)) recentBtn.setAttribute('aria-label', recentLabel(n));
      if (recentSaid.textContent !== recentLive(n)) recentSaid.textContent = recentLive(n);
      /* While any conversation is in progress, Recent chats turns into a spinner, as on Codex's page. */
      const ic = recentBtn.querySelector('.codicon');
      const cls = n > 0 ? 'codicon codicon-loading codicon-modifier-spin' : 'codicon codicon-history';
      if (ic && ic.className !== cls) ic.className = cls;
    }
    window.addEventListener('message', (ev) => {
      const m = ev && ev.data;
      if (m && m.type === 'historyRows' && m.list && typeof m.list === 'object') { historyRows = m.list; paintRecent(); }
    });
    const dotOf = () => {
      /* The sub-agent's dot, picked by this page's conversation, the sub-agent's thread. */
      const own = document.body.dataset.conversation || '';
      return own && window.CodexDots ? [window.CodexDots.dotEl(document, own, 14)] : [];
    };
    function paintTitle() {
      backBtn.hidden = !child;
      /* A conversation with no message yet shows no header of Codex's own, as Codex's page opened for a new chat has
         none; the shared header shows on every page, as it does for the other agents. The header keeps its room
         meanwhile (data-fresh, codex-chrome.css), so that the page under it does not move down as the first message
         comes. */
      const fresh = !child && !String((deps.head() && deps.head().title) || '').trim() && !(typeof deps.items === 'function' ? deps.items() : []).some((it) => it && it.kind === 'user');
      if (bar.hasAttribute('data-fresh') !== fresh) { if (fresh) bar.setAttribute('data-fresh', ''); else bar.removeAttribute('data-fresh'); }
      if (childTitleEl.hidden !== !child) childTitleEl.hidden = !child;
      if (child) {
        const h = deps.head();
        const items = typeof deps.items === 'function' ? deps.items() : [];
        const t = childTitle(child, childListed(items, !!h && h.status && h.status !== 'idle'));
        const key = JSON.stringify(t);
        const into = shared ? childTitleEl : titleBtn;
        if (into.dataset.child !== key) {
          if (t.dotName) into.replaceChildren(el('span', 'cx-head-named', ''));
          else into.replaceChildren(el('span', 'cx-head-words', t.words || ''));
          const named = into.firstChild;
          if (t.dotName) named.append(...dotOf(), el('span', 'cx-head-name', t.dotName));
          if (t.nick) {
            const nick = el('span', 'cx-head-nick');
            nick.append(...dotOf(), el('span', 'cx-head-name', t.nick));
            into.append(nick);
          }
          into.dataset.child = key;
        }
        backBtn.disabled = !child.open;
        return;
      }
      /* The shared header's title is the page's own (chat.js paintPageHead). */
      if (shared) return;
      const h = deps.head();
      const raw = (h && h.title) || '';
      const title = titleWords(raw);
      /* New chat, Codex's words for a conversation it has not named, is a heading there rather than a button. */
      const untitled = !String(raw).trim();
      if (titleBtn.classList.contains('cx-untitled') !== untitled) {
        titleBtn.classList.toggle('cx-untitled', untitled);
        titleBtn.tabIndex = untitled ? -1 : 0;
        if (untitled) titleBtn.removeAttribute('aria-haspopup'); else titleBtn.setAttribute('aria-haspopup', 'dialog');
      }
      if (titleBtn.dataset.child || titleBtn.firstChild !== titleWordsEl || titleBtn.children.length !== 1) { delete titleBtn.dataset.child; titleBtn.replaceChildren(titleWordsEl); }
      if (titleWordsEl.textContent !== title) titleWordsEl.textContent = title;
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
    titleBtn.addEventListener('click', (e) => { if (titleBtn.classList.contains('cx-untitled') && !child) e.stopImmediatePropagation(); });
    titleBtn.addEventListener('click', openRecent);
    backBtn.addEventListener('click', () => {
      closePop(false);
      if (child && child.open) api.postMessage({ type: 'openParent' });
    });
    recentBtn.addEventListener('click', openRecent);
    /* Whether the conversation has begun: it has a title, or a message of the user's. */
    const begun = () => !!String((deps.head() && deps.head().title) || '').trim() || (typeof deps.items === 'function' ? deps.items() : []).some((it) => it && it.kind === 'user');
    moreBtn.addEventListener('click', () => {
      const caps = deps.caps();
      /* Rename and Archive on the page of a conversation that has begun, as Codex's page has them in its header: the
         host runs them as the tab's Rename Conversation and Archive Conversation (its page commands of those names),
         which say why where the conversation cannot be. A sub-agent's page has the copies alone. */
      const own = !child && begun();
      openPop(moreBtn, chatMenu({ rename: own, archive: own, cwd: caps.cwd === true }), (r) => {
        if (r.id === 'rename') page('rename');
        else if (r.id === 'archive') page('archive');
        else if (r.id === 'deeplink') api.postMessage({ type: 'cxChromeCopyLink' });
        /* The host writes these and says under the copy's tag whether it could ('copied'), which the page then says.
           The conversation's Markdown it makes itself, from every turn, as Codex's panel reads them all first. */
        else if (r.id === 'markdown') api.postMessage({ type: 'copyConversation', tag: 'markdown' });
        else if (r.id === 'cwd') api.postMessage({ type: 'copyCwd' });
      });
    });
    /* How Codex is signed in, as the host last said ('cxChromeAuth'), for the Settings menu (settingsRows). */
    let auth = null;
    /* The messages the user sent in any Codex conversation, from the host's latest 'cxChromePrompts'. */
    let prompts = [];
    gearBtn.addEventListener('click', () => openPop(gearBtn, settingsRows(auth), (r) => {
      if (r.id === 'settings') page('settings');
      else if (r.id === 'shortcuts') api.postMessage({ type: 'cxChromeShortcuts' });
      else if (r.id === 'email' && auth && auth.userId) api.postMessage({ type: 'copy', text: auth.userId, tag: 'userId' });
      else if (r.id === 'signin') api.postMessage({ type: 'cxChromeSignIn' });
      else if (r.id === 'upgrade') api.postMessage({ type: 'cxChromeUpgrade' });
      else if (r.id === 'logout') api.postMessage({ type: 'cxChromeLogOut' });
    }));
    newBtn.addEventListener('click', () => page('new'));

    /* ---- the heading only a screen reader sees, first in the page's foot: its focus goes to the latest reply ---- */
    const bottom = $('bottom');
    const latest = el('h4', 'cx-sr-only cx-latest', LATEST_WORDS.heading);
    latest.tabIndex = 0;
    const latestSaid = el('span', 'cx-sr-only');
    latestSaid.setAttribute('aria-live', 'polite');
    if (bottom) { bottom.insertBefore(latest, bottom.firstChild); latest.after(latestSaid); }
    /* Codex's page has it in a conversation's thread, not on the page of a new chat before its first message: here it
       is hidden while the empty page shows, which gives way once the log has a row (chat.js paintWelcome). */
    const welcome = $('welcome');
    const paintLatest = () => { latest.hidden = !!welcome && !welcome.classList.contains('log-has-rows'); };
    paintLatest();
    if (welcome && typeof MutationObserver === 'function') new MutationObserver(paintLatest).observe(welcome, { attributes: true, attributeFilter: ['class'] });
    latest.addEventListener('focus', () => {
      latest.tabIndex = -1;
      const replies = [...document.querySelectorAll('#log .msg.reply')].filter((r) => r.getClientRects().length);
      const reply = replies[replies.length - 1];
      if (reply) {
        /* Codex's page takes the focus to the reply's own heading, "ChatGPT said:" (codex-messages.js), else the reply. */
        const heading = reply.querySelector('[data-conversation-role="assistant"]');
        const to = heading || reply;
        if (!to.hasAttribute('tabindex')) to.tabIndex = -1;
        reply.scrollIntoView({ block: 'nearest' });
        to.focus({ preventScroll: true });
        return;
      }
      if (typeof latest.ariaNotify === 'function') latest.ariaNotify(LATEST_WORDS.none);
      else { latestSaid.textContent = ''; setTimeout(() => { latestSaid.textContent = LATEST_WORDS.none; }, 50); }
    });
    /* Tab forward passes over it; from the message box and the rest of the foot, Shift+Tab comes back to it. */
    document.addEventListener('keydown', (e) => { if (e.key === 'Tab' && !e.shiftKey && !e.defaultPrevented) latest.tabIndex = -1; });
    if (bottom) {
      bottom.addEventListener('focusin', (e) => {
        if (e.target !== latest && e.target instanceof Node && (latest.compareDocumentPosition(e.target) & Node.DOCUMENT_POSITION_FOLLOWING)) latest.tabIndex = 0;
      });
    }

    /* ---- Work locally, over the message box ---- */
    const where = el('div', 'cx-where');
    const whereBtn = el('button', 'cx-where-btn');
    whereBtn.type = 'button';
    whereBtn.setAttribute('aria-haspopup', 'menu');
    /* The arrow after its words, as Codex's run location has, says it opens a menu; it stays where the words give way
       (codex-chrome.css), so that the button is not a bare icon in an empty field. */
    whereBtn.append(icon('device-desktop'), el('span', '', 'Work locally'), icon('chevron-down'));
    whereBtn.setAttribute('aria-label', WHERE_HOVER);
    tip(whereBtn, [WHERE_HOVER]);
    /* The goal bar's buttons (goal-bar.js) have the hover box of the other controls over the message box, as on Codex's
       panel: their words centred over them, in place of the title the bar gives them. */
    document.addEventListener('mouseover', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('.goal-bar button[data-goal]') : null;
      if (!b || b.dataset.cxGoalTip === '1') return;
      b.dataset.cxGoalTip = '1';
      const words = b.getAttribute('aria-label') || b.title || '';
      tip(b, () => [b.getAttribute('aria-label') || words], { around: true, side: 'top' });
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => showTip(b, [b.getAttribute('aria-label') || words], { around: true, side: 'top' }), 300);
    });
    where.append(whereBtn);
    if (deps.form && deps.form.parentNode) deps.form.parentNode.insertBefore(where, deps.form);
    /* `whereNow`: whether the folder is in a git repository, the branch checked out there, and whether the conversation
       has started (null where the host does not say); first as the page's HTML has them (whereBoot), then as the host's
       cxChromeWhere tells them (whereFrom). */
    const boot = whereBoot(document.body);
    let whereNow = { git: boot ? boot.git : true, branch: '', started: boot && 'started' in boot ? boot.started : null };
    const started = () => (typeof deps.items === 'function' ? deps.items() : []).some((it) => it && it.kind === 'user');
    /* Before its first state (chat.js's head, null until then), the page cannot tell whether the conversation has
       started unless the host has said so (`whereNow.started`). Until the head or the host tells, Work locally is not
       hidden: the host's word that the folder is in no git repository often comes first, and an opened conversation's
       button would vanish for a frame and come back. When the host says a new conversation has not started, the button
       goes at once, without waiting for the first state. */
    function paintWhere() {
      const h = typeof deps.head === 'function' ? deps.head() : null;
      const known = !!(h && h.status) || typeof whereNow.started === 'boolean';
      const shown = whereShown({ started: started() || whereNow.started === true, git: whereNow.git });
      if (!shown && !known && !where.hidden) return;
      where.hidden = !shown;
    }
    /* A new conversation's page has no header of Codex's own (paintTitle) and, outside git, no Work locally row; an
       opened one keeps the row. Neither the header nor the row waits for the host's word or the page's first state,
       either of which can come after the first frames. */
    if (boot) {
      if (boot.started === false) paintTitle();
      paintWhere();
    }
    whereBtn.addEventListener('click', () => {
      hideTip();
      const head = el('div', 'cx-pop-title', whereTitle(started()));
      openPop(whereBtn, [{ kind: 'title', el: head }, { id: 'local', label: 'Local', icon: 'device-desktop', mark: LOCAL_MARK, current: true, tick: TICK_MARK,
        hover: localHover(whereNow.branch) }], () => {}, { right: false, above: true, cls: 'cx-where-pop' });
    });

    /* While an approval's card stands in for the message box (chat.js coverBox marks the bar), Work locally gives way to
       it on a page too short for all the card holds to show under the header with Work locally under it
       (whereGivesWay), its menu closing with it, and comes back once the card has that room, is folded or goes. The
       card's room (claude-command-cap.js viewFor) grows with the bar's blocks it no longer stands over, so what it shows
       grows with it. Looked at again as the
       mark comes or goes, and a frame after the log, the bar or the card changes size, so that the bar's new height is
       not reported to the page's observers in the frame that laid it out. With no approval covering the box it reads no
       layout. */
    const logEl = $('log');
    let whereH = 0;
    let fitDue = false;
    let sizedCard = null;
    const fitSizes = bottom && logEl && typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitWhereSoon()) : null;
    /* The card of the approval waiting at the log's foot, open and shown, while the bar is marked. */
    function coveringCard() {
      if (!bottom || !logEl || !bottom.hasAttribute(APPROVAL_COVERS)) return null;
      const rows = logEl.children;
      for (let i = rows.length - 1; i >= 0; i--) {
        const c = rows[i];
        if (c.classList && c.classList.contains('permission') && !c.classList.contains('settled') && !c.classList.contains('folded') && !c.hidden && c.getClientRects().length) return c;
      }
      return null;
    }
    function fitWhere() {
      fitDue = false;
      const card = coveringCard();
      if (fitSizes && card !== sizedCard) {
        if (sizedCard) fitSizes.unobserve(sizedCard);
        if (card) fitSizes.observe(card);
        sizedCard = card;
      }
      if (!bottom) return;
      const away = bottom.hasAttribute(WHERE_GIVES);
      if (!card || where.hidden) { if (away) bottom.removeAttribute(WHERE_GIVES); return; }
      if (!away) {
        if (!where.getClientRects().length) return;
        const cs = typeof getComputedStyle === 'function' ? getComputedStyle(where) : null;
        const margins = cs ? (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0) : 0;
        whereH = Math.ceil(where.getBoundingClientRect().height + margins);
      }
      const head = $('pageHead') || $('cxHead');
      const headFoot = head && head.getClientRects().length ? head.getBoundingClientRect().bottom : -Infinity;
      const room = bottom.getBoundingClientRect().top - Math.max(logEl.getBoundingClientRect().top, headFoot);
      /* All the card holds: what it shows, and what scrolls in it past its height. */
      const scrolled = Math.max(0, (Number(card.scrollHeight) || 0) - (Number(card.clientHeight) || 0));
      const gives = whereGivesWay({ card: card.getBoundingClientRect().height + scrolled, room, where: whereH, away });
      if (gives === away) return;
      if (!gives) { bottom.removeAttribute(WHERE_GIVES); return; }
      bottom.setAttribute(WHERE_GIVES, '');
      if (pop && pop.anchor === whereBtn) closePop(false);
    }
    function fitWhereSoon() {
      if (fitDue) return;
      fitDue = true;
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitWhere);
      else fitWhere();
    }
    if (bottom && logEl) {
      if (typeof MutationObserver === 'function') new MutationObserver(fitWhere).observe(bottom, { attributes: true, attributeFilter: [APPROVAL_COVERS] });
      if (fitSizes) { fitSizes.observe(logEl); fitSizes.observe(bottom); }
    }

    /* ---- the approval mode's menu, in place of the select ---- */
    /* Where the Claude Code panel has its mode, and drawn as that is (codex-chrome.css): before the mode's own pill,
       which a Codex page does not show, in the group the send button ends; its menu is Codex's. */
    const modeSel = $('mode');
    const modeBtn = el('button', 'cx-mode');
    modeBtn.type = 'button';
    modeBtn.setAttribute('aria-haspopup', 'menu');
    modeBtn.hidden = true;
    /* The mode's values as the host last sent them ('options'), with what the select the page draws from them does not
       keep: a named profile's `kind`, `disabledBy` and `listed`. */
    let modeValues = [];
    window.addEventListener('message', (ev) => {
      const m = ev && ev.data;
      if (!m || m.type !== 'options' || !Array.isArray(m.options)) return;
      const o = m.options.find((x) => x && x.id === 'mode');
      modeValues = o && Array.isArray(o.values) ? o.values.filter((v) => v && typeof v.value === 'string').slice(0, 40) : [];
    });
    const extraOf = (value) => modeValues.find((v) => v.value === value) || {};
    tip(modeBtn, () => MODE_HOVER, { around: true });
    const modePick = modeSel && typeof modeSel.closest === 'function' ? modeSel.closest('.mode-pick') : null;
    const attach = $('attach');
    if (modePick && modePick.parentNode) modePick.parentNode.insertBefore(modeBtn, modePick);
    else if (attach && attach.parentNode) attach.parentNode.insertBefore(modeBtn, attach.nextSibling);
    function modeOptions() {
      return modeSel ? [...modeSel.options].map((o) => {
        const x = extraOf(o.value);
        return { value: o.value, name: o.textContent, description: o.title || '', ...(x.kind ? { kind: x.kind } : {}), ...(x.disabledBy ? { disabledBy: x.disabledBy } : {}),
          ...(x.listed === false ? { listed: false } : {}) };
      }) : [];
    }
    function paintMode() {
      if (!modeSel) return;
      const list = modeOptions();
      modeBtn.hidden = modeSel.hidden || !list.length;
      const now = list.find((o) => o.value === modeSel.value);
      const word = approvalWord(now ? now.name : '');
      const kind = now && now.kind ? now.kind : '';
      const shown = modeBtn.querySelector('.cx-mode-words');
      if (!shown || shown.textContent !== word || modeBtn.dataset.mode !== (now ? now.value : '')) {
        const mark = el('span', 'cx-mode-mark');
        mark.innerHTML = modeButtonMark(now ? now.value : '', kind);
        modeBtn.replaceChildren(mark, el('span', 'cx-mode-words', word));
        modeBtn.dataset.mode = now ? now.value : '';
      }
      modeBtn.setAttribute('aria-label', `Approval mode: ${now ? now.name : ''}`);
      modeBtn.classList.toggle('warn', !!now && now.value === 'full-access');
    }
    /* Like Codex, the page asks before switching to Full access. It asks the host to set the mode from a page that
       draws the dialog (`inPage`), and the button keeps showing the current mode until Confirm. */
    function asksFirst(value) {
      if (value !== 'full-access') return false;
      api.postMessage({ type: 'setOption', id: 'mode', value, inPage: true });
      return true;
    }
    /* Opened by the pointer, the menu holds the focus itself and lights no row, as Codex's dropdown opens on a click,
       its arrows then going to its first or last row; opened by the keyboard, its first row has the focus. */
    modeBtn.addEventListener('click', (ev) => {
      const pointer = !!(ev && ev.detail > 0);
      const learn = el('button', 'cx-pop-learn', 'Learn more');
      learn.type = 'button';
      learn.addEventListener('click', (e) => { e.stopPropagation(); api.postMessage({ type: 'codexOpenUrl', url: APPROVAL_LEARN }); });
      const head = el('div', 'cx-pop-title');
      head.append(el('span', '', APPROVAL_TITLE), learn);
      const rows = approvalRows(modeOptions(), modeSel.value).map((r) => ({ ...r, id: r.value, label: r.name }));
      openPop(modeBtn, [{ kind: 'title', el: head }, ...rows], (r) => {
        if (!modeSel || r.value === modeSel.value || asksFirst(r.value)) return;
        modeSel.value = r.value;
        modeSel.dispatchEvent(new Event('change'));
        paintMode();
      }, { right: true, above: true, cls: 'cx-modes', focus: !pointer });
      const box = pointer && pop ? pop.boxes[0] : null;
      if (box && typeof box.focus === 'function') { box.tabIndex = -1; box.focus({ preventScroll: true }); }
    });

    /* ---- the switches and the model pill ---- */
    const planBtn = $('planToggle');
    const ideBtn = $('ideCtx');
    if (ideBtn) tip(ideBtn, IDE_TIP, { centre: true });
    /* Plan, IDE context and Goal get Codex's own icons in place of the page's codicons, each swapped for the round × on
       hover or keyboard focus (swapMark). */
    const clearMark = (() => { const t = $('cxClearMark'); return t && typeof t.innerHTML === 'string' ? t.innerHTML.trim() : ''; })();
    const swapIn = (btn, mark) => {
      const old = btn && typeof btn.querySelector === 'function' ? btn.querySelector(':scope > .codicon') : null;
      if (!old || typeof old.replaceWith !== 'function') return;
      const s = document.createElement('i');
      s.className = 'cx-swap';
      s.setAttribute('aria-hidden', 'true');
      s.innerHTML = swapMark(mark, clearMark);
      old.replaceWith(s);
    };
    swapIn(planBtn, PLAN_MARK);
    swapIn(ideBtn, IDE_MARK);
    /* The / button's hover the Claude Code panel's (SLASH_HOVER); the toolbar's markup is every page's. */
    if ($('slashBtn')) $('slashBtn').title = SLASH_HOVER;
    /* Goal mode's chip (chat.js setGoalMode) becomes Codex's single Clear goal button, and its × button gets Codex's
       tooltip. */
    const toolsRow = $('tools');
    function paintGoal() {
      const chip = toolsRow && typeof toolsRow.querySelector === 'function' ? toolsRow.querySelector(':scope > .goal-chip') : null;
      if (!chip || chip.classList.contains('cx-goal')) return;
      chip.classList.add('cx-goal');
      swapIn(chip, GOAL_MARK);
      const off = chip.querySelector('.goal-off');
      if (off) tip(off, ['Clear goal'], { centre: true });
    }
    paintGoal();
    if (toolsRow && typeof MutationObserver === 'function') new MutationObserver(paintGoal).observe(toolsRow, { childList: true });
    /* The agent map's pill ("1 terminal", "goal paused") appears and disappears with what runs in the background,
       including a command of the running turn; Codex's own footer has nothing like it. After the context ring, where
       chat.js puts it, it pushed the model's pill and IDE context aside each time it appeared. On a Codex page it goes
       at the end of the row's left part, right before its spacer, so that it takes only the spacer's room and the parts
       before it stay where they are. codex-chrome.css places it on a wider row's second line and in the narrow box. */
    const pillEl = $('background');
    const spacerEl = toolsRow && typeof toolsRow.querySelector === 'function' ? toolsRow.querySelector(':scope > .spacer') : null;
    if (pillEl && spacerEl && pillEl.parentNode === toolsRow && pillEl.nextElementSibling !== spacerEl) spacerEl.before(pillEl);
    /* Like Codex's, the message box's placeholder stays on one line and ends in an ellipsis: the page draws a layer
       over the empty box with the same text, kept in step with it, while the textarea's own placeholder stays for
       screen readers (codex-chrome.css .cx-input-hint). The layer goes right after the box, where chat.js has put the
       box by the time it draws the toolbar. */
    const hintBox = $('input');
    let hint = null;
    const paintHint = () => {
      if (!hintBox || typeof hintBox.after !== 'function') return;
      if (!hint) {
        hint = document.createElement('div');
        hint.className = 'cx-input-hint';
        hint.setAttribute('aria-hidden', 'true');
        if (typeof MutationObserver === 'function') new MutationObserver(paintHint).observe(hintBox, { attributes: true, attributeFilter: ['placeholder'] });
      }
      if (hintBox.nextElementSibling !== hint) hintBox.after(hint);
      if (hint.textContent !== hintBox.placeholder) hint.textContent = hintBox.placeholder;
    };
    /* Called after chat.js has drawn its toolbar: the plan switch shows only while plan mode is on, as Codex's does. */
    function paint() {
      paintHint();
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
      paintRingShare();
      paintTitle();
      paintWhere();
      paintRecent();
      if (turnExtras.size) paintReviewMarks();
      /* The stop is armed only for the running turn, as on Codex's page, so it is disarmed once no turn runs. */
      if (stopArmed && !escBusy()) disarm();
    }
    /* The share of the context window in use, written after the context ring as the official panel's meter does, from
       contextPct in the head chat.js was just given (deps.head()). */
    function paintRingShare() {
      const ring = $('ring');
      if (!ring) return;
      const h = typeof deps.head === 'function' ? deps.head() : null;
      const words = ringShareWords(h ? h.contextPct : null);
      let share = [...ring.children].find((c) => c.classList && c.classList.contains('cx-ring-share')) || null;
      if (!words) { if (share) share.remove(); return; }
      if (!share) { share = el('span', 'cx-ring-share'); ring.append(share); }
      if (share.textContent !== words) share.textContent = words;
    }
    /* Lays out a row wider than the narrow box as rowLayout decides: on one line or with a second line under it
       (data-cx-line), and with each of Codex's own buttons showing its label in full or not at all (data-cx-icons). The
       layout is worked out from scratch whenever the row's width or its parts change, and codex-chrome.css draws it. In
       the narrow box the row follows the layout every page shares (composer-fit.js), the approval mode and Plan show
       their icons alone by width (codex-chrome.css), and only IDE context's words are marked, by the room Codex's
       footer would leave them (footerFits). While Retry loading models is shown in full, the row
       wraps as Codex's footer does and only the labels are worked out. A pill the agent map shows only for the running
       turn's commands (#background data-turn-only, chat.js) comes and goes with each of them, and the buttons are not
       to move up a line as each starts and back as it ends. So the row is laid out without it, and it is put back only
       where it then fits whole without the row taking another line (#tools data-map-off marks it out; composer-fit.js
       keeps that mark in the narrow box). A pill the host's map has of its own, whose words those commands lengthen
       (its summary's .cx-pill-own, chat.js), is handled the same way: the row is laid out with its shorter words
       (#tools data-turn-off), and it gets its longer words back under the same condition. This needs a page that is
       laid out (getComputedStyle). */
    const row = $('tools');
    if (row && typeof getComputedStyle === 'function' && typeof row.getBoundingClientRect === 'function') {
      const shownEl = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
      const px = (v) => parseFloat(v) || 0;
      /* Goal's label goes with Plan's: the two are never on at once (chat.js setGoalMode turns plan mode off), and
         Codex's footer hides the label of either at the same width. */
      const wordsOf = {
        ide: () => ideBtn && ideBtn.querySelector(':scope > span:not(.codicon)'),
        plan: () => {
          const goal = row.querySelector(':scope > .goal-chip:not([hidden]) > .goal-chip-text');
          return goal || (planBtn && planBtn.querySelector(':scope > span:not(.codicon)'));
        },
        mode: () => row.querySelector('.cx-mode .cx-mode-words'),
      };
      const mark = (off) => {
        const v = off.join(' ');
        if (v) { if (row.dataset.cxIcons !== v) row.dataset.cxIcons = v; } else if (row.dataset.cxIcons !== undefined) delete row.dataset.cxIcons;
      };
      const markLine = (on) => {
        if (on) { if (row.dataset.cxLine === undefined) row.dataset.cxLine = ''; } else if (row.dataset.cxLine !== undefined) delete row.dataset.cxLine;
      };
      /* The pixels of `e`'s words cut short at most, in it or in anything inside it, as composer-fit.js counts them:
         none of what is placed out of the flow or set inline, nor what is held to its own width in pixels (max-width),
         which is cut as it is meant to be. */
      const cutBy = (e) => {
        let most = 0;
        const held = (x) => {
          for (let y = x; y; y = y === e ? null : y.parentElement) {
            const c = getComputedStyle(y);
            if (y !== x && (c.position === 'absolute' || c.position === 'fixed')) return true;
            if (/px$/.test(c.maxWidth) && y.clientWidth >= parseFloat(c.maxWidth) - 1) return true;
          }
          return false;
        };
        for (const x of [e, ...e.querySelectorAll('*')]) {
          if (!(x instanceof HTMLElement)) continue;
          /* The model pill's loading bar has no text to cut short: the band its ::before slides across makes the bar's
             scrollWidth larger than its width, and counting that as cut text would keep the row from ever fitting on
             one line. */
          if (x.classList.contains('cx-model-shimmer')) continue;
          const c = getComputedStyle(x);
          if (c.position === 'absolute' || c.position === 'fixed' || c.display === 'inline' || c.display === 'none') continue;
          const d = x.scrollWidth - x.clientWidth;
          if (d > 1 && !held(x)) most = Math.max(most, d);
        }
        return most;
      };
      /* Every shown part whole and the last ending inside the row's padding, allowing for the 64ths of a device pixel
         the page is laid out in (composer-fit.js lineFits); where `oneLine`, those left in the row (not on the line
         under it) on the same line as its first; and at least `keep` pixels between the row's two groups. */
      const GRAIN = 2 / 64;
      const rowFits = (oneLine, keep = 0) => {
        const spacer = keep > 0 ? row.querySelector(':scope > .spacer') : null;
        if (spacer && spacer.getBoundingClientRect().width < keep - GRAIN) return false;
        const s = getComputedStyle(row);
        const edge = row.getBoundingClientRect().right - px(s.borderRightWidth) - px(s.paddingRight);
        let end = -Infinity, first = null;
        for (const e of row.children) {
          if (!shownEl(e) || e.classList.contains('spacer')) continue;
          const c = getComputedStyle(e);
          if (c.position === 'absolute' || c.position === 'fixed') continue;
          if (cutBy(e) > 0) return false;
          const b = e.getBoundingClientRect();
          if (oneLine && Number(c.order) === 0) {
            if (!first) first = b;
            else if (b.top >= first.bottom - 1 || b.bottom <= first.top + 1) return false;
          }
          end = Math.max(end, b.right + px(c.marginRight));
        }
        return end <= edge + GRAIN / (window.devicePixelRatio || 1);
      };
      const model = $('model');
      const bg = $('background');
      const mapOff = (on) => {
        if (on) { if (row.dataset.mapOff === undefined) row.dataset.mapOff = ''; } else if (row.dataset.mapOff !== undefined) delete row.dataset.mapOff;
      };
      const turnOff = (on) => {
        if (on) { if (row.dataset.turnOff === undefined) row.dataset.turnOff = ''; } else if (row.dataset.turnOff !== undefined) delete row.dataset.turnOff;
      };
      /* While Codex's models load, the row is laid out for the name the pill will show once they come, when the page
         already knows the conversation's model (the model button's dataset.current, which chat.js sets from the head
         before the list comes); Codex's composer names a model by its id as written (shortName), followed by the
         effort. For the layout the loading bar is given that name's width in the page's font (#tools data-cx-guess and
         the rule in `guessSheet`), and afterwards the bar takes whatever room the layout leaves it (codex-chrome.css).
         Laid out for the bar's own width, the row would change its number of lines when the name came. The width is set
         in a style sheet of the page's own, and the row is marked with an attribute no MutationObserver here watches,
         so that this layout does not set off another. */
      let guessSheet = null;
      try {
        if (typeof CSSStyleSheet === 'function' && Array.isArray(document.adoptedStyleSheets)) {
          guessSheet = new CSSStyleSheet();
          guessSheet.replaceSync('body.cx-chrome #tools[data-cx-guess] #model .cx-model-shimmer {}');
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, guessSheet];
        }
      } catch (_) { guessSheet = null; }
      let ruler = null;
      /* Before the head names the model (an opened conversation's first state can come without it), the row is laid out
         for the bar at its own width (codex-chrome.css .cx-model-shimmer), as Codex's: wider than most names, so that a
         row the name will put on two lines is on two lines from the start. */
      const LOADING_BAR_WIDTH = 144;
      const guessWidth = () => {
        if (!guessSheet || !model || model.dataset.cxModelState !== 'loading') return 0;
        const bare = String(model.dataset.current || '').split('/').pop();
        if (!bare) return LOADING_BAR_WIDTH;
        const w = modelWords(bare, { name: bare }, typeof deps.effort === 'function' ? deps.effort() : '');
        const words = w.effort ? `${w.model} ${w.effort}` : w.model;
        if (!ruler) { const c = document.createElement('canvas'); ruler = c.getContext ? c.getContext('2d') : null; }
        if (!ruler || !words) return 0;
        const c = getComputedStyle(model);
        ruler.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
        return Math.ceil(ruler.measureText(words).width);
      };
      const guessAt = (w) => {
        const rule = guessSheet.cssRules[0];
        if (w) {
          rule.style.setProperty('flex', 'none', 'important');
          rule.style.setProperty('width', `${w}px`, 'important');
          if (row.dataset.cxGuess === undefined) row.dataset.cxGuess = '';
        } else {
          rule.style.removeProperty('flex');
          rule.style.removeProperty('width');
          if (row.dataset.cxGuess !== undefined) delete row.dataset.cxGuess;
        }
      };
      /* In the narrow box IDE context shows its words where Codex's composer footer would: its footer keeps on one line
         the parts it has (attach, the approval mode, Plan or Goal, the model, IDE context and send or stop) and shows IDE
         context's words by the room left after them (FooterLabel fit), so the words show where those parts, IDE context
         with its words, fit on one line of the row's width with the row's gaps and ROW_KEEP between its two groups
         (footerWordsFit). The narrow box has them on two lines (composer-fit.js), but each part is taken at its own
         width, with what of it is cut short added back, so the answer does not depend on how composer-fit.js has laid
         the lines out, and the words it gives do not change it. It is read with no mark on the row (fitWords unmarks it
         first, in the same task, so nothing is laid out or drawn in between), IDE context's words shown. This
         extension's own buttons (/, the context ring, information, Focus view, sound, …) are not Codex's, and take no
         room here. */
      const footerFits = () => {
        if (!shownEl(ideBtn) || !shownEl(wordsOf.ide())) return true;
        /* The approval mode and the send (or stop) button each, not the send group that holds them: it holds the mode
           too, which would count twice. */
        const parts = ['#attach', '.cx-mode', '#planToggle', ':scope > .goal-chip', '.model-pill', '#ideCtx', '#send', '#stop']
          .map((q) => row.querySelector(q)).filter((e) => shownEl(e)).map((e) => e.getBoundingClientRect().width + cutBy(e));
        const s = getComputedStyle(row);
        return footerWordsFit(parts, row.clientWidth - px(s.paddingLeft) - px(s.paddingRight), px(s.columnGap), ROW_KEEP, GRAIN);
      };
      let queued = false;
      /* While an approval takes the message box's place (APPROVAL_COVERS) the row is out of the page, of no width. It
         is not laid out meanwhile: that would mark it as having no room at all, and the extra line those marks give
         would show for a frame when the box returns. Its marks are still right if it returns at the same width; a change it
         missed meanwhile is laid out on its return, before that frame is drawn. */
      const outOfPage = () => row.getClientRects().length === 0;
      let missed = false;
      const fitWords = () => {
        queued = false;
        if (outOfPage()) { missed = true; return; }
        missed = false;
        const was = row.dataset.cxIcons || '';
        mark([]);
        markLine(false);
        /* In the narrow box only IDE context's words are marked (footerFits). Where that changes them, composer-fit.js
           lays the lines out again at once (ComposerFit.fitNow), after them and before this frame is drawn: it hears of
           IDE context's new width only by its size, a frame later. data-cx-icons is not among what either script's
           observers watch, so neither marking sets off another fitting. */
        if (getComputedStyle(row, '::before').content !== 'none') {
          mark(footerFits() ? [] : ['ide']);
          const fit = window.ComposerFit;
          if ((row.dataset.cxIcons || '') !== was && fit && typeof fit.fitNow === 'function') fit.fitNow();
          return;
        }
        const guess = guessWidth();
        if (guess) guessAt(guess);
        try {
          mapOff(false);
          turnOff(false);
          const hold = shownEl(bg) && !bg.classList.contains('solo') && !bg.open && !bg.contains(document.activeElement);
          const passing = hold && bg.hasAttribute('data-turn-only');
          const longer = hold && !passing && !!bg.querySelector(':scope > summary > .cx-pill-own');
          if (passing) mapOff(true);
          if (longer) turnOff(true);
          const has = (w) => shownEl(wordsOf[w]());
          const failed = !!model && model.dataset.cxModelState === 'failed';
          /* While the models load, the page may be unable to set the bar's width (`guess` 0): it cannot adopt a style
             sheet, or has no canvas to measure the name with. The pill's loading bar then gives up its room before
             anything else (codex-chrome.css), and the row keeps no gap between its two parts: the bar is wider than
             most model names, and the row would take a second line and drop it when the name came. Laid out for the
             name, or for the bar's own width before the name is known, the row keeps its usual gap (ROW_KEEP). */
          const keep = !guess && !!model && model.dataset.cxModelState === 'loading' ? 0 : ROW_KEEP;
          let fits = () => rowFits(false);
          if (failed) mark(wordsOff((off) => { mark(off); return rowFits(false); }, has));
          else {
            const got = rowLayout((line, off) => { markLine(line); mark(off); return rowFits(true, line ? 0 : keep); }, has);
            markLine(got.line);
            mark(got.off);
            fits = () => rowFits(true, got.line ? 0 : keep);
          }
          if (!passing && !longer) return;
          const put = passing ? mapOff : turnOff;
          const high = row.getBoundingClientRect().height;
          put(false);
          if (row.getBoundingClientRect().height > high + 0.5 || !fits()) put(true);
        } finally {
          if (guess) guessAt(0);
        }
      };
      const later = () => {
        if (queued) return;
        queued = true;
        (window.requestAnimationFrame || ((f) => setTimeout(f, 16)))(fitWords);
      };
      let width = -1;
      if (typeof ResizeObserver === 'function') {
        /* The observer hears of a new width once the frame has been laid out with it, before the frame is drawn. A page
           in a side bar that is dragged now and then gets a new width that way first, its resize event coming a frame
           late; laid out on the next animation frame, the row would be drawn for that frame with the old width's marks
           (IDE context with or without its words in the narrow box). So the observer also watches the page's root, as
           composer-fit.js does, and where the root took a new width with the row, the row is laid out here, before that
           frame is drawn: the root is the shallowest element of the frame's first round, so what the layout resizes
           still reaches its observers in this frame. A width the row alone took is laid out on the next animation
           frame. */
        const root = document.documentElement || null;
        const sizes = new ResizeObserver((seen) => {
          if (outOfPage() || (row.clientWidth === width && !missed)) return;
          width = row.clientWidth;
          const withPage = !!root && Array.isArray(seen) && seen.some((e) => e && e.target === root);
          if (missed || withPage) fitWords(); else later();
        });
        sizes.observe(row);
        if (root) sizes.observe(root);
      }
      /* On a resize the row is laid out for its new width at once, before the frame is laid out with it, where the
         resize event comes first. */
      window.addEventListener('resize', () => { if (row.clientWidth !== width) { width = row.clientWidth; fitWords(); } });
      /* Its parts shown or hidden, their words and classes; not the marks this sets (data-cx-icons, data-cx-line,
         data-map-off, data-turn-off, data-cx-guess). The row is laid out at once, in the microtask after the change, as
         composer-fit.js fits the narrow box's row. In an animation frame it would be a frame late for a change made
         inside one, as chat.js shows the sub-agent filter. */
      if (typeof MutationObserver === 'function') {
        new MutationObserver(fitWords).observe(row, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
      }
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(later, () => {});
      later();
    }
    /* Where Codex's models are, for the pill (modelPillState): 'loading' until the host tells the page the list
       ('models') and again from a retry until it tells it again, 'failed' while it could not list them, after the
       asks Codex's composer makes first (modelRetries). */
    let modelsState = 'loading';
    /* The speeds of the conversation's model as the host last told the page ('codexSpeeds', which the composer's part
       hears too), for the head's speed control (speedControl) and the pill's bolt: null without any. */
    let speedsNow = null;
    const retries = modelRetries({ ask: () => api.postMessage({ type: 'reloadModels' }), win: window });
    window.addEventListener('message', (ev) => {
      const m = ev && ev.data;
      if (!m || m.type !== 'models') return;
      /* Codex could not list them when the host says why (`error`); a list with no model is a list of none. A failure
         keeps the pill loading through the asks again it makes first (modelRetries). */
      if (m.error) modelsState = retries.failed(); else { retries.listed(); modelsState = 'ready'; }
    });
    /* The pill while the models load or could not be listed is its own: a click on it does nothing or asks again. */
    if ($('model')) {
      $('model').addEventListener('click', (e) => {
        if (modelsState === 'ready') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (modelsState !== 'failed') return;
        hideTip();
        modelsState = 'loading';
        modelPillState($('model'), 'loading');
        retries.again();
      }, true);
      /* The page's first frame draws the pill as it is while the models load, rather than the HTML's text ("Loading
         models…"), which would show for a frame, a little narrower, before the first paint (paintModel) turned it into
         the loading bar. A pill that chat.js has already drawn with a model's name is left alone. */
      if (!$('model').querySelector('.model-name') || $('model').textContent.trim() === MODEL_LOADING_WORDS) modelPillState($('model'), modelsState);
    }
    /* The model pill: "5.5 Medium" after Codex's composer. `known` is the model of the list the pill names. */
    function paintModel(btn, { current = '', known = null, effort = null, loading = false } = {}) {
      if (modelPillState(btn, modelsState)) return;
      /* Read out as the Claude Code panel's model button is, whatever model and effort it shows. */
      btn.setAttribute('aria-label', MODEL_BUTTON_NAME);
      if (loading || !current) return;
      if (pendingReset && current === `codex/${pendingReset.model}`) followReset(effort);
      const shown = pillKnown(current, known, hidden);
      const w = pillWords(current, shown, effort && effort.value);
      const name = btn.querySelector('.model-name');
      const eff = btn.querySelector('.model-effort');
      if (name) name.textContent = w.model;
      pillOwn = shown ? '' : w.model;
      if (name && pillOwn && name.dataset.cxOwn === undefined) name.dataset.cxOwn = '';
      if (name && !pillOwn && name.dataset.cxOwn !== undefined) delete name.dataset.cxOwn;
      if (eff) eff.textContent = w.effort ? ` ${w.effort}` : '';
      else if (w.effort) btn.append(el('span', 'model-effort', ` ${w.effort}`));
      /* Fast's bolt or Ultrafast's double bolt before the name while that is the speed in use, as Codex's. */
      const inUse = speedsNow && speedsNow.selected ? speedsNow.tiers.find((t) => t.id === speedsNow.selected) : null;
      const mark = inUse ? tierMark(speedKind(inUse)) : '';
      let tier = btn.querySelector('.cx-model-tier');
      if (!mark && tier) tier.remove();
      if (mark && (!tier || tier.innerHTML !== mark)) {
        if (!tier) { tier = el('span', 'cx-model-tier'); if (name && name.parentNode === btn) btn.insertBefore(tier, name); else btn.prepend(tier); }
        tier.innerHTML = mark;
      }
      /* The hover is Codex's (modelTip) rather than the page's title. */
      btn.removeAttribute('title');
      pillEffort = effort && typeof effort.value === 'string' ? effort.value : '';
    }
    /* The model pill's hover, as Codex's: "Select model", or "Select effort" while the choice is explicit, and its key as
       a badge after the words in their line. */
    const modelTip = () => {
      if (modelsState === 'loading') return [MODEL_STATE_WORDS.loading];
      if (modelsState === 'failed') return [MODEL_STATE_WORDS.unavailable];
      const s = sliderOf({ set: defaults.set, names: defaults.names, model: modelNow(), effort: pillEffort, picked: picked === true });
      const [words, key] = modelHover(s.kind !== 'default' || !defaults.set.length);
      return [...(pillOwn ? [pillOwn] : []), [words, { kbd: key }]];
    };
    if ($('model')) tip($('model'), modelTip, { around: true });
    /* Codex's default slider and default model, as the host last sent them ('cxChromeDefault'), and whether the choice
       is explicit: a model was picked from the list on this page since the last reset, or, as Codex's composer takes it
       the first time its popup opens, the model and effort were then no pair of the set (null until then). */
    let defaults = { set: [], model: '', effort: '', names: {} };
    let picked = null;
    let pillEffort = '';
    let pillOwn = '';
    const modelNow = () => { const m = $('model'); return m ? m.dataset.current || '' : ''; };
    const repaint = () => { if (typeof deps.repaintModel === 'function') deps.repaintModel(); };
    /*
     * The model popup is the page's #modelMenu as every agent's page draws it after the Claude Code panel's new look
     * (chat.js renderModelMenu): "Model" over the list, the efforts in a row under it, and the keys of its list. What is
     * Codex's own is in it: the rows of Codex's list (listRows, pickRow), the stops of Codex's slider by Codex's names
     * with Persistent after them (effortRow, pickEffort), and Codex's speed control in a row of its own (speedRow).
     */
    /* The list's rows from the models chat.js has ({ list, current, error }), as Codex's list has them (pickerRows):
       Default, the recommended set, while there is one, checked while the choice is not explicit; each model in the order
       Codex lists them by the name its composer gives it, the one in use checked while the choice is explicit; the
       experimental ones after the others under a row of the kind 'group', Experiments. Where Codex could not list them
       (`error`), Codex's words first ('unavailable') and Retry ('retry', the reason its hover). */
    function listRows({ list = [], current = '', error = '' } = {}) {
      const s = sliderOf({ set: defaults.set, names: defaults.names, model: current, effort: pillEffort, picked: picked === true });
      const rows = pickerRows({ models: list, model: current, effort: pillEffort, set: defaults.set, explicit: s.kind !== 'default' });
      const exp = rows.filter((r) => r.group === 'experiment');
      return [
        ...(error ? [{ kind: 'unavailable', name: PICKER_WORDS.unavailable }, { kind: 'retry', name: PICKER_WORDS.retry, title: String(error).slice(0, 300) }] : []),
        ...rows.filter((r) => r.group !== 'experiment'),
        ...(exp.length ? [{ kind: 'group', name: PICKER_WORDS.experiments }, ...exp] : []),
      ];
    }
    /* The effort option the efforts' row was last drawn from (effortRow). */
    let lastEffort = null;
    /* A row of the list picked, by its data ({ action, modelId }) and whether it is checked (`current`): Default goes
       back to Codex's default slider, as Codex's Reset to default does; a model, the one in use too, makes the choice
       explicit, as on Codex's page, the conversation's engine picking its effort. True for a row of Codex's list. */
    function pickRow({ action = '', modelId = '', current = false } = {}) {
      if (action === 'default') {
        const t = current ? null : resetTarget(defaults.set, defaults);
        if (t) { picked = false; goTo(t.model, t.effort); if (lastEffort) followReset(lastEffort); }
        repaint();
        return true;
      }
      if (!modelId) return false;
      picked = true;
      if (modelId !== modelNow()) api.postMessage({ type: 'setModel', id: modelId });
      repaint();
      return true;
    }
    /* Goes to `model` ('<id>') at `effort`: the model first, then its effort once the conversation offers that
       model's efforts (followReset). */
    function goTo(model, effort) {
      pendingReset = { model, effort, at: Date.now() };
      if (slugOf(modelNow()) !== model) api.postMessage({ type: 'setModel', id: `codex/${model}` });
    }
    /* A reset under way: once the model is the one reset to, its effort is set too. */
    let pendingReset = null;
    function followReset(e) {
      const r = pendingReset;
      if (!r) return;
      if (Date.now() - r.at > 20000) { pendingReset = null; return; }
      if (slugOf(modelNow()) !== r.model || !e || !Array.isArray(e.values)) return;
      pendingReset = null;
      if (e.value !== r.effort && e.values.some((v) => v && v.value === r.effort)) api.postMessage({ type: 'setOption', id: 'effort', value: r.effort });
    }
    /* The speeds as the host tells them (speedsNow): the pill draws its bolt again, and an open popup its speed's row. */
    window.addEventListener('message', (ev) => {
      const m = ev && ev.data;
      if (!m || m.type !== 'codexSpeeds') return;
      const tiers = m.available === true && Array.isArray(m.tiers) ? m.tiers.filter((t) => t && typeof t.id === 'string' && t.id).slice(0, 8)
        .map((t) => ({ id: t.id.slice(0, 80), name: String(t.name || t.id).slice(0, 80), description: String(t.description || '').slice(0, 200),
          command: typeof t.command === 'string' ? t.command.slice(0, 32) : '' })) : [];
      speedsNow = tiers.length ? { tiers, selected: typeof m.selected === 'string' && m.selected ? m.selected.slice(0, 80) : null } : null;
      repaint();
    });
    /* Ultra or Persistent picked while the choice is explicit: Codex's words under the efforts for a while (usageNote). */
    const usage = usageNote({ win: window, end: repaint });
    /* The effort Persistent was picked from, where its button goes back to. */
    let persistentFrom = '';
    /*
     * The efforts' row (chat.js renderEffort) from the effort option `e` as Codex's slider has them: the stops the model
     * controls offer and the one in use (sliderOf), or for a model Codex does not list those its composer offers it
     * (givenOption), by Codex's names; Persistent apart after them, Codex's button with its infinity mark, which goes to
     * Persistent and again back to the effort it came from; while Codex's words of a pick of Ultra or Persistent last,
     * a line of them under the row. { values: [{ value, name }], value, name, fixed, after: [elements] }, or null.
     */
    function effortRow(e) {
      if (!e || !Array.isArray(e.values) || !e.values.length) return null;
      lastEffort = e;
      const current = slugOf(modelNow());
      /* The choice is explicit when, the first time the popup opens with the set known, it is no pair of the set. */
      if (picked === null && defaults.set.length) picked = !defaults.set.includes(`${current}:${e.value}`);
      const s = e.given ? { kind: 'model', stops: e.values.map((v) => ({ model: current, effort: v.value, name: effortName(v.value) })), at: 0 }
        : sliderOf({ model: current, effort: e.value, picked: true, efforts: e.values.map((v) => v.value) });
      const apart = persistentApart(s, e.value);
      const after = [];
      if (apart.persistent) {
        const b = el('button', `cx-effort-persistent${apart.on ? ' current' : ''}`);
        b.type = 'button';
        b.title = effortName('persistent');
        b.setAttribute('aria-label', effortName('persistent'));
        b.setAttribute('aria-pressed', apart.on ? 'true' : 'false');
        b.innerHTML = PERSISTENT_MARK;
        b.addEventListener('click', (c) => {
          c.stopPropagation();
          if (apart.on) { const back = persistentBack(apart.track, persistentFrom); if (back) pickEffort(back.effort); return; }
          persistentFrom = e.value;
          pickEffort('persistent');
        });
        after.push(b);
      }
      if (usage.shows(current, e.value)) after.push(el('div', 'model-effort-note', USAGE_WORDS));
      return { values: apart.track.map((x) => ({ value: x.effort, name: x.name })), value: e.value, name: effortName(e.value), fixed: e.fixed || '', after };
    }
    /* An effort picked on the row: the conversation's, or for a model Codex does not list the one the host runs it with
       ('cxChromeEffortPick'); Ultra or Persistent picked while the choice is explicit has Codex's words (usageNote). */
    function pickEffort(value) {
      const e = lastEffort;
      if (!e || typeof value !== 'string' || !value || value === e.value) return;
      const current = slugOf(modelNow());
      const explicit = sliderOf({ set: defaults.set, names: defaults.names, model: current, effort: e.value, picked: picked === true }).kind !== 'default';
      usage.pick(current, value, explicit);
      api.postMessage(e.given ? { type: 'cxChromeEffortPick', value } : { type: 'setOption', id: 'effort', value });
    }
    /* Codex's speed control (speedControl) in a row of its own under the efforts, as Codex's popup has it beside its
       slider: Speed and the speed in use, then the control. Null without speeds. */
    let speedEl = null;
    function speedRow() {
      if (speedEl && typeof speedEl.closeMenu === 'function') speedEl.closeMenu();
      speedEl = speedControl(document, { speeds: speedsNow, set: (tier) => api.postMessage({ type: 'codexSpeed', tier: tier || '' }), tip, win: window });
      if (!speedEl) return null;
      const inUse = speedsNow.selected ? speedsNow.tiers.find((t) => t.id === speedsNow.selected) : null;
      const row = el('div', 'model-speed');
      const words = el('span', 'model-speed-words', `${SPEED_WORDS.speed} `);
      words.append(el('span', 'model-effort-now', `(${inUse ? inUse.name || inUse.id : SPEED_WORDS.standard})`));
      row.append(words, speedEl);
      return row;
    }
    /* The popup closed: the speed control's menu goes with it, and Codex's words of a pick, as on Codex's popup. */
    function modelsClosed() {
      if (speedEl && typeof speedEl.closeMenu === 'function') speedEl.closeMenu();
      usage.clear();
    }
    /* Ctrl+Shift+M opens the model popup, as on Codex's page (modelKey); where Codex's composer lists Model, Alt+M
       (Ctrl+Cmd+M on a Mac) opens its Recent models. Taken as the key reaches the window, before it bubbles there: VS
       Code passes on to the workbench the keys that bubble to the page's window, whether or not they were handled, and
       Ctrl+Shift+M would also open its Problems panel. */
    window.addEventListener('keydown', (e) => {
      if (modelKey(e)) {
        const m = $('model');
        if (m && !m.hidden) { e.preventDefault(); e.stopImmediatePropagation(); m.click(); }
      } else if (recentKey(e, MAC) && officialModel() && $('model') && !$('model').hidden) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openRecentModels(deps.form);
      }
    }, true);

    /* ---- the effort Codex gives a model it does not list ---- */
    let given = '';
    /* The hidden model in use, as the host last told it ('cxChromeModel'), or null: its efforts are its own. */
    let hidden = null;
    const givenEffort = (known) => {
      const h = known ? null : pillKnown(modelNow(), null, hidden);
      return h ? hiddenOption(given, h) : givenOption(given, known);
    };

    /* ---- the meter ---- */
    function fillCtxBox(box, plan) {
      const h = deps.head();
      /* The box's head names the effort as Codex runs it, which the pill may name otherwise. */
      const m = meterModel(h, { effort: deps.effort() || given, plan, compact: deps.caps().compact === true });
      box.classList.toggle('cx-meter', !!m);
      if (!m) return false;
      const out = [];
      const top = el('div', 'cx-meter-top');
      /* The model and effort, cut where the box is narrow, whole on hover. */
      const who = el('span', 'cx-meter-who', m.who);
      who.title = m.who;
      top.append(who, el('span', 'cx-meter-figures', m.figures));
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
    /* A click on the meter compacts, as on Codex's page; the box still opens on hover. True when it took the click.
       What came of it is said over the meter for a while (COMPACT_SAID): the host compacts and
       answers ('cxChromeCompact' { seq }, 'cxChromeCompacted' { seq, outcome, reason }); one click at a time, and one
       Codex leaves unanswered for COMPACT_WAIT_MS says so. */
    let compactSeq = 0;
    let compactAsk = null;
    function ringClick(e) {
      if (deps.caps().compact !== true) return false;
      e.stopPropagation();
      deps.closeCtxBox();
      const ring = (e && e.currentTarget && e.currentTarget.nodeType === 1 ? e.currentTarget : null) || (e && e.target && e.target.closest ? e.target.closest('.ring, #ring, button') : null);
      const h = deps.head();
      if (meterClick(h ? h.status : 'idle') === 'busy') { flash(ring, COMPACT_SAID.busy); return true; }
      if (compactAsk) return true;
      const seq = ++compactSeq;
      compactAsk = { seq, ring, timer: setTimeout(() => { if (compactAsk && compactAsk.seq === seq) { compactAsk = null; flash(ring, COMPACT_SAID.sent); } }, COMPACT_WAIT_MS) };
      api.postMessage({ type: 'cxChromeCompact', seq });
      return true;
    }
    function compacted(m) {
      if (!compactAsk || m.seq !== compactAsk.seq) return;
      const { ring, timer } = compactAsk;
      clearTimeout(timer);
      compactAsk = null;
      flash(ring, compactSaid(m.outcome === 'started' ? 'started' : 'failed', typeof m.reason === 'string' ? m.reason : ''));
    }

    /* ---- the slash menu's lists ---- */
    /* Model is Codex's own row, with Recent models, where Codex's composer lists it: for a sign-in that takes an OpenAI
       account, which is when the host lists Reasoning (src/host/codex-composer.js). The page's own /model is the model
       pill's elsewhere. */
    const MAC = typeof navigator === 'object' && !!navigator && /Mac/i.test(String(navigator.platform || navigator.userAgent || ''));
    const officialModel = () => has('reasoning');
    let mcpSeq = 0;
    let mcpAnchor = null;
    function slashRow(it, row) {
      const d = row.querySelector('.menu-desc');
      if (it.name === 'compact' && d) d.textContent = compactDescription(compactShare(deps.head()));
      if (it.name === 'ide' && d) d.textContent = ideSlashWords(!!ideBtn && ideBtn.classList.contains('on'));
      if (it.page && Object.prototype.hasOwnProperty.call(SLASH_WORDS, it.name) && d) d.textContent = SLASH_WORDS[it.name];
      if (it.page && it.name === 'plan' && d) d.textContent = planSlashWords(!!planBtn && planBtn.classList.contains('on'));
      if (it.page && it.name === 'reasoning' && d) d.textContent = effortName(effortOption().value || deps.effort() || '');
      const lead = it.page && it.name === 'reasoning' ? row.querySelector('.codicon') : null;
      if (lead && row.firstElementChild === lead) { row.insertBefore(markOf(BRAIN_MARK, 'cx-slash-mark'), lead); lead.remove(); }
      if (it.page && it.name === 'model' && officialModel() && d) d.textContent = '';
      if (SUBMENUS[it.name] && it.page && (it.name !== 'model' || officialModel())) row.append(icon('chevron-right'));
      /* /approve's list of denials and /persistent's of models open over the message box from the composer's part
         (media/codex-composer.js), with › on their rows as on Codex's: /persistent's while it lists models
         ('codexPersistent' { submenu }), not where the conversation's own model is put on straight away; and so does
         Goal's while it stands for Persistent mode (`persistent`, media/page-extras.js bareGoal), as Codex's Goal then
         takes Persistent mode's list. */
      else if (it.page && (it.name === 'approve' || ((it.name === 'persistent' || (it.name === 'goal' && it.persistent === true)) && persistentSub))) row.append(icon('chevron-right'));
    }
    let persistentSub = false;
    window.addEventListener('message', (ev) => {
      const m = ev && ev.data;
      if (m && m.type === 'codexPersistent') persistentSub = m.submenu === true;
    });
    /* The effort option as the host last sent it ('options'), for Reasoning's list. */
    let effortNow = null;
    window.addEventListener('message', (ev) => {
      const m = ev && ev.data;
      if (!m || m.type !== 'options' || !Array.isArray(m.options)) return;
      const o = m.options.find((x) => x && x.id === 'effort');
      effortNow = o && Array.isArray(o.values) ? { value: typeof o.value === 'string' ? o.value : '', values: o.values.filter((v) => v && typeof v.value === 'string').slice(0, 20) } : null;
    });
    const effortOption = () => effortNow || { value: '', values: [] };
    /* A speed's row is titled by the speed's name as Codex gives it (Fast, Ultrafast, or another's own), as Codex's
       composer titles it: the host's command for it is the one its speeds name ('codexSpeeds' tiers[].command). */
    const speedTitle = (it) => {
      const t = it && it.page && speedsNow ? speedsNow.tiers.find((x) => x.command && x.command === it.name) : null;
      return t ? t.name : '';
    };
    /* Recent models, over the message box: the host's rows for it ('cxChromeRecent' { seq, rows }), asked for as it opens. */
    let recentSeq = 0;
    let recentAnchor = null;
    function openRecentModels(anchor) {
      recentAnchor = anchor;
      api.postMessage({ type: 'cxChromeRecent', seq: ++recentSeq });
    }
    function showRecent(m) {
      if (m.seq !== recentSeq || !recentAnchor || !recentAnchor.isConnected) return;
      const head = el('div', 'cx-pop-title');
      head.append(el('span', '', 'Recent models'), el('kbd', 'cx-pop-keys', RECENT_KEY(MAC)));
      const rows = recentMenuRows(m.rows);
      openPop(recentAnchor, [{ kind: 'title', el: head }, ...(rows.length ? rows : [{ id: 'none', label: 'No recent models', icon: 'blank', disabled: true }])], (r) => {
        if (!r.model) return;
        picked = true;
        goTo(r.model, r.effort);
        const tierNow = speedsNow && speedsNow.selected ? speedsNow.selected : null;
        if ((r.tier || null) !== tierNow) api.postMessage({ type: 'codexSpeed', tier: r.tier || '' });
        if (typeof deps.repaintModel === 'function') deps.repaintModel();
      }, { right: false, above: true, force: true, cls: 'cx-recent' });
    }
    /* Branch chat, MCP, Model and Reasoning open their own lists over the message box, as the slash menu closes; true
       when the pick was one of them. */
    function slashPick(it) {
      if (!it || !it.page || !SUBMENUS[it.name]) return false;
      const anchor = deps.form;
      if (it.name === 'fork') {
        openPop(anchor, [{ id: 'branch', label: 'Branch chat', description: 'Branch this chat in the current workspace', icon: 'repo-forked' }], () => page('fork'), { right: false, above: true, force: true });
        return true;
      }
      if (it.name === 'model') {
        if (!officialModel()) return false;
        openRecentModels(anchor);
        return true;
      }
      if (it.name === 'reasoning') {
        const rows = reasoningRows(effortOption());
        if (!rows.length) return false;
        openPop(anchor, rows, (r) => { if (r.effort && r.effort !== effortOption().value) api.postMessage({ type: 'setOption', id: 'effort', value: r.effort }); },
          { right: false, above: true, force: true, cls: 'cx-reasoning' });
        return true;
      }
      mcpAnchor = anchor;
      openPop(anchor, mcpMenuRows(null), () => {}, { right: false, above: true, force: true, focus: false, cls: 'cx-mcp' });
      api.postMessage({ type: 'cxChromeMcp', seq: ++mcpSeq });
      return true;
    }
    /* MCP's list as Codex's: none of its rows to pick, and no row after them. */
    function showMcp(m) {
      if (m.seq !== mcpSeq || !mcpAnchor || !mcpAnchor.isConnected) return;
      openPop(mcpAnchor, mcpMenuRows(m), () => {}, { right: false, above: true, force: true, focus: false, cls: 'cx-mcp' });
    }
    /* Where the conversation's folder is, which the host tells once the page has loaded. */
    function whereFrom(m) {
      whereNow = { git: m.git !== false, branch: typeof m.branch === 'string' ? m.branch.slice(0, 200) : '', started: typeof m.started === 'boolean' ? m.started : null };
      paintWhere();
    }

    /* ---- what the host sends ---- */
    function onMessage(m) {
      /* A page with no message box takes no text for it: the host says why to whoever sent it. */
      if (m.type === 'prefill') { api.postMessage({ type: 'prefilled', id: m.id, ok: false, noBox: true }); return; }
      if (m.type === 'compose' || m.type === 'focus') return;
      if (m.type === 'cxChromeEffort') {
        const e = typeof m.effort === 'string' ? m.effort.slice(0, 40) : '';
        if (e === given) return;
        given = e;
        if (typeof deps.repaintModel === 'function') deps.repaintModel();
      } else if (m.type === 'cxChromeModel') {
        const h = hiddenOf(m.model);
        if (JSON.stringify(h) === JSON.stringify(hidden)) return;
        hidden = h;
        if (typeof deps.repaintModel === 'function') deps.repaintModel();
      } else if (m.type === 'cxChromeDefault') {
        const names = {};
        for (const [k, v] of Object.entries(m.names && typeof m.names === 'object' ? m.names : {}).slice(0, 40)) if (typeof v === 'string') names[String(k).slice(0, 200)] = v.slice(0, 200);
        defaults = { set: (Array.isArray(m.set) ? m.set : []).filter((x) => typeof x === 'string' && x.includes(':')).slice(0, 40),
          model: typeof m.model === 'string' ? m.model.slice(0, 200) : '', effort: typeof m.effort === 'string' ? m.effort.slice(0, 40) : '', names };
        if (typeof deps.repaintModel === 'function') deps.repaintModel();
      } else if (m.type === 'copied') { const n = copiedNote(typeof m.tag === 'string' ? m.tag : '', m.ok === true); if (n) deps.showNote(n); }
      else if (m.type === 'cxChromeAuth') auth = authOf(m);
      /* The messages the user typed in any Codex conversation, the latest last (src/host/prompt-recall.js). */
      else if (m.type === 'cxChromePrompts') prompts = (Array.isArray(m.texts) ? m.texts : []).filter((t) => typeof t === 'string').slice(-100).map((t) => t.slice(0, 20000));
      else if (m.type === 'cxChromeTurnExtras') {
        for (const t of (Array.isArray(m.turns) ? m.turns : []).slice(0, 2000)) {
          if (!t || typeof t.turnId !== 'string' || !t.turnId) continue;
          turnExtras.set(t.turnId.slice(0, 200), { autoReview: t.autoReview && typeof t.autoReview === 'object' ? t.autoReview : null,
            memories: Array.isArray(t.memoryCitations) ? t.memoryCitations.slice(0, 200) : [] });
        }
        paintReviewMarks();
      }
      else if (m.type === 'cxChromePicked') {
        const paths = Array.isArray(m.paths) ? m.paths.filter((p) => typeof p === 'string' && p) : [];
        if (paths.length) api.postMessage({ type: 'dropFiles', paths });
        for (const img of Array.isArray(m.images) ? m.images : []) addImage(img);
      } else if (m.type === 'cxChromeMcp') showMcp(m);
      else if (m.type === 'cxChromeFullAccess') askFullAccess(m);
      else if (m.type === 'cxChromeCompacted') compacted(m);
      else if (m.type === 'cxChromeWhere') whereFrom(m);
      else if (m.type === 'cxChromeRecent') showRecent(m);
    }
    /*
     * The Full access dialog, in the Share feedback dialog's box (codex-feedback-dialog.css) over the dimmed page; a Cyber
     * model's has its own title and a red line. The host's 'cxChromeFullAccess' opens it. Confirm answers yes
     * ('fullAccessAnswer'); Cancel, Esc and a click beside it answer no, and the focus goes back to the approval mode.
     */
    let fullAccess = null;
    function askFullAccess(m) {
      const W = fullAccessWords(m.words);
      const id = typeof m.id === 'string' ? m.id.slice(0, 40) : '';
      if (fullAccess) fullAccess.close(false);
      if (!W || !id) { if (id) api.postMessage({ type: 'fullAccessAnswer', id, ok: false }); return; }
      const cyber = m.cyber === true;
      const from = document.activeElement;
      const fromBox = !!from && from.id === 'input';
      closePop(false);
      hideTip();
      const mark = (name, cls) => { const s = el('span', cls); s.innerHTML = FULL_ACCESS_MARKS[name] || ''; return s; };
      const cover = el('div', 'cx-fb-cover cx-fa-cover');
      const d = el('div', 'cx-fb cx-fa');
      d.setAttribute('role', 'dialog');
      d.setAttribute('aria-modal', 'true');
      const title = el('h2', 'cx-fb-title cx-fa-title');
      title.id = `cx-fa-title-${++tipSeq}`;
      title.append(mark('warning', 'cx-fa-mark'), el('span', '', cyber && W.cyberTitle ? W.cyberTitle : W.title));
      d.setAttribute('aria-labelledby', title.id);
      d.append(title);
      if (cyber && W.cyberRisk) d.append(el('p', 'cx-fa-danger', W.cyberRisk));
      if (W.text) d.append(el('p', 'cx-fa-text', W.text));
      const caps = el('div', 'cx-fa-caps');
      for (const c of W.caps) {
        const row = el('div', 'cx-fa-cap');
        const words = el('div', 'cx-fa-cap-words');
        words.append(el('div', 'cx-fa-cap-title', c.title), el('div', 'cx-fa-cap-desc', c.description));
        row.append(mark(c.icon, 'cx-fa-cap-ico'), words);
        caps.append(row);
      }
      if (W.caps.length) d.append(caps);
      const risk = el('p', 'cx-fa-text cx-fa-risk', `${W.risk} ${cyber ? W.cyberAdvice : W.canTurnOff} `);
      const learn = el('button', 'cx-fa-learn', W.learn || 'Learn more');
      learn.type = 'button';
      learn.addEventListener('click', () => api.postMessage({ type: 'codexOpenUrl', url: cyber ? FULL_ACCESS_LEARN.cyber : FULL_ACCESS_LEARN.plain }));
      risk.append(learn);
      d.append(risk);
      const foot = el('div', 'cx-fb-foot cx-fa-foot');
      const cancel = el('button', 'cx-fa-cancel', W.cancel);
      cancel.type = 'button';
      const ok = el('button', 'cx-fa-confirm');
      ok.type = 'button';
      ok.append(mark('warning', 'cx-fa-ok-mark'), el('span', '', W.confirm));
      foot.append(cancel, ok);
      d.append(foot);
      cover.append(d);
      let release = null;
      const handle = {
        close(yes) {
          if (fullAccess !== handle) return;
          fullAccess = null;
          if (release) release();
          cover.remove();
          api.postMessage({ type: 'fullAccessAnswer', id, ok: yes === true });
          if (fromBox && from.isConnected) from.focus();
          else if (!yes && modeBtn && modeBtn.isConnected) modeBtn.focus();
        },
      };
      fullAccess = handle;
      cancel.addEventListener('click', () => handle.close(false));
      ok.addEventListener('click', () => handle.close(true));
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) handle.close(false); });
      document.body.append(cover);
      /* As in Codex, the dialog opens with the focus on Learn more and holds it until it closes. */
      learn.focus();
      release = holdDialog(document, d, { controls: () => [learn, cancel, ok], dismiss: () => handle.close(false) });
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

    /* Each turn's auto-review and memory citations, as the host sends them ('cxChromeTurnExtras'), by the turn's id. */
    const turnExtras = new Map();
    /* The box a reply's Auto-review stats or memory citations open, in the look of the page's Hook stats: Esc, Close
       or a click outside it closes it, and the focus goes back to the reply's … */
    let turnBox = null;
    function openTurnBox(kind, extras, back) {
      if (!turnBox) {
        const cover = el('div', 'goal-edit-cover cx-turn-cover');
        cover.hidden = true;
        const box = el('div', 'goal-edit cx-turn-box');
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        const title = el('div', 'goal-edit-title');
        const body = el('div', 'cx-turn-body');
        const close = el('button', 'secondary cx-turn-close', 'Close');
        close.type = 'button';
        const row = el('div', 'edit-actions');
        row.append(close);
        box.append(title, body, row);
        cover.append(box);
        document.body.append(cover);
        turnBox = { cover, box, title, body, close, back: null, release: null };
        const shut = () => {
          if (turnBox.release) turnBox.release();
          turnBox.release = null;
          cover.hidden = true;
          const b = turnBox.back;
          turnBox.back = null;
          if (b && b.isConnected) b.focus({ preventScroll: true });
        };
        turnBox.shut = shut;
        close.addEventListener('click', shut);
        cover.addEventListener('mousedown', (e) => { if (e.target === cover) shut(); });
      }
      const words = kind === 'autoReview' ? 'Auto-review stats' : 'Memories cited';
      turnBox.title.textContent = words;
      turnBox.box.setAttribute('aria-label', words);
      if (kind === 'autoReview') {
        const st = extras.autoReview || {};
        const counts = el('div', 'hook-counts');
        counts.append(...[['Accepted', st.acceptedCount], ['Rejected', st.rejectedCount]].map(([k, v]) => {
          const c = el('div', 'hook-count');
          c.append(el('span', 'hook-count-k', k), el('span', 'hook-count-n', String(countOf(v))));
          return c;
        }));
        const list = el('ul', 'hook-list cx-review-list');
        for (const c of (Array.isArray(st.commands) ? st.commands : []).slice(0, 200)) {
          if (!c || typeof c.command !== 'string') continue;
          const li = el('li', `cx-review-${c.decision === 'rejected' ? 'rejected' : 'accepted'}`);
          const head = el('div', 'cx-review-head');
          head.append(el('span', 'cx-review-decision', c.decision === 'rejected' ? 'Rejected' : 'Accepted'), el('code', 'cx-review-command', c.command.slice(0, 2000)),
            el('span', 'cx-review-time', `${(countOf(c.durationMs) / 1000).toFixed(1)}s`));
          li.append(head);
          if (typeof c.rationale === 'string' && c.rationale) li.append(el('p', 'hook-message', c.rationale.slice(0, 4000)));
          list.append(li);
        }
        turnBox.body.replaceChildren(counts, list);
      } else {
        const list = el('ul', 'cx-cites');
        for (const c of extras.memories || []) if (c && typeof c.note === 'string') list.append(el('li', '', c.note.slice(0, 2000)));
        turnBox.body.replaceChildren(list);
      }
      turnBox.back = back || null;
      turnBox.cover.hidden = false;
      turnBox.close.focus();
      if (turnBox.release) turnBox.release();
      turnBox.release = holdDialog(document, turnBox.box, { dismiss: turnBox.shut });
    }
    /* Before the … of each reply whose turn's auto-review rejected any, its own Auto-review stats button, as on Codex's
       page; the reply is found by its item's id (chat.js marks each reply with it), its turn by the item. */
    function paintReviewMarks() {
      const items = typeof deps.items === 'function' ? deps.items() : [];
      const turnOf = new Map((Array.isArray(items) ? items : []).filter((it) => it && it.id != null).map((it) => [String(it.id), it.turn]));
      for (const acts of document.querySelectorAll('#log .reply-acts')) {
        const msg = acts.closest('[data-id]');
        const turn = msg ? turnOf.get(msg.dataset.id) : null;
        const x = turn != null ? turnExtras.get(String(turn)) : null;
        const n = x && x.autoReview ? countOf(x.autoReview.rejectedCount) : 0;
        let b = acts.querySelector('.cx-review-btn');
        if (!n) { if (b) b.remove(); continue; }
        if (!b) {
          b = el('button', 'reply-act cx-review-btn');
          b.type = 'button';
          b.append(icon('shield'));
          tip(b, () => [b.getAttribute('aria-label') || '']);
          b.addEventListener('click', () => { const t = b._turn && turnExtras.get(b._turn); if (t) openTurnBox('autoReview', t, b); });
          acts.insertBefore(b, acts.querySelector('.reply-more'));
        }
        b._turn = String(turn);
        if (b.getAttribute('aria-label') !== reviewWords(n)) b.setAttribute('aria-label', reviewWords(n));
      }
    }
    /* chat.js's menu closed as its own pick closes it. */
    function shutCopyMenu(box) {
      const btn = box.btn;
      box.hidden = true;
      box.host = null;
      box.btn = null;
      if (btn) btn.setAttribute('aria-expanded', 'false');
      return btn;
    }
    /* A reply's … menu as chat.js filled it (copyMenuRows), made Codex's (replyMenuRows): Branch in new chat,
       Auto-review stats, Hook stats and the memory citations of the reply's turn. With none of them there is no … */
    function replyMenu(box, opts) {
      const rows = [...box.querySelectorAll('.menu-item')];
      const turn = box.host && box.host.item && box.host.item.turn != null ? String(box.host.item.turn) : '';
      const extras = (turn && turnExtras.get(turn)) || null;
      const keep = replyMenuRows(rows.map((b) => ({ id: b.dataset.copy })), { ...(opts || {}), ...(extras ? { autoReview: extras.autoReview, memories: extras.memories } : {}) });
      if (!keep.length) {
        box.replaceChildren();
        /* chat.js shows the menu after this; it goes once chat.js is done. */
        queueMicrotask(() => { const btn = shutCopyMenu(box); if (btn) btn.hidden = true; });
        return;
      }
      const out = [];
      for (const r of keep) {
        if (r.id !== 'branch' && r.id !== 'autoReview' && r.id !== 'memories') { const b = rows.find((x) => x.dataset.copy === r.id); if (b) out.push(b); continue; }
        const b = el('button', 'menu-item');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.dataset.copy = r.id;
        if (r.title) b.title = r.title;
        if (r.aria) b.setAttribute('aria-label', r.aria);
        b.disabled = !!r.disabled;
        b.append(icon(r.icon), el('span', 'menu-name', r.label));
        if (r.id !== 'branch') b.addEventListener('click', (e) => { e.stopPropagation(); openTurnBox(r.id, extras || {}, shutCopyMenu(box)); });
        out.push(b);
      }
      box.replaceChildren(...out);
    }

    /* ---- Esc on a running turn (escapeStep) ---- */
    /* Registered after the popups' own listeners, which take Esc first while one is open. chat.js stops the turn on the
       press this lets through; with agentTower.chat.escapeStops off it does not, and nothing is armed. Whether a turn
       runs is chat.js's (deps.busy), not whether the stop button shows: while words or files are in the box it does
       not, yet on Codex's own page Esc still stops the turn then, the first press arming the stop without showing
       anything. A permission request waiting for an answer leaves Esc to chat.js too, as Codex's approval surface keeps
       Esc from stopping the turn; so does Esc while Implement this plan? shows, or when it is pressed inside an element
       that handles Esc itself (ESC_OWN). A question waiting takes the box's place: Esc from its card or the log is the
       card's, which takes it before this (codex-timeline.js), and any other Esc does nothing (escapeStep's `covered`).
       Stopping the turn with Esc focuses the message box, as Codex's composer does (chat.js). After this page answers
       an approval (deps.answered), the host may not yet have reported it over. An Esc pressed in that gap, right after
       the one that declined the approval, does nothing (escapeStep's `settling`); once the host has reported it, Esc
       arms the stop as on any running turn instead of going on to chat.js, which would find no request open and stop
       the turn. */
    const stopBtn = $('stop');
    let escStops = true;
    window.addEventListener('message', (ev) => { const m = ev && ev.data; if (m && m.type === 'composer') escStops = m.escapeStops !== false; });
    const answered = (it) => it.kind === 'permission' && typeof deps.answered === 'function' && deps.answered(it) === true;
    const settling = () => (typeof deps.items === 'function' ? deps.items() || [] : []).some((it) => it && !it.decision && answered(it));
    const escapeTaken = () => {
      if (escOverlay()) return true;
      const impl = $('implementAsk');
      if (impl && !impl.hidden) return true;
      const items = typeof deps.items === 'function' ? deps.items() || [] : [];
      return items.some((it) => it && it.kind === 'permission' && !it.decision && !answered(it));
    };
    /* When no turn runs, nothing is open over the page, no request card waits and the message box is shown but not
       focused, Esc focuses the box, as Codex's composer does (its focus-composer). That happens after the rest of the
       page has seen the key, and only if nothing handled it. A held key also does this; a key with a modifier does
       not. */
    let escToBox = null;
    const boxWantsEsc = () => {
      const box = $('input');
      if (!box || box === document.activeElement || box.disabled || !box.isConnected) return false;
      if (typeof box.getClientRects === 'function' && !box.getClientRects().length) return false;
      return typeof document.hasFocus !== 'function' || document.hasFocus();
    };
    const questionWaits = () => (typeof deps.items === 'function' ? deps.items() || [] : []).some((it) => it && it.kind === 'question' && !it.decision);
    if (stopBtn) {
      document.addEventListener('keydown', (e) => {
        if (e.defaultPrevented) return;
        const esc = e.key === 'Escape';
        const mods = e.ctrlKey || e.metaKey || e.altKey || e.shiftKey;
        const open = esc && (escapeTaken() || inEscOwn(e.target));
        const bar = $('bottom');
        const step = escapeStep({ key: e.key, repeat: e.repeat, composing: e.isComposing, mods,
          running: escBusy(), stops: escStops, open, armed: !!stopArmed && escBusy(),
          settling: esc && settling(), soon: esc && escQuiet.ev === e && escQuiet.soon, covered: esc && !!bar && bar.hasAttribute(APPROVAL_COVERS) });
        if (esc && !step && !open && !mods && !e.isComposing && !escBusy() && !questionWaits() && boxWantsEsc()) escToBox = e;
        if (step === 'stop') { disarm(); return; }
        if (!step) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (step === 'hold') return;
        stopBtn.classList.add('cx-stop-armed');
        stopArmed = setTimeout(disarm, STOP_ARM_MS);
      }, true);
      stopBtn.addEventListener('click', disarm);
      /* Runs in the bubbling phase on the window, after the page's other handlers (escToBox). */
      window.addEventListener('keydown', (e) => {
        if (e !== escToBox) return;
        escToBox = null;
        if (!e.defaultPrevented && boxWantsEsc()) $('input').focus();
      });
    }

    return {
      /* Sending a message disarms the stop, as in Codex's composer (chat.js submit). */
      disarmStop: disarm,
      paint, paintModel, listRows, pickRow, effortRow, pickEffort, speedRow, modelsClosed, givenEffort, fillCtxBox, ringClick, replyRows, replyMenu, slashRow, slashPick,
      /* Model is Codex's own row where Codex's composer lists it (officialModel), else the page's /model. */
      slashTitle: (it) => (it && it.name === 'model' && it.page && officialModel() ? 'Model' : speedTitle(it) || slashTitle(it)),
      slashIcon,
      /* Codex's id of a speed's row, from the speeds the page was told (slashIdOf). */
      slashId: (it) => slashIdOf(it, speedsNow),
      placeholder: (o) => placeholderOf({ ...o, agents: agentsShown(typeof deps.items === 'function' ? deps.items() : []) }),
      pickFiles: () => api.postMessage({ type: 'cxChromePick' }),
      /* 'copied' too: the host's word on each copy, which only this page says anything of (copiedNote). */
      handles: (type) => /^cxChrome[A-Z]/.test(String(type || '')) || type === 'copied' || (noBox && NO_BOX_TAKES.includes(type)),
      onMessage,
      closePopups: () => closePop(false),
      channelMoving: (moving) => channelMoving($('channel'), moving),
      /* What Up brings back in a conversation with no message of its own yet, as on Codex's new chat page. */
      prompts: () => prompts.slice(),
      trackFoot,
    };
  }

  return { ...HEADER_PARTS, PICKER_WORDS, PICKER_WIDTH, PICKER_LIST_MAX, PICKER_GAP, PICKER_EDGE, pickerRows, EXPERIMENT_PREFIX, pickerPlace, pickerStep, TYPE_MS, pickerMatch, pickerHead, pickerHeadPlain, USAGE_WORDS, USAGE_MS, usageNote, pickerShell, CHEVRON_MARK, CHECK_MARK, CHECK_IMAGE,
    POWER_WORDS, SAID_NAMES, saidName, powerSaid, LIST_SAID, MODEL_STATE_WORDS, RETRY_MARK, MODEL_RETRY_MS, modelRetries, modelPillState, SPEED_WORDS, BOLT_MARK, BOLT_FILLED, ULTRA_MARK, FAST_PILL_MARK, tierMark, speedKind, speedShape, speedControl, speedMenuLeft, PULL, DRAG_SLOP, WHEEL_NOTCH, WHEEL_GAP_MS, KEEP_WORDS, stopAt, wheelTurn, pickerDrag,
    EFFORT_NAMES, effortName, shortName, modelShort, modelWords, pillName, pillWords, pillKnown, hiddenOf, GIVEN_EFFORTS, SHOWN_EFFORTS, givenOption, EFFORT_ORDER, OFFERED_EFFORTS, offeredOf, hiddenOption, pickEffort, SOL_SET, TERRA_SET, defaultSet, resetTarget, resetShown, RESET_WORDS, sliderOf, persistentApart, persistentBack, PERSISTENT_MARK, meterModel, meterClick, COMPACT_BUSY, replyRows, chatActions, SETTINGS_ROWS, childHead, childTitle, childListed, NO_BOX_TAKES, SPARKS, sparksAt, orbitSparks, stopPlaces, isMax, STOP_INSET, stopPlace,
    placeholderOf, askTakesFocus, approvalTakesFocus, APPROVAL_COVERS, approvalCovers, WHERE_GIVES, whereGivesWay, questionCovers, TYPED_FIELD, trackFootRule, trackFootRules, trackPx, TRACK_MAX, agentsShown, approvalRows, approvalWord, modeButtonMark, TICK_MARK, REASONING_TICK, LOCAL_MARK, BRAIN_MARK, FULL_ACCESS_LEARN, FULL_ACCESS_MARKS, fullAccessWords, WORDS_GIVE_WAY, wordsOff, footerWordsFit, ROW_KEEP, MOVING_WORD, channelMoving, KIND_ICONS, PROFILE_LINE, DISABLED_WORDS, APPROVAL_TITLE, APPROVAL_LEARN, IDE_HOVER, IDE_TIP, IDE_OFF, ideSlashWords,
    IDE_MARK, PLAN_MARK, GOAL_MARK, swapMark, SLASH_HOVER,
    MODE_HOVER, MODEL_KEY, modelHover, TIP_GAP_MENU, GOAL_TIP_GAP, goalTipGap, describedBy, STOP_ARM_MS, ESC_QUIET_MS, escapeStep, modelKey, MODE_ICONS, compactDescription, compactShare, SLASH_WORDS, planSlashWords, SUBMENUS, SLASH_TITLES, slashTitle, SLASH_ICONS, slashIcon, slashIdOf,
    recentMenuRows, reasoningRows, RECENT_KEY, recentKey, WHERE_HOVER, whereTitle, localHover, whereShown, whereBoot, COMPACT_SAID, COMPACT_WAIT_MS, FLASH_MS, compactSaid, mcpMenuRows,
    rowLayout,
    ROW_KEEP, ringShareWords, heardAgents,
    FOCUS_KEYS, keyboardFocus, holdDialog, focusables, dialogHeld, create };
}));
