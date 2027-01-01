// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Codex conversation's model and first message, for test/vscode/chat/run.js (step cx-modelstart), against the
 * stand-in app-server (test/fake-codex-app-server.js with test/fake-codex/cxmodelfix.js), each case a channel of its own
 * as the only Codex channel; New Codex Conversation opens each page in a tab. As Codex's composer starts a new chat
 * (openai.chatgpt 26.1215), except that the pill shows a model Codex does not list under its own name, where Codex
 * says Custom:
 *
 *   custom     config.toml's gpt-test on a provider of its own, which model/list does not have: the pill reads
 *              "gpt-test Light" (the default model's default effort), marked custom, and its hover names the model;
 *              the first message starts the thread on gpt-test and the turn runs at low effort; Codex's warning that
 *              gpt-test has no metadata shows as one orange toast in Codex's words, after a second message too
 *   picked     5.5 picked from the model list of a new conversation's page: saved in config.toml, so the next new
 *              conversation's page names 5.5
 *   bedrock    openai.gpt-oss-120b-1:0 whole; and a Bedrock name too long for the pill, cut short at 200px with an
 *              ellipsis, the effort still after it on the pill, and its hover giving the whole name
 *   apikey     the openai provider with an API key: config.toml's model stays, the turn running at low effort
 *   resume     a conversation of Codex's own on gpt-test, opened again: "gpt-test High", where Codex says Custom
 *   held       configRequirements/read, then permissionProfile/list, unanswered, on the openai provider with an API key
 *              (without one a page in a tab is Codex's sign-in page): the send button is Codex's spinner with its
 *              hover "Loading…", a message sent stays in the box and no thread starts; once Codex answers, the message
 *              goes by itself, the thread starts and the box is empty
 *   no config  config/read unanswered: no page that names the list's default appears; after Codex's 60 seconds a
 *              notification says to try again, and a retry once Codex answers gives a page that names gpt-test
 *   home       the chat sidebar's home page, which the sidebar shows while New Conversation starts Codex and its new
 *              conversation's page could not be made, here as Codex does not answer config/read in its 60 seconds;
 *              answered then, the home page's model button names the Bedrock name too long for the pill as the pill
 *              does where Codex's home page says Custom: cut short at 200px with an ellipsis inside the message box, the
 *              effort after it, the row keeping the room the button takes, and the hover naming it whole; the page
 *              New Codex Conversation opens then has the same words, and the home page's send button and its message
 *              box's edge with the focus in it have that page's colours, a Codex page's green
 *
 * Pictures: the cut-short name with its hover, the page holding its first message back, and the home page's button
 * with its hover. The channel and engine settings go back as they were, the tabs close, and the secondary side bar is
 * left shown or closed as it was found, at its width.
 */
const fs = require('fs');
const { readJsonLines } = require('../../../lib/jsonl');
const os = require('os');
const path = require('path');
const { sideLeftAsFound } = require('./editor-room');
const { ownTabsClosed } = require('./own-tabs');
const { seenAt } = require('./pointer-away');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRA = path.join(ROOT, 'test', 'fake-codex', 'cxmodelfix.js');
const BEDROCK = 'openai.gpt-oss-120b-1:0';
const LONG = 'us.anthropic.claude-sonnet-4-5-20250929-v1:0';
const OLD_THREAD = '01a2ffff-0000-7000-8000-000000000001';
const READING_WORDS = 'Loading\u2026';
const METADATA = (model) => `Model metadata for \`${model}\` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.`;
const EDITOR = '#workbench\\.parts\\.editor';
const AUX = '#workbench\\.parts\\.auxiliarybar';
/* The secondary side bar's width for the home page: room for the toolbar's row with the model's cut-short name and its
   effort beside the approval mode and IDE context, as a side bar dragged wider gives it. */
const SIDE_HOME = 620;

/* Reads the page's conversation, whether Codex's sign-in page shows over it, the model pill (its words, whether its
   name is cut short and how wide it is, where the effort is), the send button and the box, and the user's messages in
   the log. */
function readStart() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const m = document.getElementById('model');
  const name = m && m.querySelector('.model-name');
  const eff = m && m.querySelector('.model-effort');
  const send = document.getElementById('send');
  const arrow = send && send.querySelector('.codicon-arrow-up');
  const r = (e) => (e ? e.getBoundingClientRect() : null);
  return { agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '', status: document.body.dataset.status || '',
    signingIn: document.body.classList.contains('cx-signing-in'),
    state: m ? m.dataset.cxModelState || '' : '', name: text(name), effort: text(eff), own: !!name && name.dataset.cxOwn !== undefined,
    nameWidth: name ? name.clientWidth : 0, nameFull: name ? name.scrollWidth : 0, overflow: name ? getComputedStyle(name).textOverflow : '',
    effortIn: !!eff && !!m && r(eff).width > 0 && r(eff).right <= r(m).right + 0.5 && r(eff).left >= r(name).right - 0.5,
    send: send ? { reading: send.dataset.cxReading !== undefined, title: send.title || '', busy: send.getAttribute('aria-busy') || '',
      spinner: !!send.querySelector('.cx-send-reading.codicon-loading'), arrow: !!arrow && getComputedStyle(arrow).display !== 'none' } : null,
    box: (document.getElementById('input') || {}).value || '',
    users: [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].map(text) };
}
/* Records each toast that shows over the page from now on, as { level, text }, in window.__cxToasts. Toasts go after a
   few seconds. */
function watchToasts() {
  window.__cxToasts = [];
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) {
      if (n.nodeType === 1 && n.classList.contains('cx-toast')) {
        window.__cxToasts.push({ level: [...n.classList].filter((c) => c !== 'cx-toast').join(' '), text: (n.querySelector('.cx-toast-text') || {}).textContent || '' });
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
  return true;
}
/* Reads from the chat sidebar's home page whether it is Codex's, its model button (hidden, its words shown or only its
   icon, its aria-label, the model's name, whether that name is marked custom and is cut short, the effort and whether
   it shows on the button after the name, the button inside the message box), the width of the hidden copy that holds
   the button's place in the row, and the hover box's text. */
function readHome() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const b = document.getElementById('homeModel');
  const form = document.getElementById('home');
  const words = b && b.querySelector('.home-words');
  const name = b && b.querySelector('.home-model-name');
  const eff = b && b.querySelector('.home-model-effort');
  const copy = document.querySelector('#homeModelFit .home-fit-size');
  const r = (e) => e.getBoundingClientRect();
  const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && r(e).width > 0;
  return { codex: !!form && form.classList.contains('codex'), hidden: !b || b.hidden, label: b ? b.getAttribute('aria-label') || '' : '',
    words: shown(words), name: text(name), effort: text(eff), own: !!name && name.dataset.cxOwn !== undefined,
    nameWidth: name ? name.clientWidth : 0, nameFull: name ? name.scrollWidth : 0, overflow: name ? getComputedStyle(name).textOverflow : '',
    effortIn: shown(eff) && !!name && r(eff).right <= r(b).right + 0.5 && r(eff).left >= r(name).right - 0.5,
    inBox: !!b && !!form && r(b).left >= r(form).left - 0.5 && r(b).right <= r(form).right + 0.5,
    width: b ? Math.round(r(b).width) : 0, copyWidth: copy ? Math.round(r(copy).width) : 0,
    tip: [...document.querySelectorAll('.home-tip')].map(text).join(' | ') };
}
/* In `f`, a home page or a conversation's page whose message box is `input` (a selector) and whose send button and form
   have the ids `send` and `box`: whether its body says Codex; its send button's fill and arrow colour as when there are
   words to send (while the box is empty, a conversation's page marks the button empty); the form's edge with the focus put in the
   box, '' when the focus does not reach it; and the theme's own button and focus colours, as the page's root draws them
   outside its body. `until` is the run's polling helper. */
const readLook = async (until, f, input, send, box) => {
  await f.focus(input).catch(() => {});
  const look = () => f.evaluate(([sendId, boxId]) => {
    const b = document.getElementById(sendId), form = document.getElementById(boxId);
    if (!b || !form) return null;
    const empty = b.classList.contains('empty');
    b.classList.remove('empty');
    const cs = getComputedStyle(b), fill = cs.backgroundColor, ink = cs.color;
    b.classList.toggle('empty', empty);
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;width:0;height:0;background:var(--vscode-button-background);color:var(--vscode-focusBorder)';
    document.documentElement.appendChild(probe);
    const themeFill = getComputedStyle(probe).backgroundColor, themeFocus = getComputedStyle(probe).color;
    probe.remove();
    const focused = form.matches(':focus-within');
    return { agent: document.body.dataset.agent || '', fill, ink, focused, edge: focused ? getComputedStyle(form).borderTopColor : '', themeFill, themeFocus };
  }, [send, box]).catch(() => null);
  return (await until(async () => { const x = await look(); return x && x.focused ? x : null; }, 5000)) || look();
};
/* The words of the hover box on the page, '' for none. */
const readTip = () => [...document.querySelectorAll('.cx-tip')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-modelstart-'));
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  const engineWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat").inspect("engine"); return i && i.globalValue !== undefined ? i.globalValue : null;').catch(() => null);
  const clearAll = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  let n = 0;
  /* A separate channel for each case, with the stand-in's state, the requests it leaves unanswered at first, and a
     log. */
  const useCase = async (name, state, hold = []) => {
    n += 1;
    const log = path.join(dir, `${n}-${name}.jsonl`);
    const holdFile = path.join(dir, `${n}-${name}.hold`);
    fs.writeFileSync(log, '');
    fs.writeFileSync(holdFile, hold.join('\n'));
    await clearAll();
    await setting('agentTower.chat.codex.channels', [{ name: `Model start ${n}`, program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: EXTRA, FAKE_CODEX_LOG: log, FAKE_CXMF_STATE: JSON.stringify(state), FAKE_CXMF_HOLD: holdFile } }]);
    await sleep(500);
    const sent = (method) => (fs.existsSync(log) ? readJsonLines(log) : [])
      .filter((r) => r.method === method).map((r) => r.params || {});
    return { sent, release: () => fs.writeFileSync(holdFile, '') };
  };
  /* The conversations the window's chat tabs name, as the window takes them: a tab handed over to the conversation its
     first message started names that one. A case's page is the one of the conversation its New Codex Conversation
     opened, the one the tabs did not name before it (`before`, taken as the case opens it): another Codex page in the
     window, of a step before or of the sidebar, is never read for it. */
  const tabConversations = () => ext('return api.test.tabConversations();').then((x) => (Array.isArray(x) ? x : []), () => []);
  let before = [];
  const caseFrame = async (ms) => {
    const id = (await tabConversations()).find((x) => !before.includes(x));
    return id ? frameWith(page, 'body[data-agent="Codex"] #input', ms, id) : null;
  };
  /* Waits for New Codex Conversation's page to name a model and an effort on its pill and returns the page as { f, r };
     null if that takes over `ms`. */
  const openNew = async (ms = 45000) => {
    before = await tabConversations();
    await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    return until(async () => {
      const f = await caseFrame(2000);
      const r = f ? await f.evaluate(readStart).catch(() => null) : null;
      return r && r.status && r.name && r.effort && r.state !== 'loading' && r.name !== 'Loading models…' ? { f, r } : null;
    }, ms);
  };
  const openOld = async (id) => {
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
    return until(async () => {
      const f = await frameWith(page, '#input', 2000, id);
      const r = f ? await f.evaluate(readStart).catch(() => null) : null;
      return r && r.agent === 'Codex' && r.name && r.state !== 'loading' && r.effort ? { f, r } : null;
    }, 45000);
  };
  const hover = async (f) => {
    await f.evaluate(() => { const m = document.getElementById('model'); if (m) m.dispatchEvent(new MouseEvent('mouseenter')); }).catch(() => {});
    const words = await until(() => f.evaluate(readTip).catch(() => ''), 5000);
    await f.evaluate(() => { const m = document.getElementById('model'); if (m) m.dispatchEvent(new MouseEvent('mouseleave')); }).catch(() => {});
    return words || '';
  };
  const sendFrom = async (f, words) => {
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
  };
  /* The conversation the first message started, once its page shows `words` among the user's messages. */
  const sentShown = (words, ms = 30000) => until(async () => {
    const f = await caseFrame(2000);
    const r = f ? await f.evaluate(readStart).catch(() => null) : null;
    return r && r.users.some((u) => u.includes(words)) ? { f, r } : null;
  }, ms);

  try {
    // C. A custom provider, on a model that model/list does not return.
    {
      const c = await useCase('custom', { config: { model: 'gpt-test', model_provider: 'local' } });
      const p = await openNew();
      if (check(!!p, 'cx-modelstart: custom: New Codex Conversation opens a Codex page')) {
        check(p.r.name === 'gpt-test' && p.r.effort === 'Light' && p.r.own,
          'cx-modelstart: custom: the pill shows config.toml\'s unlisted model under its own name, at the default model\'s default effort ("gpt-test Light"), not Custom', p.r);
        const tip = await hover(p.f);
        check(tip.includes('gpt-test'), 'cx-modelstart: custom: its hover names the model', tip);
        await p.f.evaluate(watchToasts).catch(() => false);
        await sendFrom(p.f, 'Custom provider first message');
        const went = await until(() => c.sent('turn/start').length > 0, 30000);
        const start = c.sent('thread/start').pop() || {};
        const turn = c.sent('turn/start').pop() || {};
        check(!!went && start.model === 'gpt-test' && turn.model === 'gpt-test' && turn.effort === 'low',
          'cx-modelstart: custom: the first message starts the thread on gpt-test, and the turn runs at low effort', { start: { model: start.model }, turn: { model: turn.model, effort: turn.effort } });
        const first = await sentShown('Custom provider first message');
        const replied = (n) => until(async () => {
          const f = await caseFrame(2000);
          const r = f ? await f.evaluate(() => ({ status: document.body.dataset.status || '', replies: document.querySelectorAll('#log .msg.reply').length })).catch(() => null) : null;
          return r && r.status === 'idle' && r.replies >= n ? { f, r } : null;
        }, 30000);
        const one = first ? await replied(1) : null;
        if (one) {
          await sendFrom(one.f, 'Custom provider second message');
          await until(() => c.sent('turn/start').length > 1, 30000);
          const two = await replied(2);
          const toasts = two ? await two.f.evaluate(() => window.__cxToasts || null).catch(() => null) : null;
          const warned = (toasts || []).filter((x) => x.text.includes('Model metadata for'));
          check(warned.length === 1 && warned[0].text === METADATA('gpt-test') && /\bwarning\b/.test(warned[0].level),
            'cx-modelstart: custom: gpt-test\'s missing metadata shows as one warning toast in Codex\'s words, and a second message adds none', { toasts, turns: c.sent('turn/start').length });
        } else check(false, 'cx-modelstart: custom: the first message is answered', first && first.r);
      }
    }

    // B. Bedrock's names: one whole, one too long for the pill.
    {
      const c = await useCase('bedrock', { config: { model: BEDROCK, model_provider: 'bedrock' } });
      const p = await openNew();
      if (check(!!p, 'cx-modelstart: bedrock: New Codex Conversation opens a Codex page')) {
        check(p.r.name === BEDROCK && p.r.effort === 'Light' && p.r.nameFull <= p.r.nameWidth + 1, `cx-modelstart: bedrock: the pill reads "${BEDROCK} Light", the name whole`, p.r);
        await sendFrom(p.f, 'Bedrock first message');
        await until(() => c.sent('turn/start').length > 0, 30000);
        const turn = c.sent('turn/start').pop() || {};
        check(turn.model === BEDROCK && turn.effort === 'low', 'cx-modelstart: bedrock: the turn goes to that model at low effort', { model: turn.model, effort: turn.effort });
      }
      await useCase('bedrock-long', { config: { model: LONG, model_provider: 'bedrock' } });
      const q = await openNew();
      if (check(!!q, 'cx-modelstart: bedrock-long: New Codex Conversation opens a Codex page')) {
        check(q.r.name === LONG && q.r.own && q.r.nameWidth <= 200 && q.r.nameFull > q.r.nameWidth && q.r.overflow === 'ellipsis' && q.r.effort === 'Light' && q.r.effortIn,
          'cx-modelstart: bedrock-long: a name too long for the pill is cut short at 200px with an ellipsis', q.r);
        const tip = await hover(q.f);
        check(tip.includes(LONG), 'cx-modelstart: bedrock-long: the hover shows the whole name', tip);
        await q.f.evaluate(() => { const m = document.getElementById('model'); if (m) m.dispatchEvent(new MouseEvent('mouseenter')); }).catch(() => {});
        await until(() => q.f.evaluate(readTip).catch(() => ''), 5000);
        await shot('cx-modelstart-1-long-name', { features: ['codex new chat model'], part: EDITOR, settle: 0,
          expect: `A new Codex conversation's page is open in a tab, with an empty message box. On the box's toolbar the model pill reads the start of "${LONG}" cut short with an ellipsis, then "Light" in a dimmer colour right after it; the pill does not overlap the buttons beside it. Over the pill a hover box gives the whole name, "${LONG}", above Codex's "Select model" with its key.` });
        await q.f.evaluate(() => { const m = document.getElementById('model'); if (m) m.dispatchEvent(new MouseEvent('mouseleave')); }).catch(() => {});
      }
    }

    // P. A model picked on a new conversation's page, then used by the next one.
    {
      const c = await useCase('picked', { config: { model: 'gpt-test', model_provider: 'local' } });
      const p = await openNew();
      if (check(!!p, 'cx-modelstart: picked: New Codex Conversation opens a Codex page')) {
        await p.f.click('#model', { timeout: 5000 }).catch(() => {});
        const rowShown = await until(() => p.f.evaluate(() => [...document.querySelectorAll('#modelMenu .model-list .model-row')].some((r) => (r.querySelector('.menu-name') || r).textContent.trim() === '5.5')).catch(() => false), 10000);
        await p.f.evaluate(() => { const r = [...document.querySelectorAll('#modelMenu .model-list .model-row')].find((x) => (x.querySelector('.menu-name') || x).textContent.trim() === '5.5'); if (r) r.click(); }).catch(() => {});
        const saved = await until(() => c.sent('config/batchWrite').find((w) => (w.edits || []).some((e) => e.keyPath === 'model' && e.value === 'gpt-5.5')) || null, 15000);
        check(!!rowShown && !!saved, 'cx-modelstart: picked: 5.5 picked from the model list is saved in config.toml for new conversations', { rowShown, writes: c.sent('config/batchWrite') });
        await page.keyboard.press('Escape').catch(() => {});
        await clearAll();
        const q = await openNew();
        check(!!q && q.r.name === '5.5' && !q.r.own, 'cx-modelstart: picked: the next new conversation\'s page names 5.5, not config.toml\'s model before the pick', q && q.r);
      }
    }

    // A. The openai provider with an API key.
    {
      const c = await useCase('apikey', { config: { model: 'gpt-test', model_provider: 'openai' }, account: 'apikey' });
      const p = await openNew();
      if (check(!!p, 'cx-modelstart: apikey: New Codex Conversation opens a Codex page')) {
        check(p.r.name === 'gpt-test' && p.r.effort === 'Light', 'cx-modelstart: apikey: with an API key config.toml\'s model stays ("gpt-test Light")', p.r);
        await sendFrom(p.f, 'API key first message');
        await until(() => c.sent('turn/start').length > 0, 30000);
        const turn = c.sent('turn/start').pop() || {};
        check(turn.model === 'gpt-test' && turn.effort === 'low', 'cx-modelstart: apikey: the turn runs on gpt-test at low effort', { model: turn.model, effort: turn.effort });
      }
    }

    // R. Reopening one of Codex's own conversations, on a model Codex does not list.
    {
      await useCase('resume', { config: {} });
      const p = await openOld(OLD_THREAD);
      check(!!p && p.r.name === 'gpt-test' && p.r.effort === 'High' && p.r.own,
        'cx-modelstart: resume: a reopened conversation on a model Codex does not list shows that model\'s own name ("gpt-test High"), not Custom', p && p.r);
    }

    // H. The first message.
    for (const method of ['configRequirements/read', 'permissionProfile/list']) {
      const tag = method === 'configRequirements/read' ? 'requirements' : 'profiles';
      const c = await useCase(`held-${tag}`, { config: { model: 'gpt-5.5' }, account: 'apikey' }, [method]);
      const p = await openNew();
      if (!check(!!p, `cx-modelstart: held ${tag}: New Codex Conversation opens a Codex page while Codex has not answered ${method}`)) { c.release(); continue; }
      const reading = await until(async () => { const r = await p.f.evaluate(readStart).catch(() => null); return r && r.send && r.send.reading ? r : null; }, 15000);
      check(!!reading && reading.send.spinner && !reading.send.arrow && reading.send.title === READING_WORDS && reading.send.busy === 'true',
        `cx-modelstart: held ${tag}: the send button shows Codex's spinner, its hover "${READING_WORDS}"`, reading || await p.f.evaluate(readStart).catch(() => null));
      const words = `Held ${tag}: sent at once`;
      await sendFrom(p.f, words);
      const held = await p.f.evaluate(readStart).catch(() => null);
      check(!!held && held.box === words && !held.users.some((u) => u.includes(words)) && c.sent('thread/start').length === 0,
        `cx-modelstart: held ${tag}: a message sent meanwhile stays in the box: it is not in the log and no thread starts`, { held, starts: c.sent('thread/start').length });
      if (tag === 'requirements') {
        await page.mouse.move(2, 450);
        await shot('cx-modelstart-2-held', { features: ['codex new chat first message held'], part: EDITOR, settle: 0,
          expect: `A new Codex conversation's page is open in a tab. The message box holds the words "${words}"; the log above it shows no user message. The send button at the box's bottom right shows Codex's turning spinner instead of the arrow. The model pill reads "5.5 Medium".` });
      }
      c.release();
      const went = await until(() => c.sent('turn/start').length > 0, 30000);
      const shown = await sentShown(words);
      const after = shown ? shown.r : null;
      check(!!went && !!after && after.box === '' && after.send && !after.send.reading && c.sent('thread/start').length === 1,
        `cx-modelstart: held ${tag}: once Codex answers, the message is sent with no further click, its thread starts, and the box is empty`, { after, starts: c.sent('thread/start').length, turns: c.sent('turn/start').length });
    }

    // N. config/read unanswered.
    {
      const c = await useCase('no-config', { config: { model: 'gpt-test', model_provider: 'local' } }, ['config/read']);
      const asked = Date.now();
      before = await tabConversations();
      await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
      const said = await until(async () => {
        const all = await notices(page);
        return all.find((x) => /did not give its settings for this folder/.test(x)) || null;
      }, 90000);
      const named = await (async () => { const f = await caseFrame(1000); return f ? f.evaluate(readStart).catch(() => null) : null; })();
      check(!!said && /Try again\./.test(said) && !(named && named.name),
        'cx-modelstart: no config: while Codex does not answer config/read no page names a model, and when Codex misses its deadline a notification says to try again',
        { said, named, notices: await notices(page), seconds: Math.round((Date.now() - asked) / 1000), starts: c.sent('thread/start').length });
      c.release();
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      const p = await openNew();
      check(!!p && p.r.name === 'gpt-test' && p.r.effort === 'Light', 'cx-modelstart: no config: tried again once Codex answers, the page names config.toml\'s model ("gpt-test Light")', p && p.r);
    }

    // S. The chat sidebar's home page, shown when no page could be made for the new conversation.
    {
      const where = await ext('return api.test.sidebar();').catch(() => null);
      if (check(!!where && where.viewId === 'agentTower.chat.sidebarSecondary', 'cx-modelstart: home: the chat view is in the secondary side bar', where)) {
        const c = await useCase('home', { config: { model: LONG, model_provider: 'bedrock' }, account: 'apikey' }, ['config/read']);
        /* The frame that has `selector`, picked by its webview's position: the one over the side bar. */
        const inSide = (selector, ms) => until(async () => {
          const area = await page.locator(AUX).first().boundingBox().catch(() => null);
          if (!area) return null;
          for (const fr of page.frames()) {
            try {
              if (!(await fr.$(selector))) continue;
              let top = fr;
              while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
              const el = top.parentFrame() ? await top.frameElement() : null;
              const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
              if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
            } catch (_) { /* detached */ }
          }
          return null;
        }, ms);
        const auxWidth = () => page.evaluate(() => { const e = document.getElementById('workbench.parts.auxiliarybar'); return e ? Math.round(e.getBoundingClientRect().width) : 0; });
        const widthTo = async (want) => {
          for (let i = 0; i < 4; i++) {
            const edge = await page.evaluate(() => {
              const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
              const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
                .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
              return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
            }).catch(() => null);
            if (!edge) return 0;
            if (Math.abs(edge.width - want) < 1) break;
            await page.mouse.move(edge.x, edge.y);
            await page.mouse.down();
            await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
            await page.mouse.up();
            await until(async () => (Math.abs((await auxWidth()) - want) < 1) || null, 3000, 100);
          }
          return auxWidth();
        };
        await ext('return api.test.sidebar().current ? vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation") : true;').catch(() => {});
        /* Switch to another agent first, so the sidebar drops any page it made for Codex earlier, then back to
           Codex. */
        await setting('agentTower.chat.engine', 'opencode');
        await setting('agentTower.chat.engine', 'codex');
        await call('return vscode.commands.executeCommand(arg + ".focus");', where.viewId).catch(() => {});
        const asked = Date.now();
        /* Codex is asked for config.toml once the sidebar makes Codex's page for its empty view; the home page comes when
           Codex has not answered that within its 60 seconds. */
        const reading = await until(() => c.sent('config/read').length > 0 || null, 30000);
        const home = reading ? await inSide('#homeModelFit', 120000) : null;
        const side = await ext('return api.test.sidebar();').catch(() => null);
        check(!!home && !(side && side.standby),
          'cx-modelstart: home: while Codex does not answer config/read the sidebar makes no new conversation\'s page, and shows its home page once Codex\'s 60 seconds are over',
          { reading: !!reading, sidebar: side, seconds: Math.round((Date.now() - asked) / 1000), reads: c.sent('config/read').length });
        c.release();
        if (home) {
          const widthWas = await auxWidth();
          try {
            const wide = await widthTo(SIDE_HOME);
            check(Math.abs(wide - SIDE_HOME) <= 1, `cx-modelstart: home: the secondary side bar is dragged to ${SIDE_HOME} pixels`, wide);
            const r = await until(async () => {
              const x = await home.evaluate(readHome).catch(() => null);
              return x && x.codex && !x.hidden && x.words && x.name && x.effort ? x : null;
            }, 30000);
            const now = r || await home.evaluate(readHome).catch(() => null);
            check(!!r && r.name === LONG && r.own && r.effort === 'Light' && r.label === `${LONG} Light`,
              'cx-modelstart: home: once Codex answers, the home page\'s model button shows config.toml\'s unlisted model under its own name, at the default model\'s default effort, not Custom', now);
            check(!!r && r.nameWidth <= 200 && r.nameFull > r.nameWidth && r.overflow === 'ellipsis' && r.effortIn && r.inBox && Math.abs(r.width - r.copyWidth) <= 1,
              'cx-modelstart: home: the long name is cut short at 200px with an ellipsis and followed by the effort, the button sits inside the message box, and the row keeps room for it', now);
            /* The pointer onto the page first, where none of its controls is under it: left over the box's buttons, by
               a step before or where the side bar needed no dragging, a button that moves under it as the page lays out
               has a mouseleave, which ends the hover's delay (codex-home.js hover). In from the page's left edge, which
               the side bar's sash takes; moved there once the page has it under the pointer. */
            const bareAt = async () => {
              const el = await home.frameElement().catch(() => null);
              const box = el && await el.boundingBox().catch(() => null);
              const at = box && await home.evaluate(() => {
                const bare = (e) => !!e && !e.closest('button, a, input, textarea, select, [role="button"]');
                for (const h of [0.2, 0.35, 0.5, 0.1]) {
                  const p = [24, Math.round(innerHeight * h)];
                  if (bare(document.elementFromPoint(p[0], p[1]))) return { p, w: innerWidth, h: innerHeight };
                }
                return null;
              }).catch(() => null);
              if (!at) return { seen: false, box };
              await page.mouse.move(box.x + at.p[0] * box.width / at.w, box.y + at.p[1] * box.height / at.h);
              const seen = !!(await until(async () => (await home.evaluate(seenAt, at.p).catch(() => false)) || null, 3000, 50));
              const hovered = seen ? [] : await home.evaluate(() => [...document.querySelectorAll(':hover')].map((e) => e.id || e.tagName.toLowerCase()).slice(-3)).catch(() => null);
              return { seen, at: at.p, box, hovered };
            };
            const bare = await bareAt();
            check(bare.seen, 'cx-modelstart: home: the pointer is on the page, off its controls, before the model button is hovered', bare);
            /* The document the pointer comes onto is marked, so that a page drawn again meanwhile is told apart. */
            const mark = `hover-${Date.now()}`;
            await home.evaluate((m) => { window.__cxHoverMark = m; const b = document.getElementById('homeModel'); if (b) b.dispatchEvent(new MouseEvent('mouseenter')); }, mark).catch(() => {});
            const tip = await until(async () => { const x = await home.evaluate(readHome).catch(() => null); return x && x.tip ? x.tip : null; }, 5000);
            /* With no hover: whether the page is still the one marked, and whether its hover was drawn at all (codex-home.js
               showTip leaves data-home-tip-id on the button once it has drawn one). */
            const noTip = tip ? null : await home.evaluate((m) => {
              const b = document.getElementById('homeModel');
              const a = document.activeElement;
              return { sameDocument: window.__cxHoverMark === m, tipDrawn: !!b && b.dataset.homeTipId !== undefined, describedBy: b ? b.getAttribute('aria-describedby') || '' : null,
                hidden: !b || b.hidden, rects: b ? b.getClientRects().length : 0, visibility: document.visibilityState, focused: document.hasFocus(),
                active: a ? a.id || a.tagName.toLowerCase() : '', hovered: [...document.querySelectorAll(':hover')].map((e) => e.id || e.tagName.toLowerCase()).slice(-3) };
            }, mark).catch((e) => ({ error: String(e && e.message).slice(0, 160) }));
            check(!!tip && tip.startsWith(LONG) && /Select (model|effort)/.test(tip), 'cx-modelstart: home: the button\'s hover starts with the whole name, followed by Codex\'s words', tip || noTip);
            await shot('cx-modelstart-3-home', { features: ['codex new chat model'], part: AUX, settle: 0,
              expect: `The secondary side bar shows Agent Tower Chat's home page, its Codex message box at the bottom with the placeholder "Do anything". On the box's toolbar the model button reads the start of "${LONG}" cut short with an ellipsis, then "Light" right after it, inside the box, not overlapping the buttons beside it or the round send button. Over or under the button a hover box gives the whole name, "${LONG}" (on one line, or broken after a hyphen), above Codex's "Select model" or "Select effort" with its key Ctrl+Shift+M.` });
            await home.evaluate(() => { const b = document.getElementById('homeModel'); if (b) b.dispatchEvent(new MouseEvent('mouseleave')); }).catch(() => {});
            const homeLook = await readLook(until, home, '#homeInput', 'start', 'home');
            const p = await openNew();
            check(!!p && !!r && `${p.r.name} ${p.r.effort}` === r.label,
              'cx-modelstart: home: the page New Codex Conversation opens then names the model with the words the home page\'s button has', { home: r && r.label, page: p && p.r });
            const pageLook = p ? await readLook(until, p.f, '#input', 'send', 'composer') : null;
            check(!!homeLook && !!pageLook && homeLook.agent === 'Codex' && homeLook.fill === pageLook.fill && homeLook.ink === pageLook.ink && homeLook.fill !== homeLook.themeFill,
              'cx-modelstart: home: the send button on Codex\'s home page has the same fill and arrow colour as a Codex conversation\'s', { home: homeLook, page: pageLook });
            check(!!homeLook && !!pageLook && homeLook.edge !== '' && homeLook.edge === pageLook.edge && homeLook.edge !== homeLook.themeFocus,
              'cx-modelstart: home: the focused message box has the same edge on Codex\'s home page as on a conversation page', { home: homeLook, page: pageLook });
          } finally {
            if (widthWas) await widthTo(widthWas);
          }
        }
      }
    }
  } finally {
    await clearAll();
    await setting('agentTower.chat.engine', engineWas).catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

/* However the step ends, each tab it opened is closed by its id, and the step checks that it closed (lib/own-tabs.js). */
module.exports = { run: sideLeftAsFound(ownTabsClosed(run)), readStart, readHome };
