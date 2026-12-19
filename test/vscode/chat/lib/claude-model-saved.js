// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a model picked from a Claude Code page's model list goes, for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js) with the profile stand-in-profiles/claude-model-saved.js, which runs on the model of
 * the user settings until one is picked, as Claude Code does. The user settings file is a link to a file elsewhere that
 * only its owner can read and that names Haiku 5.5. The program lists Opus by the profile its Default resolves to, as
 * Claude Code does on Bedrock.
 * A pick is saved the way Claude Code's own panel saves a choice from its model menu, whatever the setting
 * agentTower.chat.rememberModelPerConversation says: it is written as the file's `model` (picking Default removes
 * `model`), the link, its permission bits and the file's other keys stay as they were, and the next new conversation
 * starts on it.
 *   The setting at its default, on: Sonnet picked is kept for its conversation too (the engine keeps it for the
 *     conversation) and is the file's `model`; the next conversation is on Sonnet and its list checks Sonnet.
 *   off: nothing is kept for the conversation; Haiku picked is the file's `model`, then Default picked takes it out;
 *     the next conversation runs the model Default resolves to and its list checks Default, not the Opus row of that
 *     model.
 * The first in a dark theme, the second in a light one. Where the system makes no link (Windows without the right to),
 * the file is a plain one. The setting, the theme, the channel setting and the settings file are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { readModel } = require('./claude-default-label');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-model-saved';
