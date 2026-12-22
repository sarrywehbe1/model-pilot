#!/usr/bin/env python3
"""How often did Claude Code pick a model and effort for its helpers? Reads the chat logs on this computer, sends nothing.
Usage: python3 tools/helper_models.py [days, default 7]"""
import collections,datetime,glob,json,os,sys
days=float((sys.argv+['7'])[1]); since=(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(days=days)).isoformat(); rank={'haiku':0,'sonnet':1,'opus':2,'fable':3}
level=lambda m:next((r for k,r in rank.items() if k in (m or '')),None); c=collections.Counter()
for f in glob.glob(os.path.expanduser('~/.claude/projects/*/*.jsonl')):
    if os.path.getmtime(f)<datetime.datetime.now().timestamp()-days*86400: continue
    for l in open(f,errors='replace'):
        if '"name":"Agent"' not in l: continue
        try: d=json.loads(l)
        except ValueError: continue
        if d.get('type')!='assistant' or d.get('timestamp','')<since: continue
        for b in d['message'].get('content') or []:
            if b.get('type')!='tool_use' or b.get('name')!='Agent' or b['input'].get('subagent_type')=='fork': continue
            i=b['input']; mine,up=level(i.get('model')),level(d['message'].get('model')); c['helpers']+=1; c['model picked']+=bool(i.get('model')); c['effort picked']+=bool(i.get('effort')); c['on a cheaper model than the chat']+=mine is not None and up is not None and mine<up
print(f"Last {days:g} days"); [print(f"{c[k]:5} {k}") for k in ('helpers','model picked','on a cheaper model than the chat','effort picked')]
