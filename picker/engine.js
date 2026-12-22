// Pure rules, shared by the page and the tests. guess() reads the words; pick() applies the same rules as SKILL.md.
const WORDS = {
  costly: /\b(legal|contract|lawsuit|tax(es)?|invoice|payments?|bank|visa|medical|medicine|dose|diagnos\w*|security|production|deploy|app store|publish|delete (all|every|my|the) (data|files?|photos|accounts?|database|backups?)|migrat\w*|database|investors?|court|insurance)\b/i,
  failed: /\b(still (broken|not|doesn'?t|wrong|failing)|again|didn'?t work|not working|keeps? (failing|crashing|breaking)|third time|second time|tried (everything|already))\b/i,
  check: /\b(test(s|ed)?|compiles?|exact(ly)?|count|spreadsheet|formula|calculate|convert|match(es)?|verify)\b/i,
  hard: /\b(debug|root cause|investigat\w*|architect\w*|strateg\w*|redesign|refactor|whole (app|project|site|thing)|from scratch|business plan|build (me |us )?(an?|the) (\w+ )?(app|site|website|game|tool)|crash(es|ed|ing)?|race condition|complex|randomly|figure out why|find out why)\b/i,
  // Everyday words that only mean a demanding task when two different ones appear together.
  hint: /\b(why|design|compare|research|analy[sz]e|optimi[sz]e|plan|business|entire)\b/ig,
  simple: /\b(rename|typo|spell\w*|reformat|format|translate|synonym|define|what (is|does|time)|when (is|was)|who (is|was)|convert|capital of|change the (text|colou?r|title)|bullet points?|shorten|fix (the )?grammar)\b/i,
  best: /\b(best of the best|best possible|perfect|flawless|world.?class|top quality)\b/i
};
function guess(text) {
  const t = (text || '').trim(), w = t.split(/\s+/).filter(Boolean).length, has = k => WORDS[k].test(t);
  const hints = new Set((t.match(WORDS.hint) || []).map(x => x.toLowerCase())).size, hard = has('hard') || hints > 1 || w > 120, kind = !t ? 2 : hard ? 3 : has('simple') && w < 40 ? 1 : 2;
  return { kind, costly: has('costly'), failed: has('failed'), check: has('check'), goal: has('best') ? 'best' : 'balanced' };
}
function pick(o, data) {
  let l = o.kind;                                   // 1 simple, 2 everyday, 3 demanding
  if (o.costly) l = l === 3 ? 4 : 3;
  if (o.goal === 'best') l = Math.min(4, l + 1);
  if (o.goal === 'save' && !o.costly) l = Math.max(1, l - 1);
  if (o.failed) l = Math.min(5, l + 1);
  const level = data.levels.find(x => x.id === l), lower = { high: 'medium', medium: 'low' };
  const easy = o.check && !o.costly && !o.failed && o.goal !== 'best' && l >= 2;
  const row = k => { const [model, effort] = level[k]; return { model, effort: easy && lower[effort] || effort, use: data.use[model], id: data.ids[model] || '' }; };
  return { level: l, name: level.name, claude: row('claude'), chatgpt: row('chatgpt'), codex: row('codex'), fresh: !!o.long && !!o.newTopic };
}
if (typeof module !== 'undefined') module.exports = { guess, pick };
