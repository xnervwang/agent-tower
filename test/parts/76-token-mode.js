// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The token mode setting and its table (src/token-mode.js), and what Agent Tower does with it (src/token-choice.js).
 */
const fs = require('fs');
const path = require('path');
const fake = require('../fake-vscode');
const { CLAUDE } = require('../boot');

const MODES = ['interface', 'essential', 'all', 'custom'];
/* The feature settings, all of them Agent Tower's own chat pages': a time-zone setting for each agent, wake-ups and
   detached-command notices for Codex and OpenCode conversations, the notices about background work for Claude Code
   ones, and the registering of resources and the scheduled-task tools for all three. */
const CHAT_KEYS = ['agentTower.chat.workPlan', 'agentTower.chat.tellClaudeYourTimeZone', 'agentTower.chat.tellCodexYourTimeZone',
  'agentTower.chat.tellAntigravityYourTimeZone', 'agentTower.chat.tellOpenCodeYourTimeZone', 'agentTower.chat.conversationBrief', 'agentTower.chat.codex.wakeUps', 'agentTower.chat.codex.detachedEndNotices',
  'agentTower.chat.claude.detachedEndNotices', 'agentTower.chat.opencode.wakeUps', 'agentTower.chat.opencode.detachedEndNotices',
  'agentTower.chat.resources', 'agentTower.chat.scheduleTools'];

