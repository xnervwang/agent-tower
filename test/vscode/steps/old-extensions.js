// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/* The extensions Agent Tower replaces, installed beside it (src/old-extensions.js): two stand-ins under their ids, a
   core whose conversation list is in the activity bar under the icon the replaced core has, and a feature extension
   that depends on it. Installed from the window, they get one warning. Its Uninstall Them takes them away, which VS
   Code refuses for the core while the feature extension is still installed, and the notice after it reloads the
   window, which then runs neither and says nothing about them. */
module.exports = {
  order: 930,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const { IDS } = require(path.join(__dirname, '..', '..', 'src', 'old-extensions.js'));
    const CORE = IDS[IDS.length - 1], FEATURE = IDS[0];
    const WARN = 'Earlier Claude and Earlier Core are installed beside Agent Tower, which replaces them.';
    const DONE = 'Earlier Claude and Earlier Core are uninstalled. Reload the window to finish.';
    /* The replaced core's icon for its conversation list. */
    const OLD_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="1.05 1.05 21.9 21.9" width="24" height="24"><g fill="none" stroke="#C5C5C5" stroke-width="1.5" '
      + 'stroke-linejoin="miter" stroke-linecap="square"><path d="M6.6 2.7 H17.4 V8.5 L14.3 11 H9.7 L6.6 8.5 Z M9.7 11 L8.2 12.9 L10.5 15.5 V21.3 H1.8 V12.9 H8.2 '
      + 'M14.3 11 L15.8 12.9 L13.5 15.5 V21.3 H22.2 V12.9 H15.8 M10.5 16 H13.5"/></g></svg>\n';
    const cp = require('child_process');
    const makeManifest = require(path.join(__dirname, '..', '..', 'shared', 'build', 'make-manifest.js'));
    const py = process.platform === 'win32' ? 'python' : 'python3';
    const dir = path.join(out, 'old-extensions');
    /* A .vsix of a stand-in with no code: its manifest, the two descriptor files and `files` under extension/. */
    const pack = (id, pkg, files = {}) => {
      const [publisher, name] = id.split('.');
      const stage = path.join(dir, id);
      fs.mkdirSync(path.join(stage, 'extension', 'images'), { recursive: true });
      const all = Object.assign({ 'package.json': JSON.stringify(Object.assign({ name, publisher, version: '1.0.0', description: 'A stand-in of a window test.',
        engines: { vscode: '^1.80.0' } }, pkg), null, 2), 'README.md': '# Stand-in\n', 'LICENSE.txt': 'For a window test only.\n' }, files);
      for (const [rel, text] of Object.entries(all)) fs.writeFileSync(path.join(stage, 'extension', ...rel.split('/')), text);
      makeManifest.write(stage);
      const file = path.join(dir, `${id}-1.0.0.vsix`);
      const r = cp.spawnSync(py, ['-I', '-c', [
        'import os, sys, zipfile',
        'stage, dst = sys.argv[1:3]',
        'with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:',
        '    for top, dirs, names in os.walk(stage):',
        '        for n in names:',
        '            p = os.path.join(top, n)',
        '            z.write(p, os.path.relpath(p, stage).replace(os.sep, "/"))',
      ].join('\n'), stage, file], { encoding: 'utf8' });
      return r.status === 0 ? file : `${r.status} ${(r.stderr || '').slice(0, 300)}`;
    };
    const files = [
      pack(CORE, { displayName: 'Earlier Core', contributes: {
        viewsContainers: { activitybar: [{ id: 'earlierCoreSessions', title: 'Earlier Core - Conversations', icon: 'images/sessions.svg' }] },
        views: { earlierCoreSessions: [{ id: 'earlierCore.sessions', name: 'Conversations' }] } } }, { 'images/sessions.svg': OLD_ICON }),
      /* A full release, which contributes more than its settings; the last releases keep only those (src/old-extensions.js). */
      pack(FEATURE, { displayName: 'Earlier Claude', extensionDependencies: [CORE], contributes: { commands: [{ command: 'earlierClaude.open', title: 'Open' }] } }),
    ];
    check(files.every((f) => f.endsWith('.vsix') && fs.existsSync(f)), 'two stand-ins are packed, under the id of the core Agent Tower replaces and of a feature extension that depends on it', files);
    if (!files.every((f) => f.endsWith('.vsix'))) return;
    const listedIds = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).map((e) => e.identifier && String(e.identifier.id).toLowerCase()).filter(Boolean); } catch (_) { return []; } };
    const bar = () => page.evaluate(() => [...document.querySelectorAll('.activitybar .action-item .action-label')].map((a) => a.getAttribute('aria-label') || ''));
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    await exec('notifications.clearAll');
    let reloaded = false;
    try {
      const put = [];
      for (const f of files) put.push(await call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return "";', f, 300000).catch((e) => String(e.message || e)));
      const there = await until(() => [CORE, FEATURE].every((id) => listedIds().includes(id)), 30000, 300);
      check(put.every((x) => !x) && !!there, 'both are installed from the window, the core first', { put, listed: listedIds() });
      const warn = await toastWith(WARN, 30000);
      check(!!warn && sameList(warn.buttons, ['Uninstall Them', 'Don\'t Show Again']) && /^\[[^\]]+\] /.test(warn.text)
        && /a second conversation list sits beside Agent Tower's in the activity bar, and the conversations it opens go to the Claude Code and Codex panels rather than to Agent Tower\. Uninstalling them deletes no conversation: the agents keep their conversations themselves\.$/.test(warn.text),
      'a warning starting with the time names both, says that a second list sits beside Agent Tower\'s and opens conversations in the Claude Code and Codex panels and that uninstalling them deletes no conversation, and has Uninstall Them and Don\'t Show Again',
      warn || await toasts());
      const labels = await until(async () => { const l = await bar(); return l.some((t) => /^Earlier Core - Conversations/.test(t)) && l; }, 15000, 300);
      check(!!labels && labels.some((t) => /^Agent Tower - Conversations/.test(t)), 'the activity bar has the stand-in core\'s conversation list as well as Agent Tower\'s', labels || await bar());
      await look('old-extensions-activity-bar', { toasts: true, expect: 'The activity bar on the left with the icon of Agent Tower - Conversations, a box over two boxes, and further down the icon of Earlier Core - Conversations, the same box over two boxes. Hovering or the names tell the two apart, not their icons.' },
        page.locator('#workbench\\.parts\\.activitybar'));
      await look('old-extensions-warning', { toasts: true, expect: `A warning notification at the bottom right that starts with a time in brackets and says "${WARN} While they are, a second conversation list sits beside Agent Tower's in the activity bar, and the conversations it opens go to the Claude Code and Codex panels rather than to Agent Tower. Uninstalling them deletes no conversation: the agents keep their conversations themselves.", with the buttons Uninstall Them and Don't Show Again. No text cut off.` },
        toastLoc(WARN));
      if (!warn) return;
      await press(WARN, 'Uninstall Them');
      const gone = await until(() => ![CORE, FEATURE].some((id) => listedIds().includes(id)), 60000, 300);
      const done = await toastWith(DONE, 30000);
      check(!!gone && !!done && sameList(done.buttons, ['Reload Window']) && !(await toasts()).some((t) => t.text.includes('could not be uninstalled')),
        'Uninstall Them uninstalls both, the feature extension before the core it depends on, and a notice says so with Reload Window', { listed: listedIds(), toasts: await toasts() });
      await look('old-extensions-uninstalled', { toasts: true, expect: `An information notification at the bottom right that starts with a time in brackets and says "${DONE}", with one button, Reload Window. No warning about the two is left on screen.` },
        toastLoc(DONE));
      if (!done) return;
      const before = Date.now();
      await press(DONE, 'Reload Window');
      await sleep(1500);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 }).catch(() => {});
      reloaded = !!await w.hostUp(before).catch(() => null);
      check(reloaded, 'its Reload Window reloads the window');
      if (!reloaded) return;
      const left = await call('return arg.filter((id) => !!vscode.extensions.getExtension(id));', [CORE, FEATURE]);
      const quiet = await noToast('installed beside Agent Tower', 10000);
      const after = await bar();
      check(sameList(left, []) && quiet && !after.some((t) => /^Earlier Core/.test(t)) && after.some((t) => /^Agent Tower - Conversations/.test(t)),
        'after the reload neither of them runs, their list is gone from the activity bar and Agent Tower\'s stays, and nothing more is said about them', { left, quiet, bar: after });
    } finally {
      const still = [FEATURE, CORE].filter((id) => listedIds().includes(id));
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
      if (still.length || !reloaded) await reloadHere().catch(() => {});
      await exec('notifications.clearAll').catch(() => {});
    }
  })(); },
};
