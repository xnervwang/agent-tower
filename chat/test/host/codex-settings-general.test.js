// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex Settings tab's General section (src/host/codex-settings-panel.js): what it reads from this extension's own
 * settings without Codex, what each of its rows writes, and the others' tabs counted from a section read without being
 * shown (peek).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');
const { createCodexSettings, SECTIONS, GENERAL, codexContextMeter } = require('../../src/host/codex-settings-panel');

const { RESET_WORDS, configWarnings, BROWSE } = require('../../src/host/codex-settings-panel');

function make(config = {}, engine = null) {
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, config);
  /* VS Code's inspect, which General reads to tell a three-way choice the user set from the default. */
  const plain = vscode.workspace.getConfiguration;
  vscode.workspace.getConfiguration = (section) => Object.assign(plain(section), {
    inspect: (k) => { const full = section ? `${section}.${k}` : k; return full in control.state.config ? { key: full, globalValue: control.state.config[full] } : { key: full }; } });
  const posts = [];
  const opened = [];
  vscode.window.createWebviewPanel = () => ({
    webview: { html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: (u) => u, cspSource: 'x' },
    onDidDispose: () => ({ dispose() {} }), reveal() {}, dispose() {},
  });
  vscode.env.openExternal = async (u) => { opened.push(String(u)); return true; };
  vscode.Uri.parse = (s) => s;
  const s = createCodexSettings({ vscode, extensionUri: vscode.Uri.file('/x'), engine: () => engine, channels: () => [], conversation: () => null, folder: () => '',
    openConfig: async () => {} });
  s.open({});
  const section = (name) => posts.filter((m) => m.type === 'section' && m.section === name).pop();
  const notice = () => posts.filter((m) => m.type === 'notice').pop();
  return { s, control, posts, section, opened, vscode, notice };
}

/* An engine with the calls the tab makes, each recorded; `fail` names the ones that throw. */
function engineOf(over = {}, fail = {}) {
  const calls = [];
  const call = (name, answer) => async (o) => { calls.push([name, o]); if (fail[name]) throw new Error(fail[name]); return typeof answer === 'function' ? answer(o) : answer; };
  const e = {
    calls,
    configFile: call('configFile', { path: '/h/config.toml', exists: true, warnings: [{ summary: 'Unknown key', details: 'foo', path: '/h/config.toml', range: { start: { line: 3, column: 7 }, end: { line: 3, column: 9 } } }] }),
    personalization: call('personalization', { instructions: { path: '/h/AGENTS.md', contents: '' }, memories: { available: false } }),
    saveInstructions: call('saveInstructions', {}),
    mcpServers: call('mcpServers', { servers: [] }),
    setMcpServerEnabled: call('setMcpServerEnabled', {}),
    hookList: call('hookList', { hooks: [], errors: [], warnings: [] }),
    pluginList: call('pluginList', { plugins: [{ id: 'wp@m', installed: true, marketplace: 'm' }], featureEnabled: true }),
    usageAndBilling: call('usageAndBilling', { signIn: { kind: '' }, why: 'Not signed in to Codex' }),
    skillList: call('skillList', { skills: [{ name: 's', path: '/s/SKILL.md' }] }),
    ...over,
  };
  for (const [k, v] of Object.entries(over)) if (v === true) e[k] = call(k, {});
  return e;
}

test('General comes first and is read from this extension\'s settings, with no Codex running', async () => {
  assert.equal(SECTIONS[0], 'general');
  const t = make({ 'agentTower.chat.codex.reviewDelivery': 'detached', 'agentTower.chat.codex.followUpQueueMode': 'steer', 'agentTower.chat.contextMeter': false,
    'agentTower.chat.useCtrlEnterToSend': true });
  await t.s.onMessage({ type: 'ready' });
  assert.deepEqual(t.section('general').data, { reviewDelivery: 'detached', followUp: 'steer', contextMeter: false, send: 'cmdAlways', threeSends: true, language: 'auto',
    platform: process.platform }, 'Send message follows the Ctrl+Enter switch while the three-way setting is not set; the platform names the shortcuts\' modifier');
});

