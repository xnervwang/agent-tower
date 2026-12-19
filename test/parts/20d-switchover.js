// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The switch from the extensions Agent Tower replaces (src/switchover/): the gather on a made-up home folder, which a
 * window runs once while they are installed and once more, the last time, after they are gone; a gather that was killed
 * half way picked up by the next; temporary files left out; the backup while files change and go; and the one notice
 * that says what came over and asks whether to uninstall them, with its Settings Sync sentence and the Remote - SSH
 * setting it changes, asked once on the machine; and once that is done, the notice in each profile that says how to hide
 * the Claude Code and Codex extensions' icon and buttons.
 */
const fs = require('fs');
const path = require('path');
const fake = require('../fake-vscode');
const { boot, CODEX } = require('../boot');
const { fakePid } = require('../lib/fake-pids');

const SID = (n) => `${String(n).padStart(8, '0')}-1111-4222-8333-${String(n).padStart(12, '0')}`;
const TID = (n) => `019a${String(n).padStart(4, '0')}-0000-7000-8000-${String(n).padStart(12, '0')}`;
const T0 = Date.parse('2026-11-01T00:00:00Z');
const OA = 'ses_AAAAAAAAAAAAAAAAAAAAAAAAAA', OB = 'ses_BBBBBBBBBBBBBBBBBBBBBBBBBB';

/* Writes `files` (path relative to `base` -> text, or an object written as JSON), one second apart from `at`. */
function put(base, files, at = T0) {
  let t = at;
  for (const [rel, body] of Object.entries(files)) {
    const p = path.join(base, ...rel.split('/'));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, typeof body === 'string' ? body : JSON.stringify(body, null, 2));
    t += 1000;
    fs.utimesSync(p, new Date(t), new Date(t));
  }
}

