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
 * A pick is saved the way Claude Code's own panel saves a choice from its model menu, and kept for its conversation:
 * it is written as the file's `model` (picking Default removes `model`), the link, its permission bits and the file's
 * other keys stay as they were, and the next new conversation starts on it.
 *   MS1: picking Sonnet keeps it for the conversation (the engine keeps it there) and makes it the file's `model`; the
 *     next conversation is on Sonnet and its list checks Sonnet.
 *   MS2: Haiku picked is kept and is the file's `model`, then Default picked takes it out and is kept as Default; the
 *     next conversation runs the model Default resolves to and its list checks Default, not the Opus row of that model.
 *   MS3: with the file naming Haiku again, as after another conversation's pick, each earlier conversation opens again
 *     with its own: the one of MS1 on Sonnet, the one of MS2 on Default. A conversation Agent Tower kept nothing for
 *     opens on its transcript's last reply's model, Sonnet, and its page says that no effort was kept for it; one with
 *     no reply either opens on the file's Haiku, Claude Code's own default, and its page says both.
 * The first two in a dark theme, the others in a light one. Where the system makes no link (Windows without the right
 * to), the file is a plain one. The theme, the channel setting and the settings file are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { readModel } = require('./claude-default-label');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-model-saved';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DEFAULT = 'claude/default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';
