// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 50,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* Every setting of Agent Tower written to this workspace's settings: VS Code takes it there and reads it back for a
       window setting, and refuses it for an application or a machine setting, as test/vscode/lib/settings-scope.js lists
       each one's scope. Each value written is the setting's default, so nothing else changes; each is taken out again,
       and the folder's settings file is put back as it was. */
    const { SCOPES } = require('./lib/settings-scope');
    const file = path.join(profile.folder, '.vscode', 'settings.json');
    const had = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    let r = null;
    try {
      r = await call(`const ext = vscode.extensions.getExtension('xnervwang.agent-tower');
        const props = ext.packageJSON.contributes.configuration.properties;
        const out = { declared: {}, taken: {}, refused: {} };
        const blank = (s) => (s.default !== undefined ? s.default : s.type === 'boolean' ? false : s.type === 'array' ? [] : s.type === 'object' ? {} : s.type === 'string' ? '' : 0);
        for (const [k, s] of Object.entries(props)) {
          out.declared[k] = s.scope || 'window';
          const value = blank(s);
          const c = vscode.workspace.getConfiguration();
          let wrote = false;
          try { await c.update(k, value, vscode.ConfigurationTarget.Workspace); wrote = true; } catch (e) { out.refused[k] = String((e && e.message) || e).slice(0, 160); }
          const i = vscode.workspace.getConfiguration().inspect(k);
          out.taken[k] = wrote && !!i && JSON.stringify(i.workspaceValue) === JSON.stringify(value);
          if (wrote) { try { await c.update(k, undefined, vscode.ConfigurationTarget.Workspace); } catch (_) { /* taken out with the file below */ } }
        }
        return out;`, null, 300000);
    } finally {
      if (had === null) { try { fs.rmSync(file, { force: true }); } catch (_) { /* none */ } } else fs.writeFileSync(file, had);
    }
    check(!!r, 'every setting is written to the workspace settings and read back', r);
    if (!r) return;
    const keys = Object.keys(r.declared).sort();
    check(JSON.stringify(keys) === JSON.stringify(Object.keys(SCOPES).sort()), 'the list of scopes names every setting of package.json, and no other',
      { missing: keys.filter((k) => !SCOPES[k]), extra: Object.keys(SCOPES).filter((k) => !r.declared[k]) });
    const drift = keys.filter((k) => SCOPES[k] && r.declared[k] !== SCOPES[k]);
    check(!drift.length, 'each setting is declared with the scope the list gives it', drift.map((k) => [k, r.declared[k], SCOPES[k]]));
    const wrong = keys.filter((k) => SCOPES[k] && (SCOPES[k] === 'window') !== (r.taken[k] === true));
    check(!wrong.length, 'a window setting is taken from the workspace settings; an application or a machine setting is refused there',
      wrong.map((k) => [k, SCOPES[k], r.taken[k] ? 'taken' : `refused: ${r.refused[k] || 'not read back'}`]));
    /* A picture of the folder's settings file holding two window settings, the application one beside them refused. */
    try {
      const shown = await call(`const c = vscode.workspace.getConfiguration();
        await c.update('agentTower.chat.timestamps', false, vscode.ConfigurationTarget.Workspace);
        await c.update('agentTower.notifications.finished', false, vscode.ConfigurationTarget.Workspace);
        let refused = false;
        try { await c.update('agentTower.chat.escapeStops', false, vscode.ConfigurationTarget.Workspace); } catch (_) { refused = true; }
        const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
        await vscode.window.showTextDocument(d, { preview: false });
        return refused;`, file);
      check(shown === true, 'beside the two window settings written there, agentTower.chat.escapeStops is refused in the workspace settings', shown);
      await look('settings-scope-workspace-file', { expect: 'An editor tab with the folder\'s .vscode/settings.json: it holds "agentTower.chat.timestamps": false and "agentTower.notifications.finished": false, and no "agentTower.chat.escapeStops" line. No error and no notification.' });
    } finally {
      await exec('workbench.action.closeActiveEditor').catch(() => {});
      if (had === null) { try { fs.rmSync(file, { force: true }); } catch (_) { /* none */ } } else fs.writeFileSync(file, had);
    }
    await clearToasts();
  })(); },
};
