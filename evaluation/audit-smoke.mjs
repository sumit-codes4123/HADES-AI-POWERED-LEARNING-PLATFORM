import {localCoach,localPlan} from '../services/local-model.mjs';
import {validatePlan} from '../services/plans.ts';
import {writeFile} from 'node:fs/promises';
const config={ollamaUrl:process.env.OLLAMA_URL||'http://127.0.0.1:11434'};
const profile={experienceLevel:'Beginner',knownSkills:['SQL'],learningPreferences:{weeklyHours:5,format:[],pace:'Steady'}};
const report={kind:'Actual local-model smoke checks; not a general accuracy score',results:[]};
const planOnly=process.argv.includes('--plan-only');
const output=new URL(planOnly?'./audit-roadmap-recheck.json':'./audit-smoke-results.json',import.meta.url);
const goal={title:'Build reliable data pipelines',targetRole:'Data Engineer',timeframeWeeks:4};
try{
 const start=performance.now();
 const plan=await localPlan(config,{goal,profile},value=>validatePlan({...value,source:'ai'}));
 report.results.push({check:'four-week-plan',seconds:(performance.now()-start)/1000,plan});
}catch(error){report.results.push({check:'four-week-plan',error:error.message});}
await writeFile(output,JSON.stringify(report,null,2));
const nodes=Array.from({length:28},(_,i)=>({id:'topic-'+i,title:i===0?'SQL Foundations':i===27?'Incremental Data Loads':'Earlier subject '+i,summary:i===27?'Use a watermark to load only changed records.':'Learn the subject.',prerequisites:i===27?['topic-0']:[],minutes:60}));
if(!planOnly)try{
 const start=performance.now();const answer=await localCoach(config,{goal,profile,plan:{phases:[{title:'Learning',nodes}]},node:nodes[27],progress:{'topic-0':'done'},resources:[],history:[],message:'Explain this selected topic and its prerequisite briefly.'});
 report.results.push({check:'selected-topic-after-position-24',seconds:(performance.now()-start)/1000,answer});
}catch(error){report.results.push({check:'selected-topic-after-position-24',error:error.message});}
await writeFile(output,JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
