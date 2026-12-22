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
if (typeof module !== 'undefined') module.exports = { lastState, note, readChat, handoff, opener, FRESH, hide, cut };
