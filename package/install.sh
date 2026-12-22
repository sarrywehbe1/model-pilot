#!/bin/bash
# Model Pilot installer for Mac. Run: bash install.sh      Undo: bash install.sh --remove
# It only copies files into your own home folder and adds one line to Codex's hooks file (a backup is made first).
set -e
here="$(cd "$(dirname "$0")" && pwd)/files"; home="$HOME/.model-pilot"
[ "$(uname)" = Darwin ] || { echo "This installer is for Mac. Use Model Pilot.html and model-pilot-skill.zip instead."; exit 1; }
if [ "$1" = "--remove" ]; then
  [ -f "$home/setup.js" ] && /usr/bin/osascript -l JavaScript "$home/setup.js" off
  rm -rf "$HOME/.claude/skills/model-pilot" "$HOME/.claude/skills/model-pilot-button" "$HOME/.agents/skills/model-pilot" "$home/pilot.js" "$home/setup.js" "$home/seen.json"
  echo "Model Pilot is removed. Your saved hand-off notes are still in $home/handoffs."; exit 0
fi
[ -f "$here/pilot.js" ] || { echo "Unzip the whole Model Pilot folder first, then run this again."; exit 1; }
mkdir -p "$home" "$HOME/.claude/skills" "$HOME/.agents/skills"; chmod 700 "$home"
cp "$here/pilot.js" "$here/setup.js" "$home/"
# Someone else's skill with the same name is moved aside, never deleted.
for d in .claude .agents; do old="$HOME/$d/skills/model-pilot"; if [ -e "$old" ] && ! grep -q 'Picks the cheapest model and reasoning effort' "$old/SKILL.md" 2>/dev/null; then mkdir -p "$home/replaced"; mv "$old" "$home/replaced/$(date +%Y%m%d-%H%M%S)$d"; echo "– You had another skill called model-pilot. It is now in $home/replaced"; fi; done
for d in .claude .agents; do rm -rf "$HOME/$d/skills/model-pilot"; cp -R "$here/model-pilot" "$HOME/$d/skills/"; done
rm -rf "$HOME/.claude/skills/model-pilot-button"; cp -R "$here/model-pilot-button" "$HOME/.claude/skills/"
echo "✓ Claude Code: /model-pilot, a button when a chat gets long, and the right model for helpers by itself"
if [ -d "$HOME/.codex" ]; then /usr/bin/osascript -l JavaScript "$home/setup.js" on; echo "✓ Codex: @model-pilot, plus a note when a chat gets long"; else echo "– Codex isn't set up on this Mac yet. Open it once, then run this again."; fi
cat <<'T'

Installed. In Claude Code, chats you open from now on show the button once they get long. Left for you:
1. Normal Claude and ChatGPT chats: two web pages and a Finder window just opened. Drag model-pilot-skill.zip into each page:
   ChatGPT: Add, then Upload from your computer.    Claude: +, Create skill, Upload a skill.
2. Codex's long-chat note: in the ChatGPT app open Settings, search for hooks, open Hooks, then User config, and press Trust next to Model Pilot.
   If it isn't listed, quit ChatGPT (Cmd+Q) and open it again.
T
if [ -z "$MODEL_PILOT_NO_OPEN" ]; then open "https://chatgpt.com/skills" "https://claude.ai/customize/skills" || true; open -R "$(dirname "$here")/model-pilot-skill.zip" || true; fi