/* A home folder with something of each old extension in it, as a machine has it while they are installed. */
function makeHome(tmp) {
  const home = fs.realpathSync(tmp('switch-home'));
  const user = '.vscode-server/data/User';
  const ccp = '.claude/plugins/data/agent-work-plan-claude-code-plus';
  put(home, {
    '.agent-plus/switch.json': { format: 1, parts: { claude: { state: 'agent-plus' }, codex: { state: 'agent-plus' }, supervisors: { state: 'legacy' } } },
    '.agent-plus/engines/claude/claude-models.json': { file: `${home}/.agent-plus/engines/claude/models.cache` },
    [`.claude/plugins/data/agent-work-plan-agent-plus/${SID(1)}.json`]: { rows: [{ id: 'r1', title: 'Agent Plus plan' }] },
    [`.claude/plugins/data/agent-work-plan-agent-plus/${SID(1)}.title.json`]: { title: 'one' },
    [`${ccp}/data-folder.json`]: {},
    [`${ccp}/${SID(2)}.json`]: { rows: [{ id: 'r1', title: 'Claude Code Plus plan' }] },
    [`${ccp}/${SID(2)}.skills-seen.${fakePid(1)}.tmp`]: '{"half":',
    [`${ccp}/stewards.json`]: { version: 5, stewards: { 'claude-code__s-a': { manages: [SID(2)] } }, rev: 1 },
    [`.codex/plugins/data/agent-work-plan-agent-plus/${TID(1)}.json`]: { rows: [] },
    [`.codex/plugins/data/agent-work-plan-codex-plus/${TID(2)}.json`]: { rows: [] },
    [`.agent-plus-chat/plans/${OA}.json`]: { rows: [] },
    [`.opencode-agent-plus/plans/${OB}.json`]: { rows: [] },
    [`${user}/globalStorage/xnervwang.agent-plus/conversation-icons/a.svg`]: '<svg/>',
    '.agent-work-plan/session-list/proj.json': { plans: { [SID(1)]: `${home}/.claude/plugins/data/agent-work-plan-agent-plus/${SID(1)}.json` } },
  });
  return { home, user: path.join(home, user), exts: path.join(home, '.vscode-server', 'extensions') };
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const G = require(path.join(root, 'src', 'switchover', 'gather.js'));
  const R = require(path.join(root, 'src', 'switchover', 'run.js'));
  const S = require(path.join(root, 'src', 'switchover', 'state.js'));
  const X = require(path.join(root, 'src', 'switchover', 'index.js'));
  const O = require(path.join(root, 'src', 'old-extensions.js'));
  const claudeWorkPlan = require(path.join(root, 'chat', 'src', 'claude-workplan', 'index.js'));
  const codexNames = require(path.join(root, 'src', 'engines', 'codex', 'plugin-names.js'));
  const has = (h, rel) => fs.existsSync(path.join(h.home, ...rel.split('/')));
  const json = (h, rel) => JSON.parse(fs.readFileSync(path.join(h.home, ...rel.split('/')), 'utf8'));
  const stamps = (h) => { try { return fs.readdirSync(path.join(h.home, '.agent-tower-migration')).filter((n) => /^\d{4}-/.test(n)).sort(); } catch (_) { return []; } };
  const arg = (h, installed) => ({ userDir: h.user, extensionsDir: h.exts, installed, local: false });
  const tower = '.claude/plugins/data/agent-work-plan-agent-tower';

  eq([G.TOWER_DATA, G.TOWER_ID], [claudeWorkPlan.DATA, 'xnervwang.agent-tower'], 'the gather copies into the Claude Code plan folder this extension\'s plugin keeps');
  eq(codexNames.DATA_DIR, G.TOWER_DATA, 'and into the Codex one');
  eq(G.OLD_EXTENSIONS.slice().sort(), O.IDS.slice().sort(), 'it knows the same old extensions as the warning about them');

  /* ── the first gather, while the old extensions are installed ── */
  const h = makeHome(tmp);
  const first = await R.gatherHere(arg(h, ['xnervwang.agent-plus']), { home: h.home, env: {} });
  eq([first.outcome, first.final, first.problems, first.counts.claude, first.counts.codex, first.counts.chat, first.counts.supervisors > 0],
    ['gathered', false, 0, 2, 2, 2, true], 'the first gather copies the plans of two Claude Code, two Codex and two OpenCode conversations and the supervisors\' table');
  eq([has(h, `${tower}/${SID(1)}.json`), has(h, `${tower}/${SID(1)}.title.json`), has(h, `${tower}/${SID(2)}.json`),
    has(h, `.codex/plugins/data/agent-work-plan-agent-tower/${TID(1)}.json`), has(h, `.codex/plugins/data/agent-work-plan-agent-tower/${TID(2)}.json`),
    has(h, `.agent-tower-chat/plans/${OA}.json`), has(h, `.agent-tower-chat/plans/${OB}.json`),
    has(h, '.vscode-server/data/User/globalStorage/xnervwang.agent-tower/conversation-icons/a.svg')],
  [true, true, true, true, true, true, true, true], 'each into Agent Tower\'s place, with the old extension\'s storage in VS Code');
  eq(Object.keys(json(h, '.agent-work-plan/supervisors/stewards.json').stewards), ['claude-code__s-a'], 'Claude Code Plus\'s supervisors go into the shared folder');
  eq(json(h, '.agent-tower/engines/claude/claude-models.json').file, `${h.home}/.agent-tower/engines/claude/models.cache`, 'a path into an old folder in a JSON file it copied points into Agent Tower\'s');
  eq(has(h, `${tower}/${SID(2)}.skills-seen.${fakePid(1)}.tmp`), false, 'an atomic write\'s temporary file is not carried');
  eq([has(h, '.claude/plugins/data/agent-work-plan-agent-plus'), json(h, '.agent-work-plan/session-list/proj.json').plans[SID(1)].includes('agent-work-plan-agent-plus')],
    [true, true], 'the old places, and the shared folder\'s paths into them, are left as they are while the old extensions run');
  const [stamp] = stamps(h);
  const m = stamp ? path.join(h.home, '.agent-tower-migration', stamp) : '';
  eq([first.stamp, ['manifest.json', 'gather.json', 'report.txt'].every((f) => fs.existsSync(path.join(m, f)))], [stamp, true],
    'the backup comes first, with its manifest, the gather\'s record and its report');
  const rec = S.read(h.home);
  eq([rec.gathers.length, rec.gathers[0] && rec.gathers[0].stamp, rec.done], [1, stamp, null], 'the record lists the gather and is not done');

  /* ── moved once ── */
  put(h.home, { [`.claude/plugins/data/agent-work-plan-agent-plus/${SID(3)}.json`]: { rows: [] } }, T0 + 60000);
  const again = await R.gatherHere(arg(h, ['xnervwang.agent-plus']), { home: h.home, env: {} });
  eq([again.outcome, stamps(h).length, has(h, `${tower}/${SID(3)}.json`)], ['waiting', 1, false],
    'while they are still installed a later start gathers nothing more, not even what they wrote since');

  /* ── the last gather, once they are gone ── */
  const last = await R.gatherHere(arg(h, []), { home: h.home, env: {} });
  eq([last.outcome, last.final, last.problems, stamps(h).length, has(h, `${tower}/${SID(3)}.json`)], ['gathered', true, 0, 2, true],
    'once none is installed, one last gather brings over what they wrote since the first');
  eq(json(h, '.agent-work-plan/session-list/proj.json').plans[SID(1)], `${h.home}/${tower}/${SID(1)}.json`, 'and points the shared folder\'s paths into Agent Tower\'s places');
  eq([!!S.read(h.home).done, (await R.gatherHere(arg(h, []), { home: h.home, env: {} })).outcome, stamps(h).length], [true, 'done', 2],
    'then the record is done, and no start gathers again');

  /* ── a copy still in an extensions folder keeps it waiting ── */
  {
    const k = makeHome(tmp);
    put(k.home, { '.vscode-server/extensions/xnervwang.claude-code-plus-1.34.0/package.json': { name: 'claude-code-plus' } });
    await R.gatherHere(arg(k, []), { home: k.home, env: {} });
    eq((await R.gatherHere(arg(k, []), { home: k.home, env: {} })).outcome, 'waiting', 'an old extension installed but not running in this window still counts');
    put(k.home, { '.vscode-server/extensions/xnervwang.codex-plus-2.0.0/package.json': { name: 'codex-plus', extensionDependencies: ['XnervWang.Agent-Tower'] } });
    fs.writeFileSync(path.join(k.exts, '.obsolete'), JSON.stringify({ 'xnervwang.claude-code-plus-1.34.0': true }));
    eq([R.oldCopies(k.exts, k.home).map((d) => path.basename(d)), (await R.gatherHere(arg(k, []), { home: k.home, env: {} })).outcome],
      [['xnervwang.codex-plus-2.0.0'], 'waiting'],
      'one VS Code has marked for deletion does not; a release that depends on Agent Tower does, as they are known by their ids alone');
    fs.writeFileSync(path.join(k.exts, '.obsolete'), JSON.stringify({ 'xnervwang.claude-code-plus-1.34.0': true, 'xnervwang.codex-plus-2.0.0': true }));
    eq([R.oldCopies(k.exts, k.home), (await R.gatherHere(arg(k, []), { home: k.home, env: {} })).final], [[], true],
      'once that one is marked for deletion too, the last gather runs');
  }

  /* ── OpenCode Agent Plus's download of OpenCode ── */
  {
    const k = makeHome(tmp);
    const dl = require(path.join(root, 'chat', 'src', 'opencode', 'download.js'));
    const exe = (dir) => path.join(dir, dl.VERSION, process.platform === 'win32' ? 'opencode.exe' : 'opencode');
    const theirs = exe(path.join(k.home, '.opencode-agent-plus', 'opencode'));
    const ours = exe(path.join(k.home, '.agent-tower-chat', 'opencode'));
    put(k.home, { [path.relative(k.home, theirs).split(path.sep).join('/')]: 'opencode', '.opencode-agent-plus/opencode/.2.4.1.99.aa.unpack/opencode': 'half' });
    eq(dl.oldExecutable(k.home), theirs, 'the chat page looks for this very file');
    await R.gatherHere(arg(k, ['xnervwang.opencode-agent-plus']), { home: k.home, env: {} });
    eq([fs.existsSync(theirs), fs.existsSync(ours)], [true, false], 'while OpenCode Agent Plus is installed its download stays where it is, and is not copied');
    const done = await R.gatherHere(arg(k, []), { home: k.home, env: {} });
    eq([done.outcome, done.problems, done.counts.downloads, fs.existsSync(ours) && fs.readFileSync(ours, 'utf8'), fs.existsSync(theirs)],
      ['gathered', 0, 1, 'opencode', true],
      'once it is gone the last gather copies the download into the chat page\'s folder and leaves the one an OpenCode started from may be running');
    eq([fs.readdirSync(path.dirname(path.dirname(ours))), fs.existsSync(path.join(path.dirname(path.dirname(ours)), '.2.4.1.99.aa.unpack'))], [[dl.VERSION], false],
      'with no temporary name left beside it, and no download that did not finish');
  }

  /* ── OpenCode Agent Plus's folder where OPENCODE_AGENT_PLUS_HOME put it, and the chat page's where AGENT_TOWER_CHAT_HOME does ── */
  {
    const home = fs.realpathSync(tmp('switch-env-home'));
    const OX = fs.realpathSync(tmp('switch-env-ocp'));
    const TY = path.join(fs.realpathSync(tmp('switch-env-tower')), 'chat');
    const env = { OPENCODE_AGENT_PLUS_HOME: OX, AGENT_TOWER_CHAT_HOME: TY };
    const at = (rel) => ({ userDir: path.join(home, '.vscode-server', 'data', 'User'), extensionsDir: path.join(home, '.vscode-server', 'extensions'), installed: rel, local: false });
    put(OX, { [`plans/${OB}.json`]: { rows: [], file: `${OX}/scratch/${OB}/a.png` }, [`scratch/${OB}/a.png`]: 'png', 'opencode/2.4.1/opencode': 'opencode', 'locks/x.json': {} });
    put(home, { '.agent-work-plan/session-list/proj.json': { plans: { [OB]: `${OX}/plans/${OB}.json` } } });
    eq([X.mayHaveOld({ home, env: {} }), X.mayHaveOld({ home, env })], [false, true], 'OpenCode Agent Plus\'s folder counts where OPENCODE_AGENT_PLUS_HOME names it');
    const c = G.discover({}, { home, env });
    eq([c.oap, c.towerChat, G.discover({}, { home, env: {} }).towerChat], [OX, TY, path.join(home, '.agent-tower-chat')], 'the gather reads the one folder and writes the other');
    const first = await R.gatherHere(at(['xnervwang.opencode-agent-plus']), { home, env });
    const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
    eq([first.outcome, first.problems, fs.existsSync(path.join(TY, 'plans', `${OB}.json`)) && json(path.join(TY, 'plans', `${OB}.json`)).file,
      fs.existsSync(path.join(TY, 'scratch', OB, 'a.png')), fs.existsSync(path.join(TY, 'opencode')), fs.existsSync(path.join(TY, 'locks')), fs.existsSync(path.join(home, '.agent-tower-chat'))],
    ['gathered', 0, `${TY}/scratch/${OB}/a.png`, true, false, false, false],
    'from there its plans and scratch files come into the chat page\'s folder, paths in them pointing there, and nothing into the home folder\'s');
    const last = await R.gatherHere(at([]), { home, env });
    eq([last.outcome, last.problems, fs.existsSync(path.join(TY, 'opencode', '2.4.1', 'opencode')), fs.existsSync(path.join(OX, 'opencode', '2.4.1', 'opencode')),
      json(path.join(home, '.agent-work-plan', 'session-list', 'proj.json')).plans[OB]],
    ['gathered', 0, true, true, `${TY}/plans/${OB}.json`], 'the last gather copies the download from there too, and points the shared folder\'s paths at the chat page\'s folder');
    const forms = G.homeForms(home);
    const how = { downloads: true, oap: OX, chat: TY };
    eq([G.rewritePath(`${OX}/plans/a.json`, forms, how), G.rewritePath(`${OX}/locks/a.json`, forms, how), G.rewritePath(OX, forms, how),
      G.rewritePath(`${home}/.agent-plus-chat/plans/b.json`, forms, how), G.rewritePath(`${home}/.opencode-agent-plus/scratch/s/c.png`, forms, how),
      G.rewritePath(`${OX}/opencode/2.4.1/opencode`, forms, { ...how, downloads: false }), G.rewritePath(`${OX}-other/plans/a.json`, forms, how)],
    [`${TY}/plans/a.json`, `${OX}/locks/a.json`, OX, `${TY}/plans/b.json`, `${TY}/scratch/s/c.png`, `${OX}/opencode/2.4.1/opencode`, `${OX}-other/plans/a.json`],
    'a path under the named folders is rewritten where the home folder\'s would be, and only there');
  }

  /* ── nothing there ── */
  {
    const empty = fs.realpathSync(tmp('switch-empty'));
    const r = await R.gatherHere({ installed: [] }, { home: empty, env: {} });
    eq([r.outcome, !!S.read(empty).done, fs.existsSync(path.join(empty, '.agent-tower-migration'))], ['none', true, false],
      'with nothing of the old extensions on the machine there is nothing to back up, and the record is done');
    eq(X.mayHaveOld({ home: empty, env: {} }), false, 'and the window does not even start the gather there');
    eq(X.mayHaveOld({ home: h.home, env: {} }), true, 'where they left something, it does');
  }

  /* ── only what OpenCode Agent Plus writes as it starts, installed together with Agent Tower ── */
  {
    const home = fs.realpathSync(tmp('switch-fresh-oap'));
    const at = (rel) => path.join(home, ...rel.split('/'));
    const read = (rel) => { try { return JSON.parse(fs.readFileSync(at(rel), 'utf8')); } catch (_) { return null; } };
    const storage = (id) => at(`.vscode-server/data/User/globalStorage/${id}`);
    const towerConfig = { enabled: true, brief: true, extensionMarkers: [storage('xnervwang.agent-tower')] };
    put(home, { '.agent-tower-chat/plans/config.json': towerConfig });
    put(home, {
      '.opencode-agent-plus/plans/config.json': { enabled: true, brief: false, extensionMarkers: [storage('xnervwang.opencode-agent-plus')] },
      '.opencode-agent-plus/plans/client-time-zone.json': { timeZone: 'UTC' },
      [`.opencode-agent-plus/plans/windows/${fakePid(3)}.json`]: { at: T0 + 60000, pid: fakePid(3), conversations: [] },
    }, T0 + 60000);
    const arg1 = (installed) => ({ userDir: at('.vscode-server/data/User'), extensionsDir: at('.vscode-server/extensions'), installed, local: false });
    eq(X.mayHaveOld({ home, env: {} }), true, 'the folder OpenCode Agent Plus creates when it starts is enough to start the gather');
    const r = await R.gatherHere(arg1(['xnervwang.opencode-agent-plus']), { home, env: {} });
    eq([r.outcome, r.counts, fs.existsSync(at('.agent-tower-migration')), S.read(home).gathers.length, read('.agent-tower-chat/plans/config.json'),
      fs.existsSync(at('.agent-tower-chat/plans/windows')), fs.existsSync(at('.agent-tower-chat/plans/client-time-zone.json'))],
    ['nothing-due', {}, false, 0, towerConfig, false, false],
    'its hook settings, time zone and window record are not data: nothing to copy, no backup, no gather recorded, and Agent Tower\'s own settings stay');
    put(home, { [`.opencode-agent-plus/plans/${OB}.json`]: { rows: [] }, [`.opencode-agent-plus/plans/closed/${OB}.json`]: { rows: [] } }, T0 + 120000);
    const g = await R.gatherHere(arg1(['xnervwang.opencode-agent-plus']), { home, env: {} });
    eq([g.outcome, g.counts, read(`.agent-tower-chat/plans/${OB}.json`), read('.agent-tower-chat/plans/config.json'), fs.existsSync(at('.agent-tower-chat/plans/windows'))],
      ['gathered', { chat: 1 }, { rows: [] }, towerConfig, false], 'with a plan beside them, the plan comes over and they still do not');
    eq([G.groupOf('config.json'), G.groupOf('client-time-zone.json'), G.groupOf(`${OB}.title.json`), G.groupOf(`closed/${OB}.json`), G.groupOf(`windows/${fakePid(3)}.json`)],
      [null, null, OB, OB, null], 'only a file named after an OpenCode conversation belongs to one');
  }

  /* ── what the notice calls work plans: conversations whose plan comes over, not those whose name alone does ── */
  {
    const home = fs.realpathSync(tmp('switch-names'));
    const at = (rel) => path.join(home, ...rel.split('/'));
    const ccp = '.claude/plugins/data/agent-work-plan-claude-code-plus', cxp = '.codex/plugins/data/agent-work-plan-codex-plus', oap = '.opencode-agent-plus/plans';
    const OP = (n) => `ses_${String(n).padStart(26, 'P')}`;
    const plan = { rows: [{ id: 'r1', title: 'a plan' }] };
    const named = { format: 1, title: 'listed', by: 'user', at: T0 };
    /* Of each agent: one conversation with a plan only, one with its title record only, one with both. */
    put(home, {
      [`${ccp}/data-folder.json`]: {},
      [`${ccp}/${SID(11)}.json`]: plan, [`${ccp}/${SID(12)}.title.json`]: named, [`${ccp}/${SID(13)}.json`]: plan, [`${ccp}/${SID(13)}.title.json`]: named,
      [`${cxp}/${TID(11)}.json`]: plan, [`${cxp}/${TID(12)}.title.json`]: named, [`${cxp}/${TID(13)}.json`]: plan, [`${cxp}/${TID(13)}.title.json`]: named,
      [`${oap}/${OP(1)}.json`]: plan, [`${oap}/${OP(2)}.title.json`]: named, [`${oap}/${OP(3)}.json`]: plan, [`${oap}/${OP(3)}.title.json`]: named,
    });
    const arg1 = (installed) => ({ userDir: at('.vscode-server/data/User'), extensionsDir: at('.vscode-server/extensions'), installed, local: false });
    const r = await R.gatherHere(arg1(['xnervwang.opencode-agent-plus']), { home, env: {} });
    eq([r.outcome, r.problems, r.counts.claude, r.counts.codex, r.counts.chat, r.counts.names, r.counts.sides], ['gathered', 0, 2, 2, 2, 3, undefined],
      'a conversation whose plan comes over counts as its agent\'s, with or without its title record, and one with only its title record as a name');
    eq([fs.existsSync(at(`${tower}/${SID(12)}.title.json`)), fs.existsSync(at(`.codex/plugins/data/agent-work-plan-agent-tower/${TID(12)}.title.json`)),
      fs.existsSync(at(`.agent-tower-chat/plans/${OP(2)}.title.json`))], [true, true, true], 'the title records come over all the same');
    eq(X.movedText(r.counts), 'the work plans of 2 Claude Code, 2 Codex and 2 OpenCode conversations and the names of 3 conversations',
      'the notice counts conversations with a plan as work plans, and those with only a title record as names');
    eq([X.movedText({ claude: 2 }), X.movedText({ names: 6146 }), X.movedText({ codex: 1, names: 1, files: 2 }), X.movedText({ sides: 3 })],
      ['the work plans of 2 Claude Code conversations', 'the names of 6146 conversations', 'the work plans of 1 Codex conversation, the names of 1 conversation and 2 other files', ''],
      'plans only, names only, both, and a conversation with neither, which the notice leaves out');
  }

  /* ── the title records a window writes for the conversations it lists before its gather starts ── */
  {
    const home = fs.realpathSync(tmp('switch-titled'));
    const at = (rel) => path.join(home, ...rel.split('/'));
    const read = (rel) => { try { return JSON.parse(fs.readFileSync(at(rel), 'utf8')); } catch (_) { return null; } };
    const OC = 'ses_CCCCCCCCCCCCCCCCCCCCCCCCCC', OD = 'ses_DDDDDDDDDDDDDDDDDDDDDDDDDD';
    const codexTower = '.codex/plugins/data/agent-work-plan-agent-tower', chatTower = '.agent-tower-chat/plans';
    const plan = (title) => ({ rows: [{ id: 'r1', title }] });
    const titled = (title) => ({ format: 1, title, by: 'extension', at: T0 });
    put(home, {
      '.agent-plus/switch.json': { format: 1, parts: { claude: { state: 'agent-plus' }, codex: { state: 'agent-plus' }, supervisors: { state: 'agent-plus' } } },
      [`.claude/plugins/data/agent-work-plan-agent-plus/${SID(1)}.json`]: plan('Claude Code plan'),
      [`.claude/plugins/data/agent-work-plan-agent-plus/${SID(1)}.title.json`]: titled('old'),
      [`.codex/plugins/data/agent-work-plan-codex-plus/${TID(1)}.json`]: plan('Codex plan'),
      [`.codex/plugins/data/agent-work-plan-codex-plus/${TID(1)}.title.json`]: titled('old'),
      [`.codex/plugins/data/agent-work-plan-codex-plus/${TID(2)}.json`]: plan('Codex Plus plan'),
      [`.opencode-agent-plus/plans/${OB}.json`]: plan('OpenCode plan'),
      [`.opencode-agent-plus/plans/${OB}.title.json`]: titled('old'),
      [`.opencode-agent-plus/plans/${OB}.nudged`]: '',
      [`.agent-plus-chat/plans/${OA}.json`]: plan('chat page plan'),
      [`.opencode-agent-plus/plans/${OC}.json`]: plan('older than the one in Agent Tower'),
      [`.opencode-agent-plus/plans/${OD}.json`]: '{"half":',
    });
    /* Newer than all of that: a window's title records of the conversations it lists, OpenCode Agent Plus's of one
       whose plan is in Agent Plus's chat folder, Agent Plus's of one whose plan Codex Plus kept, and a plan of OC that
       Agent Tower has gone on writing. */
    const NOW = Date.now();
    const listed = { format: 1, title: 'listed', by: 'user', at: NOW };
    put(home, {
      [`${tower}/${SID(1)}.title.json`]: listed, [`${codexTower}/${TID(1)}.title.json`]: listed, [`${chatTower}/${OB}.title.json`]: listed,
      [`.opencode-agent-plus/plans/${OA}.title.json`]: listed, [`.codex/plugins/data/agent-work-plan-agent-plus/${TID(2)}.title.json`]: listed,
      [`${chatTower}/${OC}.json`]: plan('Agent Tower plan'),
    }, NOW);
    const r = await R.gatherHere({ userDir: at('.vscode-server/data/User'), extensionsDir: at('.vscode-server/extensions'), installed: ['xnervwang.opencode-agent-plus'], local: false }, { home, env: {} });
    eq([r.outcome, r.problems, r.counts.claude, r.counts.codex, r.counts.chat], ['gathered', 0, 1, 2, 2],
      'a conversation with a title record Agent Tower wrote before the gather still has its plan copied, for each agent');
    eq([read(`${chatTower}/${OB}.json`), fs.existsSync(at(`${chatTower}/${OB}.nudged`)), (read(`${chatTower}/${OB}.title.json`) || {}).title],
      [plan('OpenCode plan'), true, 'listed'], 'an OpenCode conversation\'s plan and other files come in beside that record, which, newer, stays');
    eq([read(`${codexTower}/${TID(1)}.json`), (read(`${codexTower}/${TID(1)}.title.json`) || {}).title], [plan('Codex plan'), 'listed'], 'a Codex one\'s likewise');
    eq([read(`${tower}/${SID(1)}.json`), (read(`${tower}/${SID(1)}.title.json`) || {}).title], [plan('Claude Code plan'), 'listed'],
      'and a Claude Code one\'s, whose files come over each on its own');
    eq([read(`${chatTower}/${OA}.json`), read(`${codexTower}/${TID(2)}.json`)], [plan('chat page plan'), plan('Codex Plus plan')],
      'of two old folders, the one with the plan gives it, though the other has a newer title record of the conversation');
    eq(read(`${chatTower}/${OC}.json`), plan('Agent Tower plan'), 'a plan Agent Tower wrote later than the old one is left as it is');
    const report = fs.readFileSync(at(`.agent-tower-migration/${r.stamp}/report.txt`), 'utf8');
    eq([/^ {4}2 conversations' plans to copy into plans\//m.test(report), /^ {2}note: 1 JSON file that does not parse was left out: /m.test(report),
      /every target has all \d+ items of its sources$/m.test(report)], [true, true, true],
    'the report counts them in the plural, a JSON file that does not parse in the singular, and its own check finds every plan in place');
    put(home, { [`.opencode-agent-plus/plans/${OB}.title.json`]: { format: 1, title: 'renamed', by: 'user', at: NOW + 60000 } }, NOW + 60000);
    const last = await R.gatherHere({ userDir: at('.vscode-server/data/User'), extensionsDir: at('.vscode-server/extensions'), installed: [], local: false }, { home, env: {} });
    const lastReport = fs.readFileSync(at(`.agent-tower-migration/${last.stamp}/report.txt`), 'utf8');
    eq([last.outcome, last.problems, (read(`${chatTower}/${OB}.title.json`) || {}).title, read(`${chatTower}/${OB}.json`), /^ {4}1 conversation's plans to copy into plans\//m.test(lastReport)],
      ['gathered', 0, 'renamed', plan('OpenCode plan'), true], 'once Agent Tower has the plan, a conversation the old folder wrote to since comes over as a whole, and the report says so in the singular');
    const only = tmp('switch-title-only');
    put(only, { [`${OB}.title.json`]: listed, [`closed/${OA}.json`]: plan('closed') });
    eq(G.missingOf({ kind: 'plans', target: only, items: [OB, OA] }), [OB],
      'the gather\'s check counts a conversation with only a title record as lacking its plan, and one with only closed rows as having it');
  }

  /* ── a gather killed half way is picked up by the next ── */
  {
    const k = makeHome(tmp);
    const c = G.discover({ vscodeUser: [k.user] }, { home: k.home, env: {}, live: true });
    class Killed extends Error {}
    const run = G.makeRun(c, 'gather', true, { stopAt: 'codex', exit: () => { throw new Killed('killed'); } });
    let killed = false;
    try { await G.gatherAll(run); } catch (e) { killed = e instanceof Killed; }
    eq([killed, has(k, `${tower}/${SID(1)}.json`), has(k, `.agent-tower-chat/plans/${OA}.json`), S.read(k.home).gathers.length], [true, true, false, 0],
      'a gather that stops after the Codex plans has copied the Claude Code ones and not the chat page\'s, and recorded nothing');
    /* As a killed process leaves its lock. */
    fs.mkdirSync(path.join(k.home, '.agent-tower-migration', 'lock'), { recursive: true });
    fs.writeFileSync(path.join(k.home, '.agent-tower-migration', 'lock', 'owner.json'), JSON.stringify({ pid: fakePid(2), host: require('os').hostname(), at: 'then', command: 'gather' }));
    const r = await R.gatherHere(arg(k, ['xnervwang.agent-plus']), { home: k.home, env: {} });
    const report = fs.readFileSync(path.join(k.home, '.agent-tower-migration', r.stamp, 'report.txt'), 'utf8');
    eq([r.outcome, r.counts.claude, r.counts.chat, has(k, `.agent-tower-chat/plans/${OB}.json`), /left its lock; taking it over/.test(report), S.read(k.home).gathers.length],
      ['gathered', undefined, 2, true, true, 1], 'the next start takes the dead run\'s lock over and copies only what was left');
    const held = path.join(k.home, '.agent-tower-migration', 'lock');
    fs.mkdirSync(held);
    fs.writeFileSync(path.join(held, 'owner.json'), JSON.stringify({ pid: process.pid, host: require('os').hostname(), at: 'now', command: 'gather' }));
    const busy = G.discover({}, { home: k.home, env: {} });
    let blocked = '';
    try { await G.gatherAll(G.makeRun(busy, 'gather', true)); } catch (e) { blocked = e instanceof G.Blocked ? 'Blocked' : String(e); }
    eq(blocked, 'Blocked', 'a lock whose process runs stops another gather before it writes anything');
  }

  /* ── temporary files, and a record that still lists one ── */
  eq([G.isTempWrite(`${SID(1)}.skills-seen.4321.tmp`), G.isTempWrite(`${SID(1)}.json.4321.3141592653.tmp`), G.isTempWrite('a.json.4321.ab12cd34.tmp'),
    G.isTempWrite(`x.json.migrate-4321-ab12cd34.tmp`), G.isTempWrite(`${SID(1)}.json`), G.isTempWrite('notes.tmp')], [true, true, true, true, false, false],
  'an atomic write\'s temporary file is one named <name>.<pid>[.<n>].tmp or the gather\'s own .migrate-<pid>-<hex>.tmp');
  eq([G.heldPath(path.join('/b', 'files'), '/home/u/.agent-plus'), G.heldPath('files', 'C:\\Users\\u').includes(':')], [path.join('/b', 'files', 'home', 'u', '.agent-plus'), false],
    'a backup holds a path under files/ as it is, and a Windows drive without its colon');
  eq(G.missingOf({ kind: 'files', target: tmp('empty-target'), items: [`${SID(1)}.skills-seen.4321.tmp`, `${SID(1)}.json`] }), [`${SID(1)}.json`],
    'a temporary file a record lists is never missing');

  /* ── the backup while files change and go ── */
  {
    const k = makeHome(tmp);
    const changing = path.join(k.home, '.agent-plus', 'engines', 'claude', 'claude-models.json');
    const going = path.join(k.home, '.agent-plus', 'switch.json');
    const real = fs.copyFileSync;
    /* The one changes between being hashed and being copied, every time; the other goes just before it is copied. */
    fs.copyFileSync = (from, to, ...rest) => {
      if (from === going) fs.unlinkSync(going);
      if (from === changing) fs.appendFileSync(changing, ' ');
      return real(from, to, ...rest);
    };
    let live, strict = '';
    try {
      const c = G.discover({ vscodeUser: [k.user] }, { home: k.home, env: {}, live: true });
      const run = G.makeRun(c, 'gather', true);
      run.stampDir = path.join(k.home, '.agent-tower-migration', 'x');
      fs.mkdirSync(run.stampDir, { recursive: true });
      live = G.backup(c, run, G.backupRoots(c));
      const root = run.manifest.roots.find((x) => x.path === path.join(k.home, '.agent-plus'));
      eq([live.unsettled, live.vanished, root.unsettled, root.vanished, root.entries.some((e) => e.rel === 'switch.json')],
        [1, 1, ['engines/claude/claude-models.json'], ['switch.json'], false],
        'live, a file that changes each time it is read is held as last read, and one that goes while being read is left out');
      put(k.home, { '.agent-plus/switch.json': {} });
      const c2 = G.discover({ vscodeUser: [k.user] }, { home: k.home, env: {} });
      const run2 = G.makeRun(c2, 'gather', true);
      run2.stampDir = path.join(k.home, '.agent-tower-migration', 'y');
      fs.mkdirSync(run2.stampDir, { recursive: true });
      try { G.backup(c2, run2, G.backupRoots(c2)); } catch (e) { strict = e.message; }
    } finally { fs.copyFileSync = real; }
    eq(/does not match it \(it changed while being copied\?\)$/.test(strict), true, 'for the migration script, which gathers with nothing running, a file that changes stops the backup');
  }

  /* ── the notice ── */
  /* A full release, which contributes more than its settings. */
  const ext = (id, name, deps) => ({ id, packageJSON: { displayName: name, version: '1.0.0', contributes: { commands: [{ command: `${id}.open`, title: 'Open' }] },
    ...(deps ? { extensionDependencies: deps } : {}) } });
  const SELF = () => ({ id: 'xnervwang.agent-tower', packageJSON: { name: 'agent-tower', version: '1.0.0' } });
  const CORE = 'xnervwang.agent-plus', CCP = 'xnervwang.claude-code-plus';
  const olds = () => [SELF(), ext(CORE, 'Old Core'), ext(CCP, 'Old Claude', [CORE])];
  const COUNTS = { claude: 3, codex: 1, supervisors: 2, files: 5 };
  /* A machine whose record has a gather that copied COUNTS into backup STAMP. */
  const STAMP = '2026-12-01T00-00-00-000Z';
  const machine = (counts = COUNTS) => {
    const home = fs.realpathSync(tmp('switch-machine'));
    put(home, { '.agent-plus/switch.json': {} });
    S.update((d) => { d.gathers.push({ at: 'then', stamp: STAMP, final: false, counts, problems: 0 }); }, home);
    return home;
  };
  const MOVED = 'Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 3 Claude Code and 1 Codex conversations, '
    + '2 records of the supervisors and 5 other files.';
  const STILL = 'Old Claude and Old Core are still installed, and while they are, a second conversation list sits beside Agent Tower\'s and opens conversations in the Claude Code panel.';
  const SYNC = 'Settings Sync is on and syncs extensions, so uninstalling them here uninstalls them on your other machines signed in to the same account too.';
  const SSH = 'Uninstalling also puts Agent Tower in their place in remote.SSH.defaultExtensions.';
  const asked = (control) => control.state.said.filter((s) => s.message.startsWith('Agent Tower has copied over') || s.message.includes('remote.SSH.defaultExtensions lists'));
  const warned = (control) => control.state.said.filter((s) => s.message.includes('installed beside Agent Tower'));
  const uninstalls = (control) => control.state.commands.filter((c) => c[0] === 'workbench.extensions.uninstallExtension').map((c) => c[1]);
  const watch = ({ vscode, memento, home, result = { outcome: 'waiting' }, alive, pollMs }) => {
    const calls = [];
    const o = O.create({ vscode, memento });
    const w = X.create({ vscode, context: { globalStorageUri: vscode.Uri.file(path.join(home, 'User', 'globalStorage', 'xnervwang.agent-tower')) }, memento, olds: o, home, env: {},
      run: async (a) => { calls.push(a); return result; }, ...(alive ? { alive } : {}), ...(pollMs ? { pollMs } : {}) });
    return { w, calls };
  };

  eq(X.movedText({ claude: 1 }), 'the work plans of 1 Claude Code conversation', 'one kind of conversation alone');
  eq(X.movedText({ codex: 2, chat: 1, choices: 4, downloads: 1 }), 'the work plans of 2 Codex and 1 OpenCode conversations, the model and effort of 4 conversations and 1 download of OpenCode',
    'two kinds, the models and efforts and a download');
  eq([X.movedText({ files: 1 }), X.movedText({ paths: 7 }), X.movedText({})], ['1 file', '', ''], 'files alone, and paths rewritten, which are not something that came over');

  /* Uninstall Them. */
  {
    const home = machine();
    const memento = fake.memento();
    const { vscode, control } = fake.create();
    control.state.extensions = olds();
    control.state.config['remote.SSH.defaultExtensions'] = ['ms-python.python', 'XnervWang.Agent-Plus'];
    control.answer('Agent Tower has copied over', 'Uninstall Them');
    control.answer('Reload the window to finish', 'Reload Window');
    const { w, calls } = watch({ vscode, memento, home, result: { outcome: 'waiting', sync: { on: true, extensions: null } } });
    const r = await w.check();
    const [s] = asked(control);
    eq([s && s.kind, s && s.message, s && s.buttons, s && !!s.stamp],
      ['warning', `${MOVED} A backup of everything as it was is in ${path.join(home, '.agent-tower-migration', STAMP)}. ${STILL} ${SYNC} ${SSH}`, ['Uninstall Them', 'Keep Them for Now'], true],
      'after a gather, one warning says what came over and where the backup is, that they are still installed, that the uninstall syncs, and that Remote - SSH\'s list changes too');
    eq([calls.length, calls[0] && calls[0].installed, calls[0] && calls[0].local, calls[0] && calls[0].userDir], [1, [CCP, CORE], true, path.join(home, 'User')],
      'the gather is told which of them run in the window, that the window is local, and the VS Code User folder');
    eq([uninstalls(control), control.state.configWrites], [[CCP, CORE], [['remote.SSH.defaultExtensions', ['ms-python.python', 'xnervwang.agent-tower']]]],
      'Uninstall Them uninstalls them, the core last, and puts Agent Tower in the old one\'s place in remote.SSH.defaultExtensions');
    eq([S.read(home).answer && S.read(home).answer.pick, S.read(home).asking, warned(control).length, r], ['uninstall', null, 0, 'told'],
      'the pick is kept, and the old warning about them is not given as well');
    const next = fake.create();
    next.control.state.extensions = olds();
    const again = watch({ vscode: next.vscode, memento, home });
    await again.w.check();
    eq([asked(next.control).length, uninstalls(next.control)], [0, []], 'no later window asks again');
  }

  /* Keep Them for Now, and the old warning. */
  {
    const home = machine();
    const memento = fake.memento();
    const { vscode, control } = fake.create();
    control.state.extensions = olds();
    control.answer('Agent Tower has copied over', 'Keep Them for Now');
    const { w } = watch({ vscode, memento, home });
    eq(await w.check(), 'told', 'Keep Them for Now: the old warning is not given in this window');
    eq([uninstalls(control), control.state.configWrites, S.read(home).answer.pick, memento.get(O.KEPT_KEY), S.read(home).answer.ids],
      [[], [], 'keep', [`${CCP}@1.0.0`, `${CORE}@1.0.0`], [`${CCP}@1.0.0`, `${CORE}@1.0.0`]],
      'nothing is uninstalled or changed, and the pick is kept, with the ids and versions the old warning keeps quiet about');
    const next = fake.create();
    next.control.state.extensions = olds();
    eq([await watch({ vscode: next.vscode, memento, home }).w.check(), asked(next.control).length, warned(next.control).length], ['told', 0, 0],
      'a later window asks nothing and does not warn about them either');
    const other = fake.create();
    other.control.state.extensions = olds();
    await watch({ vscode: other.vscode, memento: fake.memento(), home }).w.check();
    eq([asked(other.control).length, warned(other.control).length], [0, 0], 'nor does a window of another profile on the machine');
    const more = fake.create();
    more.control.state.extensions = [...olds(), ext('xnervwang.codex-plus', 'Old Codex', [CORE])];
    await watch({ vscode: more.vscode, memento: fake.memento(), home }).w.check();
    eq([asked(more.control).length, warned(more.control).length], [0, 1], 'one with another of them installed beside those warns as before');
  }

  /* Closed without a pick. */
  {
    const home = machine();
    const { vscode, control } = fake.create();
    control.state.extensions = olds();
    const { w } = watch({ vscode, memento: fake.memento(), home });
    eq([await w.check(), asked(control).length, warned(control).length, S.read(home).answer, S.read(home).asking], ['told', 1, 0, null, null],
      'closed without a pick, nothing is kept and the old warning is not given in this window');
    await w.check();
    eq(asked(control).length, 1, 'the window does not ask twice');
    const next = fake.create();
    next.control.state.extensions = olds();
    const again = watch({ vscode: next.vscode, memento: fake.memento(), home });
    await again.w.check();
    eq([asked(next.control).length, again.calls.length], [1, 1], 'the next window asks again');
  }

  /* Settings Sync. */
  {
    const say = async (opts) => {
      const home = machine();
      const { vscode, control } = fake.create();
      control.state.extensions = olds();
      if (opts.remote) vscode.env.remoteName = 'ssh-remote';
      if (opts.ignored) control.state.config['settingsSync.ignoredExtensions'] = opts.ignored;
      await watch({ vscode, memento: fake.memento(), home, result: { outcome: 'waiting', sync: opts.sync } }).w.check();
      const [s] = asked(control);
      return !!s && s.message.includes('Settings Sync is on');
    };
    eq(await say({ sync: { on: true, extensions: true } }), true, 'in a local window with Settings Sync syncing extensions, the notice says the uninstall goes to the other machines');
    eq([await say({ sync: { on: true, extensions: false } }), await say({ sync: { on: false, extensions: null } }), await say({ sync: null }),
      await say({ sync: { error: 'no sqlite3' } })], [false, false, false, false], 'not when it does not sync extensions, is off, or could not be read');
    eq(await say({ sync: { on: true, extensions: true }, remote: true }), false, 'not in a remote window, whose extensions Settings Sync does not sync');
    eq([await say({ sync: { on: true, extensions: true }, ignored: [CORE, CCP.toUpperCase()] }), await say({ sync: { on: true, extensions: true }, ignored: [CORE] })], [false, true],
      'not when settingsSync.ignoredExtensions leaves all of them out');
  }

  /* One of them alone, no Remote - SSH entry. */
  {
    const home = machine({ chat: 1 });
    const { vscode, control } = fake.create();
    control.state.extensions = [SELF(), ext(CORE, 'Old Core')];
    await watch({ vscode, memento: fake.memento(), home }).w.check();
    const [s] = asked(control);
    eq([s.message.split(` A backup`)[0], s.message.split(`${STAMP}. `)[1], s.buttons],
      ['Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 1 OpenCode conversation.',
        'Old Core is still installed.',
        ['Uninstall It', 'Keep It for Now']], 'one of them alone is named in the singular, and the core, whose list shows only what the others give it, says nothing of one');
  }

  /* Where the old list opens conversations, by which of them are installed. */
  {
    const opens = (...ids) => X.wording({ list: ids.map(([id, name]) => ({ id, name, works: true })), counts: {}, stamp: '', ssh: null, syncs: false }).message;
    const C = ['xnervwang.claude-code-plus', 'Old Claude'], CX = ['xnervwang.codex-plus', 'Old Codex'], OC = ['xnervwang.opencode-agent-plus', 'Old OpenCode'];
    const K = [CORE, 'Old Core'], CE = ['xnervwang.claude-code-extras', 'Older Claude'], CXE = ['xnervwang.codex-extras', 'Older Codex'];
    const beside = 'a second conversation list sits beside Agent Tower\'s and opens conversations in';
    eq([opens(OC, K), opens(CX, K), opens(C, CX, OC, K), opens(CXE, CE)], [
      `Old OpenCode and Old Core are still installed, and while they are, ${beside} Old OpenCode's chat tabs.`,
      `Old Codex and Old Core are still installed, and while they are, ${beside} the Codex panel.`,
      `Old Claude, Old Codex, Old OpenCode and Old Core are still installed, and while they are, ${beside} the Claude Code and Codex panels and in Old OpenCode's chat tabs.`,
      `Older Codex and Older Claude are still installed, and while they are, ${beside} the Claude Code and Codex panels.`,
    ], 'OpenCode Agent Plus\'s list opens its own chat tabs, Claude Code Plus\'s the Claude Code panel and Codex Plus\'s the Codex panel, under their earlier ids too');
  }

  /* None installed, only Remote - SSH's list. */
  {
    const home = machine();
    const { vscode, control } = fake.create();
    control.state.extensions = [SELF()];
    control.state.config['remote.SSH.defaultExtensions'] = ['xnervwang.claude-code-plus', 'xnervwang.agent-tower', 'xnervwang.agent-plus'];
    control.answer('remote.SSH.defaultExtensions lists', 'Use Agent Tower There');
    await watch({ vscode, memento: fake.memento(), home }).w.check();
    const [s] = asked(control);
    eq([s.kind, s.message.split(`${STAMP}. `)[1], s.buttons], ['info',
      'remote.SSH.defaultExtensions lists xnervwang.claude-code-plus and xnervwang.agent-plus, so Remote - SSH installs them on every remote it connects to.',
      ['Use Agent Tower There', 'Leave Them']], 'with none of them installed but Remote - SSH listing two, the notice says so');
    eq([control.state.configWrites, uninstalls(control)], [[['remote.SSH.defaultExtensions', ['xnervwang.agent-tower']]], []],
      'and its button leaves Agent Tower there once, in their place');
  }

  /* Nothing of the old extensions on the machine, only Remote - SSH's list: asked all the same, with nothing said about
     what came over. */
  {
    const home = fs.realpathSync(tmp('switch-ssh-only'));
    const { vscode, control } = fake.create();
    control.state.extensions = [SELF()];
    control.state.config['remote.SSH.defaultExtensions'] = ['xnervwang.claude-code-plus', 'xnervwang.agent-plus'];
    control.answer('remote.SSH.defaultExtensions lists', 'Use Agent Tower There');
    const ow = watch({ vscode, memento: fake.memento(), home });
    await ow.w.check();
    const said = asked(control);
    eq([ow.calls.length, said.map((x) => [x.kind, x.message, x.buttons]), control.state.configWrites], [0,
      [['info', 'remote.SSH.defaultExtensions lists xnervwang.claude-code-plus and xnervwang.agent-plus, so Remote - SSH installs them on every remote it connects to.',
        ['Use Agent Tower There', 'Leave Them']]],
      [['remote.SSH.defaultExtensions', ['xnervwang.agent-tower']]]],
    'with no old data at all, no gather starts, and Remote - SSH\'s list is asked about and fixed with the button');
  }

  /* The setting cannot be written. */
  {
    const home = machine();
    const { vscode, control } = fake.create();
    control.state.extensions = olds();
    control.state.config['remote.SSH.defaultExtensions'] = ['xnervwang.agent-plus'];
    const config = vscode.workspace.getConfiguration;
    vscode.workspace.getConfiguration = (section) => Object.assign({}, config(section), section === 'remote.SSH'
      ? { update: async () => { throw new Error('Unable to write to User Settings because remote.SSH.defaultExtensions is not a registered configuration.'); } } : {});
    control.answer('Agent Tower has copied over', 'Uninstall Them');
    await watch({ vscode, memento: fake.memento(), home }).w.check();
    const said = control.state.said.find((x) => x.message.startsWith('remote.SSH.defaultExtensions could not be changed'));
    eq([said && said.kind, said && said.message, uninstalls(control)], ['warning', 'remote.SSH.defaultExtensions could not be changed (Unable to write to User Settings because '
      + 'remote.SSH.defaultExtensions is not a registered configuration). In your user settings, replace xnervwang.agent-plus there with xnervwang.agent-tower.', [CCP, CORE]],
    'when VS Code will not write it, a warning says what to change by hand, and the uninstall goes ahead');
  }

  /* Another window is asking; nothing came over; the record is done. */
  {
    const home = machine();
    S.update((d) => { d.asking = { pid: fakePid(3), host: require('os').hostname(), at: 'now' }; }, home);
    const a = fake.create();
    a.control.state.extensions = olds();
    await watch({ vscode: a.vscode, memento: fake.memento(), home, alive: (pid) => pid === fakePid(3) }).w.check();
    eq([asked(a.control).length, warned(a.control).length], [0, 0], 'while another window shows the question, a window starting meanwhile neither asks nor warns');
    const b = fake.create();
    b.control.state.extensions = olds();
    await watch({ vscode: b.vscode, memento: fake.memento(), home, alive: () => false }).w.check();
    eq(asked(b.control).length, 1, 'once that window is gone, the next one does');

    const none = fake.create();
    none.control.state.extensions = olds();
    const quiet = fs.realpathSync(tmp('switch-nothing'));
    S.update((d) => { d.gathers.push({ at: 'then', stamp: '', counts: { paths: 2 }, problems: 0 }); }, quiet);
    await watch({ vscode: none.vscode, memento: fake.memento(), home: quiet }).w.check();
    eq([asked(none.control).length, warned(none.control).length], [0, 1], 'when nothing came over, the old warning is given as before');

    /* None of them installed and nothing to change in Remote - SSH's list: what came over is said once on the machine. */
    {
      const gone = machine();
      const first = fake.create();
      first.control.state.extensions = [SELF()];
      await watch({ vscode: first.vscode, memento: fake.memento(), home: gone }).w.check();
      const said = asked(first.control);
      eq([said.length, said[0] && said[0].kind, said[0] && said[0].message, said[0] && said[0].buttons, !!S.read(gone).told, S.read(gone).answer],
        [1, 'info', `${MOVED} A backup of everything as it was is in ${path.join(gone, '.agent-tower-migration', STAMP)}.`, [X.OK], true, null],
        'with none of them installed, one notice says what came over and where the backup is, with an OK button so that VS Code shows it in full, and the record notes that it was shown');
      const second = fake.create();
      second.control.state.extensions = [SELF()];
      await watch({ vscode: second.vscode, memento: fake.memento(), home: gone }).w.check();
      eq(asked(second.control).length, 0, 'a later window does not say it again');
      const askedFirst = machine();
      const a = fake.create();
      a.control.state.extensions = olds();
      await watch({ vscode: a.vscode, memento: fake.memento(), home: askedFirst }).w.check();
      const b = fake.create();
      b.control.state.extensions = [SELF()];
      await watch({ vscode: b.vscode, memento: fake.memento(), home: askedFirst }).w.check();
      eq([asked(a.control).length, !!S.read(askedFirst).told, asked(b.control).length], [1, true, 0],
        'once the question has said what came over, a window after the old extensions went, with no answer kept, does not say it again');
    }

    /* A window whose gather found another one gathering waits for that one, then asks about what it copied. */
    const late = fs.realpathSync(tmp('switch-late'));
    put(late, { '.agent-plus/switch.json': {} });
    const lock = path.join(late, '.agent-tower-migration', 'lock');
    fs.mkdirSync(lock, { recursive: true });
    const lw = fake.create();
    lw.control.state.extensions = olds();
    const pending = watch({ vscode: lw.vscode, memento: fake.memento(), home: late, result: { outcome: 'blocked', why: 'another migration holds it' }, pollMs: 20 }).w.check();
    await wait(150);
    const before = [asked(lw.control).length, warned(lw.control).length];
    S.update((d) => { d.gathers.push({ at: 'then', stamp: STAMP, counts: COUNTS, problems: 0 }); }, late);
    fs.rmdirSync(lock);
    await pending;
    eq([before, asked(lw.control).length, warned(lw.control).length], [[0, 0], 1, 0], 'a window that found another gather running says nothing until it ends, then asks about what it copied');

    const done = fs.realpathSync(tmp('switch-done'));
    S.update((d) => { d.done = 'then'; d.keys = 'then'; }, done);
    const d = fake.create();
    const dw = watch({ vscode: d.vscode, memento: fake.memento(), home: done });
    await dw.w.check();
    await dw.w.check();
    eq(dw.calls.length, 0, 'once the record is done, the key bindings looked at too, no gather starts');
    const before1 = fs.realpathSync(tmp('switch-done-before-keys'));
    S.update((d) => { d.done = 'then'; }, before1);
    const k = fake.create();
    const kw = watch({ vscode: k.vscode, memento: fake.memento(), home: before1, result: { outcome: 'keys', counts: { keys: 2 }, stamp: STAMP } });
    await kw.w.check();
    const keySaid = k.control.state.said.filter((s) => s.message.startsWith('Agent Tower changed'));
    eq([kw.calls.length, keySaid.map((s) => [s.kind, s.message, s.buttons])], [1, [['info', 'Agent Tower changed 2 keyboard shortcuts in keybindings.json from Agent Plus\'s '
      + `commands to Agent Tower's. A copy of the file as it was is in ${path.join(before1, '.agent-tower-migration', STAMP)}.`, [X.KEYS_OPEN]]]],
    'when the record is older than the key bindings step, the gather process runs that step once, and the window says what it changed and where the copy is, with a button that opens keybindings.json so the notice shows in full');
    /* Kept off by an earlier build's final gather, which leaves the record done with no key bindings step: once it ends,
       that step runs in this window. */
    const blockedKeys = fs.realpathSync(tmp('switch-blocked-keys'));
    put(blockedKeys, { '.agent-plus/switch.json': {} });
    const bLock = path.join(blockedKeys, '.agent-tower-migration', 'lock');
    fs.mkdirSync(bLock, { recursive: true });
    const bk = fake.create();
    const bCalls = [];
    const results = [{ outcome: 'blocked', why: 'another migration holds it' }, { outcome: 'keys', counts: { keys: 1 }, stamp: STAMP }];
    const bw = X.create({ vscode: bk.vscode, context: { globalStorageUri: bk.vscode.Uri.file(path.join(blockedKeys, 'User', 'globalStorage', 'xnervwang.agent-tower')) },
      memento: fake.memento(), olds: O.create({ vscode: bk.vscode, memento: fake.memento() }), home: blockedKeys, env: {}, pollMs: 20,
      run: async (a) => { bCalls.push(a); return results[Math.min(bCalls.length - 1, results.length - 1)]; } });
    const bPending = bw.check();
    await wait(100);
    S.update((d) => { d.done = 'then'; }, blockedKeys);
    fs.rmdirSync(bLock);
    await bPending;
    eq([bCalls.length, bk.control.state.said.filter((x) => x.message.startsWith('Agent Tower changed 1 keyboard shortcut')).length], [2, 1],
      'a gather kept off by another, which leaves the record done without the key bindings step, runs that step once the other ends');
    const two = fake.create();
    two.control.state.extensions = olds();
    const tw = watch({ vscode: two.vscode, memento: fake.memento(), home: makeHome(tmp).home });
    await Promise.all([tw.w.check(), tw.w.check()]);
    eq(tw.calls.length, 1, 'a window starts the gather once, however often it looks');
  }

  /* Once the switchover is done: how to hide the Claude Code and Codex extensions' icon and buttons, once in a profile. */
  {
    const T = require(path.join(root, 'src', 'switchover', 'official.js'));
    const CLAUDE = () => ({ id: 'Anthropic.claude-code', packageJSON: { displayName: 'Claude Code' } });
    const CODEX_EXT = () => ({ id: 'openai.chatgpt', packageJSON: { displayName: 'Codex' } });
    const HOW = 'you can hide what opens';
    const told = (control) => control.state.said.filter((s) => s.message.includes(HOW));
    const finished = (counts = COUNTS) => { const home = machine(counts); S.update((d) => { d.done = 'then'; }, home); return home; };
    const BOTH = 'Agent Tower now lists your Claude Code and Codex conversations and opens them in its own chat pages. If you no longer use the Claude Code '
      + 'and Codex panels, you can hide what opens them: right-click Claude Code\'s icon in the activity bar and choose Hide \'Claude Code\', and right-click '
      + 'the Claude Code and Codex buttons at the top right of an editor and choose Hide on each. The extensions stay installed. To show one again, '
      + 'right-click the activity bar, or another button at the top right of an editor, and select it.';
    const CLAUDE_ONLY = 'Agent Tower now lists your Claude Code conversations and opens them in its own chat pages. If you no longer use the Claude Code '
      + 'panel, you can hide what opens it: right-click Claude Code\'s icon in the activity bar and choose Hide \'Claude Code\', and right-click Claude Code\'s '
      + 'button at the top right of an editor and choose Hide. The extension stays installed. To show one again, right-click the activity bar, or another '
      + 'button at the top right of an editor, and select it.';
    const CODEX_ONLY = 'Agent Tower now lists your Codex conversations and opens them in its own chat pages. If you no longer use the Codex panel, you can '
      + 'hide what opens it: right-click Codex\'s button at the top right of an editor and choose Hide. The extension stays installed. To show it again, '
      + 'right-click another button at the top right of an editor and select it.';
    eq([T.wording({ claude: true, codex: true }), T.wording({ claude: true }), T.wording({ codex: true }), T.wording({})], [BOTH, CLAUDE_ONLY, CODEX_ONLY, ''],
      'the notice says where to right-click for each of the two that is installed, and is empty with neither');
    eq([T.installed([CLAUDE(), SELF()]), T.installed([CODEX_EXT()]), T.installed(undefined)],
      [{ claude: true, codex: false }, { claude: false, codex: true }, { claude: false, codex: false }], 'it finds them by id, in any case');
    const chapter = fs.readFileSync(path.join(root, 'docs', 'migrate.md'), 'utf8');
    eq([/^## Hide the Claude Code and Codex buttons$/m.test(chapter), T.DOC.replace(/^.*\/docs\/migrate\.md#/, '')], [true, 'hide-the-claude-code-and-codex-buttons'],
      'Learn More opens the section of docs/migrate.md that says the same');

    /* Done, both installed: one notice with Learn More, which opens the chapter, and the profile is marked. */
    const home = finished();
    const memento = fake.memento();
    const { vscode, control } = fake.create();
    control.state.extensions = [SELF(), CLAUDE(), CODEX_EXT()];
    control.answer(HOW, 'Learn More');
    const { w } = watch({ vscode, memento, home });
    await w.check();
    const pick = await w.hiding();
    const [s] = told(control);
    eq([told(control).length, s && s.kind, s && s.message, s && s.buttons, !!s && !!s.stamp, pick, control.state.external, !!memento.get(T.TOLD_KEY)],
      [1, 'info', BOTH, ['Learn More'], true, 'Learn More', [T.DOC], true],
      'once the record is done after a gather that copied something, one notice starting with the time says how to hide them, and Learn More opens the chapter');
    eq([asked(control).map((x) => [x.kind, x.buttons]), warned(control).length, uninstalls(control)], [[['info', [X.OK]]], 0, []],
      'nothing else is asked, and nothing is uninstalled or hidden by Agent Tower: a separate notice with only an OK button says what came over');
    await w.check();
    const next = fake.create();
    next.control.state.extensions = [SELF(), CLAUDE(), CODEX_EXT()];
    const again = watch({ vscode: next.vscode, memento, home });
    await again.w.check();
    eq([told(control).length, told(next.control).length, again.w.hiding()], [1, 0, null], 'the window says it once, and a later window of the same profile not at all');
    const other = fake.create();
    other.control.state.extensions = [SELF(), CLAUDE()];
    const third = watch({ vscode: other.vscode, memento: fake.memento(), home });
    await third.w.check();
    await third.w.hiding();
    eq(told(other.control).map((x) => x.message), [CLAUDE_ONLY], 'a window of another profile says it there too, naming only Claude Code when Codex is not installed');

    /* Closed without a pick: the profile is still told. */
    const closed = fake.memento();
    const c1 = fake.create();
    c1.control.state.extensions = [SELF(), CODEX_EXT()];
    const cw = watch({ vscode: c1.vscode, memento: closed, home });
    await cw.w.check();
    eq([await cw.w.hiding(), told(c1.control).map((x) => x.message), c1.control.state.external], [undefined, [CODEX_ONLY], []], 'closed without a pick, nothing is opened');
    const c2 = fake.create();
    c2.control.state.extensions = [SELF(), CODEX_EXT()];
    await watch({ vscode: c2.vscode, memento: closed, home }).w.check();
    eq(told(c2.control).length, 0, 'and the next window does not say it again');

    /* Neither installed: nothing, and the profile is not taken as told, so it is said once one of them is there. */
    const bare = fake.memento();
    const n1 = fake.create();
    n1.control.state.extensions = [SELF()];
    await watch({ vscode: n1.vscode, memento: bare, home }).w.check();
    eq([told(n1.control).length, bare.get(T.TOLD_KEY)], [0, undefined], 'with neither of them installed nothing is said and nothing is kept');
    const n2 = fake.create();
    n2.control.state.extensions = [SELF(), CODEX_EXT()];
    const nw = watch({ vscode: n2.vscode, memento: bare, home });
    await nw.w.check();
    await nw.w.hiding();
    eq(told(n2.control).map((x) => x.message), [CODEX_ONLY], 'a later window with Codex installed says it, for Codex alone');

    /* Not done yet, or done with nothing copied: nothing. */
    const notYet = fake.create();
    notYet.control.state.extensions = [SELF(), CLAUDE(), CODEX_EXT()];
    await watch({ vscode: notYet.vscode, memento: fake.memento(), home: machine() }).w.check();
    const empty = fs.realpathSync(tmp('switch-empty'));
    S.update((d) => { d.done = 'then'; d.gathers.push({ at: 'then', stamp: '', counts: { paths: 2 }, problems: 0 }); }, empty);
    const nothing = fake.create();
    nothing.control.state.extensions = [SELF(), CLAUDE(), CODEX_EXT()];
    await watch({ vscode: nothing.vscode, memento: fake.memento(), home: empty }).w.check();
    eq([told(notYet.control).length, told(nothing.control).length], [0, 0], 'not while there is still something to gather, and not on a machine where nothing came over');

    /* The Remote - SSH question first, then this one. */
    const ssh = fake.create();
    ssh.control.state.extensions = [SELF(), CLAUDE(), CODEX_EXT()];
    ssh.control.state.config['remote.SSH.defaultExtensions'] = ['xnervwang.agent-plus'];
    ssh.control.answer('remote.SSH.defaultExtensions lists', 'Leave It');
    const sw = watch({ vscode: ssh.vscode, memento: fake.memento(), home: finished() });
    await sw.w.check();
    await sw.w.hiding();
    eq(ssh.control.state.said.map((x) => (x.message.includes(HOW) ? 'hide' : x.message.includes('remote.SSH.defaultExtensions lists') ? 'ssh' : x.message)), ['ssh', 'hide'],
      'when the switchover still has a question, this notice comes after it is answered');
  }

  /* runGather: the process it starts, what it prints, and one that prints nothing. */
  {
    const k = makeHome(tmp);
    const script = path.join(tmp('switch-script'), 'run.js');
    fs.writeFileSync(script, `process.stdout.write('noise\\n' + JSON.stringify({ outcome: 'gathered', argv: process.argv.slice(2), run: process.env.ELECTRON_RUN_AS_NODE }) + '\\n');\n`);
    const r = await X.runGather({ installed: [CORE], home: k.home }, { script });
    eq([r.outcome, JSON.parse(r.argv[0]).installed, r.run], ['gathered', [CORE], '1'], 'runGather passes its argument as JSON, runs the script as plain Node and takes the last line it prints');
    fs.writeFileSync(script, 'process.stderr.write("it broke\\n"); process.exit(3);\n');
    eq(await X.runGather({}, { script }), { outcome: 'failed', why: 'the gather ended with 3: it broke' }, 'one that prints no outcome fails with what it said');
    fs.writeFileSync(script, 'setTimeout(() => {}, 5000);\n');
    eq((await X.runGather({}, { script, waitMs: 200 })).outcome, 'failed', 'one that does not end in time is left to run');
  }

  /* The host: the first look at the old extensions goes through the switchover. */
  {
    const home = machine();
    const b = boot(root, tmp, { extensions: [CODEX(), ext(CORE, 'Old Core')], switchover: { home, run: async () => ({ outcome: 'waiting' }) } });
    b.control.answer('Agent Tower has copied over', 'Keep It for Now');
    let said = [];
    for (let i = 0; i < 50 && !said.length; i++) { await wait(20); said = asked(b.control); }
    await wait(50);
    eq([said.length, warned(b.control).length, S.read(home).answer && S.read(home).answer.pick], [1, 0, 'keep'],
      'the host asks once after the notice wait, in place of the old warning');
    b.close();
  }
};
