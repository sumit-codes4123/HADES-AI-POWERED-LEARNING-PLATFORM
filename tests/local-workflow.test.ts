import { scheduleStages } from '../frontend/src/context/workspaceSelectors.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { localPlan, localCoach, coachContext, coachIntent } from '../services/local-model.mjs';
import { pythonSyntaxIssue } from '../services/coach-code.mjs';

test('Coach retrieves a selected late topic, its prerequisites, profile and follow-up history without IDs',()=>{
  const nodes=Array.from({length:30},(_,i)=>({id:'n'+i,title:'Subject '+i,summary:'Topic summary',prerequisites:i?['n'+(i-1)]:[]}));
  const ctx=coachContext({message:'Explain this with an example',node:nodes[29],profile:{experienceLevel:'Beginner',knownSkills:['SQL']},goal:{title:'Custom course'},plan:{phases:[{nodes}]},progress:{n28:'done'},resources:[],history:[{sender:'user',content:'Prior question'}]});
  assert.ok(ctx.topics.some(n=>n.title==='Subject 29'));
  assert.ok(ctx.topics.some(n=>n.title==='Subject 28'));
  assert.equal(ctx.selected.title,'Subject 29');
  assert.equal(ctx.learner.experienceLevel,'Beginner');
  assert.equal(ctx.history.length,1);
  assert.ok(!JSON.stringify(ctx).includes('"n29"'));
});

