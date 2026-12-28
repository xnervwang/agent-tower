// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The feature lists of the two window tests against their steps and this extension's package.json, each a folder with
 * a file for each feature: test/vscode/features/ for test/vscode/ui.js, with every setting, command and view but the
 * chat pages', and test/vscode/chat/features/ for test/vscode/chat/run.js, with the chat pages' settings, commands and
 * views (agentTower.chat.*). No setting, command or view is left out of its list, a feature with no step says why the
 * window cannot show it, and the steps of a feature change each setting, run each command and read each view it lists.
 * A view that shows only behind a setting off by default (`config.<key>` in its `when`, the key's default false) may
 * stay out of the lists until a step turns that setting on and reads it; that setting is then in a feature of one of
 * the two lists. A feature of test/vscode/features/ whose window is the chat window test's (a view of Agent Tower's own
 * that only that test's conversation host and fake backend can drive, as the Scheduled tasks view) names its steps
 * there as chat/<name>; their bodies and pictures are then those of chat/run.js, and its features/ name them too, as
 * every step of chat/run.js serves a feature there. Each feature's file is named after its id.
 *
 * The steps are read from the source, since loading either script needs Playwright. A step of ui.js is its file in
 * test/vscode/steps/, together with the declarations of ui.js it uses and those they use in turn, the helpers it calls
 * there. In chat/run.js a step is its file in steps/, or, for one kept in run.js (inline), the text from its
 * step('<name>') to the next step( or stepFiles. call; either together with the files of its lib/ that this text uses
 * (require('./lib/<file>') or require('../lib/<file>'), or a name bound to one at the top of run.js) and the files
 * those require in turn; a run of its own (RUNS in its lib/steps.js) is the file of lib/ named after it. In those
 * bodies:
 *   setting('<key>', ...)       changes a setting's value through the configuration API; in chat/run.js also
 *                               '<key>': <value>, a value written into a settings file
 *   exec('<command>', ...)      runs a command through the API; in chat/run.js also executeCommand("<command>"
 *   viaUi('<command>', ...)     a click or a key in the window, named after the command it runs
 *   '<view id>'                 a step that reads that view
 *   look('<name>', ...)         a picture, in ui.js or a step's file; in chat/run.js shot('<name>' or picture('<name>'
 */
const fs = require('fs');
const path = require('path');

const CHAT = 'agentTower.chat.';
/* The picture a chat run takes when it breaks off, of no feature. */
const BROKE_OFF = '99-failure';
/* How a feature of test/vscode/features/ names a step of the chat window test. */
const CHAT_STEP = 'chat/';

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* The steps run.js starts itself, each with its body: from its step('<name>') to the next step( or stepFiles. call. */
function inlineStepsOf(source) {
  const at = [...source.matchAll(/\bstep\(\s*'([a-z0-9-]+)'|\bstepFiles\./g)];
  return at.map((m, i) => ({ name: m[1], body: source.slice(m.index, i + 1 < at.length ? at[i + 1].index : source.length) })).filter((s) => s.name);
}

/* The core window test's steps by name, each with its body, and the pictures it takes: a step is its file in steps/,
   together with each declaration of ui.js whose name it uses, followed through those declarations' own names, as a
   step in ui.js reached the helpers it called; a picture is a look('<name>' of ui.js or of a step's file. */
function coreSteps(dir) {
  const ui = fs.readFileSync(path.join(dir, 'ui.js'), 'utf8');
  const steps = require(path.join(dir, 'lib', 'steps.js'));
  const code = require(path.join(dir, 'lib', 'step-code.js'));
  const files = Object.values(steps.load(path.join(dir, 'steps'))).map((s) => [s.name, fs.readFileSync(path.join(dir, 'steps', `${s.name}.js`), 'utf8')]);
  const helpers = helpersOf(ui, code);
  const byName = new Map();
  for (const [name, text] of files) {
    const seen = new Set();
    const go = (t) => { for (const n of code.freeNames(t)) if (helpers.has(n) && !seen.has(n)) { seen.add(n); go(helpers.get(n)); } };
    go(text);
    byName.set(name, [text, ...[...seen].map((n) => helpers.get(n))].join('\n'));
  }
  const looks = new Set([ui, ...files.map(([, t]) => t)].flatMap((t) => [...t.matchAll(/\blook\(\s*'([a-z0-9-]+)'/g)].map((m) => m[1])));
  return { byName, looks };
}

/* The declarations of openWindows() of ui.js and of the ifs in it, by each name they declare: the text of each. */
function helpersOf(ui, code) {
  const top = ui.indexOf('async function openWindows(');
  if (top < 0) return new Map();
  return new Map(code.declarations(ui).filter((d) => d.at > top && d.kind !== 'param').map((d) => [d.name, ui.slice(d.at, d.end)]));
}

/* The chat window test's steps by name, each with its body and the files of lib/ it uses, and the pictures it takes. */
function chatSteps(dir) {
  const run = fs.readFileSync(path.join(dir, 'run.js'), 'utf8');
  const lib = (name) => path.join(dir, 'lib', `${name}.js`);
  const read = (name) => fs.readFileSync(lib(name), 'utf8');
  const bound = [...run.matchAll(/\bconst (\w+) = require\('\.\/lib\/([\w-]+)'\)/g)].map((m) => [m[1], m[2]]);
  const used = (text, seen = new Set()) => {
    const names = [...text.matchAll(/require\('\.\.?\/(?:lib\/)?([\w-]+)'\)/g)].map((m) => m[1])
      .concat(bound.filter(([v]) => new RegExp(`\\b${v}\\.`).test(text)).map(([, f]) => f));
    for (const n of names) if (!seen.has(n) && fs.existsSync(lib(n))) { seen.add(n); used(read(n), seen); }
    return seen;
  };
  const byName = new Map();
  for (const s of inlineStepsOf(run)) byName.set(s.name, (byName.get(s.name) || '') + s.body);
  const { RUNS, STEPS } = require(path.join(dir, 'lib', 'steps.js'));
  const stepFile = (name) => fs.readFileSync(path.join(dir, 'steps', `${name}.js`), 'utf8');
  for (const s of Object.values(STEPS)) if (!s.inline) byName.set(s.name, (byName.get(s.name) || '') + stepFile(s.name));
  for (const r of RUNS) byName.set(r, (byName.get(r) || '') + read(r));
  for (const [name, body] of byName) byName.set(name, body + [...used(body)].map(read).join('\n'));
  const sources = [run, ...fs.readdirSync(path.join(dir, 'lib')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dir, 'lib', f), 'utf8')),
    ...Object.values(STEPS).filter((s) => !s.inline).map((s) => stepFile(s.name))];
  const looks = new Set(sources.flatMap((s) => [...s.matchAll(/\b(?:shot|picture)\(\s*'([a-z0-9][\w-]*)'/gi)].map((m) => m[1])).filter((l) => l !== BROKE_OFF));
  return { byName, looks };
}

/* The checks of one feature list; `what` names the list in each message. `borrowed`, for test/vscode/features/, is the
   chat window test's steps ({ prefix, test, byName, looks }), which a feature of this list names as <prefix><name>. */
function verify(eq, { what, test, features, byName, looks, settings, commands, views, hidden = new Set(), settingRe, commandRe, borrowed = null }) {
  const bodyOf = (s) => (byName.has(s) ? byName.get(s)
    : borrowed && s.startsWith(borrowed.prefix) && borrowed.byName.has(s.slice(borrowed.prefix.length)) ? borrowed.byName.get(s.slice(borrowed.prefix.length)) : undefined);
  const lends = (f) => !!borrowed && f.steps.some((s) => s.startsWith(borrowed.prefix));
  eq(features.filter((f) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.id) || typeof f.what !== 'string' || !f.what
    || !['steps', 'looks', 'settings', 'commands', 'views'].every((k) => Array.isArray(f[k]))).map((f) => f.id), [],
  `${what}: every feature has a lower-case hyphenated id, a line saying what it is, and lists of steps, looks, settings, commands and views`);
  const ids = features.map((f) => f.id);
  eq(ids.filter((id, i) => ids.indexOf(id) !== i), [], `${what}: and no two features share an id`);
  eq(features.filter((f) => !f.steps.length && !(typeof f.notInWindow === 'string' && f.notInWindow)).map((f) => f.id), [],
    `${what}: each feature is reached by at least one step, or says why the window cannot show it`);
  eq(features.filter((f) => f.steps.length && f.notInWindow).map((f) => f.id), [], `${what}: and none does both`);
  eq(features.flatMap((f) => f.steps.filter((s) => bodyOf(s) === undefined).map((s) => `${f.id}: ${s}`)), [],
    `${what}: every step a feature names is a step of ${test}${borrowed ? `, or, as ${borrowed.prefix}<name>, of ${borrowed.test}` : ''}`);
  const named = new Set(features.flatMap((f) => f.steps));
  eq([...byName.keys()].filter((s) => !named.has(s)), [], `${what}: and every step of ${test} serves some feature`);
  eq(features.filter((f) => f.steps.length && !f.looks.length).map((f) => f.id), [], `${what}: each feature a step reaches has a picture in the look run`);
  eq(features.flatMap((f) => f.looks.filter((l) => !looks.has(l) && !(lends(f) && borrowed.looks.has(l))).map((l) => `${f.id}: ${l}`)), [],
    `${what}: every picture a feature names is taken by ${test}${borrowed ? `, or by ${borrowed.test} for a feature with steps there` : ''}`);
  const pictured = new Set(features.flatMap((f) => f.looks));
  eq([...looks].filter((l) => !pictured.has(l)), [], `${what}: and every picture ${test} takes belongs to some feature`);

  const listed = (k) => new Set(features.flatMap((f) => f[k]));
  eq(settings.filter((s) => !listed('settings').has(s)), [], `${what}: each of the ${settings.length} settings in package.json is in a feature`);
  eq(commands.filter((c) => !listed('commands').has(c)), [], `${what}: each of the ${commands.length} commands in package.json is in a feature`);
  eq(views.filter((v) => !listed('views').has(v) && !hidden.has(v)), [], `${what}: each of the ${views.length} views in package.json is in a feature, but one behind a setting off by default`);
  eq([...listed('settings')].filter((s) => !settings.includes(s)).concat([...listed('commands')].filter((c) => !commands.includes(c)),
    [...listed('views')].filter((v) => !views.includes(v))), [], `${what}: and the list names no setting, command or view of package.json it does not cover`);

  const bodies = (f) => f.steps.map((s) => bodyOf(s) || '');
  /* A feature the window cannot show has no step to change its settings or run its commands; its notInWindow names
     the part that covers them. */
  eq(features.filter((f) => !f.notInWindow).flatMap((f) => f.settings.filter((key) => !bodies(f).some((b) => settingRe(quoted(key)).test(b)))
    .map((key) => `${f.id}: ${key}`)), [], `${what}: every setting a feature lists is changed by one of its steps`);
  eq(features.filter((f) => !f.notInWindow).flatMap((f) => f.commands.filter((c) => !bodies(f).some((b) => commandRe(quoted(c)).test(b)))
    .map((c) => `${f.id}: ${c}`)), [], `${what}: every command a feature lists is run by one of its steps, from the window or through the API`);
  eq(features.flatMap((f) => f.views.filter((v) => !bodies(f).some((b) => b.includes(`'${v}'`))).map((v) => `${f.id}: ${v}`)), [],
    `${what}: every view a feature lists is read by one of its steps`);
}

module.exports = async ({ eq, root }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const commands = pkg.contributes.commands.map((c) => c.command);
  const settings = Object.keys(pkg.contributes.configuration.properties);
  /* A view whose when is false is never shown, as the tree that carries the session list's count in the activity bar. */
  const views = Object.values(pkg.contributes.views).flat().filter((v) => v.when !== 'false').map((v) => v.id);
  const ours = (x) => !x.startsWith(CHAT);
  /* The views shown only behind a setting off by default, each with that setting. */
  const props = pkg.contributes.configuration.properties;
  const behind = new Map(Object.values(pkg.contributes.views).flat().map((v) => [v.id, [...String(v.when || '').matchAll(/\bconfig\.([A-Za-z0-9_.]+)/g)]
    .map((m) => m[1]).filter((k) => props[k] && props[k].default === false)]).filter(([, keys]) => keys.length));
  const hidden = new Set(behind.keys());

  const chat = chatSteps(path.join(root, 'test', 'vscode', 'chat'));
  const core = coreSteps(path.join(root, 'test', 'vscode'));
  const coreFeatures = require(path.join(root, 'test', 'vscode', 'lib', 'features.js')).load();
  eq(coreFeatures.filter((f) => f.file !== `${f.id}.json`).map((f) => f.file), [], 'features: each feature\'s file is named after its id');
  verify(eq, { what: 'features', test: 'ui.js',
    features: coreFeatures,
    byName: core.byName, looks: core.looks,
    settings: settings.filter(ours), commands: commands.filter(ours), views: views.filter(ours), hidden,
    settingRe: (key) => new RegExp(`\\bsetting\\(\\s*'${key}'`), commandRe: (c) => new RegExp(`\\b(exec|viaUi)\\(\\s*'${c}'`),
    borrowed: { prefix: CHAT_STEP, test: 'chat/run.js', byName: chat.byName, looks: chat.looks } });

  const chatFeatures = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'features.js')).load();
  verify(eq, { what: 'chat/features', test: 'chat/run.js',
    features: chatFeatures,
    byName: chat.byName, looks: chat.looks,
    settings: settings.filter((s) => !ours(s)), commands: commands.filter((c) => !ours(c)), views: views.filter((v) => !ours(v)), hidden,
    settingRe: (key) => new RegExp(`\\bsetting\\(\\s*'${key}'|'${key}'\\s*:`),
    commandRe: (c) => new RegExp(`\\b(exec|viaUi)\\(\\s*'${c}'|\\bexecuteCommand\\(\\s*["']${c}["']`) });

  /* A feature of test/vscode/features/ names a step of chat/run.js only by the name of one, and a picture of
     chat/run.js only when it has a step there: a made-up list with one of each is refused for exactly those two. */
  const probed = [];
  const probe = (got, want, said) => { probed.push([said, JSON.stringify(got) === JSON.stringify(want)]); };
  const lentLook = [...chat.looks][0] || '';
  verify(probe, { what: 'probe', test: 'ui.js', byName: new Map([['own-step', '']]), looks: new Set(['own-look']), settings: [], commands: [], views: [],
    features: [{ id: 'lent', what: 'a chat step by a name of none', steps: [`${CHAT_STEP}no-such-step`], looks: ['own-look'], settings: [], commands: [], views: [] },
      { id: 'own', what: 'a chat picture with no chat step', steps: ['own-step'], looks: [lentLook], settings: [], commands: [], views: [] }],
    settingRe: (key) => new RegExp(`\\bsetting\\(\\s*'${key}'`), commandRe: (c) => new RegExp(`\\b(exec|viaUi)\\(\\s*'${c}'`),
    borrowed: { prefix: CHAT_STEP, test: 'chat/run.js', byName: chat.byName, looks: chat.looks } });
  eq(probed.filter(([, passed]) => !passed).map(([said]) => said.replace(/,.*$/, '')), ['probe: every step a feature names is a step of ui.js',
    'probe: every picture a feature names is taken by ui.js'], 'a feature of test/vscode/features/ names a chat step only by the name of one, and a picture of chat/run.js only with a step there');

  /* A view left out because it shows only behind a setting off by default still has that setting in a feature. */
  const allFeatures = coreFeatures.concat(chatFeatures);
  const listedViews = new Set(allFeatures.flatMap((f) => f.views)), listedSettings = new Set(allFeatures.flatMap((f) => f.settings));
  eq([...behind].filter(([v, keys]) => !listedViews.has(v) && !keys.some((k) => listedSettings.has(k))).map(([v]) => v), [],
    'a view left out of the lists, shown only behind a setting off by default, has that setting in a feature');

  /* The Codex Settings tab's entry names the sections and controls its page has, as Codex's own settings page has them. */
  const own = chatFeatures.find((f) => f.id === 'codex-own-settings') || {};
  eq(['AGENTS.md', 'Reload hooks', 'Marketplace', 'Browse directory', 'Restart extension'].filter((w) => !String(own.what || '').includes(w)), [],
    'the Codex Settings tab\'s feature names its sections and controls as its page draws them');
};

module.exports.chatSteps = chatSteps;
module.exports.inlineStepsOf = inlineStepsOf;
