"""Real Claude Code engine, made-up long chat, /fresh. No model call, no cost. Needs the button installed.
--second: the chat lives in another config folder, as with a second account's app."""
import json,os,re,shutil,subprocess,sys,tempfile,time,uuid
cwd=os.path.realpath(tempfile.mkdtemp(prefix='mp-live-')); sid=str(uuid.uuid4()); second=tempfile.mkdtemp(prefix='mp-config-') if '--second' in sys.argv else ''
if second: os.symlink(os.path.expanduser('~/.claude/skills'),second+'/skills')
proj=(second or os.path.expanduser('~/.claude'))+'/projects/'+re.sub(r'[^A-Za-z0-9]','-',cwd); os.makedirs(proj)
turns=[('user','Pick a name for my sailing blog. Must include Harbour.'),('assistant','Harbour Light, Quiet Harbour, Harbour North. '+'filler '*12000),('user','I like number 3. Next the tagline, wait for me.'),('assistant','Harbour North it is. Ready when you are.')]
par=None; L=[]
for i,(r,t) in enumerate(turns):
    u=str(uuid.uuid4()); d={'parentUuid':par,'isSidechain':False,'userType':'external','cwd':cwd,'sessionId':sid,'version':'2.1.354','type':r,'uuid':u,'timestamp':time.strftime('%Y-%m-%dT%H:%M:%S.000Z',time.gmtime(time.time()-600+i))}
    d['message']={'role':'user','content':t} if r=='user' else {'id':f'msg_{i}','type':'message','role':'assistant','model':'claude-opus-5-6','content':[{'type':'text','text':t}],'stop_reason':'end_turn','stop_sequence':None,'usage':{'input_tokens':10,'cache_read_input_tokens':180000,'cache_creation_input_tokens':0,'output_tokens':50}}
    if r=='user': d['origin']={'kind':'human'}
    L.append(json.dumps(d)); par=u
log=f'{proj}/{sid}.jsonl'; open(log,'w').write('\n'.join(L)+'\n')
exe=os.environ.get('CLAUDE_CODE_EXECPATH') or shutil.which('claude'); env={k:v for k,v in os.environ.items() if not k.startswith('CLAUDE')}
if second: env['CLAUDE_CONFIG_DIR']=second
p=subprocess.Popen([exe,'-p','--resume',sid,'--input-format','stream-json','--output-format','stream-json','--verbose'],cwd=cwd,env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
def say(t): p.stdin.write(json.dumps({'type':'user','message':{'role':'user','content':t},'parent_tool_use_id':None,'session_id':sid})+'\n'); p.stdin.flush()
import threading; threading.Timer(45,p.kill).start()
metas=[]; drawn=False; say('/fresh')
for l in p.stdout:
    if '"ui_invalidate"' in l and 'AbovePrompt' in l and not metas: drawn=True
    try: d=json.loads(l)
    except ValueError: continue
    if d.get('subtype')=='compact_boundary': metas.append(d['compact_metadata'])
    if d.get('type')=='result' and d.get('origin'):
        if len(metas)>=2: break
        say('/fresh')
meta=metas[0] if metas else None
time.sleep(.5); p.stdin.close(); p.kill(); rows=[json.loads(x) for x in open(log)]
cuts=[i for i,r in enumerate(rows) if r.get('subtype')=='compact_boundary']+[len(rows)]*2
one=json.dumps(rows[cuts[0]:cuts[1]]); two=[r['message']['content'] for r in rows[cuts[1]:] if r.get('type') in('user','assistant') and isinstance(r.get('message'),dict)]
two=[c if isinstance(c,str) else json.dumps(c) for c in two]; notes=[c for c in two if '# Continue:' in c]; n2=notes[0] if notes else ''
ok=[('chat got light',bool(meta) and meta['post_tokens']<3000<meta['pre_tokens']),('first request kept','sailing blog' in one),('newest words kept',"I like number 3. Next the tagline, wait for me." in one),('old bulk gone',one.count('filler')<300),
('second press works',len(metas)==2 and metas[1]['post_tokens']<3000),('second press: one note only',len(notes)==1 and n2.count('# Continue:')==1),('second press: first request survives','sailing blog' in n2),('second press: no app rows as requests','command-name' not in n2 and 'local-command' not in n2 and '- /fresh' not in n2),('second press: newest words kept',any(c.startswith('I like number 3') for c in two) or 'I like number 3' in n2)]
if '-v' in sys.argv: print(n2, [m['post_tokens'] for m in metas], 'AbovePrompt drawn', drawn)
for n,x in ok: print('ok  ' if x else 'FAIL',n)
print(meta and {k:meta[k] for k in('pre_tokens','post_tokens','duration_ms')})
sys.stdout.flush(); shutil.rmtree(proj); shutil.rmtree(cwd); shutil.rmtree(second,ignore_errors=True) if second else None; os._exit(0 if all(x for _,x in ok) else 1)