test('Weekly generation repairs duplicate topics and preserves supplied stage boundaries',async t=>{
  let calls=0;
  const server=createServer(async(req,res)=>{
    for await(const chunk of req){}
    const weeks=Array.from({length:4},(_,i)=>({stage:i<2?'Foundations':'Application',topic:'Topic '+(calls===0&&i===1?0:i),application:'Applied '+i,minutes:60,outcome:'Deliverable '+i}));
    calls++;
    res.end(JSON.stringify({done:true,message:{content:JSON.stringify({weeks})}}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
  const plan=await localPlan({ollamaUrl:'http://127.0.0.1:'+server.address().port},{goal:{title:'Test course',timeframeWeeks:4}},v=>v);
  const scheduled=scheduleStages(plan.phases,4).flatMap(stage=>stage.weeks);
  assert.deepEqual(scheduled.map(w=>[w.week,w.tasks.length,w.tasks.reduce((sum,t)=>sum+t.minutes,0)]),[[1,2,60],[2,2,60],[3,2,60],[4,2,60]]);
  assert.equal(calls,2);assert.equal(plan.phases.length,2);assert.equal(plan.phases[1].nodes.length,4);
  assert.deepEqual(plan.phases[1].nodes[0].prerequisites,['week-2-application']);
  await assert.rejects(localPlan({}, {goal:{timeframeWeeks:25}},v=>v),/1–24 weeks/);
});

test('Truncated non-streaming Coach output is never treated as a complete answer',async t=>{
  const server=createServer(async(req,res)=>{for await(const chunk of req){}res.end(JSON.stringify({done:true,done_reason:'length',message:{content:'Incomplete'}}));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
  await assert.rejects(localCoach({ollamaUrl:'http://127.0.0.1:'+server.address().port},{message:'Teach pandas',goal:{},plan:null,progress:{},resources:[],history:[]}),/truncated/);
});

test('Python examples are parsed without executing generated code',()=>{
  assert.match(pythonSyntaxIssue('```python\nresult2 = add None\n```'),/Invalid Python/);
  assert.equal(pythonSyntaxIssue('```python\nresult2 = add_item("banana")\n```'),'');
});

test('A teaching example does not retrieve exam or platform navigation context',async t=>{
  const server=createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    const input=JSON.parse(JSON.parse(body).messages[1].content);
    assert.deepEqual(input.platform,[]);
    assert.equal(input.topics,undefined);
    res.end(JSON.stringify({done:true,message:{content:'Use groupby to aggregate rows.'}}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
  await localCoach({ollamaUrl:'http://127.0.0.1:'+server.address().port},{message:'Explain pandas groupby with one short Python example.',goal:{},plan:null,progress:{},resources:[],history:[]});
});

test('Coach repairs invalid Python once before returning a saved answer',async t=>{
  let calls=0;
  const server=createServer(async(req,res)=>{
    for await(const chunk of req){}
    const content=++calls===1?'```python\nresult2 = add None\n```':'```python\nresult2 = add_item("banana")\n```';
    res.end(JSON.stringify({done:true,message:{content}}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
  const answer=await localCoach({ollamaUrl:'http://127.0.0.1:'+server.address().port},{message:'Explain Python',goal:{},progress:{},resources:[],history:[],plan:null});
  assert.equal(calls,2);assert.equal(pythonSyntaxIssue(answer.reply),'');
});

test('Coach streams text before completion and rejects a broken stream', async t => {
  let broken=false;
  const server=createServer(async(req,res)=>{
    for await(const chunk of req) {}
    res.setHeader('Content-Type','application/x-ndjson');
    res.write(JSON.stringify({message:{content:'Pandas groups rows. '}})+'\n');
    await new Promise(resolve=>setTimeout(resolve,30));
    res.end(broken?'':JSON.stringify({done:true,message:{content:'Use groupby.'}})+'\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
  const config={ollamaUrl:'http://127.0.0.1:'+server.address().port};
  const input={message:'Teach pandas',goal:{},progress:{},resources:[],history:[],plan:null};
  const updates=[];
  const reply=await localCoach(config,input,undefined,text=>updates.push(text));
  assert.equal(updates[0],'Pandas groups rows.');
  assert.equal(reply.reply,'Pandas groups rows. Use groupby.');
  broken=true;
  await assert.rejects(localCoach(config,input,undefined,()=>{}),/interrupted/);
});

test('Coach hides internal IDs and uses a smaller local generation budget', async t => {
  const secretId = 'custom-' + 'a'.repeat(64);
  const server = createServer(async (req,res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const payload = JSON.parse(body);
    assert.ok(!payload.messages[1].content.includes(secretId));
    assert.equal(payload.options.num_ctx,4096);
    assert.equal(payload.options.num_predict,400);
    res.end(JSON.stringify({done:true,message:{content:'Use **Pandas Guide**. (ID: '+secretId+')'}}));
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const result = await localCoach({ollamaUrl:'http://127.0.0.1:'+server.address().port}, {
    message:'Teach pandas', goal:{id:secretId,title:'Data'},progress:{},
    resources:[{id:secretId,title:'Pandas Guide'}],history:[],plan:{phases:[]}
  });
  assert.ok(!result.reply.includes(secretId));
  assert.ok(!result.reply.includes('ID:'));
  assert.deepEqual(result.resourceIds,[secretId]);
});

test('local planner repairs one invalid reference and retains curriculum beyond the preferred week', async t => {
  let calls = 0;
  const node = (title, kind, prerequisites) => ({ title, kind, prerequisites, summary:title, minutes:180, optional:false });
  const server = createServer(async (req,res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    if (calls++) assert.match(input.messages[0].content,/exact earlier topic title/);
    const draft = { title:'Illustration', phases:[
      {title:'Start',nodes:[node('Perspective','topic',[])]},
      {title:'Apply',nodes:[node('Scene','project',[calls === 1 ? 'Missing' : 'Perspective'])]}
    ] };
    res.end(JSON.stringify({done:true,message:{content:JSON.stringify(draft)}}));
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const plan = await localPlan({ollamaUrl:'http://127.0.0.1:' + server.address().port},
    {goal:{targetRole:'Illustrator'},profile:{learningPreferences:{weeklyHours:1}}},v => v);
  assert.equal(calls,2);
  assert.deepEqual(plan.phases[1].nodes[0].prerequisites,[plan.phases[0].nodes[0].id]);
  assert.equal(plan.phases[1].nodes[0].minutes,180);
  assert.equal(plan.phases[1].nodes[0].optional,false);
});
test('Detailed Coach stream continues once and preserves a split Python example',async t=>{
  const requests=[];
  const server=createServer(async(req,res)=>{
    let body='';
    for await(const chunk of req)body+=chunk;
    requests.push(JSON.parse(body));
    const first=requests.length===1;
    res.end(JSON.stringify({done:true,done_reason:first?'length':'stop',
      message:{content:first?'Example:\n```python\nprint(':'42)\n```'}})+'\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const updates=[];
  const answer=await localCoach({ollamaUrl:'http://127.0.0.1:'+server.address().port},
    {message:'Explain in detail with Python',goal:{},plan:null,progress:{},resources:[],history:[]},undefined,text=>updates.push(text));
  assert.deepEqual(requests.map(r=>r.options.num_predict),[1200,800]);
  assert.equal(requests[1].messages[2].content,'Example:\n```python\nprint(');
  assert.equal(answer.reply,'Example:\n```python\nprint(42)\n```');
  assert.ok(updates.length>=2);
});

test('Complete examples avoid progress instructions while topic completion keeps them',()=>{
  const context=message=>coachContext({message,goal:{},plan:null,progress:{},resources:[],history:[]});
  assert.deepEqual(context('Give a complete runnable Python example').platform,[]);
  assert.match(context('How do I complete a topic?').platform.join(' '),/Done/);
});


test('Coach chooses teaching format without calling a classifier model',()=>{
  for(const [q,intent] of [
    ['what is subnet','definition'],['What is Python?','definition'],['TCP vs UDP','compare'],
    ['How does subnetting work?','process'],['I did not understand','simplify'],
    ['Give me two practice questions','practice'],['Explain subnetting with Python','code'],
    ['Explain with no code','explain'],['Define a list in Python','explain']
  ]) assert.equal(coachIntent(q),intent,q);
});
