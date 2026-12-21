# Antigravity

You can chat with Claude Code, Codex, Google's Antigravity agent and OpenCode on the same [chat page](chat.md). Antigravity CLI is the agent's command line program, `agy`. Agent Tower runs `agy acp`, the CLI's built-in server, which uses the Agent Client Protocol (ACP) to talk to editors.

## Start an Antigravity conversation

First [install Antigravity CLI](#install-antigravity-cli) and [sign in](#sign-in). The **New** bar at the top of the **Conversations** sidebar shows the agent for your next conversation. The agent's logo has the tooltip `Choose the agent of a new conversation`. Click the logo, pick **Antigravity**, then click **New in tab** or **New in sidebar**. See [Start a conversation](chat.md#start-a-conversation). To open an Antigravity conversation in an editor tab whatever the bar shows, run **Agent Tower: New Antigravity Conversation** from the Command Palette.

Until you pick an agent on the **New** bar, the bar follows the setting `agentTower.chat.engine`. With `auto`, the default, it shows the first agent whose program Agent Tower finds, in this order: Claude Code, Codex, Antigravity, OpenCode.

An Antigravity conversation in a window with several workspace folders can work in all of them.

## Install Antigravity CLI

Agent Tower doesn't download or install `agy` for you. In a Remote-SSH window, install `agy` on the remote machine, where Agent Tower runs.

On macOS and Linux, run Google's install script, which puts `agy` at `~/.local/bin/agy`:

```bash
curl -fsSL https://antigravity.google/cli/install.sh | bash
```

Google's Windows installer installs `agy.exe` in `C:\Users\<username>\AppData\Local\agy\bin`. Run it in PowerShell:

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
```

If you have the Google Antigravity extension for VS Code, you may not need the install script. That extension downloads its own copy of `agy` to `~/.gemini/bin/agy`.

### Where Agent Tower looks for agy

When your [channel](#channels) has no `program`, Agent Tower uses the first `agy` it finds in this order:

1. Each folder on `PATH` (`agy.exe` on Windows).
2. On Windows, `%LOCALAPPDATA%\agy\bin`.
3. `~/.local/bin`.
4. `~/.gemini/bin`.

No window reload is needed after installation because Agent Tower checks these locations each time it starts `agy`.

### When agy cannot be found or started

You'll see this in the conversation if Agent Tower can't find `agy`:

`Antigravity is not installed: no agy program on PATH, in ~/.local/bin or in ~/.gemini/bin. Install the Antigravity command line (agy), or set "program" in a channel of the agentTower.chat.antigravity.channels setting to the path of the agy program.`

On Windows, the message also names `%LOCALAPPDATA%\agy\bin`.

For a channel whose configured program won't start:

`Antigravity could not be started: <path> <reason>. Set "program" in the <name> channel of the agentTower.chat.antigravity.channels setting to the path of the agy program, or remove it to use the one Agent Tower finds.`

## Sign in

Sign in to `agy` to list, start or open Antigravity conversations. The error `Sign in to Antigravity to continue` appears if you try any of these actions before signing in, or if a turn ends because it needs a sign-in.

| Account | How to sign in |
| --- | --- |
| Personal Google account | Run **Sign In to Claude Code or Codex** from the Command Palette and choose Antigravity |
| Google Workspace, Gemini Enterprise or Google Cloud account | Run `agy` in a terminal once and sign in there. `agy acp` uses the saved sign-in |
| Gemini API key | Set `GEMINI_API_KEY` in the channel's `env` ([example](#channels)), and set `"modelProvider": "gemini"` in `~/.gemini/antigravity-cli/settings.json`; Google's [Authenticate](https://antigravity.google/docs/install/) page says the key alone has no effect |
| Google Cloud credentials you set up with `gcloud`, Application Default Credentials (ADC) | Run `gcloud auth application-default login --project <project ID>`, then set `AGY_ADC_AUTH` to `true` in the channel's `env` |

If you have more than one channel, **Sign In to Claude Code or Codex** asks which one to sign in to; conversations use only the first channel ([Channels](#channels)).

The command opens a terminal named `Antigravity: Sign In (<channel>)` and runs `agy acp --login` with the channel's program, arguments and environment variables. Open the address that `agy` prints in a browser on your own computer and sign in there. Paste the code from your browser, or the full URL of the page you land on, into the terminal. `agy` signs you in and exits.

The sign-in page also opens automatically in a browser on the machine running `agy acp --login`. The browser inherits the environment variables from the channel's `env`. If the channel's `env` sets `USERPROFILE` (on Windows) or `HOME` to another folder, the browser starts with a new profile there.

In a Remote-SSH window, the terminal runs on the remote machine and `agy` saves the sign-in there. Agent Tower never sees the sign-in tokens.

### Check that it works

To check your sign-in, open or start an Antigravity conversation. To check the status without starting `agy`, run **Agent Tower: Show Status** and look in the **Agent Tower** output channel:

- `Antigravity program: <path>, version <version>`. If Agent Tower finds no `agy`, this line gives the reason instead.
- `Antigravity agy acp: running as process <pid>, channel <name>`, or `Antigravity agy acp: not running in this window`.
- `Antigravity sign-in: agy asks for one; run Sign In to Claude Code or Codex and pick Antigravity`. This line appears when `agy` refuses a request because you need to sign in. It stays until a request succeeds.

## Channels

`agentTower.chat.antigravity.channels` lists the ways you can start `agy`. Agent Tower reads the channel list from your User settings or, in a Remote-SSH window, from the remote machine's settings.

| Field | What it does |
| --- | --- |
| `name` | The channel's name. Required |
| `program` | The `agy` program to start, where `~` stands for your home folder. Empty, Agent Tower looks for one as [Where Agent Tower looks for agy](#where-agent-tower-looks-for-agy) describes |
| `args` | Arguments that go before Agent Tower's own `acp --disable-telemetry`, which starts the server with `agy`'s telemetry turned off |
| `env` | Environment variables for `agy`, such as `GEMINI_API_KEY`, which also needs the `modelProvider` setting in [Sign in](#sign-in) |

Antigravity conversations use the first channel in the list. Here, `Personal` starts the copy of `agy` that Agent Tower finds. Move the `API key` channel above `Personal` to start `agy` with your Gemini API key.

```json
"agentTower.chat.antigravity.channels": [
  { "name": "Personal" },
  { "name": "API key", "env": { "GEMINI_API_KEY": "<your API key>" } }
]
```

## The agy process

By default, `agentTower.chat.runInBackground` is on, and Agent Tower runs one `agy acp` in its background process for all VS Code windows on the machine. A turn keeps running when you close its tab. See [Conversations in the background](background.md). If you turn the setting off, each window runs its own `agy acp`.

| When | What Agent Tower does |
| --- | --- |
| It first needs `agy`, such as when you open or start an Antigravity conversation | Starts `agy acp --disable-telemetry` with the first channel's program, arguments and environment variables |
| 10 minutes pass with no Antigravity conversation open (see below) | Stops `agy` |
| `agy` exits while Antigravity conversations are open | Starts it again after 1 second. Each time a restarted `agy` exits within a minute, the next wait doubles, up to 5 minutes |
| You change `agentTower.chat.antigravity.channels` | Stops `agy` once no Antigravity turn is running; the next use starts it with the new settings |

The Conversations view refreshes about once a minute, but a refresh does not count as an open conversation or keep `agy` running. The background process releases a conversation once no tab has shown it for 30 minutes and no turn is running in it. `agy` stops 10 minutes later, about 40 minutes after you close the last Antigravity tab.

While `agy` is stopped, the Conversations view still shows the Antigravity conversations from its last refresh. Opening a new or existing Antigravity conversation in Agent Tower restarts `agy`. The view then includes any conversation you started in `agy` itself in a terminal.

For an existing Antigravity conversation, the chat page shows the earlier messages that `agy` sends back.

## Models, thinking level and mode

The models you can choose on the chat page depend on the Google account or API key you use to sign in to `agy`. Under the message box, the model button shows the model name and current thinking level side by side. Click it to open the model list and choose a different level.

The mode picker next to the send button lists the modes `agy` offers: Default, Accept edits, Auto and Plan. When you open the mode picker, each mode's description appears under its name. Press Shift+Tab in the message box to switch to the next mode. What you choose in either picker during a turn applies from your next message.

Agent Tower names an Antigravity model `antigravity/<model>`, where `<model>` is the ID from `agy`. The command **Choose Model for New Conversations** lists the models of every agent and saves the one you pick in `agentTower.chat.model`; you can also write that form there yourself.

## Messages sent while a turn runs

In Claude Code and OpenCode conversations, a message you send during a turn [waits as `Queued`](chat.md#messages-sent-while-a-turn-runs). In an Antigravity conversation, your message joins the running turn unless you have already stopped it.

| When you send it | What happens to the message |
| --- | --- |
| Before you stop the turn | Joins this turn |
| Within 10 seconds after you stop the turn, before it has ended | Starts the next turn |
| More than 10 seconds after you stopped the turn, if `agy` has not stopped it | Waits until Agent Tower restarts `agy` |

Before you stop the turn, your message goes to `agy` and appears on the chat page at once. `agy` ends the turn when it has answered every message it took in.

If the turn is still running 10 seconds after you stop it, Agent Tower ends the turn. The conversation shows `agy did not stop the turn within 10 seconds, so it was ended here.` Agent Tower then restarts `agy` as soon as no other Antigravity conversation in the window is running a turn.

## The work plan in Antigravity

The [work plan](work-plan.md) in Antigravity conversations needs Agent Tower's `agent-work-plan` plugin. Agent Tower installs it in `~/.gemini/config/plugins/agent-work-plan`. `agy` finds the plugin there without registration. Agent Tower has no command for installing it.

Agent Tower installs or updates the plugin when you open a VS Code window in a trusted workspace and when you change the [token mode](token-costs.md#choose-a-token-mode) or `agentTower.chat.workPlan`. It skips installation while the work plan is off: in Interface features mode, or in Custom mode with `agentTower.chat.workPlan` off.

All VS Code windows with Agent Tower on your machine use the same plugin folder. An older build of Agent Tower leaves a newer build's copy in place. If the folder holds another plugin named `agent-work-plan`, Agent Tower leaves it there and does not install its own copy.

Antigravity conversations keep their plans in `~/.gemini/plugins/data/agent-work-plan-agent-tower/`. Each conversation has one file named after its ID. The folder stays on disk when you uninstall Agent Tower. See [What stays on disk](uninstall.md#what-stays-on-disk).

The plugin needs Python 3.7 or later. On Windows, you can run **Download Python for Work Plans** to download Python from python.org. See [Commands](chat.md#commands). Without Python, Agent Tower's copy of the plugin has no hooks, MCP server or skills. The model gets no plan and has no tools for changing one.

On the first model call of each turn, a plugin hook adds the conversation's plan as a system message to the request `agy` sends the model. The model changes the plan through the plugin's MCP server, which `agy` names `agent-work-plan_work_plan`. The `set_row` tool changes a row, and `add_row` adds one. The `set_summary` and `set_status` tools write the conversation's [brief](conversations-panel.md#see-where-a-conversation-stands). If the server is unavailable, the model runs the plugin's row command with `agy`'s `run_command` tool instead.

After a tool call, a hook can add a reminder to the tool's output if the model is working with no row in the `doing` state. When a turn ends, a hook can keep it going so the model brings the plan up to date. The model follows the same plan instructions as other agents. See [How the agent keeps the plan](work-plan.md#how-the-agent-keeps-the-plan).

To turn the plugin off without removing its files, run `agy plugin disable agent-work-plan`; Agent Tower does not turn it on again, even when you change the token mode. To turn it on again, run `agy plugin enable agent-work-plan`. In the `agy` terminal interface, use `/plugin disable agent-work-plan` or `/plugin enable agent-work-plan`. Agent Tower also turns the plugin off in Interface features mode and turns it on again when you pick another token mode. While `agy` does not load the plugin, Antigravity conversations have no work plan and cannot be supervisors.

### Supervisors and skills

In a trusted workspace, you can [make an Antigravity conversation a supervisor](supervisor.md#make-a-conversation-a-supervisor) while the work plan is on and `agy` loads Agent Tower's copy of the plugin. The supervisor uses `run_command` to run the plugin's `steward-relay.py` and `steward-peek.py` scripts. Like a Claude Code supervisor, it can make every request listed under [Ask a supervisor to act](supervisor.md#ask-a-supervisor-to-act). A conversation it starts is an Antigravity conversation and cannot be [temporary](temporary-conversations.md). If you ask for a temporary conversation, the supervisor starts none.

The plugin includes three skills: `maintain` for keeping the plan, `messages` for sending and receiving messages between conversations, and `supervisor` for acting as a supervisor. `agy` loads skills itself. Skill search is not used in Antigravity conversations: Agent Tower keeps no skill list for them, and `agentTower.skillSearch` has no effect there. See [Limits](skill-search.md#limits).

`agy` uses only the first 24,000 bytes of a skill's `SKILL.md`. For a longer skill, the plugin moves whole sections into files in the skill's `references/` folder. Each moved section's heading stays in `SKILL.md` with a link to its file. The model opens the file when it needs that section. The `supervisor` skill uses this layout.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.antigravity.channels` | `[{"name": "Antigravity"}]` | Ways to start `agy`, each with a program, arguments and environment variables. Antigravity conversations run on the first one: [Channels](#channels) |
| `agentTower.chat.engine` | `auto` | Until you pick an agent on the **New** bar, `antigravity` selects Antigravity there, and `auto` the first agent whose program Agent Tower finds: [Start an Antigravity conversation](#start-an-antigravity-conversation) |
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
| **Show MCP Servers** | With an Antigravity conversation in front, runs `agy mcp list` in the conversation's folder with the first channel's program, arguments and environment variables, and shows what it prints, which covers only `~/.gemini/config/mcp_config.json`. Below that, it names the MCP servers of the plugins that `agy plugin list --json` reports as enabled, and those in the folder's `.agents/mcp_config.json`. If Agent Tower finds no `agy`, or a command fails or runs for more than a minute, it says why. To add a server, run `agy mcp add` in a terminal |

## Limits

- Over ACP, `agy` doesn't let you rename an Antigravity conversation, delete it, or rewind it to an earlier message.
- An Antigravity conversation's [scheduled tasks](scheduled-tasks.md) run only while VS Code is open. Its model can't request a task.
- With `--sandbox` in a channel's `args`, or in Auto mode, `agy` runs the model's commands in its [terminal sandbox](https://antigravity.google/docs/sandbox), which doesn't let them write to `~/.agent-work-plan` or `~/.gemini`. Messages to other conversations, a supervisor's requests and the plugin's row command then fail unless `agy` runs the command outside the sandbox.
- The **Conversations** sidebar lists only the conversations Antigravity CLI keeps in `~/.gemini/antigravity-cli`. The Antigravity app and Antigravity IDE store theirs elsewhere.
- `agy` doesn't remember **Allow in this project** for an MCP tool, such as the plan's `set_status`: it asks again in the next turn.

## See also

- [Chat pages](chat.md)
- [Conversations in the background](background.md)
- [Work plan](work-plan.md)
- [Supervisor panel](supervisor.md)
- [Known limits](known-limits.md)
- [Settings and commands](settings.md)
