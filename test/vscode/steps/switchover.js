// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The switch (src/switchover/): a home folder with the data the replaced extensions keep, two of them installed (the
   same stand-ins as above) and a stand-in for Remote - SSH that declares remote.SSH.defaultExtensions, which the user
   settings list one of them in. The window started before any of it was there, so it is reloaded: Agent Tower then
   gathers the data in a process of its own and asks once, in place of the warning above. Uninstall Them takes them
   away and puts Agent Tower in their place in that setting; after the reload the last gather brings what they wrote
   meanwhile, and nothing more is said. */
module.exports = {
  order: 940,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const { IDS } = require(path.join(__dirname, '..', '..', 'src', 'old-extensions.js'));
    const CORE = IDS[IDS.length - 1], FEATURE = IDS[0], SSH = 'switchover-test.remote-ssh-settings';
    const cp = require('child_process');
    const dir = path.join(out, 'switchover');
    const pack = (id, pkg) => packStandIn(dir, id, pkg);
    const files = [
      /* Full releases, which contribute more than their settings. */
      pack(CORE, { displayName: 'Earlier Core', contributes: { commands: [{ command: 'earlierCore.open', title: 'Open' }] } }),
      pack(FEATURE, { displayName: 'Earlier Claude', extensionDependencies: [CORE], contributes: { commands: [{ command: 'earlierClaude.open', title: 'Open' }] } }),
      pack(SSH, { displayName: 'Remote SSH Settings Stand-in', extensionKind: ['ui'], contributes: { configuration: { properties: {
        'remote.SSH.defaultExtensions': { type: 'array', items: { type: 'string' }, default: [], scope: 'application', description: 'A stand-in of Remote - SSH\'s setting.' } } } } }),
    ];
    check(files.every((f) => f.endsWith('.vsix') && fs.existsSync(f)), 'the stand-ins are packed', files);
    if (!files.every((f) => f.endsWith('.vsix'))) return;
    const H = profile.home;
    const sid = (n) => `${String(n).padStart(8, '0')}-1111-4222-8333-${String(n).padStart(12, '0')}`;
    const ccp = path.join(H, '.claude', 'plugins', 'data', 'agent-work-plan-claude-code-plus');
    const tower = path.join(H, '.claude', 'plugins', 'data', 'agent-work-plan-agent-tower');
    const record = path.join(H, '.agent-tower', 'switchover.json');
    const settingsFile = path.join(profile.user, 'User', 'settings.json');
    const put = (file, body) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body)); };
    const readRecord = () => { try { return JSON.parse(fs.readFileSync(record, 'utf8')); } catch (_) { return null; } };
    const sshList = () => { try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8'))['remote.SSH.defaultExtensions']; } catch (_) { return undefined; } };
    const listedIds = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).map((e) => e.identifier && String(e.identifier.id).toLowerCase()).filter(Boolean); } catch (_) { return []; } };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    const MOVED = 'Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 2 Claude Code, 1 Codex and 1 OpenCode conversations';
    const DONE = 'Earlier Claude and Earlier Core are uninstalled. Reload the window to finish.';
    const before = readRecord();
    check(!!before && !!before.done && !(before.gathers || []).length, 'a window that started with nothing of them on the machine has recorded that there is nothing to gather', before);
    try { fs.unlinkSync(record); } catch (_) { /* not written */ }
    put(path.join(ccp, 'data-folder.json'), {});
    put(path.join(ccp, `${sid(1)}.json`), { rows: [{ id: 'r1', title: 'Claude Code Plus plan' }] });
    put(path.join(ccp, `${sid(1)}.skills-seen.12345.tmp`), '{"half":');
    put(path.join(H, '.claude', 'plugins', 'data', 'agent-work-plan-agent-plus', `${sid(2)}.json`), { rows: [] });
    put(path.join(H, '.codex', 'plugins', 'data', 'agent-work-plan-codex-plus', '019a0001-0000-7000-8000-000000000001.json'), { rows: [] });
    put(path.join(H, '.opencode-agent-plus', 'plans', 'ses_AAAAAAAAAAAAAAAAAAAAAAAAAA.json'), { rows: [] });
    /* What a window that lists the conversations before its gather starts has written beside their plans: a title
       record of each, newer than the old plans. */
    const listed = (file) => { put(file, { format: 1, title: 'Listed', by: 'user', at: Date.now() }); const t = new Date(Date.now() + 60000); fs.utimesSync(file, t, t); };
    listed(path.join(H, '.agent-tower-chat', 'plans', 'ses_AAAAAAAAAAAAAAAAAAAAAAAAAA.title.json'));
    listed(path.join(H, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower', '019a0001-0000-7000-8000-000000000001.title.json'));
    put(path.join(profile.user, 'User', 'globalStorage', CORE, 'conversation-icons', 'a.svg'), '<svg/>');
    writeSettings({ 'remote.SSH.defaultExtensions': ['XnervWang.Agent-Plus', 'ms-python.python'] });
    await exec('notifications.clearAll');
    let reloaded = false;
    try {
      const put2 = [];
      for (const f of files) put2.push(await call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return "";', f, 300000).catch((e) => String(e.message || e)));
      const there = await until(() => [CORE, FEATURE, SSH].every((id) => listedIds().includes(id)), 30000, 300);
      check(put2.every((x) => !x) && !!there, 'the two stand-ins and the settings stand-in are installed from the window', { put: put2, listed: listedIds() });
      await sleep(1500);
      await exec('notifications.clearAll');
      check(!!await reloadHere(), 'the window reloads with them installed');
      const asked = await toastWith('Agent Tower has copied over', 90000);
      check(!!asked && asked.text.includes(MOVED) && sameList(asked.buttons, ['Uninstall Them', 'Keep Them for Now']) && /^\[[^\]]+\] /.test(asked.text),
        'after the reload one warning, starting with the time, says what came over, with Uninstall Them and Keep Them for Now', asked || await toasts());
      check(!!asked && /A backup of everything as it was is in .*\.agent-tower-migration[\\/]\d{4}-/.test(asked.text)
        && asked.text.includes('Earlier Claude and Earlier Core are still installed, and while they are, a second conversation list sits beside Agent Tower\'s '
          + 'and opens conversations in the Claude Code panel.')
        && asked.text.includes('Uninstalling also puts Agent Tower in their place in remote.SSH.defaultExtensions.') && !asked.text.includes('Settings Sync'),
      'it says where the backup is, that they are still installed, and that Remote - SSH\'s list changes too; this window has no Settings Sync, so nothing about it', asked && asked.text);
      check(!(await toasts()).some((t) => t.text.includes('installed beside Agent Tower')), 'the old warning about them is not given as well', await toasts());
      const moved = [path.join(tower, `${sid(1)}.json`), path.join(tower, `${sid(2)}.json`),
        path.join(H, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower', '019a0001-0000-7000-8000-000000000001.json'),
        path.join(H, '.agent-tower-chat', 'plans', 'ses_AAAAAAAAAAAAAAAAAAAAAAAAAA.json'),
        path.join(profile.user, 'User', 'globalStorage', 'xnervwang.agent-tower', 'conversation-icons', 'a.svg')];
      check(moved.every((f) => fs.existsSync(f)) && !fs.existsSync(path.join(tower, `${sid(1)}.skills-seen.12345.tmp`)),
        'the plans, the chat page\'s plan and the old extension\'s storage are in Agent Tower\'s places, the Codex and chat page plans beside the newer title records '
        + 'there, and the temporary file is not', moved.filter((f) => !fs.existsSync(f)));
      const rec = readRecord();
      check(!!rec && (rec.gathers || []).length === 1 && !rec.done && !rec.answer, 'the record lists one gather, not the last one, and no answer yet', rec);
      await look('switchover-notice', { toasts: true, expect: `A warning notification at the bottom right that starts with a time in brackets and says "${MOVED}", then where the backup is, `
        + 'that Earlier Claude and Earlier Core are still installed and a second conversation list sits beside Agent Tower\'s and opens conversations in the Claude Code panel, '
        + 'and that uninstalling also puts Agent Tower '
        + 'in their place in remote.SSH.defaultExtensions. Buttons Uninstall Them and Keep Them for Now. No other notification about them. No text cut off.' },
      toastLoc('Agent Tower has copied over'));
      if (!asked) return;
      put(path.join(ccp, `${sid(3)}.json`), { rows: [{ id: 'r1', title: 'written after the first gather' }] });
      await press('Agent Tower has copied over', 'Uninstall Them');
      const gone = await until(() => ![CORE, FEATURE].some((id) => listedIds().includes(id)), 60000, 300);
      const done = await toastWith(DONE, 30000);
      const list = await until(() => { const l = sshList(); return Array.isArray(l) && l.includes('xnervwang.agent-tower') && l; }, 15000, 250);
      check(!!gone && !!done && sameList(done.buttons, ['Reload Window']), 'Uninstall Them uninstalls both, and a notice says so with Reload Window', { listed: listedIds(), toasts: await toasts() });
      check(sameList(list || sshList() || [], ['xnervwang.agent-tower', 'ms-python.python']), 'and remote.SSH.defaultExtensions in the user settings has Agent Tower in the old one\'s place', sshList());
      check(((readRecord() || {}).answer || {}).pick === 'uninstall', 'the record keeps the answer', readRecord());
      await look('switchover-uninstalled', { toasts: true, expect: `An information notification at the bottom right that starts with a time in brackets and says "${DONE}", with one button, Reload Window. The question about them is gone.` },
        toastLoc(DONE));
      if (!done) return;
      const at = Date.now();
      await press(DONE, 'Reload Window');
      await sleep(1500);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 }).catch(() => {});
      reloaded = !!await w.hostUp(at).catch(() => null);
      check(reloaded, 'its Reload Window reloads the window');
      if (!reloaded) return;
      const last = await until(() => { const r = readRecord(); return r && r.done && r; }, 90000, 500);
      check(!!last && (last.gathers || []).length === 2 && last.gathers[1].final === true && fs.existsSync(path.join(tower, `${sid(3)}.json`)),
        'after it the last gather, with none of them installed, brings over what they wrote since the first, and the record is done', last || readRecord());
      check(await noToast('Agent Tower has copied over', 8000) && !(await toasts()).some((t) => t.text.includes('installed beside Agent Tower')), 'and nothing more is said', await toasts());
    } finally {
      const still = [FEATURE, CORE, SSH].filter((id) => listedIds().includes(id));
      if (still.length) {
        const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
        const cliEnv = Object.assign({}, env);
        delete cliEnv.VSCODE_IPC_HOOK_CLI;
        const shell = process.platform === 'win32';
        for (const id of still) {
          const argv = ['--uninstall-extension', id, `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
          cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
        }
      }
      const s = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      delete s['remote.SSH.defaultExtensions'];
      fs.writeFileSync(settingsFile, JSON.stringify(s, null, 2));
      if (still.length || !reloaded) await reloadHere().catch(() => {});
      await exec('notifications.clearAll').catch(() => {});
    }
  })(); },
};