test('each of General\'s rows writes its setting, a value it does not take is left alone, and the section is read again', async () => {
  const t = make();
  await t.s.onMessage({ type: 'setGeneral', key: 'reviewDelivery', value: 'detached' });
  await t.s.onMessage({ type: 'setGeneral', key: 'followUp', value: 'steer' });
  await t.s.onMessage({ type: 'setGeneral', key: 'contextMeter', value: false });
  await t.s.onMessage({ type: 'setGeneral', key: 'send', value: 'cmdAlways' });
  await t.s.onMessage({ type: 'setGeneral', key: 'send', value: 'cmdIfMultiline' });
  await t.s.onMessage({ type: 'setGeneral', key: 'followUp', value: 'sideways' });
  await t.s.onMessage({ type: 'setGeneral', key: 'tokenMode', value: 'x' });
  assert.deepEqual(t.control.state.configWrites.map((w) => [w[0], w[1]]), [['agentTower.chat.codex.reviewDelivery', 'detached'], ['agentTower.chat.codex.followUpQueueMode', 'steer'],
    ['agentTower.chat.codex.contextMeter', false], ['agentTower.chat.codex.composerEnterBehavior', 'cmdAlways'], ['agentTower.chat.codex.composerEnterBehavior', 'cmdIfMultiline']]);
  assert.deepEqual(t.section('general').data.send, 'cmdIfMultiline', 'Send message writes the three-way setting, so all three choices are kept');
  assert.deepEqual(Object.keys(GENERAL), ['reviewDelivery', 'followUp', 'contextMeter']);
});

test('Codex pages have their own Show context usage setting: while it is unset they follow the shared setting, and with neither set the ring is off, as on Codex\'s own page', async () => {
  const fresh = make();
  await fresh.s.onMessage({ type: 'ready' });
  assert.equal(fresh.section('general').data.contextMeter, false, 'neither set: off, as Codex\'s own Show context usage is in a new setup');
  assert.equal(codexContextMeter({ inspect: () => ({}), get: (k, d) => d }), false, 'and the page\'s meter is off too');
  const on = make({ 'agentTower.chat.contextMeter': true });
  await on.s.onMessage({ type: 'ready' });
  assert.equal(on.section('general').data.contextMeter, true, 'the shared setting on: the Codex page is on too');
  const shared = make({ 'agentTower.chat.contextMeter': false });
  await shared.s.onMessage({ type: 'ready' });
  assert.equal(shared.section('general').data.contextMeter, false, 'the shared setting off: the Codex page is off too');
  const own = make({ 'agentTower.chat.contextMeter': false, 'agentTower.chat.codex.contextMeter': true });
  await own.s.onMessage({ type: 'ready' });
  assert.equal(own.section('general').data.contextMeter, true, 'set, the Codex setting wins');
  await own.s.onMessage({ type: 'setGeneral', key: 'contextMeter', value: false });
  assert.deepEqual(own.control.state.configWrites.map((w) => [w[0], w[1]]), [['agentTower.chat.codex.contextMeter', false]], 'a change writes only the Codex setting');
  const index = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(index, /else if \(e\.affectsConfiguration\(`\$\{brand\.prefix\}\.codex\.contextMeter`\)\) for \(const c of chats\) c\.postView\(\);/, 'a change to the Codex setting reaches open pages at once');
  assert.match(index, /return PAGE_PARTS\.filter\(\(k\) => \(k === 'contextMeter' && engine === 'codex' \? !codexContextMeter\(c\) : c\.get\(k, true\) === false\)\);/, 'a Codex page reads it for its meter');
});

test('peek reads a section for the tabs\' counts without making it the one shown; Learn more goes only to Codex\'s docs', async () => {
  const engine = { mcpServers: async () => ({ servers: [{ name: 'a', configured: true }] }), pluginList: async () => ({ plugins: [] }), configFile: async () => ({ path: '/c', exists: true }) };
  const t = make({}, engine);
  await t.s.onMessage({ type: 'read', section: 'mcp' });
  await t.s.onMessage({ type: 'peek', section: 'plugins' });
  assert.deepEqual(t.section('plugins').data.plugins, []);
  t.posts.length = 0;
  await t.s.onMessage({ type: 'channel', name: 'nope' });
  await t.s.onMessage({ type: 'ready' });
  assert.equal(t.posts.filter((m) => m.type === 'section').pop().section, 'mcp', 'the section shown is still MCP servers');
  await t.s.onMessage({ type: 'openDocs', url: 'https://developers.openai.com/codex/hooks' });
  await t.s.onMessage({ type: 'openDocs', url: 'https://example.com/codex/hooks' });
  assert.deepEqual(t.opened, ['https://developers.openai.com/codex/hooks']);
});