const KEY = 'agentTower.chat.rememberModelPerConversation';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DEFAULT = 'claude/default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';
const HAIKU = 'claude/us.anthropic.claude-haiku-5-5';
/* Listed by the profile Default resolves to (stand-in-profiles/claude-model-saved.js). */
const OPUS = 'claude/global.anthropic.claude-opus-5-5';
const bare = (id) => id.replace(/^claude\//, '');
const OWNER_ONLY = 0o600;

/* t: { page, call, check, shot, until, sleep, folder, root, user }, `user` the window's user data folder. */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const log = path.join(t.root, 'claude-model-saved-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  /* The folder where the Claude Code engine keeps its files for the machine, the same in a window and in the
     conversation host (src/engines/data-dir.js), as the extension resolves it. */
  const engineDir = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower"); return require(require("path").join(e.extensionPath, "src", "engines", "data-dir.js")).dataDirOf("claude");');
  /* The model the engine keeps for conversation `id` (src/engines/claude/choices.js), or undefined. */
  const keptFor = (id) => {
    try { const k = JSON.parse(fs.readFileSync(path.join(engineDir, 'claude-choices.json'), 'utf8'))[id]; return k ? k.model : undefined; } catch (_) { return undefined; }
  };
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  /* Once the window reads `key` as `value`, its listeners, the one that tells the Claude Code engine among them, have had
     the change. */
  const reads = (key, value) => until(async () => ((await call('return vscode.workspace.getConfiguration().get(arg);', key)) === value ? true : null), 10000, 100);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const rememberWas = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', KEY);

  /* The user settings' file, as it was, and the file elsewhere it is made a link to. */
  const configDir = await call('const path = require("path"), os = require("os"); return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");');
  const file = path.join(configDir, 'settings.json');
  let had = null;
  try {
    const st = fs.lstatSync(file);
    had = st.isSymbolicLink() ? { link: fs.readlinkSync(file) } : { text: fs.readFileSync(file, 'utf8'), mode: st.mode & 0o777 };
  } catch (_) { had = null; }
  let others = {};
  try { others = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { others = {}; }
  if (!others || typeof others !== 'object' || Array.isArray(others)) others = {};
  delete others.model;
  const dots = path.join(t.root, 'claude-model-saved-dotfiles');
  fs.mkdirSync(dots, { recursive: true });
  fs.mkdirSync(configDir, { recursive: true });
  const target = path.join(dots, 'claude-settings.json');
  /* Puts `make(name)` in place of the settings file in one step. */
  const replace = (make) => { const s = `${file}.model-saved-${process.pid}`; make(s); fs.renameSync(s, file); };
  fs.writeFileSync(target, JSON.stringify({ ...others, model: bare(HAIKU) }, null, 2) + '\n');
  const bits = process.platform !== 'win32';
  if (bits) fs.chmodSync(target, OWNER_ONLY);
  let linked = false;
  try { replace((s) => fs.symlinkSync(target, s)); linked = true; } catch (_) { linked = false; }
  if (!linked) replace((s) => fs.copyFileSync(target, s));
  const written = linked ? target : file;
  /* The settings file: whether it is still the link to `target`, its permission bits, its model ('' for none), its other
     keys and its words. */
  const saved = () => {
    const d = JSON.parse(fs.readFileSync(written, 'utf8'));
    const rest = { ...d };
    delete rest.model;
    return { link: !linked || (fs.lstatSync(file).isSymbolicLink() && fs.readlinkSync(file) === target), mode: bits ? (fs.statSync(written).mode & 0o777).toString(8) : '600',
      model: typeof d.model === 'string' ? d.model : '', othersKept: JSON.stringify(rest) === JSON.stringify(others), text: fs.readFileSync(written, 'utf8') };
  };
  const kind = linked ? 'the settings file, a link, stays that link with its target only its owner reads' : 'the settings file';

  const open = (name) => common.open(t, name, { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_DEFAULT_LABEL_LOG: log });
  /* The page's model state once `ok` holds for it, or null after 20 s. */
  const when = (c, ok, ms = 20000) => until(async () => { const r = await c.f.evaluate(readModel).catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const openMenu = async (c) => {
    await pointerAway(page, c.f, until);
    await c.f.click('#model');
    return when(c, (r) => r.open && [DEFAULT, OPUS, SONNET, HAIKU].every((id) => r.rows.some((x) => x.id === id)));
  };
  const checked = (r) => (r ? r.rows.filter((x) => x.current).map((x) => x.id) : null);
  /* Picks `id` from the open list, and waits for the program to have moved to it and the button to say `name`. The
     button says it before the engine has done with the pick: what the engine keeps or writes is waited for apart. */
  const pick = async (c, id, name) => {
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
    await until(() => (moved().slice(before).includes(bare(id)) ? true : null), 15000, 200);
    return when(c, (r) => !r.open && r.current === id && r.name === name);
  };
  /* Leaves the list open with the pointer off it, for a picture. */
  const picture = async (c, name, expect) => {
    await pointerAway(page, c.f, until);
    const opts = { features: ['claude-model-saved'], part: common.EDITOR, expect };
    if (name === 'kept') await shot('claude-model-saved-01-kept-dark', opts);
    else await shot('claude-model-saved-02-saved-light', opts);
    await c.f.press('#modelMenu', 'Escape').catch(() => {});
    await when(c, (r) => !r.open, 5000);
  };

  let c = null;
  try {
    // MS1. rememberModelPerConversation at its default, on: a pick is kept for the conversation and saved as the user
    // settings' model.
    await setting('agentTower.chat.rememberModelPerConversation', undefined);
    check(!!await reads(KEY, true), 'agentTower.chat.rememberModelPerConversation is at its default, on', rememberWas);
    await theme(DARK);
    c = await open('model-saved-a');
    if (!c) return;
    const freshA = await when(c, (r) => r.agent === 'Claude Code' && r.current === HAIKU && r.name === 'Haiku 5.5');
    check(!!freshA, 'with the user settings naming Haiku 5.5, a new conversation is on it and its button reads "Haiku 5.5"', freshA || await c.f.evaluate(readModel));
    const listA = await openMenu(c);
    check(JSON.stringify(checked(listA)) === JSON.stringify([HAIKU]), 'and its model list checks Haiku', listA);
    const before = saved();
    const onSonnet = await pick(c, SONNET, 'Sonnet 5.5');
    const keptSonnet = await until(() => (keptFor(c.id) === bare(SONNET) ? true : null), 15000, 200);
    check(!!keptSonnet, 'the engine keeps Sonnet 5.5 for the conversation', { kept: keptFor(c.id), folder: engineDir });
    await until(() => (saved().model === bare(SONNET) ? true : null), 15000, 200);
    const afterKept = saved();
    check(!!onSonnet && afterKept.model === bare(SONNET) && afterKept.othersKept && afterKept.link && afterKept.mode === '600',
      `with rememberModelPerConversation on, Sonnet picked moves the conversation to Sonnet 5.5 and is saved as the user settings' model, us.anthropic.claude-sonnet-5-5, as Claude Code's panel saves a pick: the file's other keys kept and ${kind}`,
      { model: onSonnet, before: before.model, after: afterKept, moved: moved() });
    await c.close();
    c = await open('model-saved-b');
    if (!c) return;
    const freshB = await when(c, (r) => r.current === SONNET && r.name === 'Sonnet 5.5');
    const listB = await openMenu(c);
    check(!!freshB && JSON.stringify(checked(listB)) === JSON.stringify([SONNET]), 'the next new conversation starts on Sonnet 5.5 and its list checks Sonnet', { fresh: freshB, list: listB });
    await picture(c, 'kept', 'A Claude Code chat tab in a dark theme with its model list open over the message box. The list\'s rows are Default, Opus 5.5, Sonnet 5.5 and Haiku 5.5, and only the Sonnet row has the check mark; the others have none. The model button under the box reads "Sonnet 5.5" followed by "Medium" in quieter words. No error line, no other menu.');
    await c.close();
    c = null;

    // MS2. Picks not kept per conversation: each is saved as the user settings' model all the same, and nothing is kept.
    await setting('agentTower.chat.rememberModelPerConversation', false);
    check(!!await reads(KEY, false), 'agentTower.chat.rememberModelPerConversation is turned off', null);
    await theme(LIGHT);
    c = await open('model-saved-c');
    if (!c) return;
    const freshC = await when(c, (r) => r.current === SONNET && r.name === 'Sonnet 5.5');
    check(!!freshC, 'a new conversation is on the settings\' Sonnet 5.5', freshC || await c.f.evaluate(readModel));
    await openMenu(c);
    const haiku = await pick(c, HAIKU, 'Haiku 5.5');
    await until(() => (saved().model === bare(HAIKU) ? true : null), 15000, 200);
    const afterHaiku = saved();
    check(!!haiku && afterHaiku.model === bare(HAIKU) && afterHaiku.othersKept && afterHaiku.link && afterHaiku.mode === '600' && keptFor(c.id) === undefined,
      `with rememberModelPerConversation off, picking Haiku saves us.anthropic.claude-haiku-5-5 as the user settings' model and keeps nothing for the conversation, with the file's other keys kept and ${kind}`,
      { model: haiku, file: afterHaiku, kept: keptFor(c.id) });
    await openMenu(c);
    const back = await pick(c, DEFAULT, 'Opus 5.5');
    await until(() => (saved().model === '' ? true : null), 15000, 200);
    const afterDefault = saved();
    check(!!back && afterDefault.model === '' && !/"model"/.test(afterDefault.text) && afterDefault.othersKept && afterDefault.link && afterDefault.mode === '600',
      `and Default picked takes model out of the user settings, the other keys kept and ${kind}`, { model: back, file: afterDefault });
    await c.close();
    c = await open('model-saved-d');
    if (!c) return;
    const freshD = await when(c, (r) => r.current === OPUS && r.name === 'Opus 5.5');
    const listD = await openMenu(c);
    check(!!freshD && JSON.stringify(checked(listD)) === JSON.stringify([DEFAULT]),
      'the next new conversation runs the model Default resolves to, its button reading "Opus 5.5", and its list checks Default, not the Opus row of that model', { fresh: freshD, list: listD });
    await picture(c, 'saved', 'A Claude Code chat tab in a light theme with its model list open over the message box. The list\'s rows are Default, Opus 5.5, Sonnet 5.5 and Haiku 5.5 with the Effort row under them, and only the Default row has the check mark; the Opus 5.5 row, Sonnet and Haiku have none. The model button under the box reads "Opus 5.5" followed by "Medium" in quieter words, not "Haiku 5.5" and not "Default". No error line, no other menu.');
  } finally {
    if (c) await c.close().catch(() => {});
    await setting('agentTower.chat.rememberModelPerConversation', rememberWas === undefined ? undefined : rememberWas).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    try {
      if (had && had.link) replace((s) => fs.symlinkSync(had.link, s));
      else if (had) replace((s) => fs.writeFileSync(s, had.text, { mode: had.mode }));
      else fs.unlinkSync(file);
    } catch (e) { check(false, 'the user settings\' file is put back as it was', String((e && e.message) || e)); }
  }
}

module.exports = { run };
