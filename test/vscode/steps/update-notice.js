// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A later version of this extension is installed while the window runs an earlier one, first by the window's own
   install command, as the Extensions view and Install from VSIX do, then from the command line of the VS Code that
   runs it. The editor neither restarts the extension nor tells it, so the extension shows a notice that the window
   runs the earlier version until it is reloaded (src/update-notice.js). */
module.exports = {
  order: 980,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const ID = 'xnervwang.agent-tower';
    const running = () => call(`const e = vscode.extensions.getExtension('${ID}'); return e ? { version: e.packageJSON.version, active: e.isActive, pid: process.pid } : null;`);
    const listed = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).filter((e) => e.identifier && e.identifier.id === ID).map((e) => e.version); } catch (_) { return []; } };
    /* A machine with no inotify instance or watch left for this user refuses the watch itself, which the extension logs
       (src/update-notice.js); then this step cannot tell whether the notice works. It reads the log of the newest
       extension host, which is this window's. */
    const refused = () => {
      const at = (f) => path.basename(path.dirname(f));
      const newest = walk(path.join(profile.user, 'logs')).filter((f) => /[\\/]output_logging_[^\\/]+[\\/]\d+-Agent Tower\.log$/.test(f))
        .sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0)).pop();
      let text = '';
      try { text = newest ? fs.readFileSync(newest, 'utf8') : ''; } catch (_) { /* gone */ }
      const m = /extensions\.json: (EMFILE|ENOSPC)\b/.exec(text);
      return m ? m[1] : '';
    };
    const verdict = (cond, msg, detail) => {
      const code = cond ? '' : refused();
      if (code) note(`${msg}: not checked, since this machine refused to watch another file (${code})`);
      else check(cond, msg, detail);
    };
    const was = await running();
    check(!!was && was.active && listed().includes(was.version), 'the window runs the installed version of this extension', { running: was, listed: listed() });
    if (!was || !was.active) return;
    if (!vsix || !fs.existsSync(vsix)) { check(false, 'the run\'s .vsix is there', vsix); return; }
    if (refused()) { note(`the update notice is not checked: this machine refused to watch extensions.json (${refused()})`); return; }
    const bump = (n) => was.version.split('.').map((x, i, a) => (i === a.length - 1 ? String(Number(x) + n) : x)).join('.');
    const later = [bump(1), bump(2)];

    /* Copies the run's .vsix with another version written into its manifest and its package.json. */
    const cp = require('child_process');
    const py = process.platform === 'win32' ? 'python' : 'python3';
    const repack = (version) => {
      const dst = path.join(out, `update-${version}.vsix`);
      const r = cp.spawnSync(py, ['-I', '-c', [
        'import json, re, sys, zipfile',
        'src, dst, version = sys.argv[1:4]',
        'with zipfile.ZipFile(src) as a, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as b:',
        '    for i in a.infolist():',
        '        data = a.read(i.filename)',
        '        if i.filename == "extension/package.json":',
        '            p = json.loads(data)',
        '            p["version"] = version',
        '            data = json.dumps(p, indent=2).encode()',
        '        elif i.filename == "extension.vsixmanifest":',
        '            data = re.sub(rb\'(<Identity [^>]*Version=")[^"]*\', lambda m: m.group(1) + version.encode(), data, count=1)',
        '        b.writestr(i, data)',
      ].join('\n'), vsix, dst, version], { encoding: 'utf8' });
      return r.status === 0 ? { file: dst } : { error: `${r.status} ${(r.stderr || '').slice(0, 300)}` };
    };
    const packed = later.map(repack);
    check(packed.every((p) => p.file), `the run's .vsix is repacked as ${later.join(' and ')}`, packed);
    if (!packed.every((p) => p.file)) return;

    const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
    const cliEnv = Object.assign({}, env);
    delete cliEnv.VSCODE_IPC_HOOK_CLI;
    const shell = process.platform === 'win32';
    const cli = (file, force) => {
      const argv = ['--install-extension', file, ...(force ? ['--force'] : []), `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
      const r = cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
      return { ok: r.status === 0, said: `${r.status} ${(r.stdout || '').trim()} ${(r.stderr || '').trim()}`.slice(0, 600) };
    };
    const said = (version) => `Agent Tower ${version} is installed. Reload the window once to start it; until then this window runs ${was.version}.`;
    /* Notifications drawn in the window, as toasts or in the list, with this extension's leading timestamp stripped. */
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent).map((n) => {
      const m = n.querySelector('.notification-list-item-message');
      return { text: m ? m.innerText.replace(/\s+/g, ' ').trim().replace(/^\[[^\]]+\] /, '') : '', buttons: [...n.querySelectorAll('.monaco-button')].map((b) => b.innerText.trim()).filter(Boolean) };
    })).catch(() => []).then((all) => all.filter((n) => / is installed\. Reload the window once to start it; until then this window runs /.test(n.text)));
    const noticeOf = (version) => until(async () => (await shown()).find((n) => n.text === said(version)), 30000, 300);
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
      /* 1: from the window. */
      const fromWindow = await call(`await vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(arg)); return true;`, packed[0].file, 300000)
        .then(() => '', (e) => String(e.message || e));
      const listed1 = await until(() => listed().includes(later[0]), 30000, 300);
      const n1 = listed1 && await noticeOf(later[0]);
      const r1 = await running();
      verdict(!fromWindow && !!listed1 && !!n1 && n1.buttons.includes('Reload Window') && !!r1 && r1.version === was.version && r1.pid === was.pid,
        `installed from the window, ${later[0]} gets a notice with a Reload Window button, and the window keeps running ${was.version} in the same extension host`,
        { install: fromWindow, listed: listed(), notices: await shown(), running: r1 });
      await look('update-notice-window', { toasts: true, expect: `A notification at the bottom right that starts with a time in brackets and says "Agent Tower ${later[0]} is installed. Reload the window once to start it; until then this window runs ${was.version}.", with a Reload Window button. VS Code may show a notification of its own about the install above or below it.` },
        toastLoc(said(later[0])));

      /* 2: from the command line. */
      const fromCli = cli(packed[1].file, false);
      const listed2 = fromCli.ok && await until(() => listed().includes(later[1]), 30000, 300);
      const n2 = listed2 && await noticeOf(later[1]);
      const r2 = await running();
      verdict(fromCli.ok && !!listed2 && !!n2 && n2.buttons.includes('Reload Window') && !!r2 && r2.pid === was.pid
        && (await shown()).filter((n) => n.text === said(later[0])).length <= 1,
        `installed from the command line, ${later[1]} gets the same notice, and the notice for ${later[0]} is not shown a second time`,
        { install: fromCli.said, listed: listed(), notices: await shown(), running: r2 });
      await look('update-notice-cli', { toasts: true, expect: `A notification at the bottom right that starts with a time in brackets and says "Agent Tower ${later[1]} is installed. Reload the window once to start it; until then this window runs ${was.version}.", with a Reload Window button. The notification about ${later[0]} may still show below it; no other notification names a version of Agent Tower.` },
        toastLoc(said(later[1])));

      /* 3: the run's own package back, an earlier version than the one installed. */
      const back = cli(vsix, true);
      const listed3 = back.ok && await until(() => { const l = listed(); return l.includes(was.version) && !l.includes(later[1]); }, 30000, 300);
      await sleep(3000);
      await exec('notifications.showList');
      await sleep(800);
      const all3 = await shown();
      verdict(!!listed3 && all3.filter((n) => n.text === said(later[0])).length <= 1 && all3.filter((n) => n.text === said(later[1])).length === 1
        && !all3.some((n) => n.text.startsWith(`Agent Tower ${was.version} is installed.`)),
        `with ${was.version} installed back over ${later[1]}, no new notice appears`, { install: back.said, listed: listed(), notices: all3 });

      /* 4: Reload Window. */
      const before = Date.now();
      const clicked = await page.evaluate((text) => {
        const n = [...document.querySelectorAll('.notification-list-item')].find((e) => e.offsetParent && e.innerText.includes(text));
        const b = n && [...n.querySelectorAll('.monaco-button')].find((x) => x.innerText.trim() === 'Reload Window');
        if (b) b.click();
        return !!b;
      }, said(later[1]));
      let host = null;
      if (clicked) {
        await sleep(1500);
        await page.waitForSelector('.monaco-workbench', { timeout: 90000 }).catch(() => {});
        host = await w.hostUp(before).catch(() => null);
        reloaded = !!host;
      }
      const r4 = reloaded && await until(async () => { const r = await running().catch(() => null); return r && r.active && r; }, 60000, 1000);
      verdict(clicked && !!r4 && r4.version === was.version && r4.pid !== was.pid,
        `after a click on Reload Window in the notice for ${later[1]}, a new extension host runs ${was.version}`, { clicked, host: !!host, running: r4 || null });
    } finally {
      if (!listed().every((v) => v === was.version)) cli(vsix, true);
      if (!reloaded) await reloadHere().catch(() => {});
      await until(async () => { const r = await running().catch(() => null); return r && r.active; }, 60000, 1000);
      await exec('notifications.clearAll').catch(() => {});
      await exec('notifications.hideList').catch(() => {});
    }
  })(); },
};