const HAIKU = 'claude/us.anthropic.claude-haiku-5-5';
/* Listed by the profile Default resolves to (stand-in-profiles/claude-model-saved.js). */
const OPUS = 'claude/global.anthropic.claude-opus-5-5';
const bare = (id) => id.replace(/^claude\//, '');
const OWNER_ONLY = 0o600;

/* Made-up ids of two conversations Agent Tower has kept nothing for (MS3). */
const OWN_E = 'c0ffee00-5a1b-4c2d-8e3f-a1b2c3d4e5e1';
const OWN_F = 'c0ffee00-5a1b-4c2d-8e3f-a1b2c3d4e5f2';
/* What a page says as such a conversation opens (src/engines/start-choice.js openNoteText). */
const NO_MODEL = "No model was kept for this conversation, so it opens on Claude Code's default model.";
const NO_EFFORT = "No effort was kept for this conversation, so it opens at Claude Code's default effort for its model.";

/* A transcript of conversation `id` in folder `cwd`, in the Claude Code project folder `dir`: a message, then a reply
   on each model of `models`, as the program writes them. */
function writeTranscript(dir, id, cwd, models) {
  let parent = null, n = 0;
  const at = Date.now() - 3600000;
  const rec = (o) => {
    const uuid = `00000000-9999-4999-8999-${String(++n).padStart(12, '0')}`;
    const line = { parentUuid: parent, isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd, sessionId: id, version: '2.1.347', gitBranch: 'HEAD',
      ...o, uuid, timestamp: new Date(at + n * 4000).toISOString() };
    parent = uuid;
    return JSON.stringify(line);
  };
  const lines = [rec({ type: 'user', message: { role: 'user', content: 'Before' }, permissionMode: 'default', promptSource: 'sdk' })];
  for (const model of models) {
    lines.push(rec({ type: 'assistant', message: { id: `own-${n}`, model, role: 'assistant', stop_reason: 'end_turn', type: 'message',
      usage: { input_tokens: 10, output_tokens: 2 }, content: [{ type: 'text', text: 'Yes.' }] } }));
  }
  fs.writeFileSync(path.join(dir, `${id}.jsonl`), `${lines.join('\n')}\n`);
}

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
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');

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
    // MS1. A pick is kept for the conversation and saved as the user settings' model.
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
      `Sonnet picked moves the conversation to Sonnet 5.5 and is saved as the user settings' model, us.anthropic.claude-sonnet-5-5, as Claude Code's panel saves a pick: the file's other keys kept and ${kind}`,
      { model: onSonnet, before: before.model, after: afterKept, moved: moved() });
    const idA = c.id;
    await c.close();
    c = await open('model-saved-b');
    if (!c) return;
    const freshB = await when(c, (r) => r.current === SONNET && r.name === 'Sonnet 5.5');
    const listB = await openMenu(c);
    check(!!freshB && JSON.stringify(checked(listB)) === JSON.stringify([SONNET]), 'the next new conversation starts on Sonnet 5.5 and its list checks Sonnet', { fresh: freshB, list: listB });
    await picture(c, 'kept', 'A Claude Code chat tab in a dark theme with its model list open over the message box. The list\'s rows are Default, Opus 5.5, Sonnet 5.5 and Haiku 5.5, and only the Sonnet row has the check mark; the others have none. The model button under the box reads "Sonnet 5.5" followed by "Medium" in quieter words. No error line, no other menu.');
    await c.close();
    c = null;

    // MS2. Each pick is saved as the user settings' model and kept for the conversation, Default as Default.
    await theme(LIGHT);
    c = await open('model-saved-c');
    if (!c) return;
    const freshC = await when(c, (r) => r.current === SONNET && r.name === 'Sonnet 5.5');
    check(!!freshC, 'a new conversation is on the settings\' Sonnet 5.5', freshC || await c.f.evaluate(readModel));
    await openMenu(c);
    const haiku = await pick(c, HAIKU, 'Haiku 5.5');
    await until(() => (saved().model === bare(HAIKU) ? true : null), 15000, 200);
    const afterHaiku = saved();
    const keptHaiku = await until(() => (keptFor(c.id) === bare(HAIKU) ? true : null), 15000, 200);
    check(!!haiku && afterHaiku.model === bare(HAIKU) && afterHaiku.othersKept && afterHaiku.link && afterHaiku.mode === '600' && !!keptHaiku,
      `picking Haiku saves us.anthropic.claude-haiku-5-5 as the user settings' model and keeps it for the conversation, with the file's other keys kept and ${kind}`,
      { model: haiku, file: afterHaiku, kept: keptFor(c.id) });
    await openMenu(c);
    const back = await pick(c, DEFAULT, 'Opus 5.5');
    await until(() => (saved().model === '' ? true : null), 15000, 200);
    const afterDefault = saved();
    const keptDefault = await until(() => (keptFor(c.id) === '' ? true : null), 15000, 200);
    check(!!back && afterDefault.model === '' && !/"model"/.test(afterDefault.text) && afterDefault.othersKept && afterDefault.link && afterDefault.mode === '600' && !!keptDefault,
      `and Default picked takes model out of the user settings, the other keys kept and ${kind}, and is kept for the conversation as Default`, { model: back, file: afterDefault, kept: keptFor(c.id) });
    const idC = c.id;
    await c.close();
    c = await open('model-saved-d');
    if (!c) return;
    const freshD = await when(c, (r) => r.current === OPUS && r.name === 'Opus 5.5');
    const listD = await openMenu(c);
    check(!!freshD && JSON.stringify(checked(listD)) === JSON.stringify([DEFAULT]),
      'the next new conversation runs the model Default resolves to, its button reading "Opus 5.5", and its list checks Default, not the Opus row of that model', { fresh: freshD, list: listD });
    await picture(c, 'saved', 'A Claude Code chat tab in a light theme with its model list open over the message box. The list\'s rows are Default, Opus 5.5, Sonnet 5.5 and Haiku 5.5 with the Effort row under them, and only the Default row has the check mark; the Opus 5.5 row, Sonnet and Haiku have none. The model button under the box reads "Opus 5.5" followed by "Medium" in quieter words, not "Haiku 5.5" and not "Default". No error line, no other menu.');

    // MS3. Another conversation's pick saved since: each earlier conversation opens again with its own model, and one
    // Agent Tower kept nothing for with its transcript's, its page saying what it had none of.
    fs.writeFileSync(written, JSON.stringify({ ...others, model: bare(HAIKU) }, null, 2) + '\n');
    const projects = path.join(configDir, 'projects', String(t.folder).replace(/[^a-zA-Z0-9]/g, '-'));
    fs.mkdirSync(projects, { recursive: true });
    writeTranscript(projects, OWN_E, t.folder, [bare(SONNET)]);
    writeTranscript(projects, OWN_F, t.folder, []);
    const again = async (id) => {
      await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', id).catch(() => false);
      const f = await until(async () => {
        for (const fr of page.frames()) { try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready */ } }
        return null;
      }, 30000, 300);
      return f ? { id, f } : null;
    };
    const shut = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
    const said = (x) => x.f.evaluate(() => { const l = document.getElementById('log'); return l ? l.textContent.replace(/\s+/g, ' ') : ''; }).catch(() => '');
    const a = await again(idA);
    const onA = a ? await when(a, (r) => r.current === SONNET && r.name === 'Sonnet 5.5') : null;
    check(!!onA, 'with the user settings naming Haiku since, the conversation Sonnet was picked in opens again on Sonnet 5.5', a ? await a.f.evaluate(readModel).catch(() => null) : 'no page');
    await shut(idA);
    const cc = await again(idC);
    const onC = cc ? await when(cc, (r) => r.current === DEFAULT && r.name === 'Opus 5.5') : null;
    const listC = onC ? await openMenu(cc) : null;
    check(!!onC && JSON.stringify(checked(listC)) === JSON.stringify([DEFAULT]),
      'and the one Default was picked in opens on what Default resolves to, its list checking Default, not on the settings\' Haiku', { model: cc ? await cc.f.evaluate(readModel).catch(() => null) : 'no page', list: listC });
    if (listC) { await cc.f.press('#modelMenu', 'Escape').catch(() => {}); await when(cc, (r) => !r.open, 5000); }
    await shut(idC);
    const e = await again(OWN_E);
    const onE = e ? await when(e, (r) => r.current === SONNET && r.name === 'Sonnet 5.5') : null;
    const lineE = e ? await until(async () => { const w = await said(e); return w.includes(NO_EFFORT) && w.indexOf(NO_EFFORT) > w.lastIndexOf('Yes.') ? true : null; }, 15000, 300) : null;
    check(!!onE && !!lineE, `a conversation Agent Tower kept nothing for opens on its transcript's last reply's model, Sonnet 5.5, not the settings' Haiku, and its page says "${NO_EFFORT}" after its history`,
      { model: e ? await e.f.evaluate(readModel).catch(() => null) : 'no page', said: e ? (await said(e)).slice(-400) : '' });
    if (e) {
      await shot('claude-model-saved-03-own-light', { features: ['claude-model-saved'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a light theme with an earlier conversation: the message "Before" and the reply "Yes.", then a grey line "${NO_EFFORT}". The model button under the box reads "Sonnet 5.5", not "Haiku 5.5". No error line, no menu.` });
    }
    await shut(OWN_E);
    const g = await again(OWN_F);
    const onF = g ? await when(g, (r) => r.current === HAIKU && r.name === 'Haiku 5.5') : null;
    const linesF = g ? await until(async () => { const w = await said(g); return w.includes(NO_MODEL) && w.includes(NO_EFFORT) ? true : null; }, 15000, 300) : null;
    check(!!onF && !!linesF, `one with no reply either opens on the settings' Haiku 5.5, Claude Code's own default, and its page says "${NO_MODEL}" and "${NO_EFFORT}"`,
      { model: g ? await g.f.evaluate(readModel).catch(() => null) : 'no page', said: g ? (await said(g)).slice(-400) : '' });
    await shut(OWN_F);
  } finally {
    if (c) await c.close().catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    try {
      if (had && had.link) replace((s) => fs.symlinkSync(had.link, s));
      else if (had) replace((s) => fs.writeFileSync(s, had.text, { mode: had.mode }));
      else fs.unlinkSync(file);
    } catch (e) { check(false, 'the user settings\' file is put back as it was', String((e && e.message) || e)); }
  }
}

module.exports = { run };
