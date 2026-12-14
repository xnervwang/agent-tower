// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The token mode setting and its table (src/token-mode.js), and what Agent Tower does with it (src/token-choice.js).
 */
const fs = require('fs');
const path = require('path');
const fake = require('../fake-vscode');
const { CODEX, CLAUDE, OPENCODE } = require('../boot');

const MODES = ['interface', 'essential', 'all', 'custom'];
const CODEX_KEYS = ['codexPlus.workPlan', 'codexPlus.tellCodexYourTimeZone', 'codexPlus.conversationBrief', 'codexPlus.wakeUps',
  'codexPlus.detachedEndNotices'];
const CLAUDE_KEYS = ['claudeCodePlus.workPlan', 'claudeCodePlus.tellClaudeYourTimeZone', 'claudeCodePlus.conversationBrief',
  'claudeCodePlus.detachedEndNotices'];
const OPENCODE_KEYS = ['opencodeAgentPlus.workPlan', 'opencodeAgentPlus.tellOpenCodeYourTimeZone', 'opencodeAgentPlus.conversationBrief'];
/* Those of Agent Tower's own chat pages: a time-zone setting for each agent, and wake-ups and detached-command notices for
   Codex conversations. */
const CHAT_KEYS = ['agentTower.chat.workPlan', 'agentTower.chat.tellOpenCodeYourTimeZone', 'agentTower.chat.tellClaudeYourTimeZone',
  'agentTower.chat.tellCodexYourTimeZone', 'agentTower.chat.conversationBrief', 'agentTower.chat.codex.wakeUps', 'agentTower.chat.codex.detachedEndNotices'];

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
    const link = /\]\((https:\/\/github\.com\/xnervwang\/vscode-agent-tower\/blob\/main\/docs\/[\w-]+\.md)\)/.exec(s.markdownDescription || '') || [];
    eq([link[1], choice.TOKEN_COSTS], [choice.TOKEN_COSTS, 'https://github.com/xnervwang/vscode-agent-tower/blob/main/docs/token-costs.md'],
      'its description links to the handbook\'s token chapter, as the first-install notice does');
    const section = /^## What each feature adds$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(costs);
    const table = section ? section[1].split('\n').filter((l) => l.startsWith('|')).join('\n') : '';
    eq(!!table && tm.MODES.every((m) => table.includes(`| ${m.label} |`)), true,
      'the token chapter has a table of what each feature adds, with a column for each of the four modes');
    /* Skill search follows Agent Tower's own setting in every mode but Interface, so its row names that setting instead. */
    const named = [...table.matchAll(/`(\w+Plus(?:\.\w+)+)`/g)].map((m) => m[1]).filter((k) => !k.startsWith('agentTower.') || k.startsWith('agentTower.chat.'));
    eq(named.sort(), tm.SWITCHES.map((sw) => sw.key).sort(), 'whose Custom column names each extension\'s setting for each feature, once');
    const skillRow = table.split('\n').find((l) => l.startsWith('| [Skill search](skill-search.md) |')) || '';
    eq(skillRow.split('|').slice(-5, -1).map((c) => c.trim()), ['Off', '`agentTower.skillSearch`', '`agentTower.skillSearch`', '`agentTower.skillSearch`'],
      'and a row for skill search, off in Interface features and following agentTower.skillSearch in the other three modes');
    eq(/\| `agentTower\.tokenMode` \| `all` \|/.test(settingsDoc), true, 'and the settings chapter has a row for it');
    const cmd = pkg.contributes.commands.find((c) => c.command === choice.COMMAND);
    eq([!!cmd, (pkg.contributes.menus.commandPalette.find((c) => c.command === choice.COMMAND) || {}).when],
      [true, '!agentTower.alone'], 'the command behind the status bar entry is declared and in the palette while something uses this extension');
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
    eq(/\]\(https:\/\/github\.com\/xnervwang\/vscode-agent-tower\/blob\/main\/docs\/skill-search\.md\)/.test(s.markdownDescription || ''), true,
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
      interface: [false, false, false, false, false],
      essential: [true, true, false, false, false],
      all: [true, true, true, true, true],
    };
    /* Claude Code Plus's features are the first three of Codex Plus's and the last one. */
    const claudeWant = (w) => [...w.slice(0, 3), w[w.length - 1]];
    /* The chat pages have Codex Plus's five, with a time-zone setting for each of the three agents. */
    const chatWant = (w) => [w[0], w[1], w[1], w[1], w[2], w[3], w[4]];
    for (const mode of ['interface', 'essential', 'all']) {
      const { vscode } = settings({ 'agentTower.tokenMode': mode,
        ...Object.fromEntries([...CODEX_KEYS, ...OPENCODE_KEYS, ...CHAT_KEYS].map((k) => [k, mode === 'all' ? false : true])) });
      eq(CODEX_KEYS.map((k) => tm.effective(vscode, k)), want[mode], `${mode}: the five Codex Plus features run as the table says, whatever their own settings are`);
      eq(CLAUDE_KEYS.map((k) => tm.effective(vscode, k)), claudeWant(want[mode]), `${mode}: and Claude Code Plus's four`);
      eq(OPENCODE_KEYS.map((k) => tm.effective(vscode, k)), want[mode].slice(0, 3), `${mode}: and OpenCode Agent Plus's three, the work plan, the time-zone note and the brief`);
      eq(CHAT_KEYS.map((k) => tm.effective(vscode, k)), chatWant(want[mode]), `${mode}: and the chat pages' seven`);
    }
    const custom = { 'codexPlus.workPlan': false, 'codexPlus.tellCodexYourTimeZone': true, 'codexPlus.wakeUps': false, 'claudeCodePlus.conversationBrief': false,
      'opencodeAgentPlus.conversationBrief': false };
    const { vscode, control } = settings({ 'agentTower.tokenMode': 'custom', ...custom });
    eq(CODEX_KEYS.map((k) => tm.effective(vscode, k)), [false, true, true, false, true], 'custom: each feature follows its own setting, one not set being on');
    eq(CLAUDE_KEYS.map((k) => tm.effective(vscode, k)), [true, true, false, true], 'custom: Claude Code Plus\'s too');
    eq(OPENCODE_KEYS.map((k) => tm.effective(vscode, k)), [true, true, false], 'custom: and OpenCode Agent Plus\'s');
    const nulls = settings({ 'agentTower.tokenMode': 'custom', 'codexPlus.workPlan': null, 'claudeCodePlus.conversationBrief': null }).vscode;
    eq([tm.effective(nulls, 'codexPlus.workPlan'), tm.effective(nulls, 'claudeCodePlus.conversationBrief')], [true, true],
      'custom: a setting stored as null, which only a hand edit or another extension writes, is read as its default');
    for (const mode of ['interface', 'essential', 'all', 'custom']) control.state.config['agentTower.tokenMode'] = mode;
    eq([CODEX_KEYS.map((k) => tm.effective(vscode, k)), Object.fromEntries(Object.keys(custom).map((k) => [k, control.state.config[k]]))],
      [[false, true, true, false, true], custom], 'switching to the other modes and back to Custom finds every setting as it was');
    eq([tm.modeNow(settings().vscode), tm.modeNow(settings({ 'agentTower.tokenMode': 'max' }).vscode)], ['all', 'all'],
      'nothing set is All features, and so is a value no mode has');
    eq(MODES.map((m) => tm.unloadsPlugin(m)), [true, false, false, false], 'only Interface features takes the work plan plugin out of the agent');
    eq(tm.SWITCHES.map((s) => s.key).sort(), [...CLAUDE_KEYS, ...CODEX_KEYS, ...OPENCODE_KEYS, ...CHAT_KEYS].sort(),
      'the settings an earlier install is checked for are the twelve of the three extensions and the seven of the chat pages');
    eq(tm.SWITCHES.filter((s) => s.extension === 'xnervwang.opencode-agent-plus').map((s) => s.feature), ['workPlan', 'timeZone', 'conversationBrief'],
      'OpenCode Agent Plus has only the work plan, the time-zone note and the brief: no wake-ups or detached-command notices');
    eq(tm.SWITCHES.every((s) => s.default === true), true, 'each of them on by default');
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
    const sub = tm.warnOutsideCustom(vscode, CODEX_KEYS, { who: 'Codex Plus' });
    control.answer('codexPlus.conversationBrief', tm.SWITCH_BUTTON);
    control.state.config['codexPlus.conversationBrief'] = false;
    control.changeConfig(['codexPlus.conversationBrief']);
    control.changeConfig(['codexPlus.conversationBrief']);
    await wait(5);
    eq(control.state.said.map((s) => [s.message, s.buttons]), [[
      'Codex Plus: the token mode is Essential features, so codexPlus.conversationBrief has no effect until the mode is Custom.', ['Switch to Custom']]],
    'outside Custom, changing a feature\'s setting says once in this window which mode is in effect, with a button');
    eq(control.state.configWrites, [['agentTower.tokenMode', 'custom']], 'and the button switches the mode to Custom');
    control.changeConfig(['codexPlus.wakeUps']);
    await wait(5);
    eq(control.state.said.length, 1, 'in Custom it says nothing');
    control.state.config['agentTower.tokenMode'] = 'all';
    control.changeConfig(['codexPlus.wakeUps']);
    control.changeConfig(['agentTower.tokenMode']);
    await wait(5);
    eq(control.state.said.map((s) => s.message.includes('codexPlus.wakeUps')), [false, true], 'another setting is told about once of its own; the mode itself is not');
    sub.dispose();
  }

  /* ── The first install ── */
  /* test/boot.js passes no tokenMode, so these start the host with one, as extension.js does. `over.chat` starts it
     with the chat pages, as extension.js also does; `over.switchHome` is the folder of the switch record the token mode
     reads. */
  const host = (over = {}) => {
    const { vscode, control } = fake.create({ trusted: over.trusted !== false });
    const undo = fake.install(vscode);
    fake.fresh(root);
    control.state.extensions = [{ id: 'xnervwang.agent-tower', packageJSON: { name: 'agent-tower', version: pkg.version } }]
      .concat(over.extensions || [CODEX()]);
    Object.assign(control.state.config, over.config || {});
    if (over.answers) for (const [m, p] of over.answers) control.answer(m, p);
    const subs = [];
    const memento = over.memento || fake.memento();
    const context = { subscriptions: subs, globalState: memento, workspaceState: fake.memento(), globalStorageUri: vscode.Uri.file(tmp('storage')),
      extensionPath: root };
    const hostMod = require(path.join(root, 'src', 'host.js'));
    const make = require(path.join(root, 'src', 'token-choice.js')).create;
    const api = hostMod.start(context, { appendLine: (l) => control.state.log.push(l) }, { noticeDelayMs: 0, home: over.home || tmp('shared'),
      ...(over.chat ? { chat: true } : {}),
      tokenMode: over.switchHome ? (h, o) => make(h, Object.assign({}, o, { switchHome: over.switchHome })) : make });
    return { vscode, control, memento, api, close() { for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } undo(); } };
  };

  {
    const home = tmp('shared-first');
    const a = host({ home, answers: [[choice.ASK_HEAD, choice.CHOOSE]] });
    a.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'essential'));
    eq(a.memento.get(choice.START_KEY), 'new', 'a first install is recorded as one at once, before anything else writes to globalState');
    await wait(20);
    const asked = a.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD));
    eq(asked.map((s) => s.message), [choice.askText(['Codex Plus'])], 'the notice names the installed extension that uses Agent Tower');
    eq([choice.askText(['Claude Code Plus', 'Codex Plus', 'OpenCode Agent Plus']).includes('Choose which Claude Code Plus, Codex Plus and OpenCode Agent Plus features run.'),
      choice.askText([]).includes('Choose which Agent Tower features run.')], [true, true], 'and lists several, or says Agent Tower when the list is empty');
    eq(asked.map((s) => s.buttons), [[choice.CHOOSE, 'Learn More']],
      'a first install asks for a mode once, with one button for the list of modes, since five would be cut short, and one for the handbook');
    eq([a.control.state.configWrites, a.memento.get(choice.START_KEY)], [[['agentTower.tokenMode', 'essential']], 'asked'],
      'the mode picked is written to the user settings, and the notice is not owed any more');
    a.close();
    const again = host({ home, memento: a.memento });
    await wait(20);
    eq(again.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).length, 0, 'the next start does not ask again');
    again.close();
  }
  {
    const a = host({ answers: [[choice.ASK_HEAD, 'Learn More']] });
    await wait(20);
    eq([a.control.state.external, a.control.state.configWrites], [[choice.TOKEN_COSTS], []], 'Learn More opens the handbook\'s token chapter and changes nothing');
    a.close();
    const custom = host({ answers: [[choice.ASK_HEAD, choice.CHOOSE]] });
    custom.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'custom'));
    await wait(20);
    eq([custom.control.state.configWrites, custom.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings')],
      [[['agentTower.tokenMode', 'custom']], [['workbench.action.openSettings', '@id:codexPlus.workPlan,codexPlus.tellCodexYourTimeZone,'
        + 'codexPlus.conversationBrief,codexPlus.wakeUps,codexPlus.detachedEndNotices']]],
      'Custom from the notice opens the Settings editor on the feature settings of Codex Plus, the one extension installed');
    custom.close();
    const b = host({});
    await wait(20);
    eq([b.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), b.control.state.configWrites, b.memento.get(choice.START_KEY)],
      [true, [], 'asked'], 'closing the notice leaves the mode at its default, and it is not asked again');
    b.close();
    const listed = host({ answers: [[choice.ASK_HEAD, choice.CHOOSE]] });
    listed.control.state.onQuickPick = (qp) => qp.hide();
    await wait(20);
    eq([listed.control.state.quickPicks.length, listed.control.state.configWrites], [1, []], 'closing the list it opens changes nothing either');
    eq(listed.control.state.quickPicks[0].placeholder, 'What Codex Plus may add to the agent\'s context', 'the list says which installed extension adds to the context');
    listed.close();
  }
  {
    const home = tmp('shared-two');
    const a = host({ home }), b = host({ home });
    await wait(20);
    eq([a, b].map((w) => w.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).length), [1, 0],
      'of two windows of one client that start together, one asks');
    a.close(); b.close();
  }
  {
    const alone = host({ extensions: [] });
    await wait(20);
    eq([alone.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), alone.memento.get(choice.START_KEY)], [false, 'new'],
      'with nothing that uses this extension, nothing is asked yet');
    alone.control.state.extensions.push(CLAUDE());
    alone.control.fireExtensions();
    await wait(20);
    eq(alone.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), true, 'and it asks once an extension that uses it is installed');
    alone.close();
    const untrusted = host({ trusted: false });
    await wait(20);
    eq(untrusted.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), false, 'an untrusted window does not ask');
    untrusted.control.grantTrust();
    await wait(20);
    eq(untrusted.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), true, 'until the workspace is trusted');
    untrusted.close();
  }

  /* ── An earlier install ── */
  const earlier = (extra = {}) => { const m = fake.memento(); m.update('agentTower.hadDependents', true); for (const [k, v] of Object.entries(extra)) m.update(k, v); return m; };
  {
    const a = host({ memento: earlier(), config: { 'codexPlus.conversationBrief': false, 'claudeCodePlus.workPlan': true } });
    await wait(20);
    eq([a.control.state.said.some((s) => s.message.startsWith(choice.ASK_HEAD)), a.control.state.configWrites, a.memento.get(choice.START_KEY)],
      [false, [['agentTower.tokenMode', 'custom']], 'migrated'],
      'an earlier install is not asked; a feature setting changed from its default makes the mode Custom, once');
    eq(a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings'), [], 'without opening the Settings editor');
    a.close();
    const b = host({ memento: a.memento, config: { 'codexPlus.wakeUps': false } });
    await wait(20);
    eq(b.control.state.configWrites, [], 'and the next start does not look again');
    b.close();
    const oc = host({ memento: earlier(), extensions: [OPENCODE()], config: { 'opencodeAgentPlus.conversationBrief': false } });
    await wait(20);
    eq(oc.control.state.configWrites, [['agentTower.tokenMode', 'custom']], 'so does one of OpenCode Agent Plus\'s');
    oc.close();
  }
  {
    const a = host({ memento: earlier({ 'agentTower.oldSettingsAdopted': true }), config: { 'codexPlus.conversationBrief': true } });
    await wait(20);
    eq([a.control.state.configWrites, a.memento.get(choice.START_KEY), a.control.state.said.length], [[], 'migrated', 0],
      'with every feature setting at its default, or set to it, nothing is written');
    a.close();
    const chosen = host({ memento: earlier(), config: { 'codexPlus.wakeUps': false, 'agentTower.tokenMode': 'essential' } });
    await wait(20);
    eq(chosen.control.state.configWrites, [], 'a mode already chosen is left as it is');
    chosen.close();
    const m = fake.memento();
    m.update('agentTower.timeZone', 'Europe/Paris');
    const anyKey = host({ memento: m, config: { 'claudeCodePlus.conversationBrief': false } });
    await wait(20);
    eq([anyKey.control.state.configWrites, anyKey.control.state.said.length], [[['agentTower.tokenMode', 'custom']], 0],
      'any key an earlier version left counts as an earlier install');
    anyKey.close();
    const untrusted = host({ trusted: false, memento: earlier(), config: { 'codexPlus.conversationBrief': false } });
    await wait(20);
    eq(untrusted.control.state.configWrites, [], 'an untrusted window writes nothing');
    untrusted.control.grantTrust();
    await wait(20);
    eq(untrusted.control.state.configWrites, [['agentTower.tokenMode', 'custom']], 'until the workspace is trusted');
    untrusted.close();
  }
  {
    const noKeys = fake.memento();
    noKeys.update('agentTower.hadDependents', true);
    delete noKeys.keys;
    const a = host({ memento: noKeys, config: { 'codexPlus.workPlan': false } });
    await wait(20);
    eq(a.control.state.configWrites, [['agentTower.tokenMode', 'custom']], 'a memento that cannot list its keys is asked for the keys earlier versions wrote');
    a.close();
  }

  /* ── The status bar entry and its list ── */
  {
    const a = host({ memento: earlier(), extensions: [CODEX(), CLAUDE()] });
    await wait(20);
    const item = a.control.state.status.find((s) => s.id === 'agentTower.tokenMode');
    eq([!!item, item && item.shown, item && item.text, item && item.command], [true, true, '$(dashboard) All', 'agentTower.chooseTokenMode'],
      'the status bar entry shows the mode\'s short name and opens the list');
    eq(item.tooltip.split('\n'), ['Token mode: All features',
      'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search (auto)',
      'What the extensions show in VS Code costs no tokens.', 'Click to choose another mode.'],
    'its hover says what the mode adds to the agent\'s context, and that the rest costs nothing');
    const texts = {};
    for (const mode of MODES) {
      a.control.state.config['agentTower.tokenMode'] = mode;
      a.control.changeConfig(['agentTower.tokenMode']);
      texts[mode] = [item.text, item.tooltip.split('\n')[1], item.tooltip.split('\n')[2]];
    }
    eq(texts, {
      interface: ['$(dashboard) Interface', 'Adds to the agent\'s context: nothing', 'Left out: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search'],
      essential: ['$(dashboard) Essential', 'Adds to the agent\'s context: work plan, time-zone note, image note, supervisor note, skill search (auto)', 'Left out: conversation brief, wake-ups, notices when a detached command stops'],
      all: ['$(dashboard) All', 'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search (auto)', 'What the extensions show in VS Code costs no tokens.'],
      custom: ['$(dashboard) Custom', 'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search (auto)', 'What the extensions show in VS Code costs no tokens.'],
    }, 'each mode is drawn as soon as it is chosen');
    a.control.state.config['claudeCodePlus.conversationBrief'] = false;
    a.control.state.config['codexPlus.wakeUps'] = false;
    a.control.changeConfig(['codexPlus.wakeUps']);
    eq(item.tooltip.split('\n').slice(1, 3), ['Adds to the agent\'s context: work plan, time-zone note, conversation brief (Codex Plus), notices when a detached command stops, image note, supervisor note, skill search (auto)',
      'Left out: conversation brief (Claude Code Plus), wake-ups'], 'in Custom it follows each extension\'s own settings, naming the extension where they differ');
    a.control.state.config['agentTower.tokenMode'] = 'essential';
    a.control.changeConfig(['agentTower.tokenMode']);

    let shown = null;
    a.control.state.onQuickPick = (qp) => { shown = { title: qp.title, items: qp.items.map((i) => ({ label: i.label, description: i.description, detail: i.detail })),
      active: qp.activeItems.map((i) => i.mode) }; qp.accept(qp.items[0]); };
    const picked = await a.control.state.handlers['agentTower.chooseTokenMode']();
    eq(shown && shown.items, [
      { label: 'Interface features', description: 'no tokens', detail: 'Adds nothing to the agent\'s context, and unloads the work plan plugin.' },
      { label: 'Essential features', description: '$(check) current', detail: 'Adds the work plan and the time-zone, image and supervisor notes.' },
      { label: 'All features', description: 'default', detail: 'Essential, plus the brief, wake-ups and detached-command notices.' },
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
    const query = '@id:claudeCodePlus.workPlan,claudeCodePlus.tellClaudeYourTimeZone,claudeCodePlus.conversationBrief,'
      + 'claudeCodePlus.detachedEndNotices,'
      + 'codexPlus.workPlan,codexPlus.tellCodexYourTimeZone,codexPlus.conversationBrief,codexPlus.wakeUps,codexPlus.detachedEndNotices';
    for (const pass of [1, 2]) {
      a.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'custom'));
      await a.control.state.handlers['agentTower.chooseTokenMode']();
      eq([a.control.state.config['agentTower.tokenMode'], a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings').length,
        (a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings').pop() || [])[1]], ['custom', pass, query],
      pass === 1 ? 'picking Custom opens the Settings editor on the feature settings of the extensions installed'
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
    const a = host({ memento: earlier(), extensions: [CLAUDE()] });
    await wait(20);
    const item = a.control.state.status.find((s) => s.id === 'agentTower.tokenMode');
    eq(item.tooltip.split('\n')[1], 'Adds to the agent\'s context: work plan, time-zone note, conversation brief, notices when a detached command stops, image note, supervisor note, skill search (auto)', 'with only Claude Code Plus installed, only its features are listed');
    a.close();
    const oc = host({ memento: earlier(), extensions: [OPENCODE()] });
    await wait(20);
    eq(oc.control.state.status.find((s) => s.id === 'agentTower.tokenMode').tooltip.split('\n')[1], 'Adds to the agent\'s context: work plan, time-zone note, conversation brief, image note, supervisor note, skill search (auto)',
      'with only OpenCode Agent Plus installed, only its three are listed');
    oc.control.state.onQuickPick = (qp) => qp.accept(qp.items.find((i) => i.mode === 'custom'));
    await oc.control.state.handlers['agentTower.chooseTokenMode']();
    eq(oc.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings'), [['workbench.action.openSettings', '@id:opencodeAgentPlus.workPlan,opencodeAgentPlus.tellOpenCodeYourTimeZone,opencodeAgentPlus.conversationBrief']],
      'and picking Custom opens the Settings editor on those three settings');
    oc.close();
    const both = host({ memento: earlier(), extensions: [CODEX(), OPENCODE()], config: { 'agentTower.tokenMode': 'custom', 'opencodeAgentPlus.workPlan': false } });
    await wait(20);
    eq(both.control.state.status.find((s) => s.id === 'agentTower.tokenMode').tooltip.split('\n').slice(1, 3), [
      'Adds to the agent\'s context: work plan (Codex Plus), time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search (auto)',
      'Left out: work plan (OpenCode Agent Plus)'], 'an extension not offered when this one is alone is named as its manifest names it');
    both.close();
    const searching = host({ memento: earlier(), extensions: [CLAUDE()] });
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
    const alone = host({ memento: earlier(), extensions: [] });
    await wait(20);
    eq(alone.control.state.status.find((s) => s.id === 'agentTower.tokenMode').shown, false, 'with nothing that uses this extension the entry is hidden, as the views are');
    alone.close();
  }

  /* ── Agent Tower's own chat pages ── */
  /* A switch record (src/switch-record.js) in a folder of its own, giving each part in `parts` its state; every other
     part is legacy. */
  const record = (parts = {}) => {
    const dir = tmp('switch');
    const entries = Object.entries(parts).map(([part, state]) => [part, { state, since: 1, by: 'host' }]);
    fs.writeFileSync(path.join(dir, 'switch.json'), JSON.stringify({ format: 1, parts: Object.fromEntries(entries) }) + '\n');
    return dir;
  };
  const tipOf = (w) => (w.control.state.status.find((s) => s.id === 'agentTower.tokenMode') || {}).tooltip || '';
  const CHAT_QUERY = `@id:${CHAT_KEYS.join(',')}`;
  const CHAT_ON = 'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search (auto)';
  const NO_CODEX = 'Agent Tower\'s work plan plugin is not in Codex conversations.';
  const IN_CODEX = 'Token mode in Codex conversations: ';
  {
    const a = host({ chat: true, extensions: [], switchHome: record(), answers: [[choice.ASK_HEAD, choice.CHOOSE]] });
    let placeholder = '';
    a.control.state.onQuickPick = (qp) => { placeholder = qp.placeholder; qp.accept(qp.items.find((i) => i.mode === 'custom')); };
    await wait(20);
    eq(a.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).map((s) => s.message),
      ['Some features add text to the agent\'s context and use tokens. Choose which Agent Tower features run. You can change this later from the token mode entry in the status bar.'],
      'with the chat pages and nothing that uses this extension, a first install asks for a mode, naming Agent Tower');
    eq(placeholder, 'What Agent Tower may add to the agent\'s context', 'the list it opens says Agent Tower adds to the context');
    eq(a.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings'), [['workbench.action.openSettings', CHAT_QUERY]],
      'and Custom opens the Settings editor on the seven settings of the chat pages alone');
    a.close();
    const both = host({ chat: true, extensions: [CLAUDE()], switchHome: record() });
    await wait(20);
    eq(both.control.state.said.filter((s) => s.message.startsWith(choice.ASK_HEAD)).map((s) => s.message),
      [choice.askText(['Claude Code Plus', 'Agent Tower'])], 'with Claude Code Plus as well, the notice names it and then Agent Tower');
    eq(choice.askText(['Claude Code Plus', 'Agent Tower']).includes('Choose which Claude Code Plus and Agent Tower features run.'), true,
      'as one list');
    both.close();
  }
  {
    const a = host({ chat: true, extensions: [], memento: earlier(), switchHome: record() });
    await wait(20);
    const item = a.control.state.status.find((s) => s.id === 'agentTower.tokenMode');
    eq([item.shown, item.tooltip.split('\n')], [true, ['Token mode: All features', CHAT_ON, NO_CODEX,
      'What the extensions show in VS Code costs no tokens.', 'Click to choose another mode.']],
    'with the chat pages alone, the hover lists their features, wake-ups and detached-command notices among them, and says Agent Tower\'s work plan plugin is not in Codex conversations');
    const lines = {};
    for (const mode of MODES) {
      a.control.state.config['agentTower.tokenMode'] = mode;
      a.control.changeConfig(['agentTower.tokenMode']);
      lines[mode] = item.tooltip.split('\n').slice(1, -2);
    }
    eq(lines, {
      interface: ['Adds to the agent\'s context: nothing', 'Left out: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search'],
      essential: ['Adds to the agent\'s context: work plan, time-zone note, image note, supervisor note, skill search (auto)', 'Left out: conversation brief, wake-ups, notices when a detached command stops', NO_CODEX],
      all: [CHAT_ON, NO_CODEX],
      custom: [CHAT_ON, NO_CODEX],
    }, 'the Codex line follows the other lines in every mode that adds something, and Interface features, which adds nothing, has none');
    a.control.state.config['agentTower.chat.tellClaudeYourTimeZone'] = false;
    a.control.changeConfig(['agentTower.chat.tellClaudeYourTimeZone']);
    eq(item.tooltip.split('\n').slice(1, 3), ['Adds to the agent\'s context: work plan, time-zone note (Agent Tower for OpenCode, Agent Tower for Codex), conversation brief, wake-ups, '
      + 'notices when a detached command stops, image note, supervisor note, skill search (auto)',
    'Left out: time-zone note (Agent Tower for Claude Code)'], 'in Custom, the chat pages\' time-zone settings, when they differ, are named by agent');
    a.control.state.config['agentTower.tokenMode'] = 'all';
    a.control.changeConfig(['agentTower.tokenMode']);
    const lines2 = await a.control.state.handlers['agentTower.showStatus']();
    eq(lines2.filter((l) => l.startsWith('Token mode')), [`Token mode: All features (agentTower.tokenMode); ${CHAT_ON.replace('Adds', 'adds')}`,
      `${IN_CODEX}no work plan plugin, as the switch record's codex part leaves it to Codex Plus, which is not installed here; notices when a detached command stops on`],
    'Show Status says it too, on a line of its own for Codex conversations that names who has their plugin');
    a.close();
  }
  {
    const withCodex = host({ chat: true, extensions: [CODEX()], memento: earlier(), switchHome: record() });
    await wait(20);
    eq(tipOf(withCodex).split('\n'), ['Token mode: All features',
      'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search (auto)',
      'What the extensions show in VS Code costs no tokens.', 'Click to choose another mode.'], 'with Codex Plus installed there is no Codex line');
    withCodex.close();
    const moved = {};
    for (const state of ['migrating', 'agent-tower', 'from-a-newer-build']) {
      const w = host({ chat: true, extensions: [], memento: earlier(), switchHome: record({ codex: state }) });
      await wait(20);
      moved[state] = tipOf(w).includes(NO_CODEX);
      w.close();
    }
    eq(moved, { migrating: false, 'agent-tower': false, 'from-a-newer-build': false }, 'nor when the switch record no longer gives the codex part to Codex Plus');
    const claude = host({ chat: true, extensions: [CLAUDE()], memento: earlier(), switchHome: record() });
    await wait(20);
    eq(tipOf(claude).split('\n'), ['Token mode: All features',
      'Adds to the agent\'s context: work plan, time-zone note, conversation brief, wake-ups, notices when a detached command stops, image note, supervisor note, skill search (auto)',
      NO_CODEX, 'What the extensions show in VS Code costs no tokens.', 'Click to choose another mode.'],
    'with Claude Code Plus and the chat pages, the hover lists the features of both, and Codex is still left out');
    claude.close();
    const legacyOnly = host({ extensions: [CLAUDE()], memento: earlier(), switchHome: record() });
    await wait(20);
    eq(tipOf(legacyOnly).includes('work plan plugin is not in'), false, 'without the chat pages there is no such line');
    legacyOnly.close();
    const home = record();
    const watched = host({ chat: true, extensions: [], memento: earlier(), switchHome: home });
    await wait(20);
    const before = tipOf(watched).includes(NO_CODEX);
    fs.writeFileSync(path.join(home, 'switch.json'), JSON.stringify({ format: 1, parts: { codex: { state: 'agent-tower', since: 2, by: 'host' } } }) + '\n');
    for (let i = 0; i < 300 && tipOf(watched).includes(NO_CODEX); i++) await wait(10);
    eq([before, tipOf(watched).includes(NO_CODEX)], [true, false], 'and the hover is drawn again when the switch record changes');
    watched.close();
  }
  /* Show Status's line for Codex conversations, by whose work plan plugin Codex has. */
  {
    const codexOf = async (w) => (await w.control.state.handlers['agentTower.showStatus']()).filter((l) => l.startsWith(IN_CODEX));
    const reset = (w, config) => {
      for (const k of Object.keys(w.control.state.config)) if (/^(agentTower\.(tokenMode|chat\.)|codexPlus\.)/.test(k)) delete w.control.state.config[k];
      Object.assign(w.control.state.config, config);
      w.control.changeConfig(Object.keys(config).concat('agentTower.tokenMode'));
    };
    const ALL_ON = 'work plan on, time-zone note on, conversation brief on, wake-ups on, notices when a detached command stops on';
    const ours = host({ chat: true, extensions: [], memento: earlier(), switchHome: record({ codex: 'agent-tower' }) });
    await wait(20);
    const said = {};
    for (const [name, config] of Object.entries({
      all: {},
      essential: { 'agentTower.tokenMode': 'essential' },
      interface: { 'agentTower.tokenMode': 'interface' },
      custom: { 'agentTower.tokenMode': 'custom', 'agentTower.chat.workPlan': false, 'agentTower.chat.tellCodexYourTimeZone': false,
        'agentTower.chat.codex.wakeUps': false, 'agentTower.chat.tellClaudeYourTimeZone': true },
      customCodexPlus: { 'agentTower.tokenMode': 'custom', 'codexPlus.workPlan': false, 'codexPlus.wakeUps': false },
    })) {
      reset(ours, config);
      said[name] = await codexOf(ours);
    }
    const mine = `${IN_CODEX}their work plan plugin is Agent Tower's (the switch record's codex part is agent-tower); `;
    eq(said, {
      all: [mine + ALL_ON],
      essential: [`${mine}work plan on, time-zone note on, conversation brief off, wake-ups off, notices when a detached command stops off`],
      interface: [`${mine}work plan off, time-zone note off, conversation brief off, wake-ups off, notices when a detached command stops off`],
      custom: [`${mine}work plan off, time-zone note off, conversation brief on, wake-ups off, notices when a detached command stops on`],
      customCodexPlus: [mine + ALL_ON],
    }, 'with the codex part Agent Tower\'s, the line says so and follows the mode, and in Custom the chat pages\' own Codex settings, not Codex Plus\'s');
    ours.close();
    const moving = host({ chat: true, extensions: [], memento: earlier(), switchHome: record({ codex: 'migrating' }) });
    await wait(20);
    eq(await codexOf(moving), [`${IN_CODEX}their work plan plugin is Agent Tower's (the switch record's codex part is migrating); ${ALL_ON}`],
      'and while the part is migrating to Agent Tower it is Agent Tower\'s already');
    moving.close();
    const restricted = host({ chat: true, trusted: false, extensions: [], memento: earlier(), switchHome: record({ codex: 'agent-tower' }) });
    await wait(20);
    eq(await codexOf(restricted), [`${mine}work plan on, time-zone note on, conversation brief on, wake-ups off, notices when a detached command stops off`],
      'in Restricted Mode the engine sends neither wake-ups nor notices, which start a turn nobody asked for');
    restricted.close();
    const theirs = host({ chat: true, extensions: [CODEX()], memento: earlier(), switchHome: record() });
    await wait(20);
    reset(theirs, { 'agentTower.tokenMode': 'custom', 'codexPlus.conversationBrief': false, 'agentTower.chat.workPlan': false });
    const lines = await theirs.control.state.handlers['agentTower.showStatus']();
    eq(lines.filter((l) => l.startsWith(IN_CODEX)), [`${IN_CODEX}their work plan plugin is Codex Plus's (the switch record's codex part is legacy), whose settings give `
      + 'work plan on, time-zone note on, conversation brief off; wake-ups off, as Agent Tower sends only those set through its own plugin; notices when a detached command stops on'],
    'with the part legacy and Codex Plus installed, Codex Plus\'s settings decide what its plugin adds, and Agent Tower sends no wake-ups');
    eq(lines.filter((l) => l.startsWith('Token mode:')).length, 1, 'beside the line for the extensions\' switches together');
    theirs.close();
    const plain = host({ extensions: [CODEX()], memento: earlier(), switchHome: record() });
    await wait(20);
    eq(await codexOf(plain), [], 'without the chat pages there is no line for Codex conversations');
    plain.close();
  }
  {
    const self = 'xnervwang.agent-tower';
    const legacy = () => 'legacy';
    eq([choice.agentsLeftOut([self], legacy), choice.agentsLeftOut([self, 'xnervwang.codex-plus'], legacy),
      choice.agentsLeftOut([self], (p) => (p === 'codex' ? 'agent-tower' : 'legacy')), choice.agentsLeftOut([self], () => 'agent-tower')],
    [['Codex'], [], [], []], 'Codex is left out only while neither Codex Plus nor the switch record gives it the plugin');
    eq(choice.AGENTS.map((g) => [g.name, g.whileLegacy]), [['OpenCode', true], ['Claude Code', null], ['Codex', false]],
      'OpenCode always gets it from the chat pages, and Claude Code with its part legacy and no Claude Code Plus is not judged');
    eq(choice.tipLines('all', ['work plan'], [], ['Claude Code', 'Codex'])[2], 'Agent Tower\'s work plan plugin is not in Claude Code and Codex conversations.',
      'two agents left out are named in one line');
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