test('Usage & billing is listed only with a ChatGPT sign-in; Plugins by Codex\'s plugins feature', async () => {
  const navOf = async (usage, plugins) => {
    const t = make({}, engineOf({ usageAndBilling: async () => usage, pluginList: async () => plugins }));
    await t.s.onMessage({ type: 'ready' });
    const n = t.posts.filter((m) => m.type === 'nav').pop();
    return n && [n.usage, n.plugins];
  };
  assert.deepEqual(await navOf({ signIn: { kind: '' } }, { plugins: [] }), [false, true], 'not signed in: no Usage & billing');
  assert.deepEqual(await navOf({ signIn: { kind: 'apiKey' } }, { plugins: [], featureEnabled: true }), [false, true], 'an API key: none either');
  assert.deepEqual(await navOf({ signIn: { kind: 'chatgpt' } }, { plugins: [] }), [true, true]);
  assert.deepEqual(await navOf({ signIn: { kind: 'chatgpt' } }, { plugins: [], featureEnabled: false }), [true, false], 'Skills in Plugins\' place while the feature is off');
});

test('Configuration gives the warnings Codex gave, and Open file opens at the line they name', async () => {
  assert.deepEqual(configWarnings([{ summary: 'S', details: 'D', path: '/p', range: { start: { line: 2, column: 4 } } }, { summary: '' }, null, { summary: 'T' }]),
    [{ summary: 'S', details: 'D', path: '/p', range: { start: { line: 2, column: 4 } } }, { summary: 'T', details: null, path: null, range: null }]);
  const t = make({}, engineOf());
  await t.s.onMessage({ type: 'read', section: 'configuration' });
  assert.equal(t.section('configuration').data.warnings[0].summary, 'Unknown key');
  const shown = [];
  t.vscode.Range = class { constructor(a, b, c, d) { this.at = [a, b, c, d]; } };
  t.vscode.window.showTextDocument = async (uri, opts) => { shown.push([uri.fsPath || String(uri), opts && opts.selection && opts.selection.at]); };
  await t.s.onMessage({ type: 'openFile', path: '/h/config.toml', line: 3, column: 7 });
  await t.s.onMessage({ type: 'openFile', path: '/h/AGENTS.md' });
  assert.deepEqual(shown, [['/h/config.toml', [2, 6, 2, 6]], ['/h/AGENTS.md', undefined]]);
});

test('Save says Instructions updated, or Unable to save instructions, as Codex\'s page does', async () => {
  const ok = make({}, engineOf());
  await ok.s.onMessage({ type: 'saveInstructions', contents: 'Be brief.' });
  assert.deepEqual([ok.notice().text, ok.notice().ok, ok.notice().what], ['Instructions updated', true, 'instructions']);
  const bad = make({}, engineOf({}, { saveInstructions: 'EACCES' }));
  await bad.s.onMessage({ type: 'saveInstructions', contents: 'Be brief.' });
  assert.deepEqual([bad.notice().text, bad.notice().ok], ['Unable to save instructions', undefined]);
});

test('Reload hooks says Refreshed hooks once they are read again', async () => {
  const t = make({}, engineOf());
  await t.s.onMessage({ type: 'read', section: 'hooks' });
  assert.equal(t.notice(), undefined, 'a plain read says nothing');
  await t.s.onMessage({ type: 'read', section: 'hooks', refresh: true });
  assert.deepEqual([t.notice().text, t.notice().ok], ['Refreshed hooks', true]);
});

