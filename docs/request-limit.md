# VS Code's request limit

You can use Agent Tower to raise VS Code's limit from 32 to 1000000 requests in flight at once by changing VS Code's own files on the computer where it runs. Webview tabs share the limit across all your windows, so any of Agent Tower's Claude Code, Codex or OpenCode chat tabs can stay blank while it waits for a free request slot.

## When Agent Tower asks

About 8 seconds after Agent Tower starts in a trusted window, it checks the limit. It asks only when VS Code's files set the limit to 32, as they do starting with VS Code 1.130. In Restricted Mode, Agent Tower doesn't check or ask.

With `agentTower.webviewRequestLimit` set to its default, `ask`, you see the notice once per VS Code build on your computer. If several windows start at once, only one asks:

`Across all windows, VS Code lets webview tabs such as Claude Code's and Codex's have 32 requests in flight at once, and a tab can stay blank waiting for one. Raise the limit to 1000000 in VS Code's own files?`

- **Raise it, now and after updates**: Raises the limit and sets `agentTower.webviewRequestLimit` to `raise`.
- **Raise it this time**: Raises the limit for this build only. Agent Tower asks again after the next VS Code update.
- **Leave it**: Keeps the current limit and sets `agentTower.webviewRequestLimit` to `leave`.

You can also close the notice. This changes nothing, and Agent Tower won't ask again for this build.

When VS Code on your computer runs on Linux, the notice adds `VS Code added the limit for Linux, where too many open files can crash a window.` You can choose **Raise it this time** or **Leave it**. On Linux, Agent Tower asks after every VS Code update, even with `agentTower.webviewRequestLimit` set to `raise`.

## What raising it changes

When you raise the limit, Agent Tower changes one piece of text in `service-worker.js`, at `out/vs/workbench/contrib/webview/browser/pre/service-worker.js` under VS Code's application folder. It replaces `maxActiveHostResourceResponseBodies=32,` with `maxActiveHostResourceResponseBodies=1000000,`.

After the change, you see `VS Code's request limit is now 1000000. Quit and reopen VS Code for this to apply.` VS Code reads the new limit only after you quit and reopen it. Reloading the window isn't enough.

A VS Code update replaces the file and brings back the limit of 32. With `agentTower.webviewRequestLimit` set to `raise`, Agent Tower raises the limit again without asking the next time a window starts after an update. On Linux, it asks first.

You can also change `agentTower.webviewRequestLimit` to `raise` to raise the limit immediately, without waiting for the next start. On Linux, Agent Tower asks you immediately unless it has already asked about this build.

Only one window on your computer can change the limit at a time. A window that tries while another is changing it shows `Another window is changing VS Code's request limit. Try again in a minute.`

## When Agent Tower cannot write the file

If you don't have permission to write to VS Code's application folder, you see `Could not change VS Code's request limit (no permission to write the file). To change it yourself: <command>`

Choose **Copy the command** to put the command on your clipboard. It's `sudo sed -i ...` on Linux, `sudo sed -i '' ...` on macOS, and a PowerShell command on Windows.

In desktop VS Code, you can also choose **Change It in an Editor**. This opens the file with the number already changed and shows `The request limit reads 1000000 in the editor; save the file, choose Retry as Root (or Retry as Admin) when VS Code offers it, enter your password, then quit and reopen VS Code.`

1. Save the file.
2. Choose **Retry as Root** or **Retry as Admin**. VS Code offers these buttons when saving a file requires administrator rights.
3. Enter your password.
4. Quit and reopen VS Code.

## Put the limit back

Run **Agent Tower: Put Back VS Code's Request Limit** to return the limit to 32 and stop Agent Tower from raising it again. The command first sets `agentTower.webviewRequestLimit` to `leave`. After it restores the limit, you see `VS Code's request limit is back to 32 and will stay there. Quit and reopen VS Code for this to apply.`

If the limit is already 32, you see `VS Code's request limit is already 32.` A value other than 32 or 1000000 gives this message: `VS Code's request limit is not 1000000 (<what it read>), so it was left alone. It will not be raised again.`

When Agent Tower can't find the VS Code installation for your window, you see `The VS Code installation this window belongs to could not be found on the client, so its request limit was left alone. It will not be raised again.` If it finds the file but can't write it, you see the same `Could not change VS Code's request limit (…)` notice, with a command that puts 32 back.

In Restricted Mode, the command leaves both the file and the setting alone. You see `In Restricted Mode VS Code's files are left alone. Trust the workspace first.`

Uninstalling Agent Tower doesn't put the limit back. Run the command [before you uninstall](uninstall.md#before-you-uninstall).

## Remote windows

The limit belongs to the copy of VS Code on your computer. In a local window, Agent Tower changes the copy you're running, wherever it's installed.

In a remote window, such as Remote-SSH, WSL or a dev container, Agent Tower reaches the files on your computer through VS Code. It looks only in the following folders for a copy of the same VS Code build as your window.

| System | Folders |
| --- | --- |
| macOS | `/Applications` and each user's `~/Applications`, for VS Code and VS Code Insiders |
| Linux | `/usr/share/code`, `/usr/share/code-insiders`, `/opt/visual-studio-code`, and the snap installation (`/snap/code/current`) |
| Windows | `Program Files` and each user's `AppData\Local\Programs` on drive C, for VS Code and VS Code Insiders, including a folder named for a version inside them |

If Agent Tower doesn't find a matching copy, it leaves the limit alone without asking. You'll see `webview request limit: no installation found` in the **Agent Tower** channel of the **Output** panel.

To raise the limit yourself, make the `service-worker.js` text change described above in the copy of VS Code on your computer, then quit and reopen VS Code.

## Settings

`agentTower.webviewRequestLimit` is a user setting, so you can't set it for one workspace.

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.webviewRequestLimit` | `ask` | `ask`: ask once for each VS Code build. `raise`: raise it without asking, again after each update; on Linux it still asks. `leave`: do not change it |

## See also

- [Uninstall](uninstall.md)
- [Known limits](known-limits.md)
- [Settings and commands](settings.md)