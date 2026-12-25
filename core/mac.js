// Runs on every Mac with nothing installed: osascript -l JavaScript pilot.js hook | continue <chat log or session id> [draft]
ObjC.import('Foundation');
const FM = $.NSFileManager.defaultManager, env = k => { const v = $.NSProcessInfo.processInfo.environment.objectForKey(k); return v.js === undefined ? '' : ObjC.unwrap(v); };
const home = env('HOME') || ObjC.unwrap($.NSHomeDirectory()), DIR = home + '/.model-pilot';
const exists = p => FM.fileExistsAtPath(p), str = d => { const s = $.NSString.alloc.initWithDataEncoding(d, 4); return s.js === undefined ? '' : ObjC.unwrap(s); };
const readAll = p => exists(p) ? str($.NSData.dataWithContentsOfFile(p)) : '';
const priv = (p, mode) => FM.setAttributesOfItemAtPathError($({ NSFilePosixPermissions: mode }), p, null);
function save(p, text) { $(text).writeToFileAtomicallyEncodingError(p, true, 4, null); priv(p, 384); }
function mkdir(p) { FM.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(p, true, $(), null); priv(p, 448); }
// Whole lines from the start and the end of a file, so a huge log stays quick.
function lines(path, head, tail) {
  const f = $.NSFileHandle.fileHandleForReadingAtPath(path); if (f.js === undefined) return [];
  const size = Number(f.seekToEndOfFile), nl = $('\n').dataUsingEncoding(4);
  const part = (from, n, trimStart, trimEnd) => { f.seekToFileOffset(from); let d = f.readDataOfLength(n), a = 0, b = Number(d.length);
    if (trimStart) { const r = d.rangeOfDataOptionsRange(nl, 0, $.NSMakeRange(0, b)); a = Number(r.length) ? Number(r.location) + 1 : b; }
    if (trimEnd) { const r = d.rangeOfDataOptionsRange(nl, 1, $.NSMakeRange(0, b)); b = Number(r.length) ? Number(r.location) : a; }
    return b > a ? str(d.subdataWithRange($.NSMakeRange(a, b - a))).split('\n') : []; };
  if (size <= head + tail) return part(0, size, false, false);
  return (head ? part(0, head, false, true) : []).concat(part(size - tail, tail, true, false));
}
function sh(cmd, args) { const t = $.NSTask.alloc.init, o = $.NSPipe.pipe; t.launchPath = cmd; t.arguments = $(args); t.standardOutput = o; t.standardError = $.NSPipe.pipe; t.launch; const d = o.fileHandleForReading.readDataToEndOfFile; t.waitUntilExit; return t.terminationStatus === 0 ? str(d).trim() : ''; }
// Codex files chats by date: sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl. Newest day first; a resumed chat keeps its first day.
function findCodex(id) {
  const names = d => (ObjC.deepUnwrap(FM.contentsOfDirectoryAtPathError(d, null)) || []).filter(n => !n.startsWith('.')).sort().reverse();
  const root = `${env('CODEX_HOME') || home + '/.codex'}/sessions`;
  for (const y of names(root)) for (const m of names(`${root}/${y}`)) for (const d of names(`${root}/${y}/${m}`)) {
    const f = names(`${root}/${y}/${m}/${d}`).find(n => n.endsWith(`${id}.jsonl`)); if (f) return `${root}/${y}/${m}/${d}/${f}`;
  }
  return '';
}
// Claude keeps chats in its config folder; a second account's app has its own, so that one is searched first.
function findLog(id) {
  if (id.includes('/')) return id; if (!/^[\w-]+$/.test(id)) return '';
  for (const root of new Set([env('CLAUDE_CONFIG_DIR'), home + '/.claude'].filter(Boolean).map(d => d.replace(/\/+$/, '') + '/projects')))
    for (const d of ObjC.deepUnwrap(FM.contentsOfDirectoryAtPathError(root, null)) || []) if (exists(`${root}/${d}/${id}.jsonl`)) return `${root}/${d}/${id}.jsonl`;
  return findCodex(id);
}
// The app this chat runs in, so the new chat opens in the same account and not in the default app.
function ownApp(app) {
  const want = app === 'codex' ? 'ChatGPT' : 'Claude';
  for (let pid = $.NSProcessInfo.processInfo.processIdentifier, i = 0; pid > 1 && i < 15; i += 1) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(sh('/bin/ps', ['-o', 'ppid=,comm=', '-p', String(pid)])); if (!m) return '';
    if (m[2].endsWith(`.app/Contents/MacOS/${want}`)) return m[2].slice(0, -`/Contents/MacOS/${want}`.length);
    pid = Number(m[1]);
  }
  return '';
}
function carryOn(log, draft, tail) {
  const path = findLog(log); if (!path || !exists(path)) throw new Error('chat log not found');
  const chat = readChat(lines(path, 4e6, 3e7)); if (!chat.turns.length) throw new Error('nothing to carry over yet');
  const folder = chat.cwd && exists(chat.cwd) ? chat.cwd : '';
  // git only where it is really installed: calling it on a bare Mac would pop up an install window.
  const git = folder && exists(folder + '/.git') && (exists('/Library/Developer/CommandLineTools/usr/bin/git') || exists('/Applications/Xcode.app')) ? [sh('/usr/bin/git', ['-C', folder, 'log', '--oneline', '-3']), sh('/usr/bin/git', ['-C', folder, 'status', '--short']).split('\n').slice(0, 20).join('\n')].filter(Boolean).join('\n') : '';
  const h = handoff(chat, { path, folder, git, tail }), dir = DIR + '/handoffs'; mkdir(DIR); mkdir(dir);
  const out = `${dir}/${h.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'chat'}-${Date.now().toString(36)}.md`;
  save(out, h.text);
  if (tail !== undefined) return { out, text: h.text };
  const url = opener(chat.app, folder, h.title, out, h.text.length, draft);
  const own = ownApp(chat.app); if (!env('MODEL_PILOT_NO_OPEN')) sh('/usr/bin/open', own ? ['-a', own, url] : [url]);
  return { out, url, app: own, tokens: Math.round(h.text.length / 4) };
}
function hook() {
  if (exists(DIR + '/off')) return '';
  const e = JSON.parse(str($.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile)), prompt = e.prompt || '';
  if (FRESH.test(prompt)) { let reason; try { const r = carryOn(e.transcript_path, ''); reason = `Model Pilot: your new chat is open with everything ready. Press Return there to carry on. This chat stays here, untouched. (Note: ${r.out})`; } catch (x) { reason = `Model Pilot could not open a new chat: ${x.message}.`; } return JSON.stringify({ decision: 'block', reason }); }
  mkdir(DIR); const p = DIR + '/seen.json'; let store = {}; try { store = JSON.parse(readAll(p)) || {}; } catch (x) {}
  const id = e.session_id || e.transcript_path, seen = store[id] || {}, state = lastState(lines(e.transcript_path, 0, 1.5e6)); if (typeof e.model === 'string' && e.model) state.model = e.model;
  const text = note(state, prompt, seen, Date.now() / 1000); delete store[id]; store[id] = seen;
  save(p, JSON.stringify(Object.fromEntries(Object.entries(store).slice(-200)))); return text ? JSON.stringify({ systemMessage: text }) : '';
}
function run(argv) {
  if (argv[0] === 'note') return JSON.stringify(carryOn(argv[1] || '', '', Number(argv[2]) || 0));
  if (argv[0] === 'continue') return JSON.stringify(carryOn(argv[1] || '', argv[2] || ''));
  try { return hook(); } catch (x) { return ''; }
}
