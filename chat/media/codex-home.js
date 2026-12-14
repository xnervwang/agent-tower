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
 *                          the effort's name, the model under it (which opens the list of models Codex lists), Reset to
 *                          default while the choice is explicit, and a stop per effort
 *   IDE context            the switch every chat page shares (homeIde), with Codex's two-line hover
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
  /* The model a new conversation runs after `id` was picked: its effort kept when the model takes it, else the
     model's default, else its first. */
  function pickModel(models, id, effort) {
    const m = (Array.isArray(models) ? models : []).find((x) => x && x.id === id);
    if (!m) return null;
    const efforts = Array.isArray(m.efforts) ? m.efforts : [];
    const e = efforts.includes(effort) ? effort : efforts.includes(m.defaultEffort) ? m.defaultEffort : efforts[0] || '';
    return { model: m.id, effort: e };
  }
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
    const H = { codex: null, mode: '', plan: false, goal: false, files: [], refs: [], model: '', effort: '', picked: false, ide: null, plugins: null, found: [], foundFor: null };
    const form = $('home'), tools = $('homeTools'), gear = $('homeSettings'), chips = $('homeChips'), pop = $('homePop');
    const addBtn = $('homeAdd'), modeBtn = $('homeMode'), goalBtn = $('homeGoal'), modelBtn = $('homeModel'), ideBtn = $('homeIde');
    const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ICONS = deps.icons || {};
    const svg = (name) => { const s = node('span', 'home-glyph'); s.innerHTML = ICONS[name] || ''; return s; };
    let seq = 0;

    const modeName = (v) => { const m = ((H.codex && H.codex.modes) || []).find((x) => x.value === v); return m ? CH.approvalWord(m.name) : ''; };
    const modelInfo = () => (H.codex && H.codex.model) || null;
    function paint() {
      const on = !!H.codex;
      gear.hidden = !on; tools.hidden = !on; form.classList.toggle('codex', on);
      if (!on) { box.placeholder = PLACEHOLDER; return; }
      modeBtn.textContent = modeName(H.mode);
      modeBtn.hidden = !modeBtn.textContent;
      modeBtn.classList.toggle('warn', H.mode === 'full-access');
      modeBtn.setAttribute('aria-label', 'Approval mode: ' + modeBtn.textContent);
      goalBtn.hidden = !H.goal;
      const label = H.model ? modelLabel(modelInfo(), H.model, H.effort) : '';
      modelBtn.hidden = !label;
      modelBtn.textContent = label;
      modelBtn.setAttribute('aria-label', label ? `Model: ${label}` : 'Model');
      ideBtn.hidden = H.ide === null;
      ideBtn.classList.toggle('on', H.ide === true);
      ideBtn.setAttribute('aria-pressed', H.ide ? 'true' : 'false');
      ideBtn.setAttribute('aria-label', H.ide ? 'Turn off IDE context' : 'Turn on IDE context');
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
    }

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
    const iconOf = (it) => (it.file ? (it.folder ? 'folder' : 'file') : it.kind === 'plugin' ? 'plug' : it.id === 'files' ? 'clip' : it.id === 'goal' ? 'target' : it.id === 'plan' ? 'bulb' : '');
    function drawMenu() {
      if (!menu) return;
      pop.replaceChildren();
      const items = menu.items;
      items.forEach((it, i) => {
        if (i === 0 || it.group !== items[i - 1].group) pop.append(node('div', 'home-group', it.group));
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
      if (H.plugins === null) pop.append(node('div', 'home-group', 'Plugins'), node('div', 'home-hint', 'Loading plugins…'));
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
    function accept(it) {
      const m = menu;
      closePop(false);
      const text = box.value;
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
      const head = node('div', 'home-effort-head');
      head.append(node('span', 'home-effort-name', CH.effortName(H.effort)));
      const sub = node('button', 'home-effort-model', `${CH.modelShort(H.model, known)} ›`);
      sub.type = 'button';
      sub.setAttribute('aria-label', 'Select model');
      sub.addEventListener('click', () => { listOpen = !listOpen; drawModel(); place(modelBtn, true); });
      head.append(sub);
      const set = CH.defaultSet(models.map((m) => ({ id: m.id, efforts: m.efforts })));
      if (CH.resetShown(set, { model: H.model, effort: H.effort, picked: H.picked })) {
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
          paint();
          drawModel();
          place(modelBtn, true);
        });
        head.append(reset);
      }
      const track = node('div', 'home-effort-track');
      track.setAttribute('role', 'slider');
      track.tabIndex = 0;
      const at = Math.max(0, efforts.indexOf(H.effort));
      track.setAttribute('aria-valuemin', '1');
      track.setAttribute('aria-valuemax', String(efforts.length || 1));
      track.setAttribute('aria-valuenow', String(at + 1));
      track.setAttribute('aria-label', `${CH.modelShort(H.model, known)} ${CH.effortName(H.effort)}, ${at + 1} of ${efforts.length || 1}. Use Left and Right arrow keys to adjust power`);
      const fill = node('span', 'home-effort-fill');
      fill.style.width = efforts.length > 1 ? `${(100 * at) / (efforts.length - 1)}%` : '100%';
      track.append(fill);
      const pick = (v) => { if (v && v !== H.effort) { H.effort = v; paint(); drawModel(); } };
      efforts.forEach((v, i) => {
        const b = node('button', `home-effort-stop${i === at ? ' current' : ''}`);
        b.type = 'button';
        b.dataset.effort = v;
        b.title = CH.effortName(v);
        b.style.left = efforts.length > 1 ? `${(100 * i) / (efforts.length - 1)}%` : '50%';
        b.addEventListener('click', () => pick(v));
        track.append(b);
      });
      track.addEventListener('keydown', (k) => {
        if (k.key !== 'ArrowLeft' && k.key !== 'ArrowRight') return;
        k.preventDefault();
        pick(efforts[Math.max(0, Math.min(efforts.length - 1, at + (k.key === 'ArrowRight' ? 1 : -1)))]);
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
            const p = pickModel(models, m.id, H.effort);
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
    ideBtn.addEventListener('click', () => { if (H.ide === null) return; H.ide = !H.ide; paint(); api.postMessage({ type: 'homeIde', on: H.ide }); });
    /* The IDE context switch's hover, in Codex's words. */
    let tipBox = null;
    let tipTimer = 0;
    const hideTip = () => { clearTimeout(tipTimer); if (tipBox) { tipBox.remove(); tipBox = null; } };
    ideBtn.addEventListener('mouseenter', () => {
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => {
        hideTip();
        tipBox = node('div', 'home-tip');
        tipBox.setAttribute('role', 'tooltip');
        CH.IDE_HOVER.forEach((w, i) => tipBox.append(node('div', i ? 'home-tip-sub' : 'home-tip-main', w)));
        document.body.append(tipBox);
        const a = ideBtn.getBoundingClientRect();
        tipBox.style.left = Math.max(8, Math.min(a.left, innerWidth - tipBox.offsetWidth - 8)) + 'px';
        tipBox.style.top = Math.max(8, a.top - tipBox.offsetHeight - 6) + 'px';
      }, 300);
    });
    ideBtn.addEventListener('mouseleave', hideTip);
    ideBtn.addEventListener('mousedown', hideTip);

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

    function onMessage(m) {
      if (!m || typeof m.type !== 'string') return false;
      if (m.type === 'homeCodex') {
        H.codex = m.on === true ? { modes: Array.isArray(m.modes) ? m.modes : [], title: String(m.title || ''), learn: m.learn === true, model: m.model && typeof m.model === 'object' ? m.model : null } : null;
        if (H.codex && !H.codex.modes.some((x) => x.value === H.mode)) H.mode = typeof m.mode === 'string' ? m.mode : '';
        const info = modelInfo();
        if (info && (!H.model || !H.picked)) { H.model = String(info.model || ''); H.effort = String(info.effort || ''); }
        H.ide = H.codex && typeof m.ide === 'boolean' ? m.ide : null;
        if (!H.codex) { closePop(false); H.plan = false; H.goal = false; H.files = []; H.refs = []; H.model = ''; H.effort = ''; H.picked = false; }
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

  return { SETTINGS_ROWS, PLACEHOLDER, plusRows, atToken, namedIn, pickModel, modelLabel, picksOf, create };
}));
