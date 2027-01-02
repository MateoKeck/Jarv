# Polish log

Overnight improvement job, Jan 2, 2027. One section per round. Work stays on a branch and is never merged automatically.

## Decisions made without asking

- The brief was cut off at "Art director: the". The panel used is art director, product designer, workflow designer, and assistant and phone designer.
- Screenshots come from the real UI in Chromium, not `screencapture`. The session could not run apps on the Mac. Alert screenshots use a simulated Mac bridge.
- Nothing is ever sent to a terminal without the user pressing Return, and nothing auto-approves. Labels state output timing and exit codes only.
- The boss's desk and chair were removed. They cost a quarter of the window and hid the floor.

## Round 1

- **Floor:** edge-to-edge room with a window wall, desks about twice as wide, labels at least 11 px on screen, workspace names above each group. Amber and bright red are used only when an agent needs a look.
- **Attention:** new model in `floor-model.js` and `attention.js`, in-app notices, badges in the sidebar and menu bar, ⌥5 to jump, arrow keys on the floor.
- **Fixed:** idle agents no longer turn amber after a minute. A session you stop no longer shows as failed. Brief used Health's button color. Red confirm buttons in Markets and Creator showed as mint or peach. Disabled primary buttons looked enabled.
- **Suite:** shared tokens for color, radius, type, buttons, cards and page width. All sidebar tools fit without scrolling. Split windows use the full stage.

## Round 2

- **Mac notifications** when an agent stops, goes silent or fails while Jarv is behind other apps or you step away. Off until you turn them on with the bell on the agent floor. They show the agent and workspace name, never terminal text. At most one per agent each minute.
- **Background clock:** the app keeps time for the page, so alerts don't depend on the window being visible. It asks macOS not to nap while agents run. The Mac can still sleep.
- **Jarvis answers** "who needs me?", "what are my agents doing?" and "what is Codex doing in Jarv?" from real sessions. It reads state aloud, never terminal text or prompts.
- **Phrasing:** polite openers, "remind me Friday at 3 pm to…", "when is my next meeting", "stop the timer", "take me to…", "run the tests in Jarv". "Jarvis" is understood as the Jarv workspace.
- **Fixed:** "remind me at 5" drafted 5 am. It now picks the next 5 o'clock, or waking hours on another day, and asks you to check it.
- **Floor:** starting an agent from the floor keeps you on the floor.
- **Empty states:** words and one clear action instead of bare dashes in Health, Markets and Creator.

## Round 3

- **Instruct in two keystrokes:** Command-Return pastes, then Return runs it. Holding the keys never pastes and runs. If new output arrives in between, focus moves to the output first, because it could be an approval question. Up arrow in an empty box recalls earlier instructions for that desk, kept in memory only.
- **Daily brief** includes coding agents: every failure, and at most one quiet agent.
- **Dock icon** shows the number of agents to check.
- **Floor art:** skyline with lit windows, new plants. **Markets:** the chart card matches the watchlist.

## Next

1. Fresh director panel on the current build. Look at Planner, Memory, Pull requests, All sessions, Notes, Tasks, Prompts and every dialog, which no round has reviewed yet.
2. One spoken brief that matches the Daily brief page (assistant item 6). Never speak health values, PR titles or terminal text.
3. Finish by voice and no dead ends (assistant items 7 and 8).
4. Row dividers curl at the ends in Sources and the watchlist (product item 14).
5. Font sizes and weights that don't exist in the shipped fonts (product item 13).
6. Status text truncates with seven or more workspaces. A hover bubble can cover the workspace name.

## Needs a real Mac

Alert timing with live Claude Code and Codex sessions, the first notification permission prompt, clicking a notification, and the Dock count.
