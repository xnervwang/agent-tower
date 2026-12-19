// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Learn Claude Code on a Claude Code conversation's empty page, as the Claude Code panel's checklist: five things to try,
 * each ticked once the conversation does it (an edit, a message about selected code, rules in CLAUDE.md, a mode that
 * asks less, a plan) or by hand, with Show me for what it is about and prompts to start with; Finish onboarding once
 * all are done, and Hide onboarding. agentTower.chat.hideOnboarding hides it. What is done, and whether it was hidden,
 * is kept in the page's storage under the names the permission place uses (agent-tower-claude-…).
 *
 * The page loads this file as window.Learn before chat.js, which calls mount() on a Claude Code page and tells it of
 * the calls and messages it draws (noteCall, noteSent, noteMode). doneBy(), the milestones and their words are the
 * logic, for the tests.
 *
 * It shows only where Claude Code's panel shows it by default: for the claude.ai account the program keeps, while the
 * program sends analytics; not with Amazon Bedrock, Google Vertex AI, Microsoft Foundry, an API key or a token. The
 * engine says which (src/engines/claude/account.js onboardingOf) in the `onboarding` of the Account and usage dialog's
 * data, which gate() asks the page's host for (chat/src/host/claude-extras.js 'claudeDialog' { kind: 'usage' }) and
 * asks again when the program's options or the sign-in card change. The panel shows it as soon as it knows how the
 * program signs in, without waiting for get_usage; so the gate goes by what the host gives while it asks the program
 * again (state 'loading'), which says the sign-in the engine already holds, and then by the answer, the later of the two
 * deciding. Until the host has said either, the checklist is not shown.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Learn = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const DONE_KEY = 'agent-tower-claude-onboarding-completed';
  const HIDDEN_KEY = 'agent-tower-claude-onboarding-dismissed';
  const DOCS = 'https://github.com/xnervwang/agent-tower#readme';
  const FEEDBACK = 'https://github.com/xnervwang/agent-tower/issues';

  /* In the Claude Code panel's words. */
  const MILESTONES = Object.freeze([
    { id: 'write-code', title: 'Prompt Claude to write code', description: '',
      suggestions: ['Update or create a helpful README', 'Write a test for a recent change', 'Explore the codebase and suggest a change', 'Just create a sample file'],
      footer: 'In Manual mode, Claude asks for approval before each edit.' },
    { id: 'highlight-code', title: 'Highlight code and ask for edits',
      description: "Claude knows which file you're viewing, and can see what's selected. Highlight code in the editor, then prompt Claude to edit it.",
      suggestions: ['What does this code do?', 'Does this look right?', 'Can you refactor this into smaller pieces?'] },
    { id: 'claude-rules', title: 'Give Claude rules to remember',
      description: "Create a CLAUDE.md file and add permanent instructions for Claude. Every time you prompt Claude, it'll receive these instructions. Include rules for how to interact, coding norms, and details about your project.",
      suggestions: ['Explore this codebase and document it in CLAUDE.md', 'In CLAUDE.md, remember that I always prefer...'] },
    { id: 'auto-accept', title: 'Choose how much Claude asks',
      description: 'Open the mode menu and choose Accept edits. Shift+Tab in the message box switches modes too. Then send a prompt and watch Claude edit without stopping.',
      suggestions: [] },
    { id: 'plan-mode', title: 'Use Plan mode for complex changes',
      description: 'Open the mode menu and choose Plan. Shift+Tab in the message box switches modes too. Claude then writes a detailed plan before it edits any code.',
      suggestions: [] },
  ]);
  const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit']);

  /* The milestones a call (a tool item of the page) does once it has ended well: an edit, one of CLAUDE.md, a plan. */
  function doneBy(item) {
    if (!item || item.kind !== 'tool' || item.state !== 'done') return [];
    if (EDIT_TOOLS.has(item.name)) {
      const file = String((item.file && item.file.path) || (item.change && item.change.path) || '');
      return /(^|[\\/])CLAUDE\.md$/i.test(file) ? ['write-code', 'claude-rules'] : ['write-code'];
    }
    return item.name === 'ExitPlanMode' ? ['plan-mode'] : [];
  }
  /* The milestone a permission mode chosen does: one that asks less than Manual. */
  const doneByMode = (mode) => (mode === 'acceptEdits' || mode === 'auto' ? ['auto-accept'] : []);

  /* The number gate() asks under: no dialog of the page's uses it, as theirs count up from 1, so none of them takes the
     answer for its own. */
  const GATE_SEQ = -1;
  /* The page's messages after which how the program signs in may have changed. */
  const RECHECK = Object.freeze(['options', 'claudeSignIn', 'reset']);
  /* Whether the Account and usage dialog's data says the checklist is shown. */
  const offeredBy = (data) => !!data && typeof data === 'object' && data.onboarding === true;

  /*
   * Whether the checklist is shown for the page's conversation, kept from the host's answers: `post(m)` sends the page's
   * host a message, `listen(fn)` has fn hear each message the host sends. Returns { now(), onChange(fn) }.
   */
  function gate({ post, listen }) {
    let offered = false;
    const fns = new Set();
    const ask = () => { try { post({ type: 'claudeDialog', kind: 'usage', seq: GATE_SEQ }); } catch (_) { /* the page is going */ } };
    listen((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'claudeDialog' && m.kind === 'usage' && Number(m.seq) === GATE_SEQ) {
        /* What the host gives while it asks the program again (state 'loading') and its answer are worked out from the
           same sign-in, so that the second changes nothing unless the sign-in changed in between; a checklist drawn
           is not drawn again for the same answer. */
        const now = offeredBy(m.data);
        if (now === offered) return;
        offered = now;
        for (const fn of [...fns]) { try { fn(); } catch (_) { /* the listener's own */ } }
      } else if (RECHECK.includes(m.type)) ask();
    });
    ask();
    return { now: () => offered, onChange: (fn) => { if (typeof fn === 'function') fns.add(fn); } };
  }

  function read(store, key, fallback) {
    try { const v = store.getItem(key); return v == null ? fallback : v; } catch (_) { return fallback; }
  }
  function doneIn(store) {
    try { const list = JSON.parse(read(store, DONE_KEY, '[]')); return Array.isArray(list) ? list.filter((x) => MILESTONES.some((m) => m.id === x)) : []; } catch (_) { return []; }
  }

  /*
   * Draws the checklist into `box` (the empty page's) and keeps it: `deps` gives el(tag, cls, text), icon(name),
   * store (localStorage), hidden() (the setting), since (when the page started: earlier calls, which a reload draws
   * again, do not count), put(text) (a prompt into the message box) and open(url); `offered`, optional, is gate()'s
   * answer, without which the checklist is shown.
   */
  function mount(box, deps) {
    const { el, icon, store, put, open } = deps;
    const offered = deps.offered && typeof deps.offered.now === 'function' ? deps.offered : null;
    let shown = '';
    const done = () => doneIn(store);
    const setDone = (list) => { try { store.setItem(DONE_KEY, JSON.stringify(list)); } catch (_) { /* no storage */ } paint(); };
    const mark = (ids) => {
      if (read(store, HIDDEN_KEY, '') === 'true') return;
      const had = done();
      const more = ids.filter((id) => !had.includes(id));
      if (more.length) setDone([...had, ...more]);
    };
    function paint() {
      const list = done();
      const off = deps.hidden() || read(store, HIDDEN_KEY, '') === 'true' || (offered !== null && offered.now() !== true);
      box.hidden = off;
      box.replaceChildren();
      if (off) return;
      const head = el('div', 'learn-head');
      head.append(icon('mortar-board'), el('span', 'learn-title', 'Learn Claude Code'));
      box.append(head);
      const next = (MILESTONES.find((m) => !list.includes(m.id)) || {}).id;
      for (const m of MILESTONES) {
        const row = el('div', `learn-row${list.includes(m.id) ? ' done' : ''}${m.id === next ? ' next' : ''}`);
        const tick = el('input', 'learn-tick');
        tick.type = 'checkbox';
        tick.checked = list.includes(m.id);
        tick.setAttribute('aria-label', m.title);
        tick.addEventListener('change', () => setDone(tick.checked ? [...done(), m.id] : done().filter((x) => x !== m.id)));
        const show = el('button', 'learn-show', 'Show me');
        show.type = 'button';
        show.setAttribute('aria-label', `Show me: ${m.title}`);
        show.setAttribute('aria-expanded', shown === m.id ? 'true' : 'false');
        show.addEventListener('click', () => { shown = shown === m.id ? '' : m.id; paint(); });
        row.append(tick, el('span', 'learn-text', m.title), show);
        box.append(row);
        if (shown !== m.id) continue;
        const more = el('div', 'learn-more');
        if (m.description) more.append(el('p', 'learn-desc', m.description));
        for (const s of m.suggestions) {
          const b = el('button', 'learn-try', s);
          b.type = 'button';
          b.addEventListener('click', () => put(s));
          more.append(b);
        }
        if (m.footer) more.append(el('p', 'learn-foot', m.footer));
        box.append(more);
      }
      if (list.length === MILESTONES.length) {
        const fin = el('button', 'primary learn-finish', 'Finish onboarding');
        fin.type = 'button';
        fin.addEventListener('click', hide);
        box.append(fin);
      }
      const foot = el('div', 'learn-links');
      const link = (text, url) => { const a = el('button', 'learn-link', text); a.type = 'button'; a.addEventListener('click', () => open(url)); return a; };
      const off2 = el('button', 'learn-link', 'Hide onboarding');
      off2.type = 'button';
      off2.addEventListener('click', hide);
      foot.append(link('Docs', DOCS), el('span', 'learn-sep', '·'), link('Feedback', FEEDBACK), ...(list.length === MILESTONES.length ? [] : [el('span', 'learn-sep', '·'), off2]));
      box.append(foot);
    }
    function hide() {
      try { store.setItem(HIDDEN_KEY, 'true'); } catch (_) { /* no storage */ }
      paint();
    }
    if (offered && typeof offered.onChange === 'function') offered.onChange(() => paint());
    paint();
    return {
      paint,
      noteCall: (item) => { if (item && Number(item.doneAt) >= (Number(deps.since) || 0)) mark(doneBy(item)); },
      noteSent: (withSelection) => { if (withSelection) mark(['highlight-code']); },
      noteMode: (mode) => mark(doneByMode(mode)),
    };
  }

  return { MILESTONES, doneBy, doneByMode, doneIn, mount, gate, offeredBy, GATE_SEQ, RECHECK, DONE_KEY, HIDDEN_KEY, DOCS, FEEDBACK };
}));
