// Adds or removes Model Pilot's line in ~/.codex/hooks.json, leaving everything else as it is.
ObjC.import('Foundation');
function run(argv) {
  const env = $.NSProcessInfo.processInfo.environment.objectForKey('HOME'), home = env.js === undefined ? ObjC.unwrap($.NSHomeDirectory()) : ObjC.unwrap(env), p = home + '/.codex/hooks.json', fm = $.NSFileManager.defaultManager, has = fm.fileExistsAtPath(p);
  const old = has ? ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(p, 4, null)) : '{}', data = JSON.parse(old), before = JSON.stringify(data);
  const hooks = data.hooks = data.hooks || {}, mine = h => /pilot\.js|pilot_watch\.py/.test(h.command || '');
  const list = (hooks.UserPromptSubmit || []).map(g => ({ ...g, hooks: (g.hooks || []).filter(h => !mine(h)) })).filter(g => g.hooks.length);
  if (argv[0] === 'on') list.push({ hooks: [{ type: 'command', command: `/usr/bin/osascript -l JavaScript '${home}/.model-pilot/pilot.js' hook`, timeout: 20, statusMessage: 'Model Pilot' }] });
  if (list.length) hooks.UserPromptSubmit = list; else delete hooks.UserPromptSubmit;
  if (!Object.keys(hooks).length) delete data.hooks;
  if (JSON.stringify(data) === before) return '';
  if (has) $(old).writeToFileAtomicallyEncodingError(`${p}.before-model-pilot`, true, 4, null);
  $(JSON.stringify(data, null, 2) + '\n').writeToFileAtomicallyEncodingError(p, true, 4, null); return '';
}
