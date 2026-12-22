"""Real Claude Code engine against a stand-in server on this computer: no model, no sign-in, no cost.
Checks that the auto-pick rule is sent, that a pick is obeyed, that helpers don't carry the rule, and that off stays off."""
import json,os,shutil,subprocess,sys,tempfile,threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); exe=os.environ.get('CLAUDE_CODE_EXECPATH') or shutil.which('claude')
seen=[]
class Stand(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self): self.send_response(404); self.end_headers()
    do_HEAD=do_GET
    def do_POST(self):
        d=json.loads(self.rfile.read(int(self.headers.get('content-length') or 0)) or '{}')
        if '/messages' not in self.path or 'count_tokens' in self.path or 'messages' not in d: self.send_response(404); self.end_headers(); return
        system=json.dumps(d.get('system','')); tools=[t.get('name') for t in d.get('tools') or []]; talk=json.dumps(d['messages'])
        seen.append({'model':d['model'],'effort':(d.get('output_config') or {}).get('effort'),'rule':'Model Pilot: model and effort' in system,'agent':'Agent' in tools,'helper':'HELPER-TASK' in json.dumps(d['messages'][0]),'start':'GO-NOW' in talk})
        s=seen[-1]; use=s['start'] and not s['helper'] and s['agent'] and 'tool_result' not in talk
        block={'type':'tool_use','id':'toolu_1','name':'Agent','input':{}} if use else {'type':'text','text':''}
        delta={'type':'input_json_delta','partial_json':json.dumps({'description':'Find a file','prompt':'HELPER-TASK say hi','subagent_type':'general-purpose','model':'haiku','effort':'medium'})} if use else {'type':'text_delta','text':'hi'}
        ev=[('message_start',{'message':{'id':'msg_1','type':'message','role':'assistant','model':d['model'],'content':[],'stop_reason':None,'stop_sequence':None,'usage':{'input_tokens':1,'output_tokens':1}}}),('content_block_start',{'index':0,'content_block':block}),('content_block_delta',{'index':0,'delta':delta}),('content_block_stop',{'index':0}),('message_delta',{'delta':{'stop_reason':'tool_use' if use else 'end_turn','stop_sequence':None},'usage':{'output_tokens':1}}),('message_stop',{})]
        self.send_response(200); self.send_header('content-type','text/event-stream' if d.get('stream') else 'application/json'); self.end_headers()
        if d.get('stream'): self.wfile.write(''.join(f'event: {n}\ndata: {json.dumps({"type":n,**x})}\n\n' for n,x in ev).encode())
        else: self.wfile.write(json.dumps({**ev[0][1]['message'],'content':[{'type':'text','text':'hi'}],'stop_reason':'end_turn'}).encode())
web=ThreadingHTTPServer(('127.0.0.1',0),Stand); threading.Thread(target=web.serve_forever,daemon=True).start()
home=os.path.realpath(tempfile.mkdtemp(prefix='mp-pick-')); os.makedirs(home+'/.claude/skills'); os.makedirs(home+'/work'); shutil.copytree(root+'/button',home+'/.claude/skills/model-pilot-button')
env={k:v for k,v in os.environ.items() if not k.startswith(('CLAUDE','ANTHROPIC'))}; env.update(HOME=home,ANTHROPIC_BASE_URL=f'http://127.0.0.1:{web.server_port}',ANTHROPIC_API_KEY='not-a-real-key',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1')
def ask(text,*more):
    seen.clear(); p=subprocess.run([exe,'-p',text,'--model','opus','--effort','high','--output-format','stream-json','--verbose',*more],cwd=home+'/work',env=env,stdin=subprocess.DEVNULL,capture_output=True,text=True,timeout=40); return p.stdout+p.stderr,list(seen)
bad=0
def ok(name,good,note=''):
    global bad; bad+=not good; print('ok  ' if good else 'FAIL',name,'' if good else note)
out,got=ask('GO-NOW'); main=[x for x in got if x['start'] and not x['helper']]; kid=[x for x in got if x['helper']]
if '-v' in sys.argv: print(json.dumps(got,indent=0),out[-1500:])
ok('the rule reaches Claude',bool(main) and all(x['rule'] for x in main),got or out[-400:])
ok('a pick is obeyed',bool(kid) and 'haiku' in kid[0]['model'] and 'opus' in main[0]['model'],kid)
ok('its effort too',bool(kid) and main[0]['effort']=='high' and kid[0]['effort'] in('medium',None),(main[:1],kid))
ok('this chat keeps its own model',len({x['model'] for x in main})==1 and len(main)>=2,main)
out,got=ask('GO-NOW','--disallowedTools','Agent'); ok('no rule where no helper can start',bool(got) and not any(x['rule'] for x in got),got)
out,_=ask('/auto-pick off'); ok('off says so','Auto-pick is off' in out,out[-400:])
_,got=ask('GO-NOW'); ok('off lasts into the next chat',bool(got) and not any(x['rule'] for x in got),got)
ask('/auto-pick on'); _,got=ask('GO-NOW'); ok('on brings it back',any(x['rule'] for x in got),got)
if '-v' in sys.argv: print('helper efforts',[x['effort'] for x in kid],'helper carries rule',[x['rule'] for x in kid])
web.shutdown(); shutil.rmtree(home); sys.exit(1 if bad else 0)
