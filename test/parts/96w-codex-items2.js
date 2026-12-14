// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * More of what a Codex conversation's timeline gives the page, against the stand-in app-server with
 * test/fake-codex/items2.js where the engine is driven:
 *
 *   - an image generation's image, as Codex's own page shows it: the file Codex saved it to, else the image the item
 *     carries inline, as a data URL; and a failed one's reason in Codex's words, live and replayed;
 *   - a turn's hook runs: a run that blocked says why (the hook's feedback), each row names its event as Codex does
 *     (PreToolUse, Stop), the runs' output comes whole in the row's detail, and the turn's end lists every run that
 *     finished in it, quiet ones too, as Codex's own page keeps them for its Hook stats;
 *   - a message of the user's that another client sent into the open conversation comes live, and the conversation's
 *     own message does not come twice;
 *   - a new conversation's model_context_window is the one the setting gives the model config.toml names, which is
 *     the model Codex runs it with, when model/list marks another as its default.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const mapper = require(path.join(dir, 'mapper.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'items2.js');
  const F = require(extra);
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const log = path.join(tmp('codex-items2-log'), 'requests.jsonl');
  const fs = require('fs');
  const sent = (method) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
    .filter((r) => r.method === method).map((r) => r.params);

  await section('an image generation, replayed', async () => {
    const turn = { id: 't1', status: 'completed', startedAt: 1797000000, completedAt: 1797000010, items: [
      { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Draw it', text_elements: [] }] },
      { type: 'imageGeneration', id: 'g1', status: 'completed', revisedPrompt: 'A bar chart', result: '', savedPath: F.IMAGE_FILE },
      { type: 'imageGeneration', id: 'g2', status: 'completed', revisedPrompt: 'A pie chart', result: F.JPEG_DATA },
      { type: 'imageGeneration', id: 'g3', status: 'completed', revisedPrompt: 'A PNG', result: `data:image/png;base64,iVBORw0KGgo=` },
      { type: 'imageGeneration', id: 'g4', status: 'failed', revisedPrompt: 'A line chart', result: '' },
      { type: 'imageGeneration', id: 'g5', status: 'failed', revisedPrompt: 'Another', result: '', failure: { type: 'usageLimitExceeded', limitId: 'images', resetsAt: null } },
    ] };
    const evs = mapper.historyEvents({ id: 'th', cwd: '/w', turns: [turn] });
    const res = (id) => evs.find((e) => e.type === 'toolResult' && e.id === id) || {};
    eq([res('g1').content, res('g1').display], [F.IMAGE_FILE, { image: { path: F.IMAGE_FILE } }],
      'one Codex saved to a file names the file, as the page draws it now, and gives it as the image');
    eq(res('g2').display, { image: { url: `data:image/jpeg;base64,${F.JPEG_DATA}` } }, 'one Codex gives only inline is a data URL of its own kind');
    eq(res('g3').display, { image: { url: 'data:image/png;base64,iVBORw0KGgo=' } }, 'one that is a data URL already stays one');
    eq([res('g4').content, res('g4').isError, res('g4').display], ['Image generation failed', true, undefined], 'a failed one says so in Codex\'s words and has no image');
    eq([res('g5').content, res('g5').isError], ['You’ve reached your image creation limit. Try again later', true], 'one the image limit stopped says so');
    const call = evs.find((e) => e.type === 'toolCall' && e.id === 'g2') || {};
    eq([call.name, call.input], ['imageGeneration', { prompt: 'A pie chart' }], 'the call is named imageGeneration with the prompt Codex used');
  });

  const { createEngine } = require(path.join(dir, 'index.js'));
  const settings = { contextWindow: { 'gpt-other': 200000 } };
  const engine = createEngine({ log: () => {}, storageDir: tmp('codex-items2-storage'), codexSettings: () => settings,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_ITEMS2_MODEL: 'gpt-other' } }] });
  const live = async (text) => {
    const conv = await engine.createSession('/w');
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.send(text);
    await wait(20);
    conv.dispose();
    return evs;
  };
  try {
    await section('a new conversation\'s window', async () => {
      await live('foreign');
      const start = sent('thread/start').slice(-1)[0] || {};
      eq(start.config && start.config.model_context_window, 200000,
        'the setting\'s window for the model config.toml names, which model/list does not mark as its default');
    });

    await section('a message another client sent into the turn', async () => {
      const evs = await live('foreign');
      const users = evs.filter((e) => e.type === 'userMessage').map((e) => [e.text, !!e.synthetic]);
      eq(users, [['foreign', false], ['Also check the totals.', false]], 'it comes as the user\'s message, after the conversation\'s own, which comes once');
      const other = evs.find((e) => e.type === 'userMessage' && e.text === 'Also check the totals.') || {};
      eq(other.messageId, 'u-other', 'with the id Codex gave it');
    });

    await section('image generations, live', async () => {
      const evs = await live('images');
      const started = evs.filter((e) => e.type === 'toolCall' && e.name === 'imageGeneration').map((e) => e.id);
      eq(started, ['ig_saved', 'ig_inline', 'ig_limit'], 'each starts as an imageGeneration call');
      const res = (id) => evs.find((e) => e.type === 'toolResult' && e.id === id) || {};
      eq([res('ig_saved').display, res('ig_inline').display], [{ image: { path: F.IMAGE_FILE } }, { image: { url: `data:image/jpeg;base64,${F.JPEG_DATA}` } }],
        'the saved one gives its file and the inline one its data, as replayed');
      eq([res('ig_limit').content, res('ig_limit').isError], ['You’ve reached your image creation limit. Try again later', true], 'the stopped one says why');
    });

    await section('a turn\'s hook runs', async () => {
      const evs = await live('hooks');
      const rows = evs.filter((e) => e.type === 'other' && e.kind === 'hook/completed');
      eq(rows.map((r) => [r.title, r.status]), [
        ['PreToolUse hook blocked: Pushing is not allowed from this demo project.', 'failed'],
        ['PostToolUse hook: The build cache is older than a day; run make clean.', 'done'],
        ['Stop hook failed: hook exited with code 127', 'failed'],
      ], 'a blocked run says why, each names its event as Codex does, and a run that only adds context has no row');
      const blocked = rows[0] || {};
      eq([blocked.text, blocked.detail && blocked.detail.entries, blocked.detail && blocked.detail.eventName],
        ['feedback: Pushing is not allowed from this demo project.', [{ kind: 'feedback', text: 'Pushing is not allowed from this demo project.' }], 'preToolUse'],
        'its text and detail carry the hook\'s output whole');
      const end = evs.find((e) => e.type === 'turnEnd') || {};
      eq((end.hookRuns || []).map((r) => [r.eventName, r.status, r.entries.length]), [
        ['userPromptSubmit', 'completed', 1], ['preToolUse', 'blocked', 1], ['preToolUse', 'completed', 0], ['postToolUse', 'completed', 1], ['stop', 'failed', 1]],
      'the turn\'s end lists every run that finished in it, in order');
      const first = (end.hookRuns || [])[0] || {};
      eq([first.source, first.statusMessage, first.entries], ['user', null, [{ kind: 'context', text: 'The project uses Python 3.12.' }]], 'each with its source, its status message and its output');
    });
  } finally {
    await engine.dispose();
  }
};