test('an MCP server\'s form writes through the engine, says what failed, and Restart extension shows after a change', async () => {
  const before = { command: 'npx', args: ['srv'], enabled: true };
  const writes = [];
  const e = engineOf({ writeMcpServer: async (o) => { writes.push(o); return {}; }, reloadMcpServers: true, loginMcpServer: async () => ({ authorizationUrl: 'https://auth.example/x' }),
    mcpServers: async () => ({ servers: [{ name: 'echo', configured: true, config: before }, { name: 'wp', configured: false }] }) });
  const t = make({}, e);
  await t.s.onMessage({ type: 'read', section: 'mcp' });
  assert.deepEqual([t.section('mcp').data.can, t.section('mcp').data.restart], [{ writeMcpServer: true, loginMcpServer: true, reloadMcpServers: true }, false]);
  await t.s.onMessage({ type: 'saveMcp', name: 'bad name', config: { command: 'x' } });
  assert.equal(t.notice().text, 'Could not save MCP server', 'a name config.toml does not take is not written');
  const config = { command: 'npx', args: ['-y', 'srv'], enabled: true };
  await t.s.onMessage({ type: 'saveMcp', name: 'echo', config });
  assert.deepEqual(writes.pop(), { name: 'echo', value: config, previous: before, changedFields: ['args'] }, 'the entry, the one it replaces and the fields the form changed');
  const saved = t.posts.filter((m) => m.type === 'notice').pop();
  assert.deepEqual([saved.ok, saved.what], [true, 'mcpSaved']);
  assert.equal(t.section('mcp').data.restart, true, 'Restart extension once a server changed');
  await t.s.onMessage({ type: 'restartMcp' });
  assert.equal(t.section('mcp').data.restart, false, 'and not after it was used');
  await t.s.onMessage({ type: 'loginMcp', name: 'echo' });
  assert.deepEqual(t.opened, ['https://auth.example/x'], 'Authenticate opens the server\'s sign-in page');
  await t.s.onMessage({ type: 'removeMcp', name: 'echo' });
  assert.deepEqual([writes.pop(), t.notice().what], [{ name: 'echo', value: null, previous: before }, 'mcpRemoved'], 'Uninstall writes no entry for it');
  const fails = make({}, engineOf({ writeMcpServer: true }, { writeMcpServer: 'bad TOML' }));
  await fails.s.onMessage({ type: 'saveMcp', name: 'echo', config });
  assert.equal(fails.notice().text, 'bad TOML', 'Codex\'s words when it gives some');
  const blank = make({}, engineOf({ writeMcpServer: true }, { writeMcpServer: ' ' }));
  await blank.s.onMessage({ type: 'removeMcp', name: 'echo' });
  assert.equal(blank.notice().text, 'Could not uninstall MCP server', 'else its own');
  const none = make({}, engineOf());
  await none.s.onMessage({ type: 'read', section: 'mcp' });
  assert.deepEqual(none.section('mcp').data.can, { writeMcpServer: false, loginMcpServer: false, reloadMcpServers: false }, 'an engine without them is offered none');
});

test('Plugins: Browse directory opens ChatGPT\'s, a marketplace is added, upgraded and removed with its plugins after asking', async () => {
  const added = [];
  const e = engineOf({ addMarketplace: async (o) => { added.push(o); return { marketplaceName: 'acme', alreadyAdded: added.length > 1 }; }, removeMarketplace: true,
    upgradeMarketplace: true, uninstallCodexPlugin: true });
  const t = make({}, e);
  await t.s.onMessage({ type: 'openBrowse' });
  assert.deepEqual(t.opened, [BROWSE]);
  assert.equal(BROWSE, 'https://chatgpt.com/plugins');
  await t.s.onMessage({ type: 'read', section: 'plugins' });
  assert.equal(t.section('plugins').data.can.addMarketplace, true);
  await t.s.onMessage({ type: 'addMarketplace', source: 'acme/plugins', refName: 'main', sparsePaths: ['plugins/codex'] });
  assert.deepEqual([t.notice().text, t.notice().what], ['acme marketplace added', 'marketAdded']);
  assert.deepEqual(added, [{ source: 'acme/plugins', refName: 'main', sparsePaths: ['plugins/codex'] }]);
  await t.s.onMessage({ type: 'addMarketplace', source: 'acme/plugins' });
  assert.deepEqual([t.notice().text, t.notice().ok], ['acme is already added', undefined]);
  await t.s.onMessage({ type: 'upgradeMarketplace', name: 'm' });
  assert.equal(t.notice().text, 'm marketplace upgraded');
  const broken = make({}, engineOf({ upgradeMarketplace: async () => ({ errors: [{ marketplaceName: 'm', message: 'git failed' }] }) }));
  await broken.s.onMessage({ type: 'upgradeMarketplace', name: 'm' });
  assert.equal(broken.notice().text, 'Failed to upgrade marketplace', 'an upgrade that reports errors did not take');
  await t.s.onMessage({ type: 'removeMarketplace', name: 'm' });
  const asked = t.control.state.said.pop();
  assert.deepEqual([asked.message, asked.buttons, /will be uninstalled/.test(asked.options.detail)], ['Remove m?', ['Uninstall & remove'], true]);
  assert.equal(e.calls.filter((c) => c[0] === 'removeMarketplace').length, 0, 'a no removes nothing');
  t.control.state.answers.push(['Remove m?', 'Uninstall & remove']);
  await t.s.onMessage({ type: 'removeMarketplace', name: 'm' });
  assert.deepEqual(e.calls.filter((c) => c[0] === 'uninstallCodexPlugin' || c[0] === 'removeMarketplace').map((c) => [c[0], c[1].id || c[1].name]),
    [['uninstallCodexPlugin', 'wp@m'], ['removeMarketplace', 'm']]);
  assert.equal(t.notice().text, 'm marketplace removed');
  const bad = make({}, engineOf({ addMarketplace: true }, { addMarketplace: 'no such repo' }));
  await bad.s.onMessage({ type: 'addMarketplace', source: 'x' });
  assert.equal(bad.notice().text, 'Failed to add marketplace');
});

