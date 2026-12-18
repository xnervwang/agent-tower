// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Review hooks in a Codex conversation's message box, as Codex's own composer has it (the host's side is
 * chat/src/host/codex-hooks.js, which sends the hooks as 'codexHooks'): while the conversation's folder has hooks that
 * are on, not managed, and new or changed since the user last trusted them, a button among the box's tools with a
 * yellow dot, "Review hooks · 1 needs approval" on hover. It opens the Review hooks dialog: a row for each such hook,
 * its title (its number and status message, else "Hook <n>") with New or Modified, a box to pick it (a click on the
 * row picks it too) and Details, which shows where it comes from, its event, its matcher and its command; under them
 * "You can change this later in settings", whose settings opens Codex Settings at its Hooks, then Not now, Allow all
 * and Allow selected. Allowing trusts the hooks (the host asks Codex), and the dialog closes once that is done; a
 * failure is said in it ("Could not allow hooks", or that another layer of the configuration overrides these settings).
 * While it is open the focus stays in it, Tab and Shift+Tab going round its controls, and Esc closes it wherever the
 * focus is, as Codex's dialog does.
 *
 * The page loads it as window.CodexHooks before codex-composer.js, which makes it (create(deps), deps as its own).
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => require('./codex-chrome.js') : () => root.CodexChrome);
  if (node) module.exports = api;
  else root.CodexHooks = api;
}(typeof self !== 'undefined' ? self : this, (chromeOf) => {
  /* The keys and the focus of the dialog while it is open (codex-chrome.js holdDialog, which the page loads after this
     file). Returns the function that lets them go. */
  const holdDialog = (...a) => { const CH = chromeOf(); return CH && typeof CH.holdDialog === 'function' ? CH.holdDialog(...a) : () => {}; };
  const WORDS = Object.freeze({ label: 'Review hooks', title: 'Review hooks', added: 'New', changed: 'Modified', details: 'Details', allow: 'Allow selected',
    allowAll: 'Allow all', notNow: 'Not now', later: 'You can change this later in ', settings: 'settings', error: 'Could not allow hooks',
    overridden: 'Another config layer overrides these hook settings and must be changed before approval can take effect', project: 'This project',
    source: 'Source', event: 'Hook type', matcher: 'Matcher', command: 'Command' });

  /* The button's hover, as Codex's says it. */
  const tooltip = (n) => `${WORDS.label} · ${n} ${n === 1 ? 'needs' : 'need'} approval`;
  /* A hook's title in the dialog, by its place in the list: "<n> - <status message>", else "Hook <n>". */
  const hookTitle = (h, i) => (h && String(h.statusMessage || '').trim() ? `${i + 1} - ${String(h.statusMessage).trim()}` : `Hook ${i + 1}`);
  /* Where a hook comes from: its plugin's name, This project, or the layer of the configuration. */
  function sourceLabel(h) {
    const s = String((h && h.source) || '');
    if (s === 'plugin') return String((h && h.pluginId) || '').split('@')[0] || 'Plugin';
    if (s === 'project') return WORDS.project;
    if (s === 'user') return 'User config';
    if (['system', 'mdm', 'cloudRequirements', 'cloudManagedConfig', 'legacyManagedConfigFile', 'legacyManagedConfigMdm'].includes(s)) return 'Admin';
    if (s === 'sessionFlags') return 'Session flags';
    return s || 'Unknown';
  }
  /* A hook's event as Codex's settings name it: PreToolUse for preToolUse. */
  const eventLabel = (name) => { const n = String(name || ''); return n ? n[0].toUpperCase() + n.slice(1) : ''; };

  function create(deps) {
    const { api, el, icon } = deps;
    let hooks = [];
    let btn = null;
    let dialog = null;
    const doc = () => (typeof document === 'object' && document ? document : null);
    const tools = () => deps.tools || (doc() && typeof doc().getElementById === 'function' ? doc().getElementById('tools') : null);

    /* The button goes after the slash button, among the tools on the left. */
    function paintButton() {
      const n = hooks.length;
      if (!n && !dialog) { if (btn) btn.remove(); btn = null; return; }
      const box = tools();
      if (!box) return;
      if (!btn) {
        btn = el('button', 'tool-btn cx-hooks-btn');
        btn.type = 'button';
        btn.setAttribute('aria-label', WORDS.label);
        btn.append(icon('shield'), el('span', 'cx-hooks-dot'));
        btn.addEventListener('mousedown', (e) => { if (e && e.preventDefault) e.preventDefault(); });
        btn.addEventListener('click', () => openDialog());
        const slash = typeof box.querySelector === 'function' ? box.querySelector('#slashBtn') : null;
        if (slash && slash.nextSibling) box.insertBefore(btn, slash.nextSibling);
        else box.append(btn);
      }
      btn.title = tooltip(n);
    }

    function openDialog() {
      if (dialog || !hooks.length) return;
      const list = hooks.slice();
      const picked = new Set();
      const shown = new Set();
      let busy = false;
      const cover = el('div', 'cx-hk-cover');
      const box = el('div', 'cx-hk');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', WORDS.title);
      box.tabIndex = -1;
      const rows = el('div', 'cx-hk-rows');
      const error = el('div', 'cx-hk-error');
      error.setAttribute('role', 'alert');
      const foot = el('div', 'cx-hk-foot');
      const later = el('p', 'cx-hk-later', WORDS.later);
      const settings = el('button', 'cx-hk-settings', WORDS.settings);
      settings.type = 'button';
      later.append(settings);
      const notNow = el('button', 'secondary', WORDS.notNow);
      notNow.type = 'button';
      const all = el('button', 'secondary', WORDS.allowAll);
      all.type = 'button';
      const allow = el('button', 'primary', WORDS.allow);
      allow.type = 'button';
      foot.append(later, notNow, all, allow);
      box.append(el('h2', 'cx-hk-title', WORDS.title), rows, error, foot);
      cover.append(box);
      let release = null;
      const close = () => {
        if (!dialog) return;
        if (release) release();
        cover.remove();
        dialog = null;
        paintButton();
        if (deps.input && typeof deps.input.focus === 'function') deps.input.focus();
      };
      const paint = () => {
        allow.disabled = busy || picked.size === 0;
        all.disabled = busy || list.length === 0;
        notNow.disabled = busy;
        settings.disabled = busy;
        for (const r of rows.children) {
          const key = r.dataset.key;
          r.classList.toggle('on', picked.has(key));
          if (r.tick) { r.tick.checked = picked.has(key); r.tick.disabled = busy; }
          if (r.more) { r.more.setAttribute('aria-expanded', shown.has(key) ? 'true' : 'false'); r.more.classList.toggle('open', shown.has(key)); }
          if (r.detail) r.detail.hidden = !shown.has(key);
        }
      };
      const pick = (key, on) => { if (busy) return; if (on) picked.add(key); else picked.delete(key); paint(); };
      list.forEach((h, i) => {
        const r = el('div', 'cx-hk-row');
        r.dataset.key = h.key;
        const line = el('div', 'cx-hk-line');
        const tick = el('input', 'cx-hk-tick');
        tick.type = 'checkbox';
        tick.setAttribute('aria-label', hookTitle(h, i));
        tick.addEventListener('change', () => pick(h.key, tick.checked));
        const name = el('label', 'cx-hk-name');
        const words = el('span', 'cx-hk-words', hookTitle(h, i));
        words.title = hookTitle(h, i);
        name.append(words, el('span', `cx-hk-badge ${h.trustStatus === 'modified' ? 'changed' : 'added'}`, h.trustStatus === 'modified' ? WORDS.changed : WORDS.added));
        name.addEventListener('click', (e) => { if (e && e.preventDefault) e.preventDefault(); pick(h.key, !picked.has(h.key)); });
        const more = el('button', 'cx-icon-btn cx-hk-more');
        more.type = 'button';
        more.title = WORDS.details;
        more.setAttribute('aria-label', WORDS.details);
        more.append(icon('chevron-down'));
        more.addEventListener('click', (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          if (shown.has(h.key)) shown.delete(h.key); else shown.add(h.key);
          paint();
        });
        line.append(tick, name, more);
        const detail = el('div', 'cx-hk-detail');
        const field = (label, value) => { if (value) detail.append(el('span', 'cx-hk-label', label), el('span', 'cx-hk-value', value)); };
        field(WORDS.source, sourceLabel(h));
        field(WORDS.event, eventLabel(h.eventName));
        field(WORDS.matcher, h.matcher || '');
        field(WORDS.command, h.command || '');
        r.append(line, detail);
        /* A click on the row picks it, unless it was on its box, its name or Details. */
        r.addEventListener('click', (e) => {
          const t = e && e.target;
          if (t && t !== r && t !== line && t !== detail && typeof t.closest === 'function' && t.closest('button, input, label')) return;
          if (t === tick || t === more) return;
          pick(h.key, !picked.has(h.key));
        });
        Object.assign(r, { tick, more, detail });
        rows.append(r);
      });
      const send = (keys) => {
        if (busy || !keys.length) return;
        busy = true;
        error.textContent = '';
        paint();
        api.postMessage({ type: 'codexTrustHooks', keys });
      };
      allow.addEventListener('click', () => send(list.filter((h) => picked.has(h.key)).map((h) => h.key)));
      all.addEventListener('click', () => send(list.map((h) => h.key)));
      notNow.addEventListener('click', () => { if (!busy) close(); });
      settings.addEventListener('click', () => { if (busy) return; close(); api.postMessage({ type: 'codexHooksSettings' }); });
      cover.addEventListener('mousedown', (e) => { if (e && e.target === cover && !busy) close(); });
      dialog = {
        cover, box, close,
        done(m) {
          busy = false;
          if (m && m.ok) { close(); return; }
          error.textContent = m && m.error === 'overridden' ? WORDS.overridden : WORDS.error;
          paint();
        },
      };
      paint();
      const d = doc();
      if (d && d.body) d.body.append(cover);
      /* The focus goes into the dialog, on its first hook's box: Allow selected, the dialog's main button, cannot take it
         while no hook is picked. */
      const first = [allow, ...[...rows.children].map((r) => r.tick)].find((b) => b && !b.disabled && typeof b.focus === 'function');
      (first || box).focus();
      if (d) release = holdDialog(d, box, { dismiss: () => { if (!busy) close(); } });
    }

    return {
      onMessage(m) {
        if (!m) return false;
        if (m.type === 'codexHooks') {
          hooks = (Array.isArray(m.hooks) ? m.hooks : []).filter((h) => h && typeof h.key === 'string' && h.key);
          paintButton();
          return true;
        }
        if (m.type === 'codexHooksDone') {
          if (dialog) dialog.done(m);
          return true;
        }
        return false;
      },
      /* For the tests: the button and the dialog drawn now, and opening the dialog. */
      button: () => btn,
      dialog: () => dialog,
      open: () => openDialog(),
    };
  }

  return { WORDS, tooltip, hookTitle, sourceLabel, eventLabel, create };
}));
