#!/bin/bash
# Installs the built package into an empty home folder, then removes it. Nothing real is touched.
# Usage: bash tests/test_install.sh [path to model-pilot-mac.zip]
cd "$(dirname "$0")/.."; zip="$(cd "$(dirname "${1:-dist/model-pilot-mac.zip}")" && pwd)/$(basename "${1:-dist/model-pilot-mac.zip}")"
H="$(mktemp -d)"; bad=0; ok() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; bad=1; fi; }
export HOME="$H" MODEL_PILOT_NO_OPEN=1; mkdir -p "$H/Downloads" "$H/.codex" "$H/.claude/skills/model-pilot"
echo 'a different skill' > "$H/.claude/skills/model-pilot/SKILL.md"; echo '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"mine"}]}]}}' > "$H/.codex/hooks.json"
unzip -oq "$zip" -d "$H/Downloads"; bash "$H/Downloads/Model Pilot/install.sh" > "$H/out" || bad=1
ok 'skill for Claude Code and Codex' 'grep -q "^# Model Pilot" "$H/.claude/skills/model-pilot/SKILL.md" && [ -f "$H/.agents/skills/model-pilot/SKILL.md" ]'
ok 'someone else'"'"'s skill is kept' 'grep -rq "a different skill" "$H/.model-pilot/replaced"'
ok 'button is in place' '[ -f "$H/.claude/skills/model-pilot-button/hooks/register.tsx" ]'
ok 'Codex line added, theirs kept' 'grep -q pilot.js "$H/.codex/hooks.json" && grep -q mine "$H/.codex/hooks.json" && [ -f "$H/.codex/hooks.json.before-model-pilot" ]'
bash "$H/Downloads/Model Pilot/install.sh" > "$H/out2"
ok 'installing twice adds nothing twice' '[ "$(grep -c pilot.js "$H/.codex/hooks.json")" = 1 ] && ! grep -q "another skill" "$H/out2"'
bash "$H/Downloads/Model Pilot/install.sh" --remove > /dev/null
ok 'remove leaves only what was theirs' '[ ! -e "$H/.claude/skills/model-pilot" ] && [ ! -e "$H/.claude/skills/model-pilot-button" ] && ! grep -q pilot.js "$H/.codex/hooks.json" && grep -q mine "$H/.codex/hooks.json"'
rm -rf "$H"; exit $bad
