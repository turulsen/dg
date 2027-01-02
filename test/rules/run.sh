#!/bin/bash
# Firestore rules, checked against the real rules engine (the Firestore
# emulator) with this repo's firestore.rules: who may read and write the
# murder board (boards/...) and the operation clock's Agents' events. No browser; never touches the live project.
#
#   test/rules/run.sh
#
# Tools are shared with the e2e suite ($DG_E2E_TOOLS, default
# ~/.cache/dg-e2e: firebase-tools, firebase, @firebase/rules-unit-testing).
# Needs Java for the emulator.
set -u
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
TOOLS="${DG_E2E_TOOLS:-$HOME/.cache/dg-e2e}"
mkdir -p "$TOOLS"
if [ ! -x "$TOOLS/node_modules/.bin/firebase" ] || [ ! -d "$TOOLS/node_modules/@firebase/rules-unit-testing" ]; then
  echo "installing rules-test tools into $TOOLS"
  (cd "$TOOLS" && npm install --no-audit --no-fund firebase-tools@13 firebase@12.18.0 >/dev/null && npm install --no-audit --no-fund --legacy-peer-deps @firebase/rules-unit-testing@4 >/dev/null) || exit 2
fi
PROJ="$(mktemp -d)"
cp "$REPO/firestore.rules" "$REPO/test/rules/"*.mjs "$PROJ/"
ln -s "$TOOLS/node_modules" "$PROJ/node_modules"
cat > "$PROJ/firebase.json" <<JSON
{ "firestore": { "rules": "firestore.rules" }, "emulators": { "firestore": { "host": "127.0.0.1", "port": 8085 }, "ui": { "enabled": false }, "singleProjectMode": true } }
JSON
cd "$PROJ" && "$TOOLS/node_modules/.bin/firebase" emulators:exec --only firestore --project demo-dg "node board_rules_test.mjs && node clock_rules_test.mjs" 2>&1 | grep -E "^(PASS|FAIL)|passed,"
status=${PIPESTATUS[0]}
rm -rf "$PROJ"
exit $status
