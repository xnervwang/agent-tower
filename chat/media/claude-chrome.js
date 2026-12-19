// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude in Chrome on a Claude Code page, as Claude Code's own panel has it, from the state and dialog the Claude Code
 * engine gives (src/engines/claude/chrome.js) through the host (src/host/claude-chrome.js):
 *
 *   - "+"'s Browse the web (offered()), which puts @browser in the message box: a message with it connects Claude in
 *     Chrome before it goes;
 *   - the banner over the message box while the conversation connects to the browser, is connected through @browser,
 *     finds no browser connected (with Set up), or failed; Disconnect takes the browser out of the session and Hide
 *     banner hides it until the state changes;
 *   - the Claude in Chrome dialog (/chrome): this session's state and the extension's, Install Chrome extension,
 *     Manage permissions and Reconnect extension, the Enabled by default switch, the browsers connected (one picked to
 *     use) with Disconnect, and Learn more about Claude in Chrome; or, where it cannot be used, why.
 *
 * Messages in:  claudeChrome { state }, claudeChromeOpen, claudeChromeDialog { seq, data, error },
 *               claudeChromeOpDone { seq, op, ok, data, error }.
 * Messages out: claudeChromeReady, claudeChromeDialog { seq }, claudeChromeOp { seq, op, on?, deviceId? },
 *               claudeChromeLink { url }.
 * The page loads it as window.ClaudeChrome, after claude-signs.js, whose cross the dialog's close button draws; chat.js
 * creates it for a Claude Code page only.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./claude-signs.js') : root.ClaudeSigns);
  if (node) module.exports = api;
  else root.ClaudeChrome = api;
}(typeof self !== 'undefined' ? self : this, (Signs) => {
  const DOCS = 'https://code.claude.com/docs/en/chrome';
  const TYPES = Object.freeze(['claudeChrome', 'claudeChromeOpen', 'claudeChromeDialog', 'claudeChromeOpDone']);
  const WORDS = Object.freeze({
    title: 'Claude in Chrome',
    intro: 'Claude in Chrome works with the Chrome extension to let you control your browser directly from Claude Code. Navigate websites, fill forms, capture screenshots, record GIFs, and debug with console logs and network requests.',
    loading: 'Loading…',
    install: 'Install Chrome extension',
    permissions: 'Manage permissions',
    reconnect: 'Reconnect extension',
    reconnectHint: 'Once installed, choose "Reconnect extension" to connect.',
    sitePermissions: 'Site permissions are set in the Chrome extension. They control which sites Claude can browse, click, and type on.',
    enabledByDefault: 'Enabled by default',
    settingHelp: 'When on, Claude in Chrome connects in the sessions open in this window and in every new session, here and outside this editor. When off, it connects here only when you use @browser.',
    looking: 'Looking for connected browsers…',
    learn: 'Learn more about Claude in Chrome',
    disconnect: 'Disconnect',
    disconnectLabel: 'Disconnect browser',
    connecting: 'Connecting to browser…',
    connected: 'Browser connected',
    setUp: 'Set up',
    setUpLabel: 'Set up Claude in Chrome',
    hide: 'Hide banner',
    pending: 'Saved, but this session still shows the previous value. It may not have picked the change up yet; reopen this dialog to check.',
  });

  /* What the dialog says of the browsers connected `list`, as Claude Code's panel says it. */
  function browsersLine(list) {
    const n = Array.isArray(list) ? list.length : 0;
    if (!n) return "No browsers are connected. Open Chrome with the Claude extension and make sure you're signed in to the same claude.ai account.";
    return n === 1 ? 'One browser is connected:' : `Choose which browser to use (${n} connected):`;
  }

  /*
   * The dialog as Claude Code's panel draws it, from chromeInfo()'s answer `info` ({ dialog, browsers, browsersError })
   * and `local` { installAsked } (Install Chrome extension pressed in this dialog): null while it loads, else
   * { unavailable, intro, status, buttons, hint, help, setting, browsers } where `status` is [{ label, value, good }],
   * `buttons` [{ id, label, url, primary }], `setting` { on, locked }, and `browsers` null before a browser is connected
   * or { line, list, error, disconnect }.
   */
  function dialogView(info, local = {}) {
    const d = info && info.dialog;
    if (!d || typeof d !== 'object') return null;
    const unavailable = typeof d.unavailable === 'string' ? d.unavailable : '';
    const urls = d.urls && typeof d.urls === 'object' ? d.urls : {};
    const asked = local.installAsked === true;
    const out = { unavailable, intro: !d.installed && d.allowed !== false && !d.wsl, status: [], buttons: [], hint: '', help: '', setting: { on: d.enabledByDefault === true, locked: !!unavailable }, browsers: null };
    if (unavailable) return out;
    out.status = [{ label: 'This session', value: d.connected ? 'Enabled' : 'Disabled', good: d.connected === true },
      { label: 'Extension', value: d.installed ? 'Installed' : 'Not detected', good: d.installed === true }];
    if (!d.installed && urls.install) out.buttons.push({ id: 'install', label: WORDS.install, url: urls.install, primary: !asked });
    if (urls.permissions) out.buttons.push({ id: 'permissions', label: WORDS.permissions, url: urls.permissions, primary: false });
    if (urls.reconnect) out.buttons.push({ id: 'reconnect', label: WORDS.reconnect, url: urls.reconnect, primary: asked });
    if (!d.installed && (asked || !d.connected)) out.hint = WORDS.reconnectHint;
    out.help = WORDS.sitePermissions;
    if (d.connected) {
      const list = Array.isArray(info.browsers) ? info.browsers.filter((b) => b && typeof b.deviceId === 'string') : [];
      out.browsers = { line: info.browsersError ? '' : browsersLine(list), list: info.browsersError ? [] : list, error: typeof info.browsersError === 'string' ? info.browsersError : '',
        disconnect: true, paired: typeof d.pairedBrowser === 'string' ? d.pairedBrowser : '' };
    }
    return out;
  }

  /*
   * The banner over the message box for the state `s` ({ status, error, noBrowsers, bySetting }), null for none:
   * { text, busy, action: 'disconnect' | 'setUp' | '', closes: 'hide' | 'disconnect' }. A connection Enabled by default
   * made shows none unless it found no browser or failed.
   */
  function bannerView(s) {
    if (!s || typeof s !== 'object' || s.offered === false) return null;
    if (s.status === 'error') return { text: `Browser error: ${String(s.error || 'unknown').replace(/^claude-in-chrome: /, '')}`, busy: false, action: '', closes: 'disconnect' };
    if (s.status === 'connecting') return s.bySetting ? null : { text: WORDS.connecting, busy: true, action: 'disconnect', closes: 'hide' };
    if (s.status !== 'connected') return null;
    if (s.noBrowsers) return { text: browsersLine([]), busy: false, action: 'setUp', closes: 'hide' };
    return s.bySetting ? null : { text: WORDS.connected, busy: false, action: 'disconnect', closes: 'hide' };
  }

  /* `value` with @browser put at `start`..`end`: { text, caret }, a space before it after a word and one after it. */
  function withMention(value, start, end) {
    const v = String(value || '');
    const a = Math.max(0, Math.min(Number(start) || 0, v.length));
    const b = Math.max(a, Math.min(Number(end) || a, v.length));
    const before = v.slice(0, a);
    const put = `${before && !/\s$/.test(before) ? ' ' : ''}@browser `;
    const rest = v.slice(b).replace(/^ /, '');
    return { text: before + put + rest, caret: (before + put).length };
  }

  /*
   * deps: api (the webview's), el(tag, cls, text), icon(name), dock (where the banner goes, before `form`), form,
   * input (the message box), openLink(url).
   */
  function create(deps) {
    const { api, el, icon } = deps;
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* the page is going */ } };
    let state = null;
    let hiddenFor = '';
    let banner = null;
    let dialog = null;
    let seq = 0;
    /* Loading… while the dialog's state is on its way, after the turning ring a Claude Code page's dialogs write such
       words after (data-working, media/claude-look.css), as the panel's new look writes it. */
    const loading = () => { const p = el('p', 'cl-dialog-message', WORDS.loading); p.setAttribute('data-working', ''); return p; };

    const button = (cls, text, onClick) => {
      const b = el('button', cls, text);
      b.type = 'button';
      if (onClick) b.addEventListener('click', onClick);
      return b;
    };
    const link = (url) => { if (url === DOCS || /^https:\/\//.test(url)) post({ type: 'claudeChromeLink', url }); };

    function paintBanner() {
      const v = bannerView(state);
      const key = v ? JSON.stringify([state.status, state.noBrowsers, state.bySetting, state.error]) : '';
      if (!v || (hiddenFor && hiddenFor === key)) { if (banner) { banner.remove(); banner = null; } return; }
      if (hiddenFor && hiddenFor !== key) hiddenFor = '';
      if (!banner) {
        banner = el('div', 'cl-chrome-banner');
        banner.setAttribute('role', 'status');
        if (deps.dock && deps.form && deps.form.parentNode === deps.dock) deps.dock.insertBefore(banner, deps.form);
        else if (deps.dock) deps.dock.append(banner);
      }
      banner.replaceChildren();
      banner.classList.toggle('busy', v.busy);
      banner.classList.toggle('error', state.status === 'error');
      const sign = v.busy ? icon('loading') : state.status === 'error' || state.noBrowsers ? icon('warning') : icon('globe');
      sign.classList.add('cl-chrome-sign');
      if (v.busy) sign.classList.add('codicon-modifier-spin');
      const text = el('span', 'cl-chrome-text', v.text);
      banner.append(sign, text);
      if (v.action === 'disconnect') {
        const d = button('cl-text-btn cl-chrome-act', WORDS.disconnect, () => op('disconnect'));
        d.setAttribute('aria-label', WORDS.disconnectLabel);
        banner.append(d);
      } else if (v.action === 'setUp') {
        const s = button('cl-text-btn cl-chrome-act', WORDS.setUp, () => openDialog());
        s.setAttribute('aria-label', WORDS.setUpLabel);
        banner.append(s);
      }
      const x = button('cl-icon-btn cl-chrome-close', null, () => {
        if (v.closes === 'disconnect') op('disconnect');
        else { hiddenFor = key; paintBanner(); }
      });
      const label = v.closes === 'disconnect' ? WORDS.disconnectLabel : WORDS.hide;
      x.title = label;
      x.setAttribute('aria-label', label);
      x.append(icon('close'));
      banner.append(x);
    }

    /* ---------- the dialog ---------- */

    function onKey(e) {
      if (e.key === 'Escape' && dialog) { e.preventDefault(); e.stopPropagation(); closeDialog(); }
    }
    function closeDialog() {
      if (!dialog) return;
      dialog.cover.remove();
      dialog = null;
      document.removeEventListener('keydown', onKey, true);
      if (deps.input) deps.input.focus();
    }
    function openDialog() {
      closeDialog();
      const cover = el('div', 'cl-cover');
      const box = el('div', 'cl-dialog-box cl-chrome-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', WORDS.title);
      box.tabIndex = -1;
      const head = el('div', 'cl-dialog-head');
      const x = button('cl-icon-btn', null, closeDialog);
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(Signs.sign('close'));
      head.append(el('h2', 'cl-dialog-title', WORDS.title), x);
      const content = el('div', 'cl-dialog-content');
      content.append(loading());
      box.append(head, content);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) closeDialog(); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      dialog = { cover, box, content, seq: ++seq, info: null, error: '', busy: '', notice: '', settingError: '', installAsked: false, selecting: '' };
      box.focus();
      post({ type: 'claudeChromeDialog', seq: dialog.seq });
    }
    function refill() {
      if (!dialog) return;
      dialog.seq = ++seq;
      post({ type: 'claudeChromeDialog', seq: dialog.seq });
    }
    function drawDialog() {
      if (!dialog) return;
      const v = dialogView(dialog.info, { installAsked: dialog.installAsked });
      const out = [];
      if (dialog.error) { const e = el('div', 'cl-dialog-message warn', dialog.error); e.setAttribute('role', 'alert'); out.push(e); }
      if (!v) {
        if (!dialog.error) out.push(loading());
        dialog.content.replaceChildren(...out);
        return;
      }
      if (v.intro) out.push(el('p', 'cl-help cl-chrome-intro', WORDS.intro));
      if (v.unavailable) {
        const u = el('p', 'cl-dialog-message cl-chrome-unavailable', v.unavailable);
        u.setAttribute('role', 'status');
        out.push(u);
      } else {
        const st = el('section', 'cl-section');
        st.append(el('h3', 'cl-section-title', 'Status'));
        const dl = el('dl', 'cl-rows');
        for (const r of v.status) dl.append(el('dt', 'cl-label', r.label), el('dd', `cl-value${r.good ? ' good' : ' warn'}`, r.value));
        st.append(dl);
        out.push(st);
        const ex = el('section', 'cl-section');
        ex.append(el('h3', 'cl-section-title', 'Extension'));
        const row = el('div', 'cl-chrome-actions');
        for (const b of v.buttons) {
          row.append(button(`cl-action${b.primary ? ' primary' : ''}`, b.label, () => {
            if (b.id === 'install') { dialog.installAsked = true; drawDialog(); }
            link(b.url);
            if (b.id === 'reconnect') setTimeout(refill, 0);
          }));
        }
        ex.append(row);
        if (v.hint) ex.append(el('p', 'cl-help', v.hint));
        if (v.help) ex.append(el('p', 'cl-help', v.help));
        out.push(ex);
      }
      const set = el('section', 'cl-section');
      set.append(el('h3', 'cl-section-title', 'Setting'));
      const sw = el('div', `cl-switch-row${v.setting.locked || dialog.busy === 'setting' ? ' inert' : ''}`);
      const on = v.setting.on;
      const toggle = el('span', `cl-switch${on ? ' on' : ''}${v.setting.locked ? ' locked' : ''}`);
      toggle.setAttribute('role', 'switch');
      toggle.setAttribute('aria-checked', on ? 'true' : 'false');
      toggle.setAttribute('aria-label', WORDS.enabledByDefault);
      const inert = v.setting.locked || !!dialog.busy;
      toggle.setAttribute('aria-disabled', inert ? 'true' : 'false');
      if (dialog.busy === 'setting') toggle.setAttribute('aria-busy', 'true');
      toggle.tabIndex = inert ? -1 : 0;
      const flip = () => { if (!inert) setting(!on); };
      toggle.addEventListener('click', flip);
      toggle.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
      /* While the setting is saved, its label has the ring at the end of its row, as the panel's new look marks it. */
      const label = el('span', 'cl-switch-label', WORDS.enabledByDefault);
      if (dialog.busy === 'setting') label.setAttribute('data-working', '');
      sw.append(label, toggle);
      set.append(sw);
      if (dialog.settingError) { const e = el('div', 'cl-dialog-message warn', dialog.settingError); e.setAttribute('role', 'alert'); set.append(e); }
      if (dialog.notice) { const n = el('div', 'cl-help', dialog.notice); n.setAttribute('role', 'status'); set.append(n); }
      set.append(el('p', 'cl-help', WORDS.settingHelp));
      out.push(set);
      if (v.browsers) {
        const br = el('section', 'cl-section');
        br.append(el('h3', 'cl-section-title', 'Browser'));
        const d = button('cl-action', WORDS.disconnect, () => op('disconnect', {}, true));
        d.setAttribute('aria-label', WORDS.disconnectLabel);
        d.disabled = !!dialog.busy;
        br.append(d);
        if (v.browsers.error) { const e = el('div', 'cl-dialog-message warn', v.browsers.error); e.setAttribute('role', 'alert'); br.append(e); }
        if (v.browsers.line) br.append(el('p', 'cl-help', v.browsers.line));
        if (v.browsers.list.length) {
          const group = el('div', 'cl-options');
          group.setAttribute('role', 'group');
          group.setAttribute('aria-label', 'Browser');
          for (const b of v.browsers.list) {
            const o = button(`cl-option${b.current ? ' current' : ''}`, null, () => { if (!b.current) select(b.deviceId); });
            o.setAttribute('aria-pressed', b.current ? 'true' : 'false');
            o.disabled = !!dialog.busy;
            const words = el('div', 'cl-option-words');
            words.append(el('span', 'cl-option-label', b.name), el('span', 'cl-option-desc', `${b.osPlatform || 'unknown OS'}${dialog.selecting === b.deviceId ? ' · switching…' : ''}`));
            const mark = el('span', 'cl-option-mark');
            if (b.current) mark.append(icon('check'));
            /* The browser being picked has the ring in the place of its check mark, as the panel's new look marks it. */
            else if (dialog.selecting === b.deviceId) mark.setAttribute('data-working', '');
            o.append(words, mark);
            group.append(o);
          }
          br.append(group);
        }
        out.push(br);
      }
      const more = el('a', 'cl-link', WORDS.learn);
      more.href = DOCS;
      more.addEventListener('click', (e) => { e.preventDefault(); link(DOCS); });
      out.push(more);
      dialog.content.replaceChildren(...out);
    }

    /* ---------- changes ---------- */

    const waiting = new Map();
    function op(name, fields = {}, fromDialog = false) {
      const s = ++seq;
      waiting.set(s, { name, fromDialog });
      post({ type: 'claudeChromeOp', seq: s, op: name, ...fields });
      return s;
    }
    function setting(on) {
      if (!dialog) return;
      dialog.busy = 'setting'; dialog.settingError = ''; dialog.notice = '';
      if (dialog.info && dialog.info.dialog) dialog.info = { ...dialog.info, dialog: { ...dialog.info.dialog, enabledByDefault: on } };
      drawDialog();
      op('setting', { on }, true);
    }
    function select(deviceId) {
      if (!dialog) return;
      dialog.busy = 'select'; dialog.selecting = deviceId;
      drawDialog();
      op('select', { deviceId }, true);
    }
    function opDone(m) {
      const w = waiting.get(Number(m.seq));
      if (!w) return;
      waiting.delete(Number(m.seq));
      const error = m.ok ? '' : String((m.error && m.error.message) || m.error || 'Claude Code did not answer.');
      if (!dialog || !w.fromDialog) return;
      dialog.busy = ''; dialog.selecting = '';
      if (w.name === 'setting') {
        if (error) dialog.settingError = `Couldn’t change the setting: ${error}`;
        else if (m.data && m.data.dialog) { dialog.info = m.data; dialog.notice = m.data.pending ? (m.data.notice || WORDS.pending) : ''; }
        drawDialog();
        if (error) refill();
        return;
      }
      if (error) dialog.error = w.name === 'disconnect' ? `Couldn’t disconnect browser: ${error}` : error;
      drawDialog();
      refill();
    }

    post({ type: 'claudeChromeReady' });
    return {
      handles: (type) => TYPES.includes(type),
      onMessage(m) {
        if (!m || typeof m.type !== 'string') return;
        if (m.type === 'claudeChrome') {
          state = m.state && typeof m.state === 'object' ? m.state : null;
          paintBanner();
          if (dialog && dialog.info && dialog.info.dialog && state && dialog.info.dialog.connected !== (state.status === 'connected')) refill();
        } else if (m.type === 'claudeChromeOpen') openDialog();
        else if (m.type === 'claudeChromeDialog') {
          if (!dialog || Number(m.seq) !== dialog.seq) return;
          dialog.error = m.error ? String(m.error) : '';
          if (m.data && m.data.dialog) dialog.info = m.data;
          drawDialog();
        } else if (m.type === 'claudeChromeOpDone') opDone(m);
      },
      /* Whether "+" offers Browse the web. */
      offered: () => !!state && state.offered === true,
      /* Browse the web: @browser at the caret of the message box. */
      insertMention() {
        const box = deps.input;
        if (!box) return;
        const put = withMention(box.value, box.selectionStart, box.selectionEnd);
        box.value = put.text;
        box.setSelectionRange(put.caret, put.caret);
        box.focus();
        box.dispatchEvent(new Event('input'));
      },
      openDialog,
      closeDialog,
      isOpen: () => !!dialog,
    };
  }

  return { create, dialogView, bannerView, browsersLine, withMention, WORDS, DOCS, TYPES };
}));
