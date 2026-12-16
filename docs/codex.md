# Codex conversations

In VS Code, you use Agent Tower's chat page for Claude Code, Codex and OpenCode conversations. See [Chat pages](chat.md) for the features they share. You need the `codex` program to use Codex in Agent Tower. The Codex extension is optional. Agent Tower starts Codex as a server (`codex app-server`) and runs Codex conversations through it, with Codex's own configuration file (`config.toml`), `AGENTS.md`, skills, plugins and MCP servers.

You can open your existing Codex conversations on the chat page from the [Conversations sidebar](conversations.md) or run **New Codex Conversation in a Tab** in the Command Palette to start a new one. If you use the Codex extension or Codex Plus, see [what changes in Agent Tower](#coming-from-the-codex-extension-and-codex-plus).

## The Codex program

Agent Tower uses a copy of Codex already on your system and does not install one itself. A channel is a way to start Codex. If you leave `program` unset in your channel, Agent Tower uses the first `codex` it finds in this order:

1. The `codex` inside the Codex extension that VS Code reports for this window.
2. The `codex` inside the newest Codex extension installed in your home folder for VS Code, VS Code Server, VS Code Insiders or Cursor. Agent Tower checks the `extensions` folders under `.vscode`, `.vscode-server`, `.vscode-insiders`, `.vscode-server-insiders`, `.cursor` and `.cursor-server`.
3. The first `codex` on `PATH`.

With the Codex extension installed, this is the same `codex` that Codex's own page runs. Agent Tower starts `codex app-server` and connects to it as a client named Agent Tower. It does not read the Codex extension's `chatgpt.cliExecutable` setting. To run another program, set `program` in a channel ([Channels](#channels)).

If Agent Tower finds no program, the conversation says that Codex is not installed and gives you three options:

- Install the Codex extension from OpenAI.
- Install `codex` with `npm install -g @openai/codex`.
- Set `program` in a channel of `agentTower.chat.codex.channels` to the path of the `codex` program.

If the program your channel names does not exist, is a folder, is not executable or is not on `PATH`, the conversation tells you what's wrong with that program and which setting to change, by name.

On Windows, Agent Tower looks in each folder on `PATH` for `codex.exe`, then `codex.cmd`. npm installs Codex as `codex.cmd`, a script that Windows starts only through a shell. Agent Tower starts the `codex.exe` that the script runs. If Agent Tower cannot find that executable, it skips the `codex.cmd` script and says so in its log.

On Windows, if you set a channel's `program` to a `codex.cmd` script, Agent Tower starts Codex the same way. If the script does not start `codex.exe`, the conversation says the program `is a script that starts no codex.exe here. Give the path of codex.exe itself.`

### Channels

The `agentTower.chat.codex.channels` setting lists your channels. By default, it has one channel named `Codex`.

Each channel entry has a `name` and can include any of the other fields:

- `name`: the channel name.
- `program`: the program to start. If you leave it empty, Agent Tower finds the program as described in [The Codex program](#the-codex-program).
- `args`: arguments to pass before Agent Tower's own arguments.
- `env`: environment variables for the program.

New conversations use the first channel in the list. If you have more than one channel, the message box shows the conversation's channel. You can pick another channel under the message box between turns.

You can also see or choose the channel in these places:

- In the Conversations sidebar, the Codex block of `Account & usage` has a `Channel` row ([Usage & billing](#usage--billing)).
- **Log Out of Codex** first asks which channel to log out of. The confirmation ends with `on the channel <name>` ([Check the account and log out](#check-the-account-and-log-out)).
- In the [Codex Settings](#codex-settings) tab, you can pick which channel's settings you see.

To use a separate account for a channel, run **Sign In to Claude Code or Codex** and pick that channel.

`agentTower.chat.codex.channels` is a machine setting. In a Remote-SSH window, set it in the remote machine's settings.

For example, this entry starts a channel named `Work` with a program and a Codex profile of its own:

```json
{ "name": "Work", "program": "/path/to/codex", "args": ["--profile", "work"] }
```

## Sign in

Use **New Chat in ChatGPT Sidebar** to open a new Codex conversation in the Agent Tower Chat view in the sidebar ([Start a Codex conversation](#start-a-codex-conversation)). You see Codex's sign-in page instead of the new conversation's page when **New Conversation** starts Codex, Codex has no credentials, and its model provider requires OpenAI sign-in. A new conversation in a chat tab does not show the sign-in page.

Under `Codex`, the page asks `How do you want to sign in?` and offers three choices:

- **Sign in with ChatGPT** appears in its own card with `Use your ChatGPT plan and its rate limits`. Codex starts sign-in and waits for a response on the machine running Codex while Agent Tower opens the sign-in page in your browser. The sidebar shows `Signing in…`, and **Back** cancels sign-in. Once the sidebar has the sign-in address, it shows `Continue in browser` and the address, which you can copy.
- **Use API Key** says `Pay for API usage with an OpenAI API key`. Enter your key in the box, which is already filled in if `OPENAI_API_KEY` is set in your environment. If you need a key, open OpenAI's API keys page with **Get API Key**; once the box contains your key, select **Continue** to send it to Codex or **Back** to return to the sign-in choices. This step shows `Cloud chats disabled with API key`.
- **Use device code** says `Sign in with ChatGPT by entering a code in the browser, for remote and headless machines`. The sidebar shows the code, a button to copy it, and the address where you enter it.

After you sign in, the sidebar prompts you to `Decide how much autonomy you want to grant` and warns you that `Codex can make mistakes`. Select **Continue** to open the new conversation's page. If sign-in fails, the reason appears above `How do you want to sign in?`.

To sign in from a terminal, run **Sign In to Claude Code or Codex** from the Command Palette. Choose Codex when prompted for an agent, then choose a channel if there is more than one. The command runs `codex login` in a terminal with the channel's program, arguments and environment. **Sign in** in the Codex block of `Account & usage` in the Conversations sidebar starts the same terminal sign-in without asking you to choose an agent.

Codex stores your account in `auth.json` in `CODEX_HOME`, Codex's home folder. Agent Tower never sees your tokens.

### Check the account and log out

Open **Settings** in a Codex conversation's header to see how you're signed in. With ChatGPT, you see your email and either your workspace or `Personal account`. Click your email to copy your user ID.

With an API key or Amazon Bedrock, you see `Logged in with API key` or `Logged in with Amazon Bedrock` in grey. If Codex needs an OpenAI sign-in and you aren't signed in, you see **Sign in with ChatGPT**.

Below the account details, you see **Codex settings** and **Keyboard shortcuts**, followed by **Log out** unless you use Vertex AI or a model provider from `config.toml` that needs no OpenAI sign-in.

You can also run **Log Out of Codex** or choose **Log out** in the Codex block of Account & usage. If you have more than one channel, **Log Out of Codex** first asks which channel you want to sign out of. Before signing Codex out, the command asks `Log out?` and shows `You’ll need to sign in again to keep using Codex`.

### What depends on how Codex is signed in

| What | Where | Appears with |
| --- | --- | --- |
| Rate limits and when they reset | `/status`, and Codex's block of Account & usage in the Conversations sidebar | A ChatGPT sign-in |
| [Usage & billing](#usage--billing) | Codex Settings | A ChatGPT sign-in, or a model provider that reports its own usage |
| [Speeds](#speed) | The **Speed** row of the model list, `/fast`, `/ultrafast` and **Cycle Codex Speed** | A ChatGPT or Amazon Bedrock sign-in |
| [The banner of a retiring model](#when-a-model-is-hidden-missing-or-retiring) | Over the message box | A ChatGPT sign-in |

## Start a Codex conversation

You can start a Codex conversation in a chat tab or in the Agent Tower Chat view in the sidebar. [Chat pages](chat.md#start-a-conversation) covers the ways to start a conversation with any agent.

- To start a conversation in a chat tab, choose **New Codex Conversation in a Tab**.
- To start a conversation in the sidebar, choose **New Chat in ChatGPT Sidebar** (the Codex extension's label). You can also press Ctrl+N (Cmd+N on macOS) in the message box of a Codex chat tab.
- **Open Codex** starts a conversation in the sidebar when `agentTower.chat.tabBarButton` is `sidebar`, else in a chat tab.
- **Open Codex Sidebar** shows the sidebar with its Codex conversation. If there isn't one yet, the command starts one there.

**New Conversation** starts a Codex conversation when `agentTower.chat.model` names a Codex model (`codex/<model>`).

**Implement with Codex** appears above each TODO comment in a file when Agent Tower finds the Codex program and `agentTower.chat.codex.commentCodeLens` is on (the default). Choose it to start a Codex conversation in the sidebar, where Codex implements the TODO and removes the comment.

When you open the chat page for a new Codex conversation in the sidebar, no Codex thread starts, so no MCP servers run for it. Your first message starts the conversation with the model, effort, approval mode and plan mode you choose on the chat page.

## On the conversation page

When you open a Codex conversation, you use the chat page all three agents share. Agent Tower shows the Codex controls as they appear on Codex's own page.

If you have the conversation open on Codex's own page, in `codex` in a terminal or in `codex exec`, a banner above the history says `This is open in another app` and `Close it there to continue here.` You can still read the history. Close the conversation in the other app, then click **Retry**.

### The header and reply menu

Click the conversation title in the header to open **Recent chats**. Under **Chat actions**, you can choose **Rename**, **Copy** or **Archive**. The **Copy** submenu has **Copy deeplink**, **Copy as Markdown** and **Copy working directory**.

The **Recent chats** icon turns while any Codex conversation is in progress. The header also has **Settings** ([Check the account and log out](#check-the-account-and-log-out)) and **New chat**. You get the same header in the Agent Tower Chat view in the sidebar. On a sub-agent's page, click the back arrow, the sub-agent's dot or its name in the header to open the conversation that started it.

**Copy**, **Bookmark** and **More** appear below each reply. Under **More**, you find **Branch in new chat**, **Auto-review stats** ([Automatic review](#automatic-review)) and, if the turn ran hooks, **Hook stats**. The menu also shows the turn's citations of Codex memories.

### The message box

Below the message box, the plan switch appears only while [plan mode](#plan-mode) is on. Hover over the [approval mode menu](#permissions-and-approvals) to see `Change permissions`. The [model button](#models-effort-and-speed) uses Codex's wording, such as `5.5 Medium`.

**IDE context** sends what you have open in the editor with your message. In a chat tab, it names your open tabs; in the sidebar, it also includes the file and the lines you selected. The button appears only while **IDE context** is on. Click it to turn it off, type `/ide` to turn it back on, or change `agentTower.chat.attachOpenFile` and `agentTower.chat.attachSelection` in [Chat pages](chat.md#settings) settings.

As the page narrows, the approval mode menu loses its label but keeps its icon. On a narrower page, the model button and **IDE context** also show only their icons.

Above the message box, open **Work locally** to see **Work in** before the conversation starts or **Continue in** after it starts. Both have one choice, **Local**. Hover over **Local** to see which branch you have checked out. The **Work locally** row is hidden when `agentTower.chat.codex.conversationDetailMode` is set to `STEPS_PROSE` ([How much of each turn the log shows](#how-much-of-each-turn-the-log-shows)) or when your folder is outside any git repository and the conversation has not started.

### The context ring

Hover over the context ring under the message box to see the model and how much of its context window is in use. A bar spans the window and marks where Codex compacts the conversation. You can see where the window size comes from: `agentTower.chat.codex.contextWindow`, `model_context_window` in a `config.toml`, or Codex's default. You also see the conversation's token count and how many tokens the [work plan](#the-work-plan-in-codex) adds.

Click the ring to compact the conversation. If you click while a turn runs, you see `Compact is disabled while a chat is in progress`.

### How much of each turn the log shows

`agentTower.chat.codex.conversationDetailMode` controls how much of each turn you see in the log. With `STEPS_COMMANDS`, the default, the log shows the command that ran, opens its card and opens the diff for each file change. You also see the turn's [change card](#undo-a-turns-changes). `STEPS_EXECUTION` displays the same details as `STEPS_COMMANDS`.

With `STEPS_PROSE`, the everyday mode:

- the log shows `Ran command` for each command, with no card to open
- each changed file shows by name, with no diff and no change card
- long code lines wrap in replies
- a command that needs your approval is headed `Ask permission`

When you change the setting, Agent Tower updates your open conversations.

### What a Codex conversation shows

| What you see | What it is |
| --- | --- |
| A row named after what Codex did, such as `Code review`, `Auto-review approved` or `Codex switched from … to …` | Something of Codex's own. Click the row to read Codex's text and details. A row that changes, such as a review that starts and then ends, stays one row |
| `Codex asks` | The questions in a reply. It starts open; answer a question in your next message |
| `Codex’s plan` and the plan's title | The plan Codex proposes in [plan mode](#plan-mode) |
| `Raw reasoning` | The model's own reasoning, when it gives one besides the summary under `Thinking`. Folded until you click it |
| `Warning`, in the warning colour | A warning Codex gives about this conversation, shown once |
| `Hook feedback: …` | What a hook told Codex to carry on with. Click it to read the whole text |
| A warning-coloured banner above the message box | What the hooks of the last turn warned about. It goes when you dismiss it or when the next turn starts. Its pulse button opens **Hook stats** |
| **Hook stats** | A turn's hook runs: how many ran, were blocked or failed, and each run with its event, where the hook is set up and what it said. Open it from that banner, or from **More** under the turn's reply |
| An image under an `imageGeneration` row | The image Codex generated. When Codex could not make it, the row says why |
| `Viewed an image` or `Viewed <n> images` above a strip of images | The images Codex looked at since your last message. Click the row to fold or unfold them |
| `Working folder changed`, `Working folder missing` | The folder the conversation worked in is gone. Codex either goes on in this window's folder or, when the window has no folder, waits for you to open one. Click a folder to copy it |
| `Agent Tower notice: …` | What Agent Tower told Codex, such as that a command the conversation left running has ended. A small grey line in the middle of the log; click it to read the notice as it came |
| `Scheduled wake-up` on a message | The message came from the conversation's [wake-up](#wake-ups), not from you |
| `<N> denied actions` after `Worked for`, `Turn ended by Auto-review`, `Want fewer approval prompts?` | [Automatic review](#automatic-review) |
| A todo list with a line under it | Codex's plan update; the line is its explanation |
| `Diff too large to preview`, `Contents deleted` or `No changes` under a file change's row | Why the change shows no lines: Codex sent no diff, deleted the file, or left it as it was |
| A button with the sub-agent's dot at the right of its row | Opens the sub-agent's own conversation in a tab of its own |
| A command whose row still has its running dot after the turn | A command Codex left running; its row gets the output when the command ends. The stop button and Esc stop only a turn: stop the command with **Stop** on its card under **Background processes** in the Agent map, or **Stop all background terminals** there |
| `Action required` | An MCP server asks you to open a page. **Open link** opens it in your browser, https pages only, and becomes **Continue**, which tells Codex you are done; **Not now** declines |
| A suggestion card | A connector or plugin Codex suggests, with why. **Connect** opens the page where you connect or install it, and **Enable** the one where you turn it on; **Continue** tells Codex you did, **Not now** that you did not |
| `Reconnect MCP server "<name>"` | An MCP server's sign-in has expired, while `mcp_startup_authentication` is on in `config.toml`: [Codex Settings](#codex-settings) |
| Banners over the message box | [Safety stops](#safety-stops), [The Windows sandbox](#the-windows-sandbox), [a retiring model](#when-a-model-is-hidden-missing-or-retiring) |
| `/status` | The conversation's ID, the context left and, with a [ChatGPT sign-in](#what-depends-on-how-codex-is-signed-in), the account's rate limits with their reset times |
| `/feedback` | Codex's **Share feedback** dialog: a kind, the details and whether to include Codex's diagnostic logs. It asks once more before it sends ([What is different from the Codex extension](#what-is-different-from-the-codex-extension)) |
| `/settings`, `/mcp` | Open [Codex Settings](#codex-settings), and list Codex's MCP servers in an output channel |
| The `/` menu | Commands that do what an action of Claude Code's panel does are under that panel's sections, by its names: **Export session** under Session (**New session** and **Resume session** once you type), **Instructions** under Customize, **Status** and **View help docs** under Support. Codex's other commands are under **Codex**, as Codex names them; **Branch chat**, **MCP** and **Reasoning** open their own lists |

## Permissions and approvals

Use the approval mode menu under the message box to choose from Codex's three modes. Press Shift+Tab in the message box to move to the next mode.

| Mode | What it does, in Codex's words |
| --- | --- |
| Ask for approval | Always ask to edit external files and use the internet |
| Approve for me | Only ask for actions detected as potentially unsafe |
| Full access | Unrestricted access to the internet and any file on your computer |

If the approval settings in `config.toml` match none of the three modes, the menu adds `Custom (config.toml)` with the description `Uses permissions defined in config.toml`. The menu also lists each permission profile defined in a `[permissions.<id>]` table by its ID. It shows the profile's description, or `Uses the permissions defined by this profile` if the profile has none. To open the file, choose **Open config.toml** in [Codex Settings](#codex-settings) or run **Open Codex config.toml** from the Command Palette.

An administrator can restrict your choices through requirements set in `requirements.toml` or a device policy. Agent Tower reads the requirements and `config.toml` for the conversation's folder.

- When the requirements rule out **Ask for approval**, the menu leaves it out.
- A restriction on **Approve for me** or `features.guardian_approval = false` in `config.toml` greys out **Approve for me** with `Requires default sandboxed permissions in this workspace`.
- If your administrator restricts **Full access**, you see it greyed out with `Disabled by requirements.toml`.

If the requirements say the conversation's model must use automatic review, Codex reviews actions itself. Agent Tower switches the conversation to **Approve for me**, and it is the only mode you can choose.

A permission request can offer more than three answers. You see the answers in the order Codex provides them. Press a key from `1` to `9` to choose the corresponding answer.

### Automatic review

In **Approve for me** mode, Codex's automatic review answers approval requests. Codex asks you only about actions it detects as potentially unsafe.

To see which actions automatic review checks in a turn, open the reply's **More** menu and select **Auto-review stats**. It lists each action, whether automatic review approves or denies it, and why. The turn's `Worked for <time>` line includes `<N> denied actions` when automatic review denies one or more actions in that turn. The line's tooltip says `View the actions and why they were denied.` You can open the same list from the `Auto-review stats (<N> rejected)` button before **More** instead.

If automatic review denies an action in this conversation, type `/approve` to see the ten latest denied actions under `Select an auto-review denial to approve one retry. The retry will still go through auto-review.` Pick one to let Codex try it once more. Picking an action does not run it.

Codex ends the turn when automatic review reaches the limit for denied requests in that turn. The log shows `Turn ended by Auto-review` and `This turn reached the limit for denied requests. Add more context or ask Codex to continue without the blocked action.`

In **Ask for approval** mode, after you approve a request by hand for the third time in a conversation, the chat page asks `Want fewer approval prompts?` once in that conversation. Choose **Approve for me** to switch that conversation to automatic review. Choose **Keep manual approvals** to stop the suggestion in every conversation.

### The Windows sandbox

On Windows, Codex needs to set up its sandbox before your conversation can create files, edit code or take actions. If Codex reports that the sandbox needs its first setup or an update, a banner above the message box says `Finish Windows setup to continue` and `Finish setup before creating files, editing code, or taking actions`.

| The banner says | What it means | What you can do |
| --- | --- | --- |
| `Finish Windows setup to continue` | Codex's sandbox was never set up, or it needs an update | **Continue** runs Codex's setup |
| `Finishing Windows setup`, with a spinner | Setup is running. Agent Tower waits up to 20 minutes for it | Wait |
| `Windows setup is complete` | Setup worked | Nothing: the banner goes after 5 seconds, or when you click its × |
| `Windows setup didn’t finish` and the reason, such as `Approval was canceled`, `Failed to start setup` or `Setup timed out` | Setup failed | **Retry setup** |
| `Couldn’t check Windows setup` | Agent Tower could not read whether the sandbox is ready | **Try again** |

Click **Continue** to run setup. Codex asks Windows for administrator approval during setup unless your administrator allows only setup without administrator access. If setup with administrator approval fails, the button changes to **Continue without administrator access**.

Until the sandbox is ready, you can send messages as usual in a conversation that runs read-only (a read-only sandbox with no network). In other conversations, if you try to send a message, a dialog says `Unable to send message` and `Set up Agent sandbox to continue`, and your text stays in the message box. While setup runs, Agent Tower holds back all messages, including those in read-only conversations. Turns that Agent Tower starts on its own, such as notices, wait too.

When setup succeeds, it writes the kind of sandbox to `windows.sandbox` in `config.toml`. Codex reads `config.toml` again without restarting, so other conversations on the same `codex app-server` keep running.

If your version of Codex is too old to report whether the sandbox is ready, messages and turns proceed as usual without a setup banner.

## Safety stops

When Codex stops, ends or holds back a turn for a safety reason, the page shows a banner over the message box or a row in the log, as Codex's own page does.

| What you see | When | What you can do |
| --- | --- | --- |
| `This content can't be shown`, over the message box | Codex stopped the turn for a cybersecurity or a biology request. For cybersecurity, the banner says that for authorized security work you can apply for Daybreak to get broader access | **Give feedback** opens `/feedback`, **Learn more** opens an OpenAI help page, and × puts the banner away for that turn |
| `Chat ended as a precaution`, in place of the message box | Codex could not confirm the agent was interpreting your instructions correctly, and ended the conversation | **Start new chat** |
| A banner with **Continue with GPT-5.6 Terra** | Codex reported that the account's conversations were flagged for cybersecurity risk again and again. It shows at most once a day across all conversations, and stays across your next messages until you dismiss it or a later stop takes its place | **Continue with GPT-5.6 Terra** switches the conversation to that model, while Codex's model list has it; × dismisses the banner |
| `Giving this request a little extra thought`, in the log | Codex holds the reply back for a safety check | **Retry** with a faster model, which may be less capable of handling complex requests; **Dismiss**; **Learn more** |
| `I can’t help with this request. Preparing alternative suggestions…`, then `Here are a few ways I can help.` and a list | Codex refused the request for a safety reason. A sentence before the list says what the request touched and what Codex can give an overview of instead | Choose a suggestion to start a new chat with your earlier context |

## Plans, goals and wake-ups

Use plan mode when you want Codex to propose a plan before it starts work. When you set a goal, Codex keeps working toward that objective on its own. With a wake-up, Agent Tower sends the conversation a message on a timer.

The work plan is separate. It's Agent Tower's own task list for a conversation. See [The work plan in Codex](#the-work-plan-in-codex).

### Plan mode

Choose **Turn plan mode on** or **Turn plan mode off** in the `/` menu. You see the plan switch below the message box only while plan mode is on.

A row in the turn shows `Codex’s plan` and the plan's title. Click the title to read the plan in its own tab.

When you see `Implement this plan?` under the message box, press 1 to implement the plan. This also closes the plan's tab. To give Codex different instructions, type them in the message box.

### Goals

To set a goal, choose **Set Goal...** in the Command Palette or type `/goal <objective>` in the conversation.

The goal bar above the message box shows the objective and its status: `Pursuing goal`, `Paused goal`, `Goal stalled`, `Goal usage limited` or `Goal limited` (the token budget is used up). For a goal with a token budget, the bar shows how many tokens the goal has used out of its budget while Codex pursues the goal or once the goal has used up its budget. Otherwise, the bar shows the time spent on the goal.

You can use **Clear goal**, **Pause goal**, **Resume goal** and **Edit goal** on the bar. When you edit it, the prompt opens with the current objective filled in. You can pause a goal while Codex pursues it and resume it if it is paused, stalled or at the usage limit. You cannot resume a goal that has used up its token budget.

The bar disappears when the goal is complete. The turn that achieves it shows `Goal achieved in <time>`.

**Pause Goal**, **Resume Goal** and **Clear Goal** act on the goal in the active chat tab. If you choose one of these commands on a row in the Conversations sidebar, it acts on that conversation's goal. The conversation's Agent map also lists its goal and has **Pause**, **Resume** and **Clear** buttons.

### Wake-ups

The model can use the work plan's `set_wakeup` tool to set a prompt and an interval in minutes. Each time the prompt is due, Agent Tower sends it as a message once the conversation is idle and open in a tab or in the Agent Tower Chat view of a VS Code window. The message is marked `Scheduled wake-up`.

If you close all tabs and windows that show the conversation, wake-ups pause until a window shows it again, even if Agent Tower's [background process](chat.md#conversations-in-the-background) keeps the conversation running. Stopping a turn also pauses the wake-up; it resumes when another turn starts in that conversation.

A wake-up expires seven days after the model sets it. Agent Tower stores it in `<thread>.wakeup`, named after the conversation's ID, in `$CODEX_HOME/plugins/data/agent-work-plan-agent-tower/`. Run **Agent Tower: Show Status** to see each wake-up and whether a window shows its conversation.

You can see the wake-up in the conversation's Agent map. To cancel it, select **Remove**. When you archive a conversation with a wake-up, Agent Tower asks `Archive chat and remove scheduled task?` Select **Archive and remove** to confirm.

You can turn wake-ups on or off with `agentTower.chat.codex.wakeUps`. Agent Tower reads this setting only in the Custom [token mode](token-costs.md#choose-a-token-mode).

## Review changes

As on Codex's own page, you can review changes in a git repository or a project folder. Type `/review` to open the menu. Choose **Review uncommitted changes** or one of your branches under **Review against a base branch**. To review against a branch directly, type `/review <branch>`; Codex compares your changes from the merge base of `HEAD` and that branch.

Use `agentTower.chat.codex.reviewDelivery` to choose where Codex runs the review. The default, `inline`, keeps the review in your current conversation when Codex can run it there. Choose `detached` to run the review in a separate review conversation that opens in a tab. You see the findings in a `Code review` row in the log.

## Skills, plugins and AGENTS.md

Type `$` in the message box to see the skills Codex has enabled. Each skill shows where it comes from: `Built-in`, `From a plugin`, `Project` or `Local file`. Pick a skill to insert `$<name>` into your message.

`agentTower.chat.codex.skillsListBudget` sets how many tokens Codex can spend on its skill list each turn, up to 10,000. Agent Tower writes the value to `config.toml` as `skills.max_context_tokens`, so it applies to every Codex session that uses that `CODEX_HOME`, including sessions in a terminal and on Codex's own page. At 0, the default, Codex uses its own setting. If you set it back to 0, Agent Tower removes only the value it wrote.

Codex leaves skills named in `agentTower.chat.codex.disabledSkills` out of its skill list and does not run them. To disable a skill from a plugin, use `Plugin-name:skill-name`. Agent Tower writes a `[[skills.config]]` entry with `enabled = false` to `config.toml` for each skill you list. Removing a name deletes the entry Agent Tower wrote for that skill and leaves other entries in `config.toml` alone.

Choose **Plugins** from the `+` menu under the message box to see the plugins Codex loads. The plugin you choose appears in your message as `@<name>`.

Use `/init` to ask Codex to write `AGENTS.md` for the folder. If the folder already has `AGENTS.md`, Codex leaves it alone. Like `/review`, `/init` is available in a git repository and in a project folder.

## Undo a turn's changes

When a turn ends, its change card lists any files the turn changed. Choose **Undo**, just before **View changes**, to revert all of the turn's file changes at once without confirmation. You see `Changes reverted` at the top of the chat page, and the button becomes **Reapply**. If you choose **Reapply**, you see `Changes reapplied`.

**Undo** is greyed out if the folder is outside a Git repository, a changed file is outside the repository, or the changes are too large. Hover over **Undo** to see why. For example, you may see `Undo requires a Git repository`.

If Agent Tower cannot revert changes to some files, a dialog lists those files. For any other failure, you see `Failed to revert changes`.

Choose **View changes** to open the turn's files together in VS Code's multi-file diff. To see one file's diff, hover over its row on the change card.

If you set `agentTower.chat.codex.conversationDetailMode` to `STEPS_PROSE`, turns have no change card, so **Undo** is unavailable.

## Models, effort and speed

### Choose a model and effort

Click the model button under the message box or press Ctrl+Shift+M to open the `Model` list. When Codex offers a recommended model and effort, choose `Default` at the top to go back to them. The list uses Codex's model names, such as `5.5` for GPT-5.5, and groups experimental models under **Experiments**. Use Up and Down to move through the list, Enter to choose a model and Esc to close the list.

Under the list, `Effort (<level>)` shows the current effort. Choose a step to set the effort. If the model offers `Persistent`, Codex's effort for long-running tasks, click the round button after the steps to select it. Click it again to return to your previous effort.

If you choose `Ultra` or `Persistent` for a model other than `Default`, `Consumes usage limits faster` appears under the efforts for 2 seconds. If Codex offers a model with the `Persistent` effort, type `/persistent` to switch the conversation to one and use that effort.

The model and effort you choose stay with the conversation. Agent Tower does not write either choice to `config.toml` or use it as the default for new conversations. New conversations use `agentTower.chat.model` if it names a Codex model in the form `codex/<model>`. Otherwise they use Codex's default.

### Speed

If you sign in with ChatGPT or Amazon Bedrock, the **Speed** row in the model list shows the speeds Codex offers for the model. Choose a speed there or type `/fast` or `/ultrafast` to select one. **Cycle Codex Speed** switches from your current speed to the next one in the cycle: `Standard`, then each speed the model offers, then `Standard` again.

When you choose a speed, Agent Tower writes it to `config.toml`. Open conversations use it from their next turn. Choose the same speed again to return to `Standard`.

### Context window

Use `agentTower.chat.codex.contextWindow` to set a context window for each model you list. Enter a value such as `1.05M`, `512K` or a number of tokens to override Codex's default. For OpenAI's GPT-5.5 to GPT-6.2 models, enter the window OpenAI publishes. Agent Tower subtracts up to 128K tokens for output before passing the value to Codex.

Agent Tower sends the value with the request to start or open a conversation and leaves `config.toml` unchanged. A new value takes effect when you create a conversation or reopen an existing one.

### When a model is hidden, missing or retiring

If Codex marks your conversation's model as hidden, the model button shows the model's own name and effort, such as `5.6 Sol High`. The model does not appear in the list. If Codex does not have the model at all, the button shows `Custom` followed by the effort, such as `Custom Medium`.

While Codex loads the model list, the button shows a shimmering bar. If Codex cannot load the list, the button says `Retry loading models`.

With a ChatGPT sign-in, you see a banner above the message box when your conversation's model is retiring or has retired. It says `<model> is retiring`, `<model> retires on <date>` or `<model> was retired`. Click **Switch now** to move the conversation to the replacement model Codex names.

## Codex Settings

Run **Codex Settings** to configure Codex in an editor tab. In a Codex conversation, you can also type `/settings` or choose **Codex settings** from the header's **Settings** menu.

Agent Tower opens at most one settings tab. It shows settings for one Codex at a time and starts with the channel of the conversation you open it from. If you have more than one channel, you can pick one on the page. When you change a Codex setting, the change goes into `config.toml` or `AGENTS.md` and applies on Codex's own page and in the terminal too.

| Section | What it has |
| --- | --- |
| **General** | **App language**, whose only choice is `Auto detect`, and four Agent Tower settings: `Review delivery` (`agentTower.chat.codex.reviewDelivery`), `Show context usage` (`agentTower.chat.contextMeter`), `Send message` (`agentTower.chat.codex.composerEnterBehavior`) and `Follow-up behavior` (`agentTower.chat.codex.followUpQueueMode`), which are in VS Code's Settings too ([Settings](#settings), [Chat pages](chat.md#settings)). **Speed** lists the speeds Codex offers and saves your choice to Codex's configuration |
| **Configuration** | `config.toml`, with **Open config.toml**, and a box for each warning Codex reports about it. The command **Open Codex config.toml** also opens the file, creating it empty when it does not exist |
| **Personalization** | Codex's instructions from `AGENTS.md`, which you edit and save with **Save** or Ctrl+S. If your Codex has the memories feature, also **Enable Codex memories**, **Allow memories from tool-assisted chats** and **Delete Codex memories**, which asks you to confirm first |
| [**Usage & billing**](#usage--billing) | Your plan's limits and usage resets, with a ChatGPT sign-in or a model provider that reports its own usage |
| **MCP servers** | The servers from `config.toml` and those plugins provide, each with a switch, **Settings** and **Authenticate**, and **Add server** |
| **Hooks** | A row and a hook count for each source: `config.toml`, the project and each plugin. Expand a row to see its hooks, each with a switch. A new hook, or one changed since you trusted it, needs **Trust**, which asks first because the hook runs outside the sandbox. **Reload hooks** reads the hooks again |
| **Plugins** | The plugins Codex has installed, each with a switch and **Uninstall**, and the skills. The **Marketplace** tab lists the marketplaces, and **Browse directory** opens ChatGPT's plugin directory in your browser. While Codex's plugins feature is off, a **Skills** section replaces **Plugins** |

If a server's sign-in expires and `mcp_startup_authentication` is on in `config.toml`, the conversation shows `Reconnect MCP server "<name>"`. Choose **Reconnect** to sign in to the server again in your browser.

### Usage & billing

You see **Usage & billing** in Codex Settings when you sign in with ChatGPT or use a model provider that reports its own usage. For each plan limit, you can see how much you have left and when it resets. Under **Your plan**, select **View plans**.

The page shows how many usage resets you have left. To spend one, select **Use reset** and confirm on the page. The spending your model provider reports is also listed here.

In the [Conversations sidebar](conversations.md#account--usage), the Codex block under **Account & usage** shows how Codex is signed in and your token counts for today and for all time; only when you sign in with ChatGPT does it also show a bar for each limit window and the time it resets. You can select **Log out** only when Codex is signed in with a ChatGPT account or an API key. The block also shows a `Channel` row when you have more than one channel.

## The work plan in Codex

To use Agent Tower's [work plan](work-plan.md) in Codex, you need the plugin. Agent Tower installs the plugin in `CODEX_HOME` as `agent-work-plan@agent-tower`. It trusts the plugin's hooks only after you agree.

To manage the plugin manually, use these commands:

- **Install the Work Plan Plugin into Codex**
- **Stop Loading the Work Plan Plugin in Codex** (the plugin stays installed)
- **Trust the Work Plan Hooks in Codex**, which lists the hooks first

In the Work plan view, you can use the warning row above the plan to install a missing plugin or run **Trust the Work Plan Hooks in Codex** for hooks you haven't trusted. When Codex loads the same plugin from another extension, Agent Tower does not load its own copy. The Work plan view shows `Another work plan plugin is loaded in Codex`.

You can find plans for your Codex conversations in `$CODEX_HOME/plugins/data/agent-work-plan-agent-tower/`.

The work plan needs Python. On Windows, you can get Python from python.org with **Download Python for Work Plans**.

## On Windows

These parts of a Codex conversation work differently on Windows:

- Codex sets up its sandbox before a conversation can create files, edit code or take actions: [The Windows sandbox](#the-windows-sandbox).
- Agent Tower starts the `codex.exe` behind npm's `codex.cmd`: [The Codex program](#the-codex-program).
- **Download Python for Work Plans** gets Python for the work plan: [The work plan in Codex](#the-work-plan-in-codex).
- Commands that left Codex are not looked for: [Limits](#limits).

## Coming from the Codex extension and Codex Plus

On the chat page, you use Codex's own conversations. Agent Tower uses the same `CODEX_HOME` as Codex's own page and the terminal, so you see the same conversations and use the same `config.toml`, `AGENTS.md`, skills and plugins.

Agent Tower copies [settings from Codex Plus](#settings-from-codex-plus) on its first start and imports [conversation list data](#what-the-conversation-list-brings-over) the first time the Conversations sidebar lists a project. Some features and settings do not carry over.

If VS Code reopens a conversation in Codex's own page, you choose whether to move it to the chat page. See [Conversations open in Codex's page](#conversations-open-in-codexs-page).

For the full list of what Agent Tower copies from the old extensions on its first start and how to uninstall them, see [Getting started](getting-started.md#moving-from-claude-code-plus-codex-plus-and-opencode-agent-plus).

### What is different from the Codex extension

When you type `/feedback`, the **Share feedback** dialog opens. After you choose **Submit**, a VS Code dialog asks `Send this feedback to OpenAI?` Agent Tower sends the report only if you choose **Send to OpenAI**.

Agent Tower has no sketch, no dictation and no setting for the interface language. You can't use Codex sessions in VS Code's Chat view.

**Work locally** offers only **Local**. You can't run a conversation in the cloud.

The model you pick stays with the conversation. See [Choose a model and effort](#choose-a-model-and-effort).

### What is different from Codex Plus

Agent Tower draws the chat page itself and leaves the Codex extension's files unchanged, so it has no Codex Plus patch commands.

Codex Plus's session list is the Conversations sidebar, with all agents in one list. The command you know as **New Codex Conversation in the Sidebar** uses the Codex extension's name: **New Chat in ChatGPT Sidebar**.

Agent Tower has no **Check for Codex Updates** command and does not time how long a Codex page takes to open.

### Conversations open in Codex's page

The first time Agent Tower starts in a window where VS Code has reopened conversations in Codex's own page or in Claude Code's panel, it tells you how many conversations are open and how many are running a turn. It asks whether you want to move them. Agent Tower asks once in each window's workspace.

For one Codex conversation, the question reads like this: `"<title>" is open in Codex's page, where Agent Tower cannot continue it. Move it to Agent Tower's chat page?` If the conversation is running a turn, the prompt adds `Moving it stops the turn it is running.`

If you choose **Move to Agent Tower**, Agent Tower closes those tabs and opens each conversation on the chat page in its original editor group. About a minute after a Codex tab closes, Codex releases the conversation. The chat page opens the conversation as soon as Codex releases it.

### Settings from Codex Plus

The first time Agent Tower starts, it copies the Codex Plus settings you changed. For each setting, it uses `codexPlus.*` if you set it and falls back to the older `codexExtras.*` setting otherwise. In VS Code, it reads and writes your user settings and skips your workspace settings. It copies a value only if you haven't set the corresponding Agent Tower setting and the value fits that setting's type and range.

| Codex Plus | Agent Tower |
| --- | --- |
| `codexPlus.contextWindow` | `agentTower.chat.codex.contextWindow` |
| `codexPlus.skillsListBudget` | `agentTower.chat.codex.skillsListBudget` |
| `codexPlus.disabledSkills` | `agentTower.chat.codex.disabledSkills` |
| `codexPlus.wakeUps` | `agentTower.chat.codex.wakeUps` |
| `codexPlus.detachedEndNotices` | `agentTower.chat.codex.detachedEndNotices` |
| `codexPlus.tellCodexYourTimeZone` | `agentTower.chat.tellCodexYourTimeZone` |
| `codexPlus.deleteArchivedAfterDays` | `agentTower.sessions.deleteArchived` or `agentTower.sessions.deleteAfterDays`, as described below |
| `codexPlus.workPlan`, `conversationBrief`, `workPlanOfferMinTurns`, `workPlanOfferMinToolCalls`, `workPlanQuietWhenReplyMatches`, `reopenDroppedTabs`, `replyImages`, `timestamps`, `replyDuration`, `turnFigures`, `conversationNavigation`, `userMessageColor`, `userMessageEdge`, `foldedMessageLines`, `supervisorBadgeLanguage`, `lowContextOutline`, `conversationLinks`, `planBar`, `chime`, `chimeButton`, `infoButton` | The setting of the same name under `agentTower.chat`, such as `agentTower.chat.timestamps` |

Agent Tower copies each setting once and leaves your Codex Plus values unchanged. If you later reset an Agent Tower setting to its default, Agent Tower doesn't copy the Codex Plus value again. If more than one extension sets the same page setting, Agent Tower uses the first value it finds in this order: Claude Code Plus, Codex Plus, OpenCode Agent Plus.

If `codexPlus.deleteArchivedAfterDays` is 0, Agent Tower turns off `agentTower.sessions.deleteArchived`. If the value is over 90 days, Agent Tower copies it to `agentTower.sessions.deleteAfterDays`, and a value over 3650 days becomes 3650. It skips values from 1 to 90 days because both Agent Tower settings apply to every agent's archived conversations. See [Archive and delete conversations](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own).

When Agent Tower copies `skillsListBudget` and `disabledSkills`, it writes them to `config.toml`, where Codex Plus previously wrote the same values. Agent Tower then manages those entries. If you reset either setting in Agent Tower, it removes that entry from `config.toml`.

Agent Tower copies `contextWindow` but does not write it to `config.toml`. If Codex Plus set `model_context_window` in `config.toml`, that value stays in the file, and the context ring shows it as a source of the window's size. See [Context window](#context-window).

Agent Tower has no setting for `codexPlus.enabled`, `loadRestoredTabs` or `manageCodexUpdates`, so it skips them. It also skips `contextMeter`. Turning that setting off in Codex Plus showed Codex's own meter. Agent Tower does not copy these older settings: `sessionList`, `sessionsInWorkspaceOnly`, `hideBackgroundSessions`, `recentClosedSessions`, `openButtonTarget`, `newConversationGroup`, `waitingInStatusBar`, `sendAnswers`, `patchCodex`, `installWorkPlanPlugin` and `codexHome`.

### What the conversation list brings over

The first time the Conversations sidebar lists your project, it imports three things from Codex:

- Archived conversations and the time Codex archived each one.
- Codex's sections as groups, in Codex's order.
- Conversations in Codex's `Pinned` section or with its pin mark, as pinned.

The sidebar also imports title colours from earlier Codex Plus releases that had their own session list. Those releases stored the colours in `codexPlus.titleColors` in VS Code's global state. The sidebar reads the colours from all your VS Code profiles. In a remote window, the sidebar cannot find those colours because VS Code keeps global state on the computer where the window runs.

Later Codex Plus releases passed their title colours to the session list they share with Agent Tower. Those colours come over with that list.

The first time you start Agent Tower, it backs up every file it is about to change into `~/.agent-tower-migration/<time>/`. It then copies Codex's work plans from each `CODEX_HOME` into Agent Tower's plugin data folder. The copy includes the `agent-work-plan-plans-<time>` folder that Codex Plus leaves when you uninstall it.

## Settings

These are Agent Tower's own settings for Codex conversations, in VS Code's Settings editor. Settings that every agent's page shares are in [Chat pages](chat.md#settings).

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.codex.channels` | `[{"name": "Codex"}]` | The ways to start Codex: [Channels](#channels) |
| `agentTower.chat.codex.contextWindow` | `{}` | A context window for each model you list, which Codex uses instead of its default: [Context window](#context-window) |
| `agentTower.chat.codex.skillsListBudget` | `0` | How many tokens Codex may spend on its list of skills each turn, up to 10,000, written into config.toml: [Skills, plugins and AGENTS.md](#skills-plugins-and-agentsmd) |
| `agentTower.chat.codex.disabledSkills` | `[]` | Skills Codex leaves out of its list and does not run, written into config.toml: [Skills, plugins and AGENTS.md](#skills-plugins-and-agentsmd) |
| `agentTower.chat.codex.followUpQueueMode` | `queue` | What a message you send while a turn runs does: it waits in Codex's queue until the turn ends (`queue`), or joins the turn (`steer`; `interrupt` is read as `steer`, as Codex's own page reads it). Ctrl+Enter (Cmd+Enter on macOS), or Ctrl+Shift+Enter while Ctrl+Enter sends, steers that message when you queue, or queues it when you steer |
| `agentTower.chat.codex.composerEnterBehavior` | `enter` | What Enter does in the message box: `enter`, Enter sends and Shift+Enter starts a new line; `cmdIfMultiline`, Enter sends a message of one line, and once it has more lines Ctrl+Enter (Cmd+Enter on macOS) sends; `cmdAlways`, Ctrl+Enter sends. Until you set it, Codex conversations follow `agentTower.chat.useCtrlEnterToSend` |
| `agentTower.chat.codex.conversationDetailMode` | `STEPS_COMMANDS` | How much of each turn the log shows: [How much of each turn the log shows](#how-much-of-each-turn-the-log-shows) |
| `agentTower.chat.codex.reviewDelivery` | `inline` | Where `/review` runs: [Review changes](#review-changes) |
| `agentTower.chat.codex.commentCodeLens` | `true` | Shows **Implement with Codex** above TODO comments while Codex's program is found: [Start a Codex conversation](#start-a-codex-conversation) |
| `agentTower.chat.codex.wakeUps` | `true` | Sends a conversation's wake-ups, in the Custom token mode only: [Wake-ups](#wake-ups) |
| `agentTower.chat.codex.detachedEndNotices` | `true` | Tells a conversation, in a turn of its own, when a command it left running with `nohup` or `setsid` is no longer running, or when a `claude --bg` session it started finishes, fails, stops, dies or waits for an answer. Linux only, and in the Custom token mode only: [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.tellCodexYourTimeZone` | `true` | Tells Codex your time zone where no chat page sends it (in `codex exec`, the terminal client and sub-agents) and it differs from the zone of the machine running Codex. In the Custom token mode only: [Token costs](token-costs.md#what-each-feature-adds) |

## Commands

In the Command Palette each title has `Agent Tower: ` before it. The commands that every agent's page shares are in [Chat pages](chat.md#commands).

| Command | What it does |
| --- | --- |
| **New Codex Conversation in a Tab**, **New Chat in ChatGPT Sidebar**, **Open Codex**, **Open Codex Sidebar** | Start a Codex conversation in a tab or in the sidebar, or show the sidebar's Codex conversation: [Start a Codex conversation](#start-a-codex-conversation) |
| **Implement with Codex** (the link above a TODO comment) | Starts a Codex conversation in the sidebar that implements the comment and removes it |
| **Add File to Codex Chat** (a file tab's right-click menu, while the chat page you used last is a Codex conversation's) | Adds the whole file to that chat page's message box, as Codex's own command of that name does; the page shows it as a card |
| **Add to Codex Chat** (the editor's right-click menu, while the chat page you used last is a Codex conversation's) | Adds the lines you selected, or the line the cursor is on, to that chat page's message box, as Codex's own command of that name does; the page shows them as a card |
| **Set Goal...**, **Pause Goal**, **Resume Goal**, **Clear Goal** | Give a conversation a goal, or pause, resume or remove it: [Goals](#goals) |
| **Install the Work Plan Plugin into Codex**, **Stop Loading the Work Plan Plugin in Codex**, **Trust the Work Plan Hooks in Codex** | Install Agent Tower's work plan plugin into Codex, have Codex stop loading it, or trust its hooks: [The work plan in Codex](#the-work-plan-in-codex) |
| **Sign In to Claude Code or Codex** | Runs `codex login` in a terminal: [Sign in](#sign-in) |
| **Log Out of Codex** | Signs Codex out of its account after asking `Log out?`: [Check the account and log out](#check-the-account-and-log-out) |
| **Codex Settings**, **Open Codex config.toml** | Open the Codex Settings tab, or Codex's `config.toml` in the editor: [Codex Settings](#codex-settings) |
| **Cycle Codex Speed** | Switches Codex to its next speed, with a ChatGPT or Amazon Bedrock sign-in: [Speed](#speed) |
| **Open Codex Command Menu** | Opens VS Code's **Show All Commands**, as Codex's command of that name does. Shown while a Codex program is found |
| **Show MCP Servers** | When the chat tab in front is a Codex conversation, shows Codex's MCP servers and their state |

## Limits

- On macOS and Windows, Agent Tower does not look for commands that left Codex (`nohup`, `setsid`, `codex exec`), so you cannot see or stop them on the chat page and Agent Tower does not notify the conversation when they end. **Agent Tower: Show Status** says `Commands that left Codex: not looked for on this system (it has no /proc)` (see [Only on Linux](known-limits.md#only-on-linux)).
- Only conversations open in a VS Code window receive [wake-ups](#wake-ups).
- While Agent Tower has a conversation open, you cannot continue it with `codex` in a terminal because Codex lets only one process at a time load the conversation.
- If you use a remote window, Agent Tower does not import title colours from earlier Codex Plus releases.

## See also

- [Chat pages](chat.md)
- [Conversations sidebar](conversations.md)
- [Work plan](work-plan.md)
- [Token costs](token-costs.md)
- [Known limits](known-limits.md)
- [Settings and commands](settings.md)