/* A stand-in VS Code holding only settings, for the pure functions. */
function settings(config = {}) {
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, config);
  return { vscode, control };
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const tm = require(path.join(root, 'src', 'token-mode.js'));
  const choice = require(path.join(root, 'src', 'token-choice.js'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const costs = fs.readFileSync(path.join(root, 'docs', 'token-costs.md'), 'utf8');
  const settingsDoc = fs.readFileSync(path.join(root, 'docs', 'settings.md'), 'utf8');

  /* ── The setting ── */
  {
    const s = pkg.contributes.configuration.properties['agentTower.tokenMode'] || {};
    eq([s.type, s.scope, s.enum, s.default], ['string', 'application', MODES, 'all'],
      'agentTower.tokenMode is an application setting with the four modes, All features by default');
    eq([s.enumItemLabels, s.enumDescriptions], [tm.MODES.map((m) => m.label), tm.MODES.map((m) => m.detail)],
      'its labels and descriptions are the ones src/token-mode.js gives the status bar\'s list');
    eq(s.enumItemLabels, ['Interface features', 'Essential features', 'All features', 'Custom'], 'and the labels are the four names agreed on');
    const link = /\]\((https:\/\/github\.com\/xnervwang\/agent-tower\/blob\/main\/docs\/[\w-]+\.md)\)/.exec(s.markdownDescription || '') || [];
    eq([link[1], choice.TOKEN_COSTS], [choice.TOKEN_COSTS, 'https://github.com/xnervwang/agent-tower/blob/main/docs/token-costs.md'],
      'its description links to the handbook\'s token chapter, as the first-install notice does');
    const section = /^## What each feature adds$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(costs);
    const table = section ? section[1].split('\n').filter((l) => l.startsWith('|')).join('\n') : '';
    eq(!!table && tm.MODES.every((m) => table.includes(`| ${m.label} |`)), true,
      'the token chapter has a table of what each feature adds, with a column for each of the four modes');
    /* Skill search follows Agent Tower's own setting in every mode but Interface, so its row names that setting instead;
       so does the image note, which agentTower.chat.replyImages turns off in those modes. */
    const named = [...table.matchAll(/`(agentTower\.chat(?:\.\w+)+)`/g)].map((m) => m[1]).filter((k) => k !== 'agentTower.chat.replyImages');
    eq(named.sort(), tm.SWITCHES.map((sw) => sw.key).sort(), 'whose Custom column names each setting for each feature, once');
    const skillRow = table.split('\n').find((l) => l.startsWith('| [Skill search](skill-search.md) |')) || '';
    eq(skillRow.split('|').slice(-5, -1).map((c) => c.trim()), ['Off', '`agentTower.skillSearch`', '`agentTower.skillSearch`', '`agentTower.skillSearch`'],
      'and a row for skill search, off in Interface features and following agentTower.skillSearch in the other three modes');
    eq(/\| `agentTower\.tokenMode` \| `all` \|/.test(settingsDoc), true, 'and the settings chapter has a row for it');
    const cmd = pkg.contributes.commands.find((c) => c.command === choice.COMMAND);
    eq([!!cmd, (pkg.contributes.menus.commandPalette.find((c) => c.command === choice.COMMAND) || {}).when],
      [true, 'false'], 'the command behind the status bar entry is declared and left out of the command palette, the status bar entry being its way in');
    const undo = fake.install(fake.create().vscode);
    fake.fresh(root);
    eq(require(path.join(root, 'src', 'host.js')).COMMANDS.includes('chooseTokenMode'), true, 'and registered with the others');
    undo();
  }

  /* ── Skill search ── */
  {
    const s = pkg.contributes.configuration.properties[tm.SKILL_SEARCH] || {};
    eq([tm.SKILL_SEARCH, s.type, s.scope, s.enum, s.default, (s.enumDescriptions || []).length],
      ['agentTower.skillSearch', 'string', 'application', tm.SKILL_SEARCH_VALUES, tm.SKILL_SEARCH_DEFAULT, 3],
      'agentTower.skillSearch is an application setting with the values auto, on and off, auto by default, each described');
    eq(/\]\(https:\/\/github\.com\/xnervwang\/agent-tower\/blob\/main\/docs\/skill-search\.md\)/.test(s.markdownDescription || ''), true,
      'and its description links to the handbook\'s skill search chapter');
    const value = (config) => tm.skillSearchValue(settings(config).vscode);
    eq(MODES.map((mode) => ['auto', 'on', 'off'].map((v) => value({ 'agentTower.tokenMode': mode, 'agentTower.skillSearch': v }))),
      [['off', 'off', 'off'], ['auto', 'on', 'off'], ['auto', 'on', 'off'], ['auto', 'on', 'off']],
      'the value written for the plugins is off in Interface features and the setting in every other mode');
    eq([value({}), value({ 'agentTower.skillSearch': 'always' }), value({ 'agentTower.skillSearch': null })], ['auto', 'auto', 'auto'],
      'nothing set is auto, and so is a value the setting does not have');
    const changed = (keys) => tm.affectsSkillSearch({ affectsConfiguration: (k) => keys.includes(k) });
    eq([changed(['agentTower.skillSearch']), changed(['agentTower.tokenMode']), changed(['agentTower.workPlanView'])], [true, true, false],
      'a change to the setting or to the token mode calls for config.json to be written again, a change to another setting does not');
    eq(/\| `agentTower\.skillSearch` \| `auto` \|/.test(settingsDoc), true, 'and the settings chapter has a row for it');
  }

  /* ── What each mode turns on ── */
  {
    const want = {
      interface: [false, false, false, false, false, false, false],
      essential: [true, true, false, false, false, false, false],
      all: [true, true, true, true, true, true, true],
    };
    /* The chat pages have the seven features, with a time-zone setting for each of the four agents, a
       detached-command notices setting for Codex and one for the notices about background work in Claude Code. */
    const chatWant = (w) => [w[0], w[1], w[1], w[1], w[1], w[2], w[3], w[4], w[4], w[3], w[4], w[5], w[6]];
    for (const mode of ['interface', 'essential', 'all']) {
      const { vscode } = settings({ 'agentTower.tokenMode': mode, ...Object.fromEntries(CHAT_KEYS.map((k) => [k, mode === 'all' ? false : true])) });
      eq(CHAT_KEYS.map((k) => tm.effective(vscode, k)), chatWant(want[mode]), `${mode}: the chat pages' thirteen run as the table says, whatever their own settings are`);
    }
    const custom = { 'agentTower.chat.workPlan': false, 'agentTower.chat.tellCodexYourTimeZone': true, 'agentTower.chat.codex.wakeUps': false,
      'agentTower.chat.conversationBrief': false };
    const { vscode, control } = settings({ 'agentTower.tokenMode': 'custom', ...custom });
    eq(CHAT_KEYS.map((k) => tm.effective(vscode, k)), [false, true, true, true, true, false, false, true, true, true, true, true, true], 'custom: each feature follows its own setting, one not set being on');
    const nulls = settings({ 'agentTower.tokenMode': 'custom', 'agentTower.chat.workPlan': null, 'agentTower.chat.conversationBrief': null }).vscode;
    eq([tm.effective(nulls, 'agentTower.chat.workPlan'), tm.effective(nulls, 'agentTower.chat.conversationBrief')], [true, true],
      'custom: a setting stored as null, which only a hand edit or another extension writes, is read as its default');
    for (const mode of ['interface', 'essential', 'all', 'custom']) control.state.config['agentTower.tokenMode'] = mode;
    eq([CHAT_KEYS.map((k) => tm.effective(vscode, k)), Object.fromEntries(Object.keys(custom).map((k) => [k, control.state.config[k]]))],
      [[false, true, true, true, true, false, false, true, true, true, true, true, true], custom], 'switching to the other modes and back to Custom finds every setting as it was');
    eq([tm.modeNow(settings().vscode), tm.modeNow(settings({ 'agentTower.tokenMode': 'max' }).vscode)], ['all', 'all'],
      'nothing set is All features, and so is a value no mode has');
    eq(MODES.map((m) => tm.unloadsPlugin(m)), [true, false, false, false], 'only Interface features takes the work plan plugin out of the agent');
    eq(tm.SWITCHES.map((s) => s.key).sort(), [...CHAT_KEYS].sort(), 'an earlier install is checked for the thirteen settings of the chat pages');
    eq(tm.SWITCHES.every((s) => s.default === true), true, 'each of them on by default');
    /* The core window test (test/vscode/steps/token-mode-custom.js, by CHAT_SWITCHES of ui.js) lists the settings Custom
       opens, and the token chapter counts them, so both have to follow a setting added here. */
    const uiText = fs.readFileSync(path.join(root, 'test', 'vscode', 'ui.js'), 'utf8');
    const listed = /^const CHAT_SWITCHES = \[([\s\S]*?)\];$/m.exec(uiText);
    eq([listed ? [...listed[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : null, choice.settingsQuery()],
      [tm.SWITCHES.map((sw) => sw.key), `@id:${tm.SWITCHES.map((sw) => sw.key).join(',')}`],
      'the window test of Custom expects the Settings editor on these settings, in this order, as Custom opens it');
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen'];
    const counted = new RegExp(`\\b(?:(${words.join('|')}) per-feature settings|all (${words.join('|')}) settings off)\\b`, 'g');
    eq([...costs.matchAll(counted)].map((m) => m[1] || m[2]), [words[tm.SWITCHES.length], words[tm.SWITCHES.length]],
      'and the token chapter counts them right where it says how many per-feature settings Custom opens and turns off');
    const chatSwitches = tm.SWITCHES.filter((s) => s.extension === 'xnervwang.agent-tower');
    eq([...new Set(chatSwitches.map((s) => s.feature))], tm.FEATURES.map((f) => f.id), 'the chat pages have a setting for every feature');
    eq(chatSwitches.map((s) => { const p = pkg.contributes.configuration.properties[s.key] || {};
      return [s.key, p.type, p.default, p.scope, String(p.markdownDescription || '').endsWith(` ${tm.ONLY_IN_CUSTOM}`)]; }),
    CHAT_KEYS.map((k) => [k, 'boolean', true, 'application', true]),
    'and each is a boolean application setting in package.json, on by default, whose description ends saying it is used only in Custom');
  }

  /* ── The notice for a setting changed outside Custom ── */
  {
    const { vscode, control } = settings({ 'agentTower.tokenMode': 'essential' });
    const sub = tm.warnOutsideCustom(vscode, CHAT_KEYS, { who: 'Another Extension' });
    control.answer('agentTower.chat.conversationBrief', tm.SWITCH_BUTTON);
    control.state.config['agentTower.chat.conversationBrief'] = false;
    control.changeConfig(['agentTower.chat.conversationBrief']);
    control.changeConfig(['agentTower.chat.conversationBrief']);
    await wait(5);
    eq(control.state.said.map((s) => [s.message, s.buttons]), [[
      'Another Extension: the token mode is Essential features, so agentTower.chat.conversationBrief has no effect until the mode is Custom.', ['Switch to Custom']]],
    'outside Custom, changing a feature\'s setting says once in this window which mode is in effect, with a button');
    eq(control.state.configWrites, [['agentTower.tokenMode', 'custom']], 'and the button switches the mode to Custom');
    control.changeConfig(['agentTower.chat.codex.wakeUps']);
    await wait(5);
    eq(control.state.said.length, 1, 'in Custom it says nothing');
    control.state.config['agentTower.tokenMode'] = 'all';
    control.changeConfig(['agentTower.chat.codex.wakeUps']);
    control.changeConfig(['agentTower.tokenMode']);
    await wait(5);
    eq(control.state.said.map((s) => s.message.includes('agentTower.chat.codex.wakeUps')), [false, true], 'another setting is told about once of its own; the mode itself is not');
    sub.dispose();
  }

  /* ── The first install ── */
  /* test/boot.js passes no tokenMode, so these start the host with one, as extension.js does, and with the chat pages,
     as extension.js also does unless `over.chat` is false. Nothing else that uses this extension is installed unless
     `over.extensions` lists it. */
  const host = (over = {}) => {
    const { vscode, control } = fake.create({ trusted: over.trusted !== false });
    const undo = fake.install(vscode);
    fake.fresh(root);
    control.state.extensions = [{ id: 'xnervwang.agent-tower', packageJSON: { name: 'agent-tower', version: pkg.version } }]
      .concat(over.extensions || []);
    Object.assign(control.state.config, over.config || {});
    if (over.answers) for (const [m, p] of over.answers) control.answer(m, p);
    const subs = [];
    const memento = over.memento || fake.memento();
    const context = { subscriptions: subs, globalState: memento, workspaceState: fake.memento(), globalStorageUri: vscode.Uri.file(tmp('storage')),
      extensionPath: root };
    const hostMod = require(path.join(root, 'src', 'host.js'));
    const make = require(path.join(root, 'src', 'token-choice.js')).create;
    const api = hostMod.start(context, { appendLine: (l) => control.state.log.push(l) }, { noticeDelayMs: 0, home: over.home || tmp('shared'),
      ...(over.chat === false ? {} : { chat: true }), tokenMode: make });
    return { vscode, control, memento, api, close() { for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } undo(); } };
  };
  /* A start is waited for by what it leaves behind, at most `ms`, so that a loaded machine does not make a check read
     too early: the line src/token-choice.js logs once the first-install notice was answered or closed (after the mode
     it picked is written), or the one of a window that leaves the notice to another, and the 'migrated' an earlier
     install's start records once its settings were looked at. */
  const until = async (test, ms = 10000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await wait(5); };
  const logged = (w, text) => () => w.control.state.log.some((l) => String(l).includes(text));
  const ANSWERED = 'token mode: the first-install notice was ';
  const LEFT = 'token mode: another window of this client is asking for the mode';
  const migrated = (w) => () => w.memento.get(choice.START_KEY) === 'migrated';

  /* ── The first install without the chat pages: the notice ── */
  /* Without Agent Tower's own chat pages (`chat: false`), the mode is asked for in a notice a few seconds after the
     start, once an extension that uses Agent Tower is installed; here the stand-in Claude Code Plus. */
  const noticeHost = (over = {}) => host({ chat: false, extensions: [CLAUDE()], ...over });
  const ASKED_PLUS = 'Some features add text to the agent\'s context and use tokens. Choose which Claude Code Plus features run. '
    + 'You can change this later from the token mode entry in the status bar.';
  /* Another extension marks the same shared folder for its own setting under the same machine id; Agent Tower still asks. */
  {
    const home = tmp('shared-other-extension');
    fs.mkdirSync(path.join(home, 'asked'), { recursive: true });
    fs.writeFileSync(path.join(home, 'asked', encodeURIComponent('token-mode:test-machine')), '');
    const a = noticeHost({ home, answers: [[choice.ASK_HEAD, 'Learn More']] });
    await until(logged(a, ANSWERED));
    eq(a.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).length, 1,
      'a first install asks though another extension has asked for its own token mode on this machine');
    a.close();
  }

  {
    const home = tmp('shared-first');
    const a = noticeHost({ home, answers: [[choice.ASK_HEAD, choice.CHOOSE]] });
    a.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'essential'));
    eq(a.memento.get(choice.START_KEY), 'new', 'a first install is recorded as one at once, before anything else writes to globalState');
    await until(logged(a, ANSWERED));
    const asked = a.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD));
    eq(asked.map((s) => s.message), [ASKED_PLUS], 'the notice names the extension that uses Agent Tower');
    eq([choice.askText(['A', 'B', 'C']).includes('Choose which A, B and C features run.'),
      choice.askText([]).includes('Choose which Agent Tower features run.')], [true, true], 'and lists several, or says Agent Tower when the list is empty');
    eq(asked.map((s) => s.buttons), [[choice.CHOOSE, 'Learn More']],
      'a first install asks for a mode once, with one button for the list of modes, since five would be cut short, and one for the handbook');
    eq([a.control.state.configWrites, a.memento.get(choice.START_KEY)], [[['agentTower.tokenMode', 'essential']], 'asked'],
      'the mode picked is written to the user settings, and the notice is not owed any more');
    a.close();
    const again = noticeHost({ home, memento: a.memento });
    await wait(20);
    eq(again.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).length, 0, 'the next start does not ask again');
    again.close();
  }
  /* A mode in the user settings before the first start, as one carried over from Agent Plus's agentPlus.tokenMode. */
  {
    const a = noticeHost({ config: { 'agentTower.tokenMode': 'custom' }, answers: [[choice.ASK_HEAD, 'Learn More']] });
    await until(logged(a, 'is set already, so nothing is asked'));
    eq([a.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).length, a.memento.get(choice.START_KEY)], [0, 'asked'],
      'a first install does not ask for a mode when the user settings already hold one');
    a.close();
  }
  {
    const a = noticeHost({ answers: [[choice.ASK_HEAD, 'Learn More']] });
    await until(logged(a, ANSWERED));
    eq([a.control.state.external, a.control.state.configWrites], [[choice.TOKEN_COSTS], []], 'Learn More opens the handbook\'s token chapter and changes nothing');
    a.close();
    const custom = noticeHost({ answers: [[choice.ASK_HEAD, choice.CHOOSE]] });
    custom.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'custom'));
    await until(logged(custom, ANSWERED));
    eq([custom.control.state.configWrites, custom.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings')],
      [[['agentTower.tokenMode', 'custom']], [['workbench.action.openSettings', choice.settingsQuery([CLAUDE().id])]]],
      'Custom, in the list the notice opens, shows the Settings editor on the feature settings of the extensions the notice covers');
    custom.close();
    const b = noticeHost({});
    await until(logged(b, ANSWERED));
    eq([b.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), b.control.state.configWrites, b.memento.get(choice.START_KEY)],
      [true, [], 'asked'], 'closing the notice leaves the mode at its default, and it is not asked again');
    b.close();
    const listed = noticeHost({ answers: [[choice.ASK_HEAD, choice.CHOOSE]] });
    listed.control.state.onQuickPick = (qp) => qp.hide();
    await until(logged(listed, ANSWERED));
    eq([listed.control.state.quickPicks.length, listed.control.state.configWrites], [1, []], 'closing the list it opens changes nothing either');
    eq(listed.control.state.quickPicks[0].placeholder, 'What Claude Code Plus may add to the agent\'s context', 'the list\'s placeholder names the extension that adds to the context');
    listed.close();
  }
  {
    /* VS Code cuts a quick pick's placeholder at the box's edge with no ellipsis, so the words stay short enough for it. */
    const said = [['Agent Tower'], ['Codex', 'Agent Tower'], ['Claude Code Plus', 'Agent Tower'], ['Agent Tower window test source', 'Agent Tower'], ['A', 'B', 'C']]
      .map((names) => choice.placeholderOf(names));
    eq([said[0], said[1], said.every((p) => p.length <= choice.PLACEHOLDER_MAX), said[3], said[4]],
      ['What Agent Tower may add to the agent\'s context', 'What Codex and Agent Tower may add to the agent\'s context', true,
        'What each extension may add to the agent\'s context', 'What each extension may add to the agent\'s context'],
      'the list\'s box names the extensions when that fits in 60 characters, and says each extension otherwise');
  }
  {
    const home = tmp('shared-two');
    const a = noticeHost({ home }), b = noticeHost({ home });
    await until(() => logged(a, ANSWERED)() && logged(b, LEFT)());
    eq([a, b].map((w) => w.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).length), [1, 0],
      'of two windows of one client that start together, one asks');
    a.close(); b.close();
  }
  {
    const alone = host({ chat: false });
    await wait(20);
    eq([alone.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), alone.memento.get(choice.START_KEY)], [false, 'new'],
      'with nothing that uses this extension, nothing is asked yet');
    alone.control.state.extensions.push(CLAUDE());
    alone.control.fireExtensions();
    await until(logged(alone, ANSWERED));
    eq(alone.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), true, 'and it asks once an extension that uses it is installed');
    alone.close();
    const untrusted = noticeHost({ trusted: false });
    await wait(20);
    eq(untrusted.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), false, 'an untrusted window does not ask');
    untrusted.control.grantTrust();
    await until(logged(untrusted, ANSWERED));
    eq(untrusted.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), true, 'until the workspace is trusted');
    untrusted.close();
  }

  /* ── The first install with the chat pages: the ask over their message box ── */
  /* Nothing is asked when the window starts, when an extension is installed, or when the window starts again: the first
     message a chat page sends puts the ask up (api.tokenAsk.raise(), from chat/src/host/token-ask.js). */
  const CARD = choice.cardWords(['Agent Tower']);
  const notices = (w) => w.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).length;
  const settled = (w) => () => w.memento.get(choice.START_KEY) === 'asked';
  {
    const a = host({ answers: [[choice.ASK_HEAD, choice.CHOOSE]] });
    await wait(20);
    a.control.state.extensions.push(CLAUDE());
    a.control.fireExtensions();
    await wait(20);
    eq([notices(a), a.memento.get(choice.START_KEY), a.api.tokenAsk.now()], [0, 'new', null],
      'with the chat pages a first install shows no notice and asks nothing yet');
    a.close();
    const again = host({ memento: a.memento });
    await wait(20);
    eq([notices(again), again.memento.get(choice.START_KEY), again.api.tokenAsk.now()], [0, 'new', null], 'nor when the window starts again');
    again.close();
  }
  {
    const a = host({});
    const changes = [];
    const off = a.api.tokenAsk.onDidChange(() => changes.push(a.api.tokenAsk.now()));
    eq(CARD, { title: 'Choose which Agent Tower features run', detail: 'Some features add text to the agent\'s context and use tokens. '
      + 'You can change this later from the token mode entry in the status bar.' }, 'the card asks the notice\'s question, its words under it');
    eq([a.api.tokenAsk.raise(), a.api.tokenAsk.now(), changes], [true, { ...CARD, busy: false }, [{ ...CARD, busy: false }]],
      'a chat page\'s first message puts the ask up, and the pages are notified');
    eq([a.api.tokenAsk.raise(), changes.length], [false, 1], 'later messages put up nothing more');
    eq(await a.api.tokenAsk.answer('more'), 'more', 'Learn More answers');
    eq([a.control.state.external, a.api.tokenAsk.now(), a.memento.get(choice.START_KEY)], [[choice.TOKEN_COSTS], { ...CARD, busy: false }, 'new'],
      'by opening the handbook\'s token chapter, the card staying up');
    let during = null;
    a.control.state.onQuickPick = (qp) => { during = a.api.tokenAsk.now(); qp.hide(); };
    eq(await a.api.tokenAsk.answer('choose'), '', 'Choose a Mode... with the list closed answers nothing');
    eq([during && during.busy, a.api.tokenAsk.now(), a.control.state.configWrites, a.memento.get(choice.START_KEY)], [true, { ...CARD, busy: false }, [], 'new'],
      'while the list is open the card shows as busy; once the list is closed, the card is back as it was and nothing is written');
    a.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'essential'));
    eq(await a.api.tokenAsk.answer('choose'), 'essential', 'Choose a Mode... with a mode picked');
    eq([a.control.state.configWrites, a.memento.get(choice.START_KEY), a.api.tokenAsk.now(), changes[changes.length - 1]],
      [[['agentTower.tokenMode', 'essential']], 'asked', null, null], 'writes the mode, records the ask as answered, and puts the card away on the pages');
    eq([a.api.tokenAsk.raise(), await a.api.tokenAsk.answer('later')], [false, ''], 'and nothing puts it up again');
    off.dispose();
    a.close();
    const again = host({ memento: a.memento });
    eq([again.api.tokenAsk.raise(), again.api.tokenAsk.now()], [false, null], 'nor after the window starts again');
    again.close();
  }
  {
    const a = host({});
    a.api.tokenAsk.raise();
    eq([await a.api.tokenAsk.answer('later'), a.memento.get(choice.START_KEY), a.api.tokenAsk.now(), a.control.state.configWrites],
      ['later', 'asked', null, []], 'Not now puts the card away for good and leaves the mode at its default');
    a.close();
    const nonsense = host({});
    nonsense.api.tokenAsk.raise();
    eq([await nonsense.api.tokenAsk.answer('trust'), nonsense.api.tokenAsk.now(), nonsense.memento.get(choice.START_KEY)], ['', { ...CARD, busy: false }, 'new'],
      'an answer that is none of the three is ignored');
    nonsense.close();
    const custom = host({});
    custom.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'custom'));
    custom.api.tokenAsk.raise();
    eq(await custom.api.tokenAsk.answer('choose'), 'custom', 'Custom from the card');
    eq(custom.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings'), [['workbench.action.openSettings', `@id:${CHAT_KEYS.join(',')}`]],
      'opens the Settings editor on the thirteen feature settings of the chat pages');
    custom.close();
  }
  {
    const set = host({ config: { 'agentTower.tokenMode': 'interface' } });
    eq([set.api.tokenAsk.raise(), set.api.tokenAsk.now()], [false, null], 'a first install whose user settings already hold a mode asks nothing on the pages');
    await until(settled(set));
    eq(set.memento.get(choice.START_KEY), 'asked', 'and records the mode as chosen');
    set.close();
    const bar = host({});
    bar.api.tokenAsk.raise();
    bar.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'all'));
    await bar.control.state.handlers['agentTower.chooseTokenMode']();
    eq([bar.api.tokenAsk.now(), bar.memento.get(choice.START_KEY)], [null, 'asked'], 'a mode picked from the status bar, the current one included, answers the card');
    bar.close();
    const early = host({});
    early.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'essential'));
    await early.control.state.handlers['agentTower.chooseTokenMode']();
    eq([early.memento.get(choice.START_KEY), early.api.tokenAsk.raise()], ['asked', false], 'a mode picked before the card comes up answers it too, so the card never shows');
    early.close();
    const hand = host({});
    hand.api.tokenAsk.raise();
    hand.control.state.config['agentTower.tokenMode'] = 'essential';
    hand.control.changeConfig(['agentTower.tokenMode']);
    await until(settled(hand));
    eq([hand.api.tokenAsk.now(), hand.memento.get(choice.START_KEY)], [null, 'asked'], 'as does a mode written in the user settings by hand while it is up');
    hand.close();
    const untrusted = host({ trusted: false });
    eq([untrusted.api.tokenAsk.raise(), untrusted.api.tokenAsk.now()], [false, null], 'an untrusted window asks nothing');
    untrusted.close();
    const earlierOne = fake.memento();
    earlierOne.update('agentTower.hadDependents', true);
    const old = host({ memento: earlierOne });
    eq([old.api.tokenAsk.raise(), old.api.tokenAsk.now()], [false, null], 'nor does an earlier install');
    old.close();
    const other = host({});
    other.api.tokenAsk.raise();
    await other.memento.update(choice.START_KEY, 'asked');
    eq(other.api.tokenAsk.now(), null, 'once the ask is answered in another window of the same profile, the card goes away the next time this window checks');
    other.close();
  }

  /* ── An earlier install ── */
  const earlier = (extra = {}) => { const m = fake.memento(); m.update('agentTower.hadDependents', true); for (const [k, v] of Object.entries(extra)) m.update(k, v); return m; };
  {
    const a = host({ memento: earlier(), config: { 'agentTower.chat.conversationBrief': false, 'agentTower.chat.workPlan': true } });
    await until(migrated(a));
    eq([a.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), a.control.state.configWrites, a.memento.get(choice.START_KEY)],
      [false, [['agentTower.tokenMode', 'custom']], 'migrated'],
      'an earlier install is not asked; a feature setting changed from its default makes the mode Custom, once');
    eq(a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings'), [], 'without opening the Settings editor');
    a.close();
    const b = host({ memento: a.memento, config: { 'agentTower.chat.codex.wakeUps': false } });
    await wait(20);
    eq(b.control.state.configWrites, [], 'and the next start does not look again');
    b.close();
  }
  {
    const a = host({ memento: earlier(), config: { 'agentTower.chat.conversationBrief': true } });
    await until(migrated(a));
    eq([a.control.state.configWrites, a.memento.get(choice.START_KEY), a.control.state.said.length], [[], 'migrated', 0],
      'with every feature setting at its default, or set to it, nothing is written');
    a.close();
    const chosen = host({ memento: earlier(), config: { 'agentTower.chat.codex.wakeUps': false, 'agentTower.tokenMode': 'essential' } });
    await until(migrated(chosen));
    eq(chosen.control.state.configWrites, [], 'a mode already chosen is left as it is');
    chosen.close();
    const m = fake.memento();
    m.update('agentTower.timeZone', 'Europe/Paris');
    const anyKey = host({ memento: m, config: { 'agentTower.chat.tellClaudeYourTimeZone': false } });
    await until(migrated(anyKey));
    eq([anyKey.control.state.configWrites, anyKey.control.state.said.length], [[['agentTower.tokenMode', 'custom']], 0],
      'any key an earlier version left counts as an earlier install');
    anyKey.close();
    const untrusted = host({ trusted: false, memento: earlier(), config: { 'agentTower.chat.conversationBrief': false } });
    await wait(20);
    eq(untrusted.control.state.configWrites, [], 'an untrusted window writes nothing');
    untrusted.control.grantTrust();
    await until(migrated(untrusted));
    eq(untrusted.control.state.configWrites, [['agentTower.tokenMode', 'custom']], 'until the workspace is trusted');
    untrusted.close();
  }
  {
    const noKeys = fake.memento();
    noKeys.update('agentTower.hadDependents', true);
    delete noKeys.keys;
    const a = host({ memento: noKeys, config: { 'agentTower.chat.workPlan': false } });
    await until(migrated(a));
    eq(a.control.state.configWrites, [['agentTower.tokenMode', 'custom']], 'a memento that cannot list its keys is asked for the keys earlier versions wrote');
    a.close();
  }

  /* ── The status bar entry and its list ── */
  {
    const a = host({ memento: earlier() });
    await wait(20);
    const item = a.control.state.status.find((s) => s.id === 'agentTower.tokenMode');
    eq([!!item, item && item.shown, item && item.text, item && item.command], [true, true, '$(dashboard) Token mode: All', 'agentTower.chooseTokenMode'],
      'the status bar entry shows the mode\'s short name and opens the list');
    eq(item.tooltip.split('\n'), ['Token mode: All features',
      'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search (auto)',
      'Text shown only in VS Code costs no tokens.', 'Click to choose another mode.'],
    'its hover says what the mode adds to the agent\'s context, and that the rest costs nothing');
    const texts = {};
    for (const mode of MODES) {
      a.control.state.config['agentTower.tokenMode'] = mode;
      a.control.changeConfig(['agentTower.tokenMode']);
      texts[mode] = [item.text, item.tooltip.split('\n')[1], item.tooltip.split('\n')[2]];
    }
    eq(texts, {
      interface: ['$(dashboard) Token mode: Interface', 'Adds to the agent\'s context: nothing', 'Left out: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search'],
      essential: ['$(dashboard) Token mode: Essential', 'Adds to the agent\'s context: work plan, time-zone note, image note, supervisor note, skill search (auto)', 'Left out: conversation brief, wake-ups, notices when a detached command stops, resource registration, scheduled-task tools'],
      all: ['$(dashboard) Token mode: All', 'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search (auto)', 'Text shown only in VS Code costs no tokens.'],
      custom: ['$(dashboard) Token mode: Custom', 'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search (auto)', 'Text shown only in VS Code costs no tokens.'],
    }, 'each mode is drawn as soon as it is chosen');
    a.control.state.config['agentTower.chat.conversationBrief'] = false;
    a.control.state.config['agentTower.chat.codex.wakeUps'] = false;
    a.control.state.config['agentTower.chat.opencode.wakeUps'] = false;
    a.control.changeConfig(['agentTower.chat.codex.wakeUps', 'agentTower.chat.opencode.wakeUps']);
    eq(item.tooltip.split('\n').slice(1, 3), ['Adds to the agent\'s context: work plan, time-zone note, notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search (auto)',
      'Left out: conversation brief, wake-ups'], 'in Custom it follows each feature\'s own setting');
    a.control.state.config['agentTower.chat.opencode.wakeUps'] = true;
    a.control.changeConfig(['agentTower.chat.opencode.wakeUps']);
    eq(item.tooltip.split('\n').slice(1, 3), ['Adds to the agent\'s context: work plan, time-zone note, wake-ups (Agent Tower for OpenCode), notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search (auto)',
      'Left out: conversation brief, wake-ups (Agent Tower for Codex)'], 'and one agent\'s wake-ups on with another\'s off names the agent of each');
    a.control.state.config['agentTower.chat.opencode.wakeUps'] = false;
    a.control.changeConfig(['agentTower.chat.opencode.wakeUps']);
    a.control.state.config['agentTower.tokenMode'] = 'essential';
    a.control.changeConfig(['agentTower.tokenMode']);

    let shown = null;
    a.control.state.onQuickPick = (qp) => { shown = { title: qp.title, items: qp.items.map((i) => ({ label: i.label, description: i.description, detail: i.detail })),
      active: qp.activeItems.map((i) => i.mode) }; qp.accept(qp.items[0]); };
    const picked = await a.control.state.handlers['agentTower.chooseTokenMode']();
    eq(shown && shown.items, [
      { label: 'Interface features', description: 'no tokens', detail: 'Adds nothing to the agent\'s context, and unloads the work plan plugin.' },
      { label: 'Essential features', description: '$(check) current', detail: 'Adds the work plan and the time-zone, image and supervisor notes.' },
      { label: 'All features', description: 'default', detail: 'Essential, plus brief, wake-ups, detached-command notices, resources.' },
      { label: 'Custom', description: '', detail: 'Each feature follows its own setting; all are on until you turn one off.' },
    ], 'the list has the four modes, the one in effect ticked in its description, each with a short mark and a line saying what it adds');
    eq([shown.items.some((i) => i.label.includes('$(')), Math.max(...shown.items.map((i) => i.detail.length)) <= 72], [false, true],
      'no name has an icon before it, which would push it out of line with the line under it, and each of those lines fits on one');
    eq(choice.pickItems('all').map((i) => i.description), ['no tokens', '', 'default · $(check) current', ''], 'the tick sits beside a short mark');
    eq(tm.MODES.map((m) => m.detail), pkg.contributes.configuration.properties['agentTower.tokenMode'].enumDescriptions,
      'and that line is the setting\'s description in the Settings editor');
    eq([shown.active, picked, a.control.state.configWrites], [['essential'], 'interface', [['agentTower.tokenMode', 'interface']]],
      'it opens on the mode in effect, and picking another writes it');
    eq(a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings'), [], 'and opens no settings');
    a.control.state.onQuickPick = (qp) => qp.hide();
    eq([await a.control.state.handlers['agentTower.chooseTokenMode'](), a.control.state.configWrites.length], ['', 1], 'closing the list changes nothing');
    const query = `@id:${CHAT_KEYS.join(',')}`;
    for (const pass of [1, 2]) {
      a.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'custom'));
      await a.control.state.handlers['agentTower.chooseTokenMode']();
      eq([a.control.state.config['agentTower.tokenMode'], a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings').length,
        (a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings').pop() || [])[1]], ['custom', pass, query],
      pass === 1 ? 'picking Custom opens the Settings editor on the feature settings'
        : 'and so does picking it again while it is the mode');
    }
    a.control.state.config['agentTower.tokenMode'] = 'essential';
    const lines = await a.control.state.handlers['agentTower.showStatus']();
    eq(lines.filter((l) => l.startsWith('Token mode:')), ['Token mode: Essential features (agentTower.tokenMode); adds to the agent\'s context: work plan, time-zone note, image note, supervisor note, skill search (auto)'],
      'Show Status says the mode and what it adds');
    a.close();
    eq(item.disposed, true, 'the entry goes with the window');
  }
  {
    const searching = host({ memento: earlier() });
    await wait(20);
    const sItem = searching.control.state.status.find((s) => s.id === 'agentTower.tokenMode');
    const lastOf = () => sItem.tooltip.split('\n').slice(1, 3).join(' | ');
    const said = {};
    for (const v of ['on', 'off', 'auto']) {
      searching.control.state.config['agentTower.skillSearch'] = v;
      searching.control.changeConfig(['agentTower.skillSearch']);
      said[v] = lastOf();
    }
    eq([/supervisor note, skill search \|/.test(said.on), /Left out: skill search$/.test(said.off), /skill search \(auto\) \|/.test(said.auto)], [true, true, true],
      'skill search ends the list: added when on, left out when off, and marked (auto) when it depends on the conversation; the hover is drawn again when the setting changes');
    searching.close();
    const alone = host({ memento: earlier(), chat: false });
    await wait(20);
    eq(alone.control.state.status.find((s) => s.id === 'agentTower.tokenMode').shown, false, 'with nothing that uses this extension the entry is hidden, as the views are');
    alone.close();
  }

  /* ── Agent Tower's own chat pages ── */
  const tipOf = (w) => (w.control.state.status.find((s) => s.id === 'agentTower.tokenMode') || {}).tooltip || '';
  const CHAT_QUERY = `@id:${CHAT_KEYS.join(',')}`;
  const CHAT_ON = 'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search (auto)';
  const IN_CODEX = 'Token mode in Codex conversations: ';
  const IN_CLAUDE = 'Token mode in Claude Code conversations: ';
  {
    const a = host({});
    let placeholder = '';
    a.control.state.onQuickPick = (qp) => { placeholder = qp.placeholder; qp.accept(qp.items.find((i) => i.mode === 'custom')); };
    await wait(20);
    a.api.tokenAsk.raise();
    eq(a.api.tokenAsk.now(), { title: 'Choose which Agent Tower features run', detail: choice.ASK_DETAIL, busy: false },
      'with the chat pages and nothing that uses this extension, the card asks for a mode, naming Agent Tower');
    await a.api.tokenAsk.answer('choose');
    eq(placeholder, 'What Agent Tower may add to the agent\'s context', 'the list it opens says Agent Tower adds to the context');
    eq(a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings'), [['workbench.action.openSettings', CHAT_QUERY]],
      'and Custom opens the Settings editor on the thirteen settings of the chat pages alone');
    a.close();
    const both = host({ extensions: [CLAUDE()] });
    await wait(20);
    both.api.tokenAsk.raise();
    eq([notices(both), (both.api.tokenAsk.now() || {}).title], [0, 'Choose which Claude Code Plus and Agent Tower features run'],
      'with an extension that uses Agent Tower as well, the card names it and then Agent Tower, as one list');
    both.close();
  }
  {
    const a = host({ memento: earlier() });
    await wait(20);
    const item = a.control.state.status.find((s) => s.id === 'agentTower.tokenMode');
    eq([item.shown, item.tooltip.split('\n')], [true, ['Token mode: All features', CHAT_ON,
      'Text shown only in VS Code costs no tokens.', 'Click to choose another mode.']],
    'with the chat pages alone, the hover lists their features, wake-ups and detached-command notices among them');
    const lines = {};
    for (const mode of MODES) {
      a.control.state.config['agentTower.tokenMode'] = mode;
      a.control.changeConfig(['agentTower.tokenMode']);
      lines[mode] = item.tooltip.split('\n').slice(1, -2);
    }
    eq(lines, {
      interface: ['Adds to the agent\'s context: nothing', 'Left out: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search'],
      essential: ['Adds to the agent\'s context: work plan, time-zone note, image note, supervisor note, skill search (auto)', 'Left out: conversation brief, wake-ups, notices when a detached command stops, resource registration, scheduled-task tools'],
      all: [CHAT_ON],
      custom: [CHAT_ON],
    }, 'each mode says what it adds and what it leaves out');
    a.control.state.config['agentTower.chat.tellClaudeYourTimeZone'] = false;
    a.control.changeConfig(['agentTower.chat.tellClaudeYourTimeZone']);
    eq(item.tooltip.split('\n').slice(1, 3), ['Adds to the agent\'s context: work plan, time-zone note (Agent Tower for Codex, Agent Tower for Antigravity, Agent Tower for OpenCode), conversation brief, wake-ups, '
      + 'notices when a detached command stops, resource registration, scheduled-task tools, image note, supervisor note, skill search (auto)',
    'Left out: time-zone note (Agent Tower for Claude Code)'], 'in Custom, the chat pages\' time-zone settings, when they differ, are named per agent in the order Claude Code, Codex, Antigravity, OpenCode');
    a.control.state.config['agentTower.tokenMode'] = 'all';
    a.control.changeConfig(['agentTower.tokenMode']);
    const lines2 = await a.control.state.handlers['agentTower.showStatus']();
    eq(lines2.filter((l) => l.startsWith('Token mode')), [`Token mode: All features (agentTower.tokenMode); ${CHAT_ON.replace('Adds', 'adds')}`,
      `${IN_CODEX}their work plan plugin is Agent Tower's; work plan on, time-zone note on, conversation brief on, resource registration on, wake-ups on, notices when a detached command stops on`],
    'Show Status says it too, on a line of its own for Codex conversations');
    eq(lines2.some((l) => l.startsWith(IN_CLAUDE)), false, 'the line for Claude Code conversations is left to the Claude engine, which gives it with its own lines');
    a.close();
  }
  /* Show Status's line for Codex conversations. */
  {
    const codexOf = async (w) => (await w.control.state.handlers['agentTower.showStatus']()).filter((l) => l.startsWith(IN_CODEX));
    const reset = (w, config) => {
      for (const k of Object.keys(w.control.state.config)) if (/^agentTower\.(tokenMode|chat\.)/.test(k)) delete w.control.state.config[k];
      Object.assign(w.control.state.config, config);
      w.control.changeConfig(Object.keys(config).concat('agentTower.tokenMode'));
    };
    const ALL_ON = 'work plan on, time-zone note on, conversation brief on, resource registration on, wake-ups on, notices when a detached command stops on';
    const ours = host({ memento: earlier() });
    await wait(20);
    const said = {};
    for (const [name, config] of Object.entries({
      all: {},
      essential: { 'agentTower.tokenMode': 'essential' },
      interface: { 'agentTower.tokenMode': 'interface' },
      custom: { 'agentTower.tokenMode': 'custom', 'agentTower.chat.workPlan': false, 'agentTower.chat.tellCodexYourTimeZone': false,
        'agentTower.chat.codex.wakeUps': false, 'agentTower.chat.tellClaudeYourTimeZone': true },
    })) {
      reset(ours, config);
      said[name] = await codexOf(ours);
    }
    const mine = `${IN_CODEX}their work plan plugin is Agent Tower's; `;
    eq(said, {
      all: [mine + ALL_ON],
      essential: [`${mine}work plan on, time-zone note on, conversation brief off, resource registration off, wake-ups off, notices when a detached command stops off`],
      interface: [`${mine}work plan off, time-zone note off, conversation brief off, resource registration off, wake-ups off, notices when a detached command stops off`],
      custom: [`${mine}work plan off, time-zone note off, conversation brief on, resource registration on, wake-ups off, notices when a detached command stops on`],
    }, 'the line follows the mode, and in Custom the chat pages\' own Codex settings');
    ours.close();
    const restricted = host({ trusted: false, memento: earlier() });
    await wait(20);
    eq(await codexOf(restricted), [`${mine}work plan on, time-zone note on, conversation brief on, resource registration on, wake-ups off, notices when a detached command stops off`],
      'in Restricted Mode the engine sends neither wake-ups nor notices, which start a turn nobody asked for');
    restricted.close();
    const plain = host({ chat: false, extensions: [CLAUDE()], memento: earlier() });
    await wait(20);
    eq(await codexOf(plain), [], 'without the chat pages there is no line for Codex conversations');
    plain.close();
  }
  /* ── extension.js starts it ── */
  {
    const { vscode } = fake.create();
    const undo = fake.install(vscode);
    fake.fresh(root);
    const hostPath = require.resolve(path.join(root, 'src', 'host.js'));
    const real = require(hostPath);
    let given = null;
    require.cache[hostPath].exports = Object.assign({}, real, { start: (ctx, log, opts) => { given = opts; return real.unavailable(new Error('stub')); } });
    require(path.join(root, 'extension.js')).activate({ subscriptions: [], globalState: fake.memento(), workspaceState: fake.memento() });
    eq([!!given && given.tokenMode === require(path.join(root, 'src', 'token-choice.js')).create, !!given && given.chat], [true, true],
      'extension.js passes the token mode to the host, with the chat pages, which the host hands on to it');
    delete require.cache[hostPath];
    undo();
  }
};
