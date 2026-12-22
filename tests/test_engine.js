const {guess,pick}=require('../picker/engine.js'),data=require('../models.json');let bad=0;
const t=(text,want,extra={})=>{const r=pick({...guess(text),...extra},data);const ok=r.level===want;if(!ok)bad++;console.log(ok?'ok  ':'FAIL',r.level,want,r.claude.model+' '+r.claude.effort,'|',r.chatgpt.model,r.chatgpt.effort,'|',text.slice(0,60))};
t('Translate this sentence to French',1);t('What is the capital of Peru',1);t('Fix the typo in the title',1);
t('Write an email to my landlord about the broken heater',2);t('Summarise this article for me',2);t('Add a dark mode toggle to the settings screen',2);
for(const x of['why is the sky blue','plan a birthday dinner for six','compare these two phones for me','design a birthday card','Delete the last sentence of this','explain photosynthesis for my exam'])t(x,2);t('When is the GTA 6 release date',1);t('What does this error mean',1);t('Build me a budgeting website',3);t('Write a business plan for my cafe',3);
t('Figure out why the app crashes when I rotate the phone',3);t('Research and compare the best dash cams under 300',3);t('Build me an app that tracks my water',3);
t('Check this rental contract before I sign it',3);t('Investigate why payment totals in production are wrong',4);
t('The login is still broken, find the root cause',4);t('Delete duplicate rows in the production database, it failed, still not right, investigate',5);
t('Write a birthday message',1,{goal:'save'});t('Write a birthday message',3,{goal:'best'});t('Review my contract',3,{goal:'save'});
t('Write a birthday message',4,{goal:'best',failed:true});t('Rename this file',5,{goal:'best',failed:true,costly:true});
const e=pick({...guess('Refactor this module, the tests must pass')},data);if(e.claude.effort!=='low'){bad++;console.log('FAIL effort drop',e.claude)}
// The auto-pick rule in the Claude Code mod has to name the same models as models.json.
const rule=require('fs').readFileSync(__dirname+'/../button/hooks/register.tsx','utf8').match(/const PICK = `([\s\S]*?)`\nconst/)[1];
for(const l of data.levels.filter(x=>x.id>=1&&x.id<=3)){const[m,e]=l.claude,id=data.ids[m],a=m.split(' ')[0].toLowerCase();if(!rule.includes(`${a} (${id}), ${e}`)){bad++;console.log('FAIL auto-pick rule is out of date for',m,e)}}
{const[m,e]=data.levels.find(x=>x.id===4).claude;if(!rule.includes(`Both demanding and costly: ${m.split(' ')[0].toLowerCase()}, ${e}`)){bad++;console.log('FAIL auto-pick rule is out of date for',m,e)}}
if(guess('Build me an app that tracks my water').check){bad++;console.log('FAIL build is not a check')}
for(const l of data.levels)for(const k of['claude','chatgpt','codex'])if(!(l[k][0] in data.use)){bad++;console.log('FAIL no rate',l[k][0])}
process.exit(bad?1:0);
