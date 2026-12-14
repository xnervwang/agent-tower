// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's part of the chat sidebar's home page (chat/src/host/chat-sidebar.js draws the page, which embeds this file
 * with codex-composer.js and codex-chrome.js, whose menus and words it shares with a conversation's page). While Codex
 * is the agent of new conversations (homeCodex) the page has what Codex's own sidebar has around its message box:
 *
 *   the settings button   at the top: Codex settings, Keyboard shortcuts
 *   "+" and "@"            one menu, as on a conversation's page: Add (Files and folders, Goal, Plan mode), Plugins
 *                          (Codex's for the window's folder, asked of the host the first time, homePlugins), and Files,
 *                          whose row puts an @ in the box; with words after an @, the rows whose name holds them and the
 *                          files found for them (homeFiles), a file picked going in as @<path>
 *   the approval mode      its menu with Codex's question and Learn more
 *   Goal                   the words of the message become the new conversation's goal: a Goal chip, the goal
 *                          placeholder, and Clear goal in the toolbar
 *   the model button       "5.5 High", the model and effort the new conversation runs; its popup is Codex's effort box:
 *                          the effort's name, the model under it (which opens the list of models Codex lists, a model
 *                          picked there taking its effort as Codex's composer gives it, codex-chrome.js pickEffort),
 *                          Reset to default while the choice is explicit, and a stop per effort Codex's model controls
 *                          offer; while the model and effort are a
 *                          pair of Codex's default slider and the choice is not explicit, the pair in one line and a
 *                          stop per pair of that slider (codex-chrome.js sliderOf)
 *   IDE context            what every chat page shares (homeIde), drawn only while it is on, as on Codex's home page:
 *                          a click turns it off and /ide on again; Codex's two-line hover; turned on or off on another
 *                          chat page, it follows at once (homeIdeState)
 *   "/"                    at the start of the box, the rows of Codex's slash menu the page has: Goal, IDE context and
 *                          Plan mode, with Codex's words, the ones whose name holds the words after the "/"
 *   the information and    after the approval mode, as on a conversation's page: the information button opens a box
 *   chime buttons          saying no conversation is started in the page yet, its rows copied with a click
 *                          (homeCopy); the chime button mutes and unmutes the chimes every chat page shares
 *                          (homeSound), with a chime as they come back on, and follows them changed elsewhere
 *                          (homeTools); each is left out where its agentTower.chat setting turns it off. They stay
 *                          in the toolbar's row while the row keeps ROW_KEEP px between them and the model, so that the
 *                          model and IDE context never give up their words for them, else they go to a line of their own
 *                          under the row, coming back once the row has the room they took plus ROW_AGAIN (placeTools)
 *   a narrow toolbar       as Codex's composer: the approval mode only its icon while the page is no wider than 472px,
 *                          the model and IDE context only theirs once the row has no room for their words (the
 *                          page's CSS); the approval mode's hover "Change permissions", the model's "Select model" or,
 *                          while the choice is explicit, "Select effort", with Ctrl+Shift+M, which opens its box
 *
 * What was picked goes with the message (picks()): the mode, plan mode, goal, model, effort, IDE context, the files
 * picked and those named by an @ still in the text, and the plugins named by an @ still in it.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => require('./codex-composer.js') : () => root.CodexComposer, node ? () => require('./codex-chrome.js') : () => root.CodexChrome);
  if (node) module.exports = api;
  else root.CodexHome = api;
}(typeof self !== 'undefined' ? self : this, (composerOf, chromeOf) => {
  const MAX_PICKED = 50;
  const SETTINGS_ROWS = Object.freeze([{ id: 'settings', label: 'Codex settings' }, { id: 'shortcuts', label: 'Keyboard shortcuts' }]);
  const PLACEHOLDER = 'Do anything';
  /* The icon each approval mode shows when the toolbar has room for no words, as its menu draws it (codex-chrome.js
     MODE_ICONS, drawn in the page's own icons). */
  const MODE_ICONS = Object.freeze({ ask: 'person', 'auto-review': 'shield', 'full-access': 'warning', custom: 'gear' });
  /* The hovers of the toolbar's buttons, in Codex's words: the approval mode's, and the model's with its key. */
  const MODE_HOVER = Object.freeze(['Change permissions']);
  const MODEL_KEY = 'Ctrl+Shift+M';
  const modelHover = (explicit) => [explicit ? 'Select effort' : 'Select model', MODEL_KEY];

  /* The "+" menu's rows: Add's three, the plugins, then Files. */
  function plusRows({ plan = false, plugins = [] } = {}) {
    return composerOf().plusItems({ plugins, adds: { files: true, goal: true, plan: true, planOn: plan } });
  }
  /* The "@" being typed: at the start or after a space, then no space up to the caret. */
  function atToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /(^|\s)@([^\s@]*)$/.exec(t.slice(0, at));
    return m ? { start: at - m[2].length - 1, end: at, query: m[2] } : null;
  }
  /* The picked files and plugins whose @ token is still in `text`. */
  function namedIn(text, refs) {
    const has = composerOf().hasToken;
    return (Array.isArray(refs) ? refs : []).filter((r) => r && r.token && has(text, r.token));
  }
  /* The model a new conversation runs after `id` was picked while `from` ran at `effort`: its effort as Codex's
     composer gives it (codex-chrome.js pickEffort). */
  function pickModel(models, id, effort, from) {
    const list = Array.isArray(models) ? models : [];
    const m = list.find((x) => x && x.id === id);
    if (!m) return null;
    const was = list.find((x) => x && x.id === from) || null;
    return { model: m.id, effort: chromeOf().pickEffort({ from: was, effort, to: m }) };
  }
  /* The rows of Codex's slash menu the home page has, in its words, for the words after the "/": those whose name holds
     them. */
  function slashRows(query, { ide = true, plan = false } = {}) {
    const q = String(query || '').toLowerCase();
    return [
      { id: 'goal', name: 'Goal', description: 'Set a goal to keep pursuing', icon: 'target' },
      { id: 'ide', name: 'IDE context', description: chromeOf().ideSlashWords(ide), icon: 'code' },
      { id: 'plan', name: 'Plan mode', description: plan ? 'Turn plan mode off' : 'Turn plan mode on', icon: 'bulb' },
    ].filter((r) => !q || r.name.toLowerCase().replace(/\s+/g, '').includes(q.replace(/\s+/g, '')) || r.id.includes(q)).map((r) => ({ ...r, kind: 'slash', group: '' }));
  }
  /* The "/" being typed at the start of the box, up to the caret with no space. */
  function slashToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /^\/([^\s/]*)$/.exec(t.slice(0, at));
    return m ? { start: 0, end: at, query: m[1] } : null;
  }
  /* The information button's box on the home page, where no conversation is started yet. */
  const INFO_ROWS = Object.freeze([Object.freeze({ label: 'Thread', value: 'no conversation started in this page yet' })]);
  /* The information and chime buttons' names, as on a conversation's page. */
  const INFO_TITLE = 'About this conversation';
  const chimeTitle = (on) => (on ? 'Chimes when a turn ends or Codex waits for you. Click to mute.' : 'Chimes are muted. Click to turn them on.');
  /* The room the information and chime buttons leave in the toolbar's row to stay there, and the more they want to come
     back to it once they are on their own line. */
  const ROW_KEEP = 8;
  const ROW_AGAIN = 16;
  /* The model button's words, as a conversation's pill has them: "5.5 High". */
  function modelLabel(info, model, effort) {
    const known = ((info && info.models) || []).find((x) => x && x.id === model) || null;
    const w = chromeOf().modelWords(model, known, effort);
    return [w.model, w.effort].filter(Boolean).join(' ');
  }
  /* What goes with the message from what was picked. */
  function picksOf(H, text) {
    if (!H.codex) return {};
    const refs = namedIn(text, H.refs);
    const files = [...H.files.map((f) => f.path), ...refs.filter((r) => r.path && !r.mention).map((r) => r.path)];
    const mentions = refs.filter((r) => r.mention).map((r) => ({ ...r.mention }));
    return {
      mode: H.mode, plan: H.plan, files: [...new Set(files)].slice(0, MAX_PICKED),
      ...(H.goal ? { goal: true } : {}),
      ...(H.model ? { model: H.model, effort: H.effort } : {}),
      ...(H.ide !== null ? { ide: H.ide } : {}),
      ...(mentions.length ? { mentions } : {}),
    };
  }

  /* ---------- the page ---------- */

  function create(deps) {
    const { api, box } = deps;
    if (typeof document !== 'object' || !document) return null;
    const $ = (id) => document.getElementById(id);
    const CH = chromeOf();
    const CC = composerOf();
    const H = { codex: null, mode: '', plan: false, goal: false, files: [], refs: [], model: '', effort: '', picked: false, explicit: null, ide: null, plugins: null, found: [], foundFor: null,
      tools: { info: false, sound: { shown: false, on: true } } };
    const form = $('home'), tools = $('homeTools'), gear = $('homeSettings'), chips = $('homeChips'), pop = $('homePop');
    const addBtn = $('homeAdd'), modeBtn = $('homeMode'), goalBtn = $('homeGoal'), modelBtn = $('homeModel'), ideBtn = $('homeIde');
    const infoBtn = $('homeInfo'), soundBtn = $('homeSound'), infoBox = $('homeInfoBox'), line = $('homeToolsLine'), gapEl = tools ? tools.querySelector('.home-tools-gap') : null;
    const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ICONS = deps.icons || {};
    const svg = (name) => { const s = node('span', 'home-glyph'); s.innerHTML = ICONS[name] || ''; return s; };
    let seq = 0;

    const modeName = (v) => { const m = ((H.codex && H.codex.modes) || []).find((x) => x.value === v); return m ? CH.approvalWord(m.name) : ''; };
    const modelInfo = () => (H.codex && H.codex.model) || null;
    /* A toolbar button's icon, shown when the row has no room for its words, then its words. */
    const iconWords = (btn, iconName, words) => {
      const ico = svg(iconName);
      ico.classList.add('home-ico');
      btn.replaceChildren(ico, node('span', 'home-words', words));
    };
    const fitOf = (btn) => btn.closest('.home-fit');
    const sizeTo = (btn, words) => { const f = fitOf(btn); if (!f) return; f.hidden = btn.hidden; const z = f.querySelector('.home-fit-size'); if (z && z.textContent !== words) z.textContent = words; };
    function paint() {
      const on = !!H.codex;
      gear.hidden = !on; tools.hidden = !on; form.classList.toggle('codex', on);
      if (!on) { box.placeholder = PLACEHOLDER; closeInfo(); return; }
      const mode = modeName(H.mode);
      iconWords(modeBtn, MODE_ICONS[H.mode] || 'gear', mode);
      modeBtn.hidden = !mode;
      modeBtn.classList.toggle('warn', H.mode === 'full-access');
      modeBtn.setAttribute('aria-label', 'Approval mode: ' + mode);
      goalBtn.hidden = !H.goal;
      const label = H.model ? modelLabel(modelInfo(), H.model, H.effort) : '';
      modelBtn.hidden = !label;
      iconWords(modelBtn, 'gauge', label);
      sizeTo(modelBtn, label);
      modelBtn.setAttribute('aria-label', label ? `Model: ${label}` : 'Model');
      /* IDE context only while it is on, as on Codex's home page. */
      ideBtn.hidden = H.ide !== true;
      if (!ideBtn.querySelector('.home-words')) iconWords(ideBtn, 'code', 'IDE context');
      sizeTo(ideBtn, 'IDE context');
      ideBtn.removeAttribute('aria-pressed');
      ideBtn.setAttribute('aria-label', CH.IDE_OFF);
      if (infoBtn) { infoBtn.hidden = !H.tools.info; if (infoBtn.hidden) closeInfo(); }
      if (soundBtn) {
        const s = H.tools.sound;
        soundBtn.hidden = !s.shown;
        soundBtn.classList.toggle('muted', !s.on);
        soundBtn.title = chimeTitle(s.on);
        soundBtn.setAttribute('aria-label', chimeTitle(s.on));
        soundBtn.setAttribute('aria-pressed', s.on ? 'true' : 'false');
      }
      box.placeholder = H.goal ? CH.placeholderOf({ goal: true }) : PLACEHOLDER;
      const list = [...(H.goal ? [{ key: 'goal', label: 'Goal' }] : []), ...(H.plan ? [{ key: 'plan', label: 'Plan mode' }] : []), ...H.files.map((f, i) => ({ key: 'f' + i, label: f.name, title: f.path }))];
      chips.replaceChildren(...list.map((c) => {
        const chip = node('span', 'home-chip');
        if (c.title) chip.title = c.title;
        const x = node('button', '', '×');
        x.type = 'button';
        x.setAttribute('aria-label', 'Remove ' + c.label);
        x.addEventListener('click', () => { if (c.key === 'plan') H.plan = false; else if (c.key === 'goal') H.goal = false; else H.files.splice(Number(c.key.slice(1)), 1); paint(); box.focus(); });
        chip.append(node('span', '', c.label), x);
        return chip;
      }));
      chips.hidden = !list.length;
      placeTools();
    }

    /* ---- the information and chime buttons: in the row while it has room for them, else on a line of their own ---- */
    let toolsAt = '';
    let toolsNeed = -1;
    function intoRow() {
      if (!infoBtn || !soundBtn) return;
      if (infoBtn.parentElement !== tools) { modeBtn.after(infoBtn, soundBtn); }
      if (line) line.hidden = true;
      form.classList.remove('home-two-lines');
    }
    function intoLine() {
      if (!infoBtn || !soundBtn || !line) return;
      if (infoBtn.parentElement !== line) line.append(infoBtn, soundBtn);
      line.hidden = false;
      form.classList.add('home-two-lines');
    }
    function placeTools() {
      if (!infoBtn || !soundBtn || !line || !gapEl) return;
      if (!H.codex || (infoBtn.hidden && soundBtn.hidden)) { intoRow(); toolsAt = ''; return; }
      /* The room left between the row's buttons on the left and the model and IDE context on the right, as Codex's
         composer measures it between its two groups: the gap, and what the model's box has beyond its words (its slot
         past 1px); none once either shows only its icon. */
      const room = () => {
        let n = gapEl.getBoundingClientRect().width;
        for (const b of [modelBtn, ideBtn]) {
          const fit = b && !b.hidden ? fitOf(b) : null;
          const slot = fit ? fit.querySelector('.home-fit-slot') : null;
          if (!slot) continue;
          const w = slot.getBoundingClientRect().width;
          if (w < 1) return -1;
          n += w - 1;
        }
        return n;
      };
      const theirs = () => [infoBtn, soundBtn].reduce((n, b) => n + (b.hidden ? 0 : b.getBoundingClientRect().width + 4), 0);
      if (toolsAt === 'row') {
        intoRow();
        const left = room();
        if (left >= ROW_KEEP) return;
        intoLine();
        toolsAt = 'line';
        const out = room();
        toolsNeed = Math.max(0, out - left, out - ROW_KEEP + 1);
        return;
      }
      intoLine();
      toolsAt = 'line';
      const free = room();
      /* Not while the model shows only its icon even without them, nor before the row has the room they took. */
      if (free < 0 || (toolsNeed >= 0 && free < toolsNeed + ROW_KEEP + ROW_AGAIN)) return;
      intoRow();
      const after = room();
      if (after >= ROW_KEEP) { toolsAt = 'row'; toolsNeed = Math.max(0, free - after); return; }
      intoLine();
      toolsNeed = Math.max(0, free - after, free - ROW_KEEP + 1, theirs() - ROW_KEEP - ROW_AGAIN);
    }
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => placeTools()).observe(form);
    else window.addEventListener('resize', () => placeTools());

    /* ---- popups: one at a time ---- */
    let popFor = null;
    let menu = null;
    function closePop(refocus) {
      if (pop.hidden) return;
      pop.hidden = true;
      pop.replaceChildren();
      pop.className = 'home-pop';
      menu = null;
      const a = popFor;
      popFor = null;
      if (a) a.setAttribute('aria-expanded', 'false');
      if (refocus && a) a.focus();
    }
    function place(anchor, above) {
      const a = anchor.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(above ? a.left : a.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)) + 'px';
      pop.style.top = Math.max(8, above ? a.top - pop.offsetHeight - 6 : a.bottom + 4) + 'px';
    }
    function show(anchor, cls, above, focusFirst) {
      popFor = anchor;
      if (anchor) anchor.setAttribute('aria-expanded', 'true');
      pop.className = `home-pop${cls ? ' ' + cls : ''}`;
      pop.hidden = false;
      place(anchor || box, above);
      const first = pop.querySelector('.home-item:not(:disabled)');
      if (first && focusFirst) first.focus();
    }
    /* rows: [{ id, label, description?, current? }]; head: { text, learn } of the mode menu. */
    function openList(anchor, rows, onPick, { above = false, head = null } = {}) {
      const again = popFor === anchor;
      closePop(false);
      if (again) return;
      if (head) {
        const t = node('div', 'home-pop-title');
        t.append(node('span', '', head.text));
        if (head.learn) { const l = node('button', '', 'Learn more'); l.type = 'button'; l.addEventListener('click', () => { closePop(false); api.postMessage({ type: 'homeLearn' }); }); t.append(l); }
        pop.append(t);
      }
      for (const r of rows) {
        const b = node('button', 'home-item');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        const words = node('span', 'home-words');
        words.append(node('span', 'home-name', r.label));
        if (r.description) words.append(node('span', 'home-desc', r.description));
        b.append(words, node('span', 'home-check', r.current ? '✓' : ''));
        b.addEventListener('click', () => { closePop(true); onPick(r); });
        pop.append(b);
      }
      show(anchor, '', above, true);
    }

    /* ---- the "+" and "@" menu ---- */
    const askPlugins = () => { if (H.plugins === null && !H.askedPlugins) { H.askedPlugins = true; api.postMessage({ type: 'homePlugins', seq: ++seq }); } };
    const iconOf = (it) => (it.file ? (it.folder ? 'folder' : 'file') : it.kind === 'plugin' ? 'plug' : it.id === 'files' ? 'clip' : it.id === 'goal' ? 'target' : it.id === 'plan' ? 'bulb' : it.id === 'ide' ? 'code' : '');
    function drawMenu() {
      if (!menu) return;
      pop.replaceChildren();
      const items = menu.items;
      items.forEach((it, i) => {
        if (it.group && (i === 0 || it.group !== items[i - 1].group)) pop.append(node('div', 'home-group', it.group));
        /* Files' row says to type and puts an @ in the box. */
        const b = node('button', `home-item${i === menu.index ? ' active' : ''}${it.hint ? ' home-hint-row' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.dataset.index = String(i);
        const words = node('span', 'home-words home-line');
        words.append(node('span', 'home-name', it.name));
        if (it.file && it.rel && it.rel !== it.name) words.append(node('span', 'home-desc', it.rel.slice(0, Math.max(0, it.rel.length - it.name.length - 1))));
        else if (it.description) words.append(node('span', 'home-desc', it.description));
        if (it.hint) b.append(words);
        else b.append(svg(iconOf(it)), words);
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => accept(it));
        pop.append(b);
      });
      if (menu.kind === 'at' && !items.some((it) => it.file)) pop.append(node('div', 'home-group', 'Files'), node('div', 'home-hint', CC.filesHint(menu.token.query, menu.loading)));
      if (H.plugins === null && menu.kind !== 'slash') pop.append(node('div', 'home-group', 'Plugins'), node('div', 'home-hint', 'Loading plugins…'));
      place(menu.kind === 'plus' ? addBtn : form, true);
    }
    const rowsNow = () => plusRows({ plan: H.plan, plugins: H.plugins || [] });
    function openPlus() {
      const again = popFor === addBtn;
      closePop(false);
      if (again) return;
      askPlugins();
      menu = { kind: 'plus', items: rowsNow(), index: 0 };
      show(addBtn, 'home-menu', true, false);
      drawMenu();
    }
    function openAt(token) {
      askPlugins();
      const q = token.query;
      if (q && H.foundFor !== q) { H.foundFor = q; H.found = null; api.postMessage({ type: 'homeFiles', seq: ++seq, query: q }); }
      const files = q && H.foundFor === q ? H.found : null;
      const items = CC.atItems(rowsNow(), q, files || []);
      const index = menu && menu.kind === 'at' ? Math.min(menu.index, Math.max(0, items.filter((x) => !x.hint).length - 1)) : 0;
      if (!menu || menu.kind !== 'at') { closePop(false); show(null, 'home-menu', true, false); }
      menu = { kind: 'at', items: items.filter((x) => !x.hint), token, index, loading: !!q && files === null };
      drawMenu();
    }
    function openSlash(token) {
      const items = slashRows(token.query, { ide: H.ide === true, plan: H.plan });
      if (!items.length) { if (menu) closePop(false); return; }
      const index = menu && menu.kind === 'slash' ? Math.min(menu.index, items.length - 1) : 0;
      if (!menu || menu.kind !== 'slash') { closePop(false); show(null, 'home-menu', true, false); }
      menu = { kind: 'slash', items, token, index };
      drawMenu();
    }
    function setIde(on) {
      if (H.ide === null) return;
      H.ide = on === true;
      paint();
      api.postMessage({ type: 'homeIde', on: H.ide });
    }
    function accept(it) {
      const m = menu;
      closePop(false);
      const text = box.value;
      if (it.kind === 'slash') {
        if (m && m.kind === 'slash') put({ text: text.slice(m.token.end).replace(/^ /, ''), caret: 0 });
        if (it.id === 'goal') { H.goal = true; paint(); }
        else if (it.id === 'plan') { H.plan = !H.plan; paint(); }
        else if (it.id === 'ide') setIde(H.ide !== true);
        box.focus();
        return;
      }
      if (it.file) {
        const token = it.folder ? `@${it.rel}/` : `@${it.rel}`;
        if (!H.refs.some((r) => r.token === token)) H.refs.push({ token, path: it.path });
        put(CC.insertAt(text, m.token, token));
        return;
      }
      if (it.kind === 'plugin' && it.mention) {
        const token = `@${it.mention.name}`;
        if (!H.refs.some((r) => r.token === token)) H.refs.push({ token, mention: { kind: 'plugin', name: it.mention.name, path: it.mention.path } });
        if (m && m.kind === 'at') put(CC.insertAt(text, m.token, token));
        else put(CC.insertAt(text, { start: box.selectionStart, end: box.selectionEnd }, token));
        return;
      }
      /* An action from the "@" menu takes the @ and the words after it out of the box. */
      if (m && m.kind === 'at') put({ text: text.slice(0, m.token.start) + text.slice(m.token.end).replace(/^ /, ''), caret: m.token.start });
      if (it.id === 'search') {
        const at = box.selectionStart;
        const head = box.value.slice(0, at);
        const lead = head && !/\s$/.test(head) ? ' ' : '';
        put({ text: `${head}${lead}@${box.value.slice(at)}`, caret: at + lead.length + 1 });
        onInput();
      } else if (it.id === 'files') api.postMessage({ type: 'homePick' });
      else if (it.id === 'goal') { H.goal = true; paint(); box.focus(); }
      else if (it.id === 'plan') { H.plan = !H.plan; paint(); box.focus(); }
    }
    function put(r) {
      if (!r) return;
      box.value = r.text;
      box.focus();
      box.setSelectionRange(r.caret, r.caret);
    }
    function onInput() {
      if (!H.codex) return;
      const slash = slashToken(box.value, box.selectionStart);
      if (slash) { openSlash(slash); return; }
      if (menu && menu.kind === 'slash') closePop(false);
      const token = atToken(box.value, box.selectionStart);
      if (token) openAt(token);
      else if (menu && menu.kind === 'at') closePop(false);
    }

    /* ---- the model button and its popup ---- */
    let listOpen = false;
    function openModel() {
      const again = popFor === modelBtn;
      closePop(false);
      if (again) return;
      listOpen = false;
      drawModel();
      show(modelBtn, 'home-model', true, false);
    }
    function drawModel() {
      const info = modelInfo();
      if (!info) return;
      pop.replaceChildren();
      const models = info.models || [];
      const known = models.find((x) => x.id === H.model) || null;
      const efforts = known && Array.isArray(known.efforts) && known.efforts.length ? known.efforts : H.effort ? [H.effort] : [];
      const set = CH.defaultSet(models.map((m) => ({ id: m.id, efforts: m.efforts })));
      const slug = String(H.model || '').replace(/^codex\//, '');
      /* The choice is explicit when, the first time the box opens, the model and effort are no pair of the set. */
      if (H.explicit === null && set.length) H.explicit = !set.includes(`${slug}:${H.effort}`);
      const names = {};
      for (const m of models) names[String(m.id).replace(/^codex\//, '')] = m.name;
      const explicit = H.picked || H.explicit === true;
      const s = CH.sliderOf({ set, names, model: H.model, effort: H.effort, picked: explicit, efforts });
      /* On Codex's default slider the head is the pair in one line ("5.6 Sol Light ›"), else the effort's name over the
         model; either opens the list of models. */
      const head = node('div', `home-effort-head${s.kind === 'default' ? ' home-effort-pair' : ''}`);
      const sub = node('button', 'home-effort-model');
      sub.type = 'button';
      sub.setAttribute('aria-label', 'Select model');
      if (s.kind === 'default') sub.append(node('span', 'home-pair-model', CH.shortName(names[slug] || slug)), node('span', 'home-pair-effort', ` ${CH.effortName(H.effort)}`), ' ›');
      else { head.append(node('span', 'home-effort-name', CH.effortName(H.effort))); sub.textContent = `${CH.modelShort(H.model, known)} ›`; }
      sub.addEventListener('click', () => { listOpen = !listOpen; drawModel(); place(modelBtn, true); });
      head.append(sub);
      if (CH.resetShown(set, { model: H.model, effort: H.effort, picked: explicit })) {
        const reset = node('button', 'home-reset');
        reset.type = 'button';
        reset.title = CH.RESET_WORDS;
        reset.setAttribute('aria-label', CH.RESET_WORDS);
        reset.append(svg('reset'));
        reset.addEventListener('click', () => {
          const t = CH.resetTarget(set, info.def);
          if (!t) return;
          H.model = `codex/${t.model}`;
          H.effort = t.effort;
          H.picked = false;
          H.explicit = false;
          paint();
          drawModel();
          place(modelBtn, true);
        });
        head.append(reset);
      }
      const n = s.stops.length || 1;
      const at = s.at;
      const track = node('div', 'home-effort-track');
      track.setAttribute('role', 'slider');
      track.tabIndex = 0;
      track.setAttribute('aria-valuemin', '1');
      track.setAttribute('aria-valuemax', String(n));
      track.setAttribute('aria-valuenow', String(at + 1));
      const said = s.kind === 'default' ? s.stops[at].name : `${CH.modelShort(H.model, known)} ${CH.effortName(H.effort)}`;
      track.setAttribute('aria-label', `${said}, ${at + 1} of ${n}. Use Left and Right arrow keys to adjust power`);
      const fill = node('span', 'home-effort-fill');
      fill.style.width = n > 1 ? `${(100 * at) / (n - 1)}%` : '100%';
      track.append(fill);
      /* A stop of the default slider may be another model's: the new conversation then runs that one at that effort. */
      const pick = (stop) => {
        if (!stop) return;
        const model = `codex/${stop.model}`;
        if (model === H.model && stop.effort === H.effort) return;
        if (model !== H.model && !models.some((m) => m.id === model)) return;
        H.model = model;
        H.effort = stop.effort;
        paint();
        drawModel();
      };
      s.stops.forEach((v, i) => {
        const b = node('button', `home-effort-stop${i === at ? ' current' : ''}`);
        b.type = 'button';
        b.dataset.effort = v.effort;
        b.dataset.model = v.model;
        b.title = v.name;
        b.style.left = n > 1 ? `${(100 * i) / (n - 1)}%` : '50%';
        b.addEventListener('click', () => pick(v));
        track.append(b);
      });
      track.addEventListener('keydown', (k) => {
        if (k.key !== 'ArrowLeft' && k.key !== 'ArrowRight') return;
        k.preventDefault();
        pick(s.stops[Math.max(0, Math.min(s.stops.length - 1, at + (k.key === 'ArrowRight' ? 1 : -1)))]);
        const t = pop.querySelector('.home-effort-track');
        if (t) t.focus();
      });
      pop.append(head, track);
      if (listOpen) {
        const list = node('div', 'home-model-list');
        list.setAttribute('role', 'listbox');
        for (const m of models) {
          const b = node('button', `home-item${m.id === H.model ? ' current' : ''}`);
          b.type = 'button';
          b.setAttribute('role', 'option');
          const words = node('span', 'home-words');
          words.append(node('span', 'home-name', m.name));
          b.append(words, node('span', 'home-check', m.id === H.model ? '✓' : ''));
          b.addEventListener('click', () => {
            const p = pickModel(models, m.id, H.effort, H.model);
            if (!p) return;
            H.model = p.model;
            H.effort = p.effort;
            H.picked = true;
            listOpen = false;
            paint();
            drawModel();
            place(modelBtn, true);
          });
          list.append(b);
        }
        pop.append(list);
      }
    }

    /* ---- the buttons ---- */
    gear.addEventListener('click', () => openList(gear, SETTINGS_ROWS, (r) => api.postMessage({ type: 'homeSettings', id: r.id })));
    addBtn.addEventListener('click', openPlus);
    modeBtn.addEventListener('click', () => openList(modeBtn, ((H.codex && H.codex.modes) || []).map((m) => ({ id: m.value, label: m.name, description: m.description, current: m.value === H.mode })),
      (r) => { H.mode = r.id; paint(); box.focus(); }, { above: true, head: H.codex ? { text: H.codex.title, learn: !!H.codex.learn } : null }));
    goalBtn.addEventListener('click', () => { H.goal = false; paint(); box.focus(); });
    modelBtn.addEventListener('click', openModel);
    ideBtn.addEventListener('click', () => setIde(false));
    /* The information box, as a conversation's: a row copied with a click, and Copy all. */
    function closeInfo() { if (infoBox && !infoBox.hidden) { infoBox.hidden = true; infoBox.replaceChildren(); } }
    function copied(b, text) {
      api.postMessage({ type: 'homeCopy', text });
      const was = b.classList.contains('home-info-all') ? b.textContent : null;
      b.classList.add('copied');
      if (was) b.textContent = 'Copied';
      setTimeout(() => { b.classList.remove('copied'); if (was) b.textContent = was; }, 1200);
    }
    function openInfo() {
      if (!infoBox) return;
      const rows = INFO_ROWS.map((r) => {
        const b = node('button', 'home-info-row');
        b.type = 'button';
        b.title = 'Click to copy';
        b.append(node('span', 'home-info-label', r.label), node('span', 'home-info-value', r.value));
        b.addEventListener('click', (e) => { e.stopPropagation(); copied(b, r.value); });
        return b;
      });
      const all = node('button', 'home-info-all', 'Copy all');
      all.type = 'button';
      all.addEventListener('click', (e) => { e.stopPropagation(); copied(all, INFO_ROWS.map((r) => `${r.label}: ${r.value}`).join('\n')); });
      infoBox.replaceChildren(...rows, all);
      infoBox.hidden = false;
    }
    if (infoBtn) {
      infoBtn.title = INFO_TITLE;
      infoBtn.setAttribute('aria-label', INFO_TITLE);
      infoBtn.addEventListener('click', (e) => { e.stopPropagation(); closePop(false); if (infoBox && !infoBox.hidden) closeInfo(); else openInfo(); });
    }
    if (infoBox) document.addEventListener('click', (e) => { if (!infoBox.hidden && !infoBox.contains(e.target)) closeInfo(); });
    if (soundBtn) {
      soundBtn.addEventListener('click', () => {
        const s = H.tools.sound;
        s.on = !s.on;
        paint();
        api.postMessage({ type: 'homeSound', on: s.on });
        const kit = deps.kit && deps.kit();
        if (s.on && kit && typeof kit.chime === 'function') { try { kit.chime('done'); } catch (_) { /* no audio here */ } }
      });
    }
    /* The hovers of the approval mode, the model and the IDE context switch, in Codex's words. */
    let tipBox = null;
    let tipTimer = 0;
    const hideTip = () => { clearTimeout(tipTimer); if (tipBox) { tipBox.remove(); tipBox = null; } };
    const hover = (btn, lines) => {
      btn.addEventListener('mouseenter', () => {
        clearTimeout(tipTimer);
        tipTimer = setTimeout(() => {
          hideTip();
          if (!btn.isConnected || btn.hidden) return;
          tipBox = node('div', 'home-tip');
          tipBox.setAttribute('role', 'tooltip');
          lines().forEach((w, i) => tipBox.append(node('div', i ? 'home-tip-sub' : 'home-tip-main', w)));
          document.body.append(tipBox);
          const a = btn.getBoundingClientRect();
          tipBox.style.left = Math.max(8, Math.min(a.left, innerWidth - tipBox.offsetWidth - 8)) + 'px';
          tipBox.style.top = Math.max(8, a.top - tipBox.offsetHeight - 6) + 'px';
        }, 300);
      });
      btn.addEventListener('mouseleave', hideTip);
      btn.addEventListener('mousedown', hideTip);
    };
    hover(modeBtn, () => MODE_HOVER);
    hover(modelBtn, () => {
      const info = modelInfo();
      const set = info ? CH.defaultSet((info.models || []).map((m) => ({ id: m.id, efforts: m.efforts }))) : [];
      return modelHover(CH.sliderOf({ set, model: H.model, effort: H.effort, picked: H.picked || H.explicit === true }).kind !== 'default');
    });
    hover(ideBtn, () => CH.IDE_HOVER);
    /* Ctrl+Shift+M opens the model's box, as on Codex's page. */
    document.addEventListener('keydown', (e) => {
      if (!H.codex || modelBtn.hidden || !e.key || e.key.toLowerCase() !== 'm' || !e.shiftKey || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      e.preventDefault();
      openModel();
    });

    document.addEventListener('mousedown', (e) => { if (!pop.hidden && !pop.contains(e.target) && !(popFor && popFor.contains(e.target)) && e.target !== box) closePop(false); }, true);
    box.addEventListener('input', onInput);
    box.addEventListener('click', onInput);
    /* While a menu is open, the keys move in it: Up, Down, Enter or Tab to pick, Esc to close. */
    document.addEventListener('keydown', (e) => {
      if (pop.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); return; }
      if (menu) {
        const n = menu.items.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          if (!n) return;
          menu.index = (menu.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
          drawMenu();
          return;
        }
        if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.isComposing) {
          const it = menu.items[menu.index];
          if (!it) return;
          e.preventDefault();
          e.stopPropagation();
          accept(it);
        }
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...pop.querySelectorAll('.home-item')];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
      if (next) next.focus();
    }, true);

    /* The information and chime buttons as the host says: { info, sound: { shown, on } }. */
    function toolsFrom(t) {
      const o = t && typeof t === 'object' ? t : {};
      const s = o.sound && typeof o.sound === 'object' ? o.sound : {};
      H.tools = { info: o.info === true, sound: { shown: s.shown === true, on: s.on !== false } };
    }
    function onMessage(m) {
      if (!m || typeof m.type !== 'string') return false;
      if (m.type === 'homeCodex') {
        H.codex = m.on === true ? { modes: Array.isArray(m.modes) ? m.modes : [], title: String(m.title || ''), learn: m.learn === true, model: m.model && typeof m.model === 'object' ? m.model : null } : null;
        if (H.codex && !H.codex.modes.some((x) => x.value === H.mode)) H.mode = typeof m.mode === 'string' ? m.mode : '';
        const info = modelInfo();
        if (info && (!H.model || !H.picked)) { H.model = String(info.model || ''); H.effort = String(info.effort || ''); }
        H.ide = H.codex && typeof m.ide === 'boolean' ? m.ide : null;
        if (H.codex) toolsFrom(m.tools);
        if (!H.codex) { closePop(false); H.plan = false; H.goal = false; H.files = []; H.refs = []; H.model = ''; H.effort = ''; H.picked = false; H.explicit = null; }
        paint();
        return true;
      }
      if (m.type === 'homePicked' && H.codex && Array.isArray(m.items)) {
        for (const f of m.items) if (f && typeof f.path === 'string' && !H.files.some((x) => x.path === f.path) && H.files.length < MAX_PICKED) H.files.push({ path: f.path, name: String(f.name || f.path) });
        paint();
        box.focus();
        return true;
      }
      if (m.type === 'homePlugins') {
        H.plugins = (Array.isArray(m.plugins) ? m.plugins : []).filter((p) => p && p.name && p.mention);
        if (menu) { menu.items = menu.kind === 'plus' ? rowsNow() : menu.items; if (menu.kind === 'at') openAt(menu.token); else drawMenu(); }
        return true;
      }
      if (m.type === 'homeFiles') {
        if (typeof m.query !== 'string' || m.query !== H.foundFor) return true;
        H.found = (Array.isArray(m.files) ? m.files : []).filter((f) => f && typeof f.path === 'string' && typeof f.rel === 'string').slice(0, 50);
        if (menu && menu.kind === 'at') openAt(menu.token);
        return true;
      }
      if (m.type === 'homeIdeState' && H.codex && typeof m.on === 'boolean') { H.ide = m.on; paint(); return true; }
      if (m.type === 'homeTools' && H.codex) { toolsFrom(m); paint(); return true; }
      return false;
    }

    return {
      onMessage,
      /* What goes with the message `text`, then let go of. */
      picks(text) {
        const out = picksOf(H, text);
        H.plan = false; H.goal = false; H.files = []; H.refs = [];
        closePop(false);
        paint();
        return out;
      },
      /* Whether a key the message box hears is the menu's. */
      menuOpen: () => !pop.hidden && !!menu,
    };
  }

  return { SETTINGS_ROWS, PLACEHOLDER, MODE_ICONS, MODE_HOVER, MODEL_KEY, modelHover, plusRows, atToken, namedIn, pickModel, slashRows, slashToken, INFO_ROWS, INFO_TITLE, chimeTitle, ROW_KEEP, ROW_AGAIN, modelLabel, picksOf, create };
}));
