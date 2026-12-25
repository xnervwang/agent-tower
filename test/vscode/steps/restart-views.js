// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A later version of this extension that declares a view the running one does not, installed from the window and
   started with Restart Extensions: VS Code runs the later code but keeps the views of the earlier package.json, and
   the extension says once that the window needs a reload (src/view-check.js). Before that, in the window as the run
   started it, every view of package.json has the focus command that check reads, and nothing is said. */
module.exports = {
  order: 983,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const ID = 'xnervwang.agent-tower';
    const PROBE = 'agentTower.restartProbe';
    const NOTICE = 'still has the views and menus of the version before it';
    const running = () => call(`const e = vscode.extensions.getExtension('${ID}'); return e ? { version: e.packageJSON.version, active: e.isActive, pid: process.pid } : null;`);
    const focusless = () => call(`const p = vscode.extensions.getExtension('${ID}').packageJSON; const have = new Set(await vscode.commands.getCommands(true));
      const ids = Object.values(p.contributes.views).flat().map((v) => v.id); return { ids, without: ids.filter((id) => !have.has(id + '.focus')) };`);
    /* The log of the newest extension host, which is this window's. */
    const hostLog = () => {
      const at = (f) => path.basename(path.dirname(f));
      const newest = walk(path.join(profile.user, 'logs')).filter((f) => /[\\/]output_logging_[^\\/]+[\\/]\d+-Agent Tower\.log$/.test(f))
        .sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0)).pop();
      try { return newest ? fs.readFileSync(newest, 'utf8') : ''; } catch (_) { return ''; }
    };
    /* Notifications in the window, as toasts or in the list, with the leading time stripped. */
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent).map((n) => {
      const m = n.querySelector('.notification-list-item-message');
      return { text: m ? m.innerText.replace(/\s+/g, ' ').trim().replace(/^\[[^\]]+\] /, '') : '', buttons: [...n.querySelectorAll('.monaco-button')].map((b) => b.innerText.trim()).filter(Boolean) };
    })).catch(() => []);
    const clickIn = (text, label) => page.evaluate(([t, l]) => {
      const n = [...document.querySelectorAll('.notification-list-item')].find((e) => e.offsetParent && e.innerText.includes(t));
      const b = n && [...n.querySelectorAll('.monaco-button')].find((x) => x.innerText.trim() === l);
      if (b) b.click();
      return !!b;
    }, [text, label]);

    const was = await running();
    check(!!was && was.active, 'the window runs this extension', was);
    if (!was || !was.active) return;
    await until(() => /started \d+\.\d+\.\d+/.test(hostLog()), 30000, 300);
    await sleep(3000);
    const all = await focusless();
    check(all.ids.length > 0 && all.without.length === 0, `VS Code gives each of the ${all.ids.length} views of package.json, hidden ones too, the focus command the extension reads to find a view the window lacks`, all.without);
    check(!/views: this window has not registered/.test(hostLog()) && !(await shown()).some((n) => n.text.includes(NOTICE)),
      'with every view registered, the window is not told to reload', await shown());
    if (!vsix || !fs.existsSync(vsix)) { check(false, 'the run\'s .vsix is there', vsix); return; }

    const later = was.version.split('.').map((x, i, a) => (i === a.length - 1 ? String(Number(x) + 1) : x)).join('.');
    /* The run's .vsix as `later`, its package.json declaring one more view, hidden, in the work plan's container. */
    const cp = require('child_process');
    const dst = path.join(out, `restart-views-${later}.vsix`);
    const r = cp.spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', [
      'import json, re, sys, zipfile',
      'src, dst, version, probe = sys.argv[1:5]',
      'with zipfile.ZipFile(src) as a, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as b:',
      '    for i in a.infolist():',
      '        data = a.read(i.filename)',
      '        if i.filename == "extension/package.json":',
      '            p = json.loads(data)',
      '            p["version"] = version',
      '            p["contributes"]["views"]["agentTower"].append({"id": probe, "name": "Restart probe", "when": "false"})',
      '            data = json.dumps(p, indent=2).encode()',
      '        elif i.filename == "extension.vsixmanifest":',
      '            data = re.sub(rb\'(<Identity [^>]*Version=")[^"]*\', lambda m: m.group(1) + version.encode(), data, count=1)',
      '        b.writestr(i, data)',
    ].join('\n'), vsix, dst, later, PROBE], { encoding: 'utf8' });
    check(r.status === 0, `the run's .vsix is repacked as ${later} with the view ${PROBE} more`, `${r.status} ${(r.stderr || '').slice(0, 300)}`);
    if (r.status !== 0) return;

    const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
    const cliEnv = Object.assign({}, env);
    delete cliEnv.VSCODE_IPC_HOOK_CLI;
    const shell = process.platform === 'win32';
    const putBack = () => {
      const argv = ['--install-extension', vsix, '--force', `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
      cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
    };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };

    await exec('notifications.clearAll');
    let installed = false;
    try {
      const done = await call('await vscode.commands.executeCommand("workbench.extensions.command.installFromVSIX", [vscode.Uri.file(arg)]); return true;', dst, 300000)
        .then(() => '', (e) => String(e.message || e));
      installed = !done;
      const prompt = await until(async () => (await shown()).find((n) => n.buttons.includes('Restart Extensions')), 30000, 300);
      check(!done && !!prompt, `installed from the window, ${later} asks to restart extensions`, { install: done, notices: await shown() });
      if (!prompt) return;
      const before = Date.now();
      check(await clickIn(prompt.text, 'Restart Extensions'), 'its Restart Extensions button is pressed');
      await w.hostUp(before);
      const now = await until(async () => { const x = await running().catch(() => null); return x && x.active && x.version === later && x; }, 60000, 1000);
      check(!!now && now.pid !== was.pid, `after Restart Extensions a new extension host runs ${later}`, now || await running().catch(() => null));
      const told = await until(async () => (await shown()).find((n) => n.text.includes(NOTICE)), 30000, 300);
      check(!!told && told.buttons.includes('Reload Window') && told.text.startsWith(`Agent Tower ${later} started`),
        `the window, whose VS Code still has the views of ${was.version}, is told once to reload, with Reload Window`, await shown());
      if (told) {
        await look('restart-views-notice', { toasts: true, expect: `A notification at the bottom right that starts with a time in brackets and says "Agent Tower ${later} started, but this window still has the views and menus of the version before it, so some are missing. Reload the window once to add them.", with a Reload Window button and Source: Agent Tower below it. VS Code may show other notifications above or below it, among them its own about the install. No text cut off.` },
          toastLoc(NOTICE));
      }
      const missing = await focusless();
      const text = hostLog();
      check(JSON.stringify(missing.without) === JSON.stringify([PROBE]) && text.includes(`views: this window has not registered ${PROBE} of ${later}`)
        && !/the views could not be built/.test(text),
      `only the view ${later} added is missing, the log says so, and the other views are built`, { without: missing.without, log: text.split('\n').filter((l) => /views/.test(l)) });
      await sleep(1000);
      check((await shown()).filter((n) => n.text.includes(NOTICE)).length === 1, 'the notice is shown once', await shown());
    } finally {
      if (installed) putBack();
      await reloadHere().catch(() => {});
      await until(async () => { const x = await running().catch(() => null); return x && x.active && x.version === was.version; }, 60000, 1000);
      await exec('notifications.clearAll').catch(() => {});
      await exec('notifications.hideList').catch(() => {});
    }
  })(); },
};
