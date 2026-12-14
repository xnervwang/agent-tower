// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page adds to its message box, as Codex's own page has it: the `$` list of skills, the
 * Plugins group of the "+" menu, the /status box and the Share feedback dialog. The host's side is
 * chat/src/host/codex-composer.js. The page loads it as window.CodexComposer; chat.js creates it for a Codex page
 * only, and asks it for the rows of the `$` and "+" menus, which it draws in its own list over the message box.
 *
 * A skill picked from the list is written into the message as `$<name>`, a plugin as `@<name>`; each still in the text
 * when the message goes, or a `$<name>` of a listed skill typed by hand, goes with it as its mention.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexComposer = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* A skill being typed: `$` at the start or after a space, then no space up to the caret. */
  function dollarToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /(^|\s)\$([^\s$]*)$/.exec(t.slice(0, at));
    if (!m) return null;
    return { start: at - m[2].length - 1, end: at, query: m[2] };
  }

  /* Skills matching a query, best first: name or title starting with it, then containing it, then its description;
     alike ones by their title, as Codex's list sorts them. */
  function filterSkills(skills, query, limit = 60) {
    const q = String(query || '').toLowerCase();
    const list = Array.isArray(skills) ? skills.filter((s) => s && typeof s.name === 'string' && s.name) : [];
    const score = (s) => {
      if (!q) return 0;
      const n = s.name.toLowerCase();
      const t = String(s.title || '').toLowerCase();
      if (n.startsWith(q) || t.startsWith(q)) return 0;
      if (n.includes(q) || t.includes(q)) return 1;
      return String(s.description || '').toLowerCase().includes(q) ? 2 : -1;
    };
    const title = (s) => String(s.title || s.name);
    return list.map((s, i) => [score(s), i, s]).filter((x) => x[0] >= 0)
      .sort((a, b) => a[0] - b[0] || title(a[2]).localeCompare(title(b[2]), 'en', { sensitivity: 'base' }) || a[1] - b[1]).slice(0, limit).map((x) => x[2]);
  }

  /* Whether `token` stands in `text` as a word of its own: followed by the end, a space or a punctuation mark. */
  function hasToken(text, token) {
    if (!token) return false;
    const t = String(text || '');
    for (let i = t.indexOf(token); i >= 0; i = t.indexOf(token, i + 1)) {
      const before = i === 0 ? '' : t.charAt(i - 1);
      const after = t.charAt(i + token.length);
      if ((before === '' || /\s/.test(before)) && (after === '' || /[\s.,;:!?)]/.test(after))) return true;
    }
    return false;
  }

  /* The token a picked skill or plugin stands as in the text. */
  const tokenOf = (m) => (m.kind === 'plugin' ? `@${m.name}` : `$${m.name}`);

  /*
   * The mentions that go with `text`: each picked one whose token is still in it, and each listed skill typed as
   * `$<name>`; once each.
   */
  function mentionsIn(text, picked, skills) {
    const out = [];
    const add = (m) => {
      if (!m || !m.name || !m.path || out.some((x) => x.kind === m.kind && x.path === m.path)) return;
      out.push({ kind: m.kind === 'plugin' ? 'plugin' : 'skill', name: m.name, path: m.path });
    };
    for (const m of Array.isArray(picked) ? picked : []) if (m && hasToken(text, tokenOf(m))) add(m);
    for (const s of Array.isArray(skills) ? skills : []) if (s && s.mention && hasToken(text, `$${s.mention.name}`)) add(s.mention);
    return out;
  }

  /* The picked mentions as the page's mention marks take them: { token, rel }. */
  function marksOf(picked) {
    return (Array.isArray(picked) ? picked : []).filter((m) => m && m.name).map((m) => ({ token: tokenOf(m), rel: m.name, path: m.path }));
  }

  /* The "+" menu's rows: the Add group (images, when the conversation takes them) and the Plugins group. */
  function plusItems({ images = false, plugins = [] } = {}) {
    const out = [];
    if (images) out.push({ kind: 'action', id: 'images', group: 'Add', name: 'Images', description: 'Attach images to the message', icon: 'file-media' });
    for (const p of Array.isArray(plugins) ? plugins : []) {
      if (p && p.mention && p.name) out.push({ kind: 'plugin', group: 'Plugins', name: p.name, description: p.description || '', icon: 'extensions', mention: p.mention });
    }
    return out;
  }

  /* Text and caret after putting `insert` at `token` (a span of the text): with a space after it unless one follows,
     and a space before it when the text before it does not end in one. */
  function insertAt(text, token, insert) {
    const t = String(text || '');
    const head = t.slice(0, token.start);
    const rest = t.slice(token.end);
    const lead = head && !/\s$/.test(head) ? ' ' : '';
    const add = `${lead}${insert}${rest.startsWith(' ') ? '' : ' '}`;
    return { text: head + add + rest, caret: head.length + add.length };
  }

  /* 258000 as "258K", 1050000 as "1.05M", as Codex's /status writes the window. */
  function kfmt(n) {
    const v = Number(n) || 0;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
    if (v >= 1e3) return `${Math.round(v / 1e3)}K`;
    return String(Math.round(v));
  }

  /* When a limit resets, as "14:30" for today and "14:30 on Dec 15" for another day, in the page's time zone. */
  function resetText(ms, now = Date.now()) {
    if (!(Number(ms) > 0)) return '';
    const d = new Date(ms);
    const n = new Date(now);
    const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    const same = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
    return same ? time : `${time} on ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  }

  /*
   * The /status box's rows as Codex's /status writes them: Session/Chat (Session and Chats apart when the conversation
   * has subagents), Context, then each rate-limit window with what is left and when it resets, another limit's under
   * its heading; "Rate limit: Unavailable" without any, its reason the row's tooltip.
   */
  function statusRows(st, now = Date.now()) {
    const s = st && typeof st === 'object' ? st : {};
    const rows = [];
    const subs = Array.isArray(s.threadIds) ? s.threadIds.filter(Boolean) : [];
    if (subs.length) {
      rows.push({ kind: 'text', label: 'Session:', value: s.sessionId || '' });
      rows.push({ kind: 'text', label: 'Chats:', value: subs.slice(0, 3).join(', ') + (subs.length > 3 ? ` +${subs.length - 3}` : '') });
    } else rows.push({ kind: 'text', label: 'Session/Chat:', value: s.sessionId || '' });
    const c = s.context;
    if (c && c.window > 0) {
      rows.push({ kind: 'text', label: 'Context:', value: `${Math.max(0, Math.round(c.percentLeft))}% left`,
        detail: `(${Math.round(c.used).toLocaleString('en-US')} used / ${kfmt(c.window)})` });
    }
    const limits = Array.isArray(s.limits) ? s.limits : [];
    const sections = new Set();
    for (const l of limits) {
      if (l.section && !sections.has(l.section)) { sections.add(l.section); rows.push({ kind: 'section', label: l.section }); }
      const left = Math.max(0, Math.min(100, Math.round(Number(l.remainingPercent) || 0)));
      const when = resetText(l.resetsAt, now);
      rows.push({ kind: 'bar', label: `${l.label}:`, left, value: `${left}% left`, detail: when ? `resets ${when}` : 'reset time unavailable' });
    }
    if (!limits.length) rows.push({ kind: 'text', label: 'Rate limit:', value: 'Unavailable', title: s.why || '' });
    if (s.reached) rows.push({ kind: 'text', label: 'Usage:', value: s.reached, warn: true });
    if (s.spendCapReached) rows.push({ kind: 'text', label: 'Spend cap:', value: 'Reached', warn: true });
    return rows;
  }

  /* Whether the Share feedback dialog can be sent: a kind picked and the required details given. */
  const feedbackReady = (kind, reason) => !!kind && !!String(reason || '').trim();

  /* ---------- the page part ---------- */

  /*
   * deps: { api (the webview's), input, dock, form, el(tag, cls, text), icon(name), matchName(lead, name, query),
   * showNote(text), images() (whether the conversation takes images), attachImages(), refresh(kind) (draws the open
   * menu of that kind again) }.
   */
  function create(deps) {
    const { api, el, icon } = deps;
    let skills = null;
    let skillsError = '';
    let skillsSeq = 0;
    let skillsAsked = 0;
    let plugins = null;
    let pluginsSeq = 0;
    let pluginsAsked = 0;
    let picked = [];

    const askSkills = () => {
      if (skillsAsked && skillsAsked === skillsSeq) return;
      skillsAsked = ++skillsSeq;
      api.postMessage({ type: 'codexSkills', seq: skillsSeq });
    };
    const askPlugins = () => {
      if (pluginsAsked && pluginsAsked === pluginsSeq) return;
      pluginsAsked = ++pluginsSeq;
      api.postMessage({ type: 'codexPlugins', seq: pluginsSeq });
    };

    /* ---- the `$` and "+" menus ---- */

    function skillMenu(token) {
      if (skills === null) askSkills();
      const items = filterSkills(skills || [], token.query).map((s) => ({ kind: 'skill', ...s }));
      return { items, loading: skills === null, error: skills === null ? '' : skillsError };
    }
    function plusMenu() {
      if (plugins === null) askPlugins();
      return { items: plusItems({ images: deps.images(), plugins: plugins || [] }), loading: plugins === null };
    }

    /* The rows of an open `$` or "+" menu ({ kind, items, index, token, loading, error }), drawn as chat.js draws its
       own: a row per item, and the group names of the "+" menu above their rows. */
    function rows(menu) {
      const out = [];
      const q = menu.kind === 'skill' ? menu.token.query : '';
      menu.items.forEach((it, i) => {
        if (menu.kind === 'plus' && (i === 0 || it.group !== menu.items[i - 1].group)) out.push(el('div', 'model-group-label', it.group));
        const row = el('div', `menu-item ${menu.kind === 'skill' ? 'skill' : 'plus'}${i === menu.index ? ' active' : ''}`);
        row.dataset.index = String(i);
        row.setAttribute('role', 'option');
        if (menu.kind === 'skill') {
          row.append(icon('package'), deps.matchName('', it.title || it.name, q), el('span', 'menu-desc', it.description || ''), el('span', 'menu-source', it.source || ''));
          row.title = `$${it.mention.name}${it.description ? `\n${it.description}` : ''}`;
        } else row.append(icon(it.icon || 'add'), deps.matchName('', it.name, ''), el('span', 'menu-desc', it.description || ''));
        out.push(row);
      });
      if (menu.kind === 'plus' && menu.loading) {
        out.push(el('div', 'model-group-label', 'Plugins'), el('div', 'menu-empty', 'Loading plugins…'));
      }
      if (menu.kind === 'skill' && !menu.items.length) {
        if (menu.loading) out.push(el('div', 'menu-empty', 'Looking for skills…'));
        else if (menu.error) out.push(el('div', 'menu-empty', `Codex could not list its skills: ${menu.error}`));
      }
      return out;
    }

    /* Picks item `it` of an open menu: the text and caret to put in the box, or null when the item did its own thing. */
    function accept(menu, it, text) {
      if (it.kind === 'action') {
        if (it.id === 'images') deps.attachImages();
        return null;
      }
      const m = it.mention;
      if (!m) return null;
      if (!picked.some((x) => x.kind === m.kind && x.path === m.path)) picked.push({ kind: m.kind, name: m.name, path: m.path });
      return insertAt(text, menu.token, tokenOf(m));
    }

    /* ---- the /status box ---- */

    let statusBox = null;
    function closeStatus() {
      if (statusBox) statusBox.remove();
      statusBox = null;
    }
    function showStatus(m) {
      closeStatus();
      const box = el('div', 'cx-status');
      box.id = 'codexStatus';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', 'Status');
      const head = el('div', 'cx-status-head');
      const close = el('button', 'cx-text-btn', 'Close');
      close.type = 'button';
      close.addEventListener('click', () => { closeStatus(); deps.input.focus(); });
      head.append(el('span', 'cx-status-title', 'Status'), close);
      box.append(head);
      if (m.error) box.append(el('div', 'cx-status-error', `Codex could not be asked: ${m.error}`));
      else {
        const grid = el('div', 'cx-status-rows');
        for (const r of statusRows(m.status, typeof m.now === 'number' ? m.now : Date.now())) {
          if (r.kind === 'section') { grid.append(el('div', 'cx-status-section', r.label)); continue; }
          const label = el('span', 'cx-status-label', r.label);
          const value = el('span', `cx-status-value${r.warn ? ' warn' : ''}`);
          if (r.kind === 'bar') {
            const track = el('span', 'cx-status-track');
            const fill = el('span', `cx-status-fill${r.left <= 20 ? ' low' : ''}`);
            fill.style.width = `${r.left}%`;
            track.append(fill);
            track.setAttribute('role', 'img');
            track.setAttribute('aria-label', `${r.label} ${r.value}`);
            value.append(track, el('span', '', r.value));
          } else value.append(el('span', '', r.value));
          if (r.detail) value.append(el('span', 'cx-status-detail', r.detail));
          if (r.title) value.title = r.title;
          grid.append(label, value);
        }
        box.append(grid);
      }
      deps.dock.insertBefore(box, deps.form);
      statusBox = box;
    }

    /* ---- the Share feedback dialog ---- */

    let dialog = null;
    function closeFeedback() {
      if (dialog) dialog.cover.remove();
      dialog = null;
      deps.input.focus();
    }
    function openFeedback(m) {
      if (dialog) closeFeedback();
      const kinds = (Array.isArray(m.kinds) ? m.kinds : []).filter((k) => k && k.id && k.label);
      const cover = el('div', 'cx-cover');
      const box = el('div', 'cx-dialog');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Share feedback');
      const head = el('div', 'cx-dialog-head');
      const x = el('button', 'cx-icon-btn');
      x.type = 'button';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(icon('close'));
      head.append(el('span', 'cx-dialog-title', 'Share feedback'), x);
      const chips = el('div', 'cx-chips');
      chips.setAttribute('role', 'radiogroup');
      chips.setAttribute('aria-label', 'Kind of feedback');
      const text = el('textarea', 'cx-details');
      text.placeholder = 'Share details (required)';
      text.rows = 5;
      const logs = el('label', 'cx-check');
      const tick = el('input');
      tick.type = 'checkbox';
      tick.checked = true;
      logs.append(tick, el('span', '', 'Include Codex diagnostic logs'));
      const fine = el('div', 'cx-fine', 'Codex sends your feedback to OpenAI with this conversation. Your feedback can be used to improve Codex.');
      const error = el('div', 'cx-dialog-error');
      const foot = el('div', 'cx-dialog-foot');
      const save = el('button', 'secondary', 'Save locally…');
      save.type = 'button';
      save.hidden = m.canSave !== true;
      save.title = 'Keep the same report in a ZIP file on this machine; nothing is sent';
      const submit = el('button', 'primary', 'Submit');
      submit.type = 'button';
      foot.append(save, submit);
      box.append(head, chips, text, logs, el('div', 'cx-rule'), fine, error, foot);
      cover.append(box);
      document.body.append(cover);
      dialog = { cover, kind: '', busy: false };
      const paint = () => {
        const ready = feedbackReady(dialog.kind, text.value);
        submit.disabled = dialog.busy || !ready;
        save.disabled = dialog.busy || !ready;
        for (const c of chips.children) {
          const on = c.dataset.kind === dialog.kind;
          c.setAttribute('aria-checked', on ? 'true' : 'false');
          c.classList.toggle('on', on);
          c.firstChild.className = `codicon codicon-${on ? 'check' : 'add'}`;
        }
      };
      for (const k of kinds) {
        const c = el('button', 'cx-chip');
        c.type = 'button';
        c.dataset.kind = k.id;
        c.setAttribute('role', 'radio');
        c.append(icon('add'), el('span', '', k.label));
        c.addEventListener('click', () => { dialog.kind = dialog.kind === k.id ? '' : k.id; paint(); });
        chips.append(c);
      }
      const go = (action) => {
        if (!dialog || dialog.busy || !feedbackReady(dialog.kind, text.value)) return;
        dialog.busy = true;
        error.textContent = '';
        paint();
        api.postMessage({ type: 'codexFeedback', action, classification: dialog.kind, reason: text.value, includeLogs: tick.checked });
      };
      submit.addEventListener('click', () => go('send'));
      save.addEventListener('click', () => go('save'));
      x.addEventListener('click', closeFeedback);
      text.addEventListener('input', paint);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover && !dialog.busy) closeFeedback(); });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !dialog.busy) { e.preventDefault(); e.stopPropagation(); closeFeedback(); }
      });
      dialog.done = (r) => {
        dialog.busy = false;
        if (r.ok) { const said = r.said; closeFeedback(); if (said) deps.showNote(said); return; }
        error.textContent = r.cancelled ? '' : String(r.error || '');
        paint();
      };
      paint();
      text.focus();
    }

    return {
      dollarToken,
      skillMenu,
      plusMenu,
      rows,
      accept,
      /* The mentions that go with the message `text`; the picked ones are let go of. */
      take(text) {
        const out = mentionsIn(text, picked, skills || []);
        picked = [];
        return out;
      },
      marks: () => marksOf(picked),
      handles: (type) => /^codex[A-Z]/.test(String(type || '')),
      onMessage(m) {
        if (m.type === 'codexSkills') {
          if (m.seq !== skillsSeq) return;
          skills = Array.isArray(m.skills) ? m.skills.filter((s) => s && s.name && s.mention) : [];
          skillsError = typeof m.error === 'string' ? m.error : '';
          deps.refresh('skill');
        } else if (m.type === 'codexPlugins') {
          if (m.seq !== pluginsSeq) return;
          plugins = Array.isArray(m.plugins) ? m.plugins.filter((p) => p && p.name && p.mention) : [];
          deps.refresh('plus');
        } else if (m.type === 'codexStale') {
          if (m.what === 'skills') { skills = null; skillsAsked = 0; deps.refresh('skill'); }
          if (m.what === 'plugins') { plugins = null; pluginsAsked = 0; deps.refresh('plus'); }
        } else if (m.type === 'codexStatus') {
          showStatus(m);
        } else if (m.type === 'codexFeedbackOpen') {
          openFeedback(m);
        } else if (m.type === 'codexFeedbackDone') {
          if (dialog && dialog.done) dialog.done(m);
          else if (m.ok && m.said) deps.showNote(m.said);
        }
      },
    };
  }

  return { dollarToken, filterSkills, hasToken, mentionsIn, marksOf, plusItems, insertAt, kfmt, resetText, statusRows, feedbackReady, tokenOf, create };
}));
