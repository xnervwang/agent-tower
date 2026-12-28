// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning over a Claude Code page's message box that a variable such as DISABLE_PROMPT_CACHING turns prompt
 * caching off, as Claude Code's panel shows it (src/engines/claude/program-notes.js cachingOffOf(), extras.js
 * promptCachingOff, chat/src/host/claude-extras.js, chat/src/host/claude-notice-kept.js, chat/media/claude-banners.js):
 * the program's informational message with the tag prompt_caching_off or prompt_caching_partly_off is no line in the
 * conversation but a warning with its words, above the other banners; × (Don't show again) keeps that tag's warning away
 * for good on this computer, and a new program takes the warning away until it says so again. The messages are shaped
 * like those of Claude Code 2.1.354; the words in them are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, wait, root }) => {
  const block = async (name, fn) => {
    try { await fn(); } catch (e) { bad(`${name}: threw ${String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')}`); }
  };
  const OFF = 'Prompt caching is off, so requests can be slower and cost more. Example words for DISABLE_PROMPT_CACHING.';
  const SOME = 'Prompt caching is off for some models. Example words for DISABLE_PROMPT_CACHING_OPUS.';
  const info = (tag, content, level = 'warning') => ({ type: 'system', subtype: 'informational', tag, content, level, uuid: `u-${tag}`, timestamp: '2026-12-20T10:00:00.000Z' });

  /* ── the engine reads the program's word ── */
  await block('the engine reads the program\'s word', async () => {
    const N = require(path.join(root, 'src', 'engines', 'claude', 'program-notes.js'));
    const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
    eq([N.cachingOffOf(info('prompt_caching_off', ` ${OFF}\u202e `)), N.cachingOffOf(info('prompt_caching_partly_off', SOME)), N.cachingOffOf(info('brass_thimble', OFF)),
      N.cachingOffOf(info('prompt_caching_off', '  '))],
    [{ tag: 'prompt_caching_off', text: `${OFF}\\u202E` }, { tag: 'prompt_caching_partly_off', text: SOME }, null, null],
    'engine: the message with either tag is read as its tag and words, its bidirectional controls written out; another tag or no words is not');
    eq([M.noticeLine(info('prompt_caching_off', OFF)), M.noticeLine(info('prompt_caching_partly_off', SOME)), !!M.noticeLine(info('other_tag', OFF))], [null, null, true],
      'engine: the message that prompt caching is off is no line in the conversation, live or read again from the transcript; another warning still is');
  });

  /* ── the conversation keeps it until another program starts ── */
  await block('the conversation keeps it until another program starts', async () => {
    const X = require(path.join(root, 'src', 'engines', 'claude', 'extras.js'));
    const ex = X.createExtras({});
    const evs = [];
    const c = { id: '00000000-0000-4000-8000-00000000c0f1', cwd: '/w', status: 'idle', channel: () => 'Default', emitOwn: (ev) => evs.push(ev) };
    const wired = ex.wire(() => c);
    ex.attach(c);
    const proto = () => ({ closed: false, handle() {}, request: async () => ({}) });
    wired.onProtocol(proto());
    const before = c.promptCachingOff();
    wired.onMessage(info('prompt_caching_off', OFF));
    wired.onMessage(info('prompt_caching_off', OFF));
    const held = c.promptCachingOff();
    wired.onProtocol(proto());
    const after = c.promptCachingOff();
    wired.onProtocol(proto());
    eq([before, held, after, evs.filter((e) => e.type === 'promptCachingOff'), X.FIELDS.includes('promptCachingOff'), c.remoteFields.includes('promptCachingOff')],
      [null, { tag: 'prompt_caching_off', text: OFF }, null, [{ type: 'promptCachingOff', tag: 'prompt_caching_off', text: OFF }, { type: 'promptCachingOff', tag: '', text: '' }], true, true],
      'engine: the warning is told once and kept for a page that opens later, a window\'s copy included; the next program takes it away once');
  });

  /* ── the host passes it on and keeps one closed for good ── */
  await block('the host passes it on and keeps one closed for good', async () => {
    const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
    const K = require(path.join(root, 'chat', 'src', 'host', 'claude-notice-kept.js'));
    const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
    const file = path.join(tmp('caching-kept'), K.FILE);
    const make = (off) => {
      const vscode = createFakeVscode();
      const posted = [];
      const conv = { id: 'conv-cache', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [],
        promptCachingOff: () => off };
      const x = X.createClaudeExtras({ vscode, conversation: conv, engine: () => null, post: (m) => posted.push(m), noticeFile: file, limitFile: path.join(tmp('caching-limits'), 'l.json') });
      return { x, posted, said: () => posted.filter((m) => m.type === 'claudeCachingOff').map(({ type, ...rest }) => rest) };
    };
    const opened = make({ tag: 'prompt_caching_off', text: OFF });
    opened.x.onMessage({ type: 'claudeReady' });
    opened.x.onEvent({ type: 'promptCachingOff', tag: 'prompt_caching_partly_off', text: SOME });
    opened.x.onMessage({ type: 'claudeCachingOffClosed', tag: 'prompt_caching_partly_off' });
    opened.x.onMessage({ type: 'claudeCachingOffClosed', tag: 'not_a_tag' });
    opened.x.onEvent({ type: 'promptCachingOff', tag: '', text: '' });
    const quiet = make(null);
    quiet.x.onMessage({ type: 'claudeReady' });
    await wait(10);
    eq([opened.said(), quiet.said(), K.closedTags(file), JSON.parse(fs.readFileSync(file, 'utf8')).closed.not_a_tag],
      [[{ tag: 'prompt_caching_off', text: OFF, closed: [] }, { tag: 'prompt_caching_partly_off', text: SOME, closed: [] }, { tag: '', text: '', closed: ['prompt_caching_partly_off'] }], [], ['prompt_caching_partly_off'], undefined],
      'host: the page hears the warning as it opens and as the program says it, with the tags closed here; one closed is kept by its tag, and nothing else is');
    opened.x.dispose();
    quiet.x.dispose();
  });

  /* ── the page draws it ── */
  await block('the page draws it', async () => {
    const B = require(path.join(root, 'chat', 'media', 'claude-banners.js'));
    const { Doc } = require(path.join(root, 'chat', 'test', 'ui', 'home-dom.js'));
    const doc = new Doc();
    const saved = global.document;
    global.document = doc;
    try {
      const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
      const icon = (name) => el('i', `codicon codicon-${name}`);
      const dock = el('div', 'dock');
      const form = el('form', 'composer');
      form.append(el('textarea', 'box'));
      dock.append(form);
      doc.body.append(dock);
      const closed = [];
      const bn = B.create({ el, icon, dock, form, now: () => Date.parse('2026-12-20T10:00:00.000Z'), closeNotice: (t) => closed.push(t), busy: () => false, quiet: () => true, family: () => 'opus' });
      const bar = () => doc.querySelector('.cl-caching-banner');
      const flat = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : null);
      bn.onMessage({ type: 'claudeLimit', info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.8, resetsAt: Math.round(Date.parse('2026-12-20T12:00:00.000Z') / 1000) },
        windows: null, signIn: 'claudeAi', plan: 'pro' });
      bn.onMessage({ type: 'claudeCachingOff', tag: 'prompt_caching_off', text: OFF, closed: [] });
      const x = bar() && bar().querySelector('.cl-banner-close');
      const shown = [flat(bar()), !!(bar() && bar().querySelector('.codicon-warning')), x && x.getAttribute('aria-label'), form.children.map((k) => k.className.split(' ')[0]),
        bar() && bar().getAttribute('role')];
      if (x) x.click();
      const gone = [bar(), closed.slice()];
      bn.onMessage({ type: 'claudeCachingOff', tag: 'prompt_caching_off', text: OFF, closed: [] });
      const kept = bar();
      bn.onMessage({ type: 'claudeCachingOff', tag: 'prompt_caching_partly_off', text: SOME, closed: [] });
      const other = flat(bar());
      bn.onMessage({ type: 'claudeCachingOff', tag: '', text: '', closed: [] });
      const ended = bar();
      bn.onMessage({ type: 'claudeCachingOff', tag: 'prompt_caching_partly_off', text: SOME, closed: ['prompt_caching_partly_off'] });
      eq([shown, gone, kept, other, ended, bar()],
        [[OFF, true, 'Don\u2019t show again', ['cl-notice-banner', 'cl-limit-banner', 'box'], 'status'], [null, ['prompt_caching_off']], null, SOME, null, null],
        'page: the warning shows the program\'s words with a warning sign above the usage banner; × (Don\'t show again) closes it for good by its tag, the other tag still shows, a new program takes it away, and one closed here before stays away');
      eq(B.cachingView({ tag: 'prompt_caching_off', text: OFF }, new Set()), { tag: 'prompt_caching_off', words: OFF, tooltip: 'Don\u2019t show again' }, 'page: the warning\'s view');
    } finally {
      global.document = saved;
    }
  });
};
