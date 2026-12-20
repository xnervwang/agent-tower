# Antigravity

Antigravity is Google's agent. Its command line program, Antigravity CLI, is called `agy`. Agent Tower runs `agy acp`, the CLI's built-in server that uses the Agent Client Protocol (ACP) to talk to editors. Antigravity conversations open on the same [chat page](chat.md) as Claude Code, Codex and OpenCode conversations.

To get started, [install Antigravity CLI](#install-antigravity-cli), [sign in](#sign-in) and [start an Antigravity conversation](#start-an-antigravity-conversation).

A message you send during a turn [joins it](#messages-sent-while-a-turn-runs) instead of waiting in a queue, unless you have stopped the turn. You can't rename or delete an Antigravity conversation, or [rewind it](#limits) to an earlier message.

## Start an Antigravity conversation

The **New** bar at the top of the **Conversations** sidebar shows the agent for your next conversation. Click the agent's logo (`Choose the agent of a new conversation`) and pick **Antigravity**. Then click **New in tab** or **New in sidebar**. See [Start a conversation](chat.md#start-a-conversation). To open an Antigravity conversation in an editor tab whatever the bar shows, run **New Antigravity Conversation** from the Command Palette.

Set `agentTower.chat.engine` to `antigravity` to select Antigravity on the bar until you pick an agent there yourself. With `auto`, the default, the bar shows the first agent whose program Agent Tower finds, in this order: Claude Code, Codex, Antigravity, OpenCode.

When the window has several workspace folders, `agy` can work in all of them.

## Install Antigravity CLI

Agent Tower doesn't download or install `agy` for you. In a Remote-SSH window, it runs on the remote machine, so you need `agy` there.

On macOS and Linux, run Google's install script, which puts `agy` at `~/.local/bin/agy`:

```bash
curl -fsSL https://antigravity.google/cli/install.sh | bash
```

On Windows, run Google's installer in PowerShell. It puts `agy.exe` in `C:\Users\<username>\AppData\Local\agy\bin`:

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
```

If you have the Google Antigravity extension for VS Code, you may not need the install script. That extension downloads its own copy of `agy` to `~/.gemini/bin/agy`.

### Where Agent Tower looks for agy

When your channel has no `program`, Agent Tower uses the first `agy` it finds in this order:

1. Each folder on `PATH` (`agy.exe` on Windows).
2. On Windows, `%LOCALAPPDATA%\agy\bin`.
3. `~/.local/bin`.
4. `~/.gemini/bin`.

Agent Tower looks again each time it starts `agy`, so you don't need to reload the window after you install it.

### When agy cannot be found or started

If Agent Tower finds no `agy`, the conversation shows this message:

`Antigravity is not installed: no agy program on PATH, in ~/.local/bin or in ~/.gemini/bin. Install the Antigravity command line (agy), or set "program" in a channel of the agentTower.chat.antigravity.channels setting to the path of the agy program.`

On Windows, the message also names `%LOCALAPPDATA%\agy\bin`.

If the program a channel names can't be started, the conversation says which program, why, and which channel to fix:

`Antigravity could not be started: <path> <reason>. Set "program" in the <name> channel of the agentTower.chat.antigravity.channels setting to the path of the agy program, or remove it to use the one Agent Tower finds.`

## Sign in

Sign in to `agy` before you use Antigravity conversations. Until you sign in, trying to list, start or open a conversation gives you `Sign in to Antigravity to continue`. A turn that needs a sign-in ends with the same error.

| Account | How to sign in |
| --- | --- |
| Personal Google account | Run **Sign In to Claude Code or Codex** from the Command Palette and choose Antigravity |
| Google Workspace, Gemini Enterprise or Google Cloud account | Run `agy` in a terminal once and sign in there. `agy acp` uses the saved sign-in |
| Gemini API key | Set `GEMINI_API_KEY` in the channel's `env` ([example](#channels)), and set `"modelProvider": "gemini"` in `~/.gemini/antigravity-cli/settings.json`; Google's [Authenticate](https://antigravity.google/docs/install/) page says the key alone has no effect |
| Google Cloud credentials you set up with `gcloud`, Application Default Credentials (ADC) | Run `gcloud auth application-default login --project <project ID>`, then set `AGY_ADC_AUTH` to `true` in the channel's `env` |

If you have more than one channel, **Sign In to Claude Code or Codex** asks which one to sign in to. Your conversations use the first one ([Channels](#channels)).

The command opens a terminal named `Antigravity: Sign In (<channel>)` and runs `agy acp --login` with the channel's program, arguments and environment variables. Open the address that `agy` prints in a browser on your own computer and sign in there. Paste the code from your browser, or the full URL of the page you land on, into the terminal. `agy` signs you in and exits.

When `agy acp --login` starts, it also opens the sign-in page in a browser on the machine where it runs. The browser inherits the environment variables from the channel's `env`. If `USERPROFILE` (on Windows) or `HOME` points to another folder, the browser starts with a new profile there.

This works over SSH. In a Remote-SSH window, the terminal runs on the remote machine and `agy` saves the sign-in there. Agent Tower never sees the sign-in tokens.

After you sign in, open or start the conversation again.

### Check that it works

Run **Agent Tower: Show Status**. The check does not start `agy`. The **Agent Tower** output channel shows up to three lines about Antigravity:

- `Antigravity program: <path>, version <version>`. If Agent Tower finds no `agy`, this line gives the reason instead.
- `Antigravity agy acp: running as process <pid>, channel <name>`, or `Antigravity agy acp: not running in this window`.
- `Antigravity sign-in: agy asks for one; run Sign In to Claude Code or Codex and pick Antigravity`, only after `agy` asked for a sign-in.

## Channels

`agentTower.chat.antigravity.channels` lists the ways you can start `agy`. By default, the list has one channel named `Antigravity`. Add a channel to run another `agy`, or to pass `agy` an API key or other environment variables.

Agent Tower reads the channel list from your User settings or, in a Remote-SSH window, from the remote machine's settings.

| Field | What it does |
| --- | --- |
| `name` | The channel's name. Required |
| `program` | The `agy` program to start, where `~` stands for your home folder. Empty, Agent Tower looks for one as [Where Agent Tower looks for agy](#where-agent-tower-looks-for-agy) describes |
| `args` | Arguments that go before Agent Tower's own `acp --disable-telemetry`, which starts the server with `agy`'s telemetry turned off |
| `env` | Environment variables for `agy`, such as `GEMINI_API_KEY`, which also needs the `modelProvider` setting in [Sign in](#sign-in) |

Antigravity conversations use the first channel in the list. Here, `Personal` starts the copy of `agy` that Agent Tower finds. To pass a Gemini API key to `agy`, move the `API key` channel to the top.

```json
"agentTower.chat.antigravity.channels": [
  { "name": "Personal" },
  { "name": "API key", "env": { "GEMINI_API_KEY": "<your API key>" } }
]
```

When you change the channel list, Agent Tower stops `agy` once no Antigravity turn is running. See [The agy process](#the-agy-process).

## The agy process

With `agentTower.chat.runInBackground` on (the default), Agent Tower runs one `agy acp` in its background process. All VS Code windows on that machine share that `agy acp`. A turn keeps running when you close its tab. See [Conversations in the background](background.md). With the setting off, each window runs its own `agy acp`.

| When | What Agent Tower does |
| --- | --- |
| It first needs `agy`, such as when you open or start an Antigravity conversation | Starts `agy acp --disable-telemetry` with the first channel's program, arguments and environment variables |
| 10 minutes pass with no Antigravity conversation open | Stops `agy` |
| `agy` exits while Antigravity conversations are open | Starts it again after 1 second. Each time a restarted `agy` exits within a minute, the next wait doubles, up to 5 minutes |
| You change `agentTower.chat.antigravity.channels` | Stops `agy` once no Antigravity turn is running; the next use starts it with the new settings |

The Conversations view refreshes about once a minute, but a refresh does not count as an open conversation or keep `agy` running. If `agentTower.chat.runInBackground` is on, the background process releases a conversation once no tab has shown it for 30 minutes and it has nothing pending. After another 10 minutes with no Antigravity conversation open, `agy` stops, about 40 minutes after you close the last Antigravity tab. While `agy` is stopped, the Conversations view still shows the Antigravity conversations from its last refresh. Opening or starting an Antigravity conversation in Agent Tower starts `agy` again, and the view then includes any conversation you started in `agy` itself in a terminal.

When you open an Antigravity conversation, `agy` sends back its earlier messages and the chat page shows them.

## Models, thinking level and mode

The models you can choose on the chat page depend on the Google account or API key you use to sign in to `agy`. The model button under the message box shows the current thinking level next to the model name and opens the model list where you can choose a different level. The mode picker next to the send button lists the modes `agy` offers: Default, Accept edits, Auto and Plan. Click the mode picker to see the description under each mode's name. Press Shift+Tab in the message box to switch to the next mode. If you change the model, thinking level or mode during a turn, your next message uses the new setting.

Agent Tower names an Antigravity model `antigravity/<model>`, where `<model>` is the ID from `agy`. To choose the model for new Antigravity conversations, use that form in `agentTower.chat.model`.

## Messages sent while a turn runs

In Claude Code and OpenCode conversations, a message you send during a turn [waits with the label `Queued`](chat.md#messages-sent-while-a-turn-runs). In an Antigravity conversation, your message joins the running turn unless you have already stopped it.

| When you send it | What happens to the message |
| --- | --- |
| Before you stop the turn | Joins this turn |
| Within 10 seconds after you stop the turn, before it has ended | Starts the next turn |
| More than 10 seconds after you stopped the turn, if `agy` has not stopped it | Waits until Agent Tower restarts `agy` |

A message that joins the turn goes to `agy` and appears on the chat page at once. `agy` ends the turn when it has answered every message it took in.

If the turn is still running 10 seconds after you stop it, Agent Tower ends it, and the conversation shows `agy did not stop the turn within 10 seconds, so it was ended here.` Agent Tower then restarts `agy` once the window's other Antigravity conversations have no turn running.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.antigravity.channels` | `[{"name": "Antigravity"}]` | Ways to start `agy`, each with a program, arguments and environment variables. Antigravity conversations run on the first one: [Channels](#channels) |
| `agentTower.chat.engine` | `auto` | Until you pick an agent on the **New** bar, `antigravity` selects Antigravity there, and `auto` the first agent whose program Agent Tower finds, in the order Claude Code, Codex, Antigravity, OpenCode: [Start an Antigravity conversation](#start-an-antigravity-conversation) |
| `agentTower.chat.model` | empty | The model of new conversations, written `antigravity/<model>` for an Antigravity model: [Models, thinking level and mode](#models-thinking-level-and-mode) |
| `agentTower.chat.runInBackground` | `true` | Runs `agy` in Agent Tower's background process, which the windows on the machine share; off, each window runs its own: [The agy process](#the-agy-process) |
| `agentTower.chat.tellAntigravityYourTimeZone` | `true` | Tells Antigravity's model your time zone when it differs from that of the machine `agy` runs on. Applies only in the Custom [token mode](token-costs.md) |

## Commands

In the **Command Palette**, each command title starts with `Agent Tower: `.

| Command | What it does |
| --- | --- |
| **New Antigravity Conversation** | Starts an Antigravity conversation in an editor tab, whatever agent the **New** bar shows: [Start an Antigravity conversation](#start-an-antigravity-conversation) |
| **Sign In to Claude Code or Codex** | Choose Antigravity to run `agy acp --login` in a terminal, for the channel you pick: [Sign in](#sign-in) |
| **Agent Tower: Show Status** | Shows the `agy` Agent Tower found, whether `agy acp` runs in this window and whether `agy` asks for a sign-in: [Check that it works](#check-that-it-works) |
| **Show MCP Servers** | With an Antigravity conversation in front, runs `agy mcp list` in the conversation's folder with the first channel's program, arguments and environment variables, and shows what it prints. If Agent Tower finds no `agy`, or the command fails or runs for more than a minute, it says why. To add a server, run `agy mcp add` in a terminal |

## Limits

- You can't rename or delete an Antigravity conversation, or rewind it to an earlier message, because `agy` offers no way to do any of them over ACP.
- An Antigravity conversation's [scheduled tasks](scheduled-tasks.md) run only while VS Code is open, and its model can't ask for a task.
- The **Conversations** sidebar lists only the conversations Antigravity CLI keeps in `~/.gemini/antigravity-cli`. The Antigravity app and Antigravity IDE keep their conversations elsewhere.

## See also

- [Chat pages](chat.md)
- [Conversations in the background](background.md)
- [Known limits](known-limits.md)
- [Settings and commands](settings.md)