test('Skills read every skill Codex has, and a skill\'s switch writes through the engine', async () => {
  const e = engineOf({ setSkillEnabled: true });
  const t = make({}, e);
  await t.s.onMessage({ type: 'read', section: 'skills' });
  assert.deepEqual([t.section('skills').data.skills.map((s) => s.name), t.section('skills').data.can, e.calls.find((c) => c[0] === 'skillList')[1].all], [['s'], { setSkillEnabled: true }, true]);
  await t.s.onMessage({ type: 'setSkill', path: '/s/SKILL.md', enabled: false });
  assert.deepEqual(e.calls.find((c) => c[0] === 'setSkillEnabled')[1], { path: '/s/SKILL.md', enabled: false });
});

test('a use of a reset that did not happen says why in Codex\'s words', () => {
  assert.deepEqual(RESET_WORDS, { reset: 'Usage limits reset', nothingToReset: 'Your usage does not need a reset right now', noCredit: 'No resets are available',
    alreadyRedeemed: 'This reset was already used' });
});

test('Remove of a marketplace with many plugins and Trust of hooks with long commands keep to the screen; their buttons on the dialog asked again do what they did', async () => {
  const { MORE } = require('../../../src/long-dialog');
  const { probe, problems } = require('../../../test/lib/long-dialog-probe');
  const plugins = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}@m`, name: `plugin-${i}-${'with-a-long-name-'.repeat(4)}`, installed: true, marketplace: 'm' }));
  const hooks = Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, eventName: 'PreToolUse', command: `node /opt/hooks/check-${i}.js ${'--flag value '.repeat(30)}end${i}`,
    trustStatus: 'untrusted', currentHash: `h${i}` }));
  const e = engineOf({ removeMarketplace: true, uninstallCodexPlugin: true, setHookState: true,
    pluginList: async () => ({ plugins, featureEnabled: true }), hookList: async () => ({ hooks, errors: [], warnings: [] }) });
  const t = make({}, e);
  const p = probe(t.vscode);
  const asked = (label, whole) => {
    const [first, again] = p.calls;
    assert.deepEqual(first ? problems(first) : ['no dialog'], [], `${label}: the dialog keeps to what fits on the screen`);
    assert.ok(first.buttons.includes(MORE), `${label}: and has ${MORE}`);
    const doc = p.docs[p.docs.length - 1];
    assert.ok(doc && whole.every((x) => doc.text.includes(x)), `${label}: ${MORE} opens the whole text`);
    assert.deepEqual(again && [again.message, again.detail, again.buttons], [first.message, first.detail, first.buttons], `${label}: then the same dialog is asked again`);
  };
  await t.s.onMessage({ type: 'read', section: 'plugins' });
  p.script(MORE);
  await t.s.onMessage({ type: 'removeMarketplace', name: 'm' });
  assert.deepEqual([p.calls.length, e.calls.filter((c) => c[0] === 'removeMarketplace').length], [2, 0], 'Remove: Show Details then Cancel removes nothing');
  p.calls.length = 0;
  p.script(MORE, 'Uninstall & remove');
  await t.s.onMessage({ type: 'removeMarketplace', name: 'm' });
  asked('Remove of a marketplace with 40 plugins', [plugins[0].name, plugins[39].name]);
  assert.deepEqual([e.calls.filter((c) => c[0] === 'uninstallCodexPlugin').length, e.calls.filter((c) => c[0] === 'removeMarketplace').length], [40, 1],
    'Uninstall & remove on the dialog asked again uninstalls every plugin and removes the marketplace');
  await t.s.onMessage({ type: 'read', section: 'hooks' });
  p.calls.length = 0;
  p.script(MORE, 'Trust');
  await t.s.onMessage({ type: 'trustHooks', keys: hooks.map((h) => h.key) });
  asked('Trust of 20 hooks', [hooks[0].command, hooks[19].command]);
  assert.equal(e.calls.filter((c) => c[0] === 'setHookState').pop()[1].hooks.length, 20, 'Trust on the dialog asked again trusts all 20');
});
