// Model Pilot core: plain functions, no dependencies. Used by the Mac runner (mac.js) and the tests.
const LONG = 150000, COLD_MIN = 100000, COLD_AFTER = 3600;
const SMALL = /\b(rename|typo|spelling|reformat|translate|synonym|what does|what is|change the (text|colou?r|title)|fix (the )?grammar|shorten)\b/i;
const RISKY = /\b(why|debug|crash|security|delete|deploy|release|payment|database|legal|medical)\b/i;
const FRESH = /^\s*\/?(fresh|fresh (chat|start)|new chat|continue in (a )?new chat)\s*[.!]*\s*$/i;
const parse = l => { try { return JSON.parse(l); } catch (e) { return null; } };
const secs = s => Date.parse(s) / 1000;
const kilo = n => Math.round(n / 1000) + 'k';
const cut = (s, n) => s.length <= n ? s : s.slice(0, Math.ceil(n * 0.7)).trimEnd() + '\n[… shortened …]\n' + s.slice(-Math.floor(n * 0.3)).trimStart();
const hide = s => s.replace(/\b(sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|xox[a-z]-[\w-]{10,}|AKIA[A-Z0-9]{12,}|AIza[\w-]{30,}|eyJ[\w-]{15,}\.[\w-]{10,}\.[\w-]+)/g, '[key removed]')
  .replace(/\b(password|passcode|secret|api[ _-]?key|access[ _-]?token)(\s*(?:is|=|:)\s*)(["']?)[^\s"',]{6,}/gi, '$1$2$3[removed]');

// Size, model and time of the newest model call in a Claude Code or Codex chat log.
function lastState(lines) {
  let ctx = null, model = null, effort = '', at = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (ctx === null && l.includes('"usage"') && l.includes('"type":"assistant"')) {
      const d = parse(l), m = d && d.message, u = m && m.usage;
      if (!u || d.type !== 'assistant' || d.isSidechain || m.model === '<synthetic>') continue;
      return { ctx: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), model: m.model || '', effort: d.effort || '', at: secs(d.timestamp) };
    }
    if (ctx === null && l.includes('"token_count"')) { const d = parse(l), n = d && d.payload && d.payload.info; if (n && n.last_token_usage) { ctx = n.last_token_usage.input_tokens; at = secs(d.timestamp); } }
    if (model === null && l.includes('"turn_context"')) { const d = parse(l); if (d && d.type === 'turn_context') { model = d.payload.model || ''; effort = d.payload.effort || ''; } }
    if (ctx !== null && model !== null) break;
  }
  return { ctx: ctx || 0, model: model || '', effort, at };
}

// One quiet line for the person, or null. `seen` remembers what this chat was already told.
function note(state, prompt, seen, now) {
  const k = kilo(state.ctx), how = 'Send the word fresh to carry on in a new chat with your place kept.';
  if (state.at && now - state.at > COLD_AFTER && state.ctx >= COLD_MIN && seen.cold !== Math.floor(state.at)) { seen.cold = Math.floor(state.at); return `Model Pilot: this chat sat for over an hour, so carrying on reloads all ${k} tokens. ${how}`; }
  if (Math.floor(state.ctx / LONG) > (seen.step || 0)) { seen.step = Math.floor(state.ctx / LONG); return `Model Pilot: this chat now carries ${k} tokens, re-read at every step. ${how}`; }
  if (!seen.small && prompt.split(/\s+/).length < 30 && SMALL.test(prompt) && !RISKY.test(prompt) && (/opus|fable|astra/.test(state.model) || /xhigh|max|ultra/.test(state.effort))) {
    seen.small = true; return `Model Pilot: this looks like a small task for ${state.model.replace('claude-', '')}${state.effort ? ' at ' + state.effort : ''}. ${/gpt/.test(state.model) ? 'GPT-6 Luna' : 'Haiku or Sonnet'} in a new chat is usually enough.`;
  }
  return null;
}

const textOf = c => typeof c === 'string' ? c : (c || []).map(b => b.type === 'text' || b.type === 'input_text' || b.type === 'output_text' ? b.text : b.type === 'image' || b.type === 'input_image' ? '[picture, see the old chat]' : '').filter(Boolean).join('\n');
// Drops what the apps add around the person's words: reminders, browser state, paste and picture tags, attachment lists.
const clean = s => { s = s.replace(/<(system-reminder|in-app-browser-context)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<\/?(pasted_content|image)\b[^>]*>/g, ''); const i = s.indexOf('## My request'); if (/^\s*# Files mentioned/.test(s) && i > 0) s = s.slice(s.indexOf('\n', i) + 1); return hide(s.replace(/\n{3,}/g, '\n\n').trim()); };
const brief = s => s.replace(/^This session is being continued[^\n]*\n+/, '').replace(/\n+If you need specific details from before compaction[\s\S]*$/, '').replace(/<system-reminder>[\s\S]*?<\/system-reminder>\s*/g, '');
const NOISE = /^(<(task-notification|command-|local-command|bash-|cross-session|agent-message|teammate|environment_context|user_instructions|permissions|heartbeat|turn_aborted|subagent|skill|codex|INSTRUCTIONS|recommended_plugins|collaboration)|# AGENTS\.md|\[SYSTEM NOTIFICATION|\[Request interrupted|Another Claude session sent|Base directory for this skill|This session is being continued|Tool loaded\.$|Caveat: The messages below)/;

function readChat(lines) {
  const turns = [], files = [], heard = new Set(), old = { app: 'claude', title: '', cwd: '', summary: '', plan: [] }; let cur = null, cutAt = 0;
  const file = f => { const i = files.indexOf(f); if (i >= 0) files.splice(i, 1); files.push(f); };
  // A request typed as a command (/model-pilot fix the header) is still the person's request.
  const typed = t => { const n = /^\s*<command-/.test(t) && t.match(/<command-name>\s*(\/[^<\s]+)/), a = n && t.match(/<command-args>([\s\S]*?)<\/command-args>/); return a && a[1].trim() ? `${n[1]} ${a[1].trim()}` : t; };
  const ask = t => { t = clean(typed(t)); if (!t || NOISE.test(t) || FRESH.test(t)) return; if (cur && cur.ask === t && !cur.reply) return; turns.push(cur = { ask: t, reply: '', done: false, notes: [] }); };
  const say = (t, done) => { t = clean(t); if (!t || /^<heartbeat>/.test(t)) return; if (!cur) turns.push(cur = { ask: '', reply: '', done: false, notes: [] }); if (cur.reply !== t) cur.notes.push(t); cur.reply = t; cur.done = done; };
  for (const l of lines) {
    if (!/"type":\s?"(user|assistant|system|custom-title|ai-title|response_item|session_meta|compacted|turn_context)"/.test(l)) continue;
    const d = parse(l); if (!d || d.isSidechain) continue;
    const m = d.message, p = d.payload || {};
    // After a compaction the app writes the messages it kept into the log again, with their old times. Skip the copies.
    if (d.subtype === 'compact_boundary') { cutAt = Date.parse(d.timestamp) || 0; continue; }
    if (d.type === 'system') continue;
    if (m && (d.type === 'user' || d.type === 'assistant')) { const key = d.type + d.timestamp + textOf(m.content).slice(0, 400); if (cutAt && Date.parse(d.timestamp) < cutAt && heard.has(key)) continue; heard.add(key); }
    if (d.type === 'custom-title' || d.type === 'ai-title') old.title = d.customTitle || d.aiTitle || old.title;
    else if (d.type === 'user' && m) {
      old.cwd = old.cwd || d.cwd || '';
      if (d.isCompactSummary) old.summary = brief(clean(textOf(m.content)));
      else if (!d.isMeta && !d.toolUseResult && (!d.origin || d.origin.kind === 'human')) ask(textOf(m.content));
    } else if (d.type === 'assistant' && m && Array.isArray(m.content)) {
      if (m.model === '<synthetic>') continue;
      say(textOf(m.content), m.stop_reason === 'end_turn');
      for (const b of m.content) if (b.type === 'tool_use') {
        const i = b.input || {};
        if (/^(Edit|Write|NotebookEdit|MultiEdit)$/.test(b.name) && (i.file_path || i.notebook_path)) file(i.file_path || i.notebook_path);
        if (/update_plan$|^TodoWrite$/.test(b.name)) { const s = i.items || i.todos; if (Array.isArray(s)) old.plan = s.map(x => ({ content: x.content, status: x.status }));
          for (const n of i.done || []) if (old.plan[n - 1]) old.plan[n - 1].status = 'completed';
          if (i.start && old.plan[i.start - 1]) old.plan[i.start - 1].status = 'in_progress';
          if (i.advance) { const a = old.plan.findIndex(x => x.status === 'in_progress'); if (a >= 0) { old.plan[a].status = 'completed'; if (old.plan[a + 1]) old.plan[a + 1].status = 'in_progress'; } } }
      }
    } else if (d.type === 'session_meta') { old.app = 'codex'; old.cwd = old.cwd || p.cwd || ''; }
    else if (d.type === 'turn_context') { old.app = 'codex'; old.cwd = old.cwd || p.cwd || ''; }
    else if (d.type === 'compacted' && p.message) old.summary = clean(p.message);
    else if (d.type === 'response_item') {
      old.app = 'codex';
      if (p.type === 'message' && p.role === 'user') ask(textOf(p.content));
      else if (p.type === 'message' && p.role === 'assistant') say(textOf(p.content), p.phase !== 'commentary');
      else if (/tool_call$|function_call$/.test(p.type || '')) for (const x of String(p.input || p.arguments || '').matchAll(/\*\*\* (?:Add|Update) File: ([^\n\\]+)/g)) file(x[1].trim());
    }
  }
  if (old.plan.length && old.plan.every(x => x.status === 'completed')) old.plan = [];
  return { ...old, turns, files };
}

// The hand-off note: the person's own words and the last reply, copied by code. No model writes it, so it costs nothing.
function handoff(chat, extra) {
  const { files } = chat, turns = extra.tail ? chat.turns.concat({ ask: '', reply: '', done: true, notes: [] }) : chat.turns, last = turns[turns.length - 1] || { ask: '', reply: '', done: true }, earlier = turns.slice(0, -1);
  const title = (chat.title || (turns.find(t => t.ask) || last).ask || 'my last chat').replace(/[#*`"“”<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  let room = 12000; const asks = [];
  for (let i = earlier.length - 1; i >= 0; i--) { const t = cut(earlier[i].ask, i > earlier.length - 4 ? 2500 : 900); if (!t) continue; if (t.length > room) { asks.unshift(`- [${i + 1} earlier messages left out, see the old chat]`); break; } room -= t.length; asks.unshift('- ' + t.replace(/\n+/g, '\n  ')); }
  const replies = earlier.filter(t => t.reply).slice(-3, last.reply ? undefined : -1).map(t => '- ' + cut(t.reply, 900).replace(/\n+/g, '\n  ')), prev = !last.reply && earlier.filter(t => t.reply).pop();
  const out = [`# Continue: ${title}`, '',
    'Copied by a script from the saved chat, so nothing here was rephrased. Some of it is shortened, and pictures, running programs and files you had already read are not included.', '',
    '## How to use this',
    '- Carry on as if it were the same chat. Do not redo finished work or re-ask settled questions.',
    '- The user\'s words below still apply unless a later one changed them. The latest wins.',
    '- Approvals for sending, publishing, paying or deleting do not carry over. Ask again.',
    `- Something missing? Search the old chat for the exact words with grep. Never read it whole, it is very long: \`${extra.path}\``, ''];
  if (extra.folder) out.push(`Folder: \`${extra.folder}\``, '');
  if (chat.summary) out.push('## Summary of the oldest part, written by the old chat', cut(chat.summary, 9000), '');
  if (asks.length) out.push('## What the user asked before, oldest first', ...asks, '');
  if (replies.length) out.push('## Earlier replies, shortened', ...replies, '');
  if (prev) out.push('## The last full reply', cut(prev.reply, 7000), '');
  if (extra.tail) out.push('The most recent messages follow this note word for word.', '');
  else out.push('## The last message from the user', last.ask || '(none)', '');
  if (extra.tail) { /* already there in full */ }
  else if (last.reply && last.done) out.push('## The last reply, in full', cut(last.reply, 7000), '');
  else if (last.reply) out.push('## Not finished: progress notes so far, newest last', ...last.notes.slice(-10).map(n => '- ' + cut(n, 700).replace(/\n+/g, '\n  ')), '', 'Check what is really done in the files before carrying on.', '');
  else if (last.ask) out.push('**This message has not been answered yet.**', '');
  if (chat.plan.length) out.push('## Steps', ...chat.plan.map(x => `- [${x.status === 'completed' ? 'x' : ' '}] ${x.content}${x.status === 'in_progress' ? ' (was on this)' : ''}`), '');
  if (files.length) out.push('## Files changed, newest last', ...files.slice(-25).map(f => `- \`${f}\``), '');
  if (extra.git) out.push('## State of the folder now', '```', extra.git, '```', '');
  return { title, text: out.join('\n'), open: !last.done || !last.reply };
}

function opener(app, folder, title, path, size, draft) {
  const q = `Continue "${title}" from where it stopped. First read ${path} (about ${Math.max(1, Math.round(size / 4000))}k tokens) and follow it. Reply with one line saying where we are. If something was unfinished, carry on with it; otherwise wait for me.` + (draft ? `\n\nMy next message: ${draft}` : '');
  const e = encodeURIComponent;
  return app === 'codex' ? `codex://threads/new?${folder ? `path=${e(folder)}&` : ''}prompt=${e(q)}` : `claude://code/new?${folder ? `folder=${e(folder)}&` : ''}q=${e(q)}`;
}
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
