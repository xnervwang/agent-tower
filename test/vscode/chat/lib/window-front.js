// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Brings the VS Code window of a window test to the front of the desktop, so that it has the system's focus
 * (vscode.window.state.focused), for test/vscode/chat/run.js and its steps. Page.bringToFront (Playwright) does it on
 * Linux and macOS. On Windows it raises the window within VS Code only: the system keeps the focus with the window that
 * had it, as it does whenever a program in the background asks for the focus. Once a step's own VS Code (a second
 * instance some steps start) has quit, the focus goes to whatever window the system picks. In that case the window of
 * the VS Code process `proc` is put in front with SetForegroundWindow while the PowerShell script's thread shares input
 * with the window in front (AttachThreadInput), so that the system lets it come to the front. Resolves with the
 * outcome: 'front', 'already', 'refused', 'no window', or the reason the PowerShell call failed. readFocused() reads
 * something that needs the focus, putting the window in front again whenever it has lost it.
 */
const cp = require('child_process');

const SCRIPT = (pid) => [
  '$ErrorActionPreference = "Stop"',
  'Add-Type -TypeDefinition @"',
  'using System; using System.Runtime.InteropServices;',
  'public static class AtFront {',
  '  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);',
  '  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();',
  '  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);',
  '  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);',
  '  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);',
  '  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);',
  '  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int how);',
  '  public static string Put(IntPtr h) {',
  '    if (IsIconic(h)) ShowWindow(h, 9);',
  '    IntPtr was = GetForegroundWindow();',
  '    if (was == h) return "already";',
  '    uint mine = GetCurrentThreadId();',
  '    uint theirs = was == IntPtr.Zero ? 0 : GetWindowThreadProcessId(was, IntPtr.Zero);',
  '    bool joined = theirs != 0 && theirs != mine && AttachThreadInput(mine, theirs, true);',
  '    try { BringWindowToTop(h); SetForegroundWindow(h); } finally { if (joined) AttachThreadInput(mine, theirs, false); }',
  '    return GetForegroundWindow() == h ? "front" : "refused";',
  '  }',
  '}',
  '"@',
  `$h = (Get-Process -Id ${Number(pid)}).MainWindowHandle`,
  'if ($h -eq [IntPtr]::Zero) { Write-Output "no window" } else { Write-Output ([AtFront]::Put($h)) }',
].join('\n');

/* On Windows, after raising the window of `page` (VS Code process `proc`), waits up to `ms` for VS Code to say it has
   the focus. `focused()` reads that state in that window. */
async function front(page, proc, focused, ms = 10000) {
  await page.bringToFront().catch(() => {});
  if (process.platform !== 'win32' || !proc || !proc.pid) return 'raised';
  const end = Date.now() + ms;
  const has = async () => (await focused().catch(() => null)) === true;
  /* VS Code reports the focus a moment after the system moves it. */
  const settle = async (until) => { while (Date.now() < until) { if (await has()) return true; await new Promise((r) => setTimeout(r, 200)); } return has(); };
  if (await settle(Date.now() + 1000)) return 'already';
  let said = '';
  try {
    said = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT(proc.pid)], { encoding: 'utf8', timeout: 30000, windowsHide: true }).trim();
  } catch (e) { return `the PowerShell call failed: ${String(e && e.message).split('\n')[0]}`; }
  await settle(end);
  return said;
}

/* Waits up to `ms` for `read()` to give a value while VS Code has the focus (`focused()`), putting the window of `page`
   in front again (front()) each time it finds the window without it: another program's window can take the focus
   back after front() has given it to VS Code. Resolves to { value (null after `ms`), fronted (each front()'s
   outcome, in order) }. */
async function readFocused(page, proc, focused, read, ms = 20000, every = 200) {
  const end = Date.now() + ms;
  const fronted = [];
  for (;;) {
    if ((await focused().catch(() => null)) === true) {
      const v = await Promise.resolve().then(read).catch(() => null);
      if (v) return { value: v, fronted };
    } else fronted.push(await front(page, proc, focused, Math.max(0, Math.min(3000, end - Date.now()))));
    if (Date.now() > end) return { value: null, fronted };
    await new Promise((r) => setTimeout(r, every));
  }
}

module.exports = { front, readFocused, SCRIPT };
