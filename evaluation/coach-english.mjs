import { localCoach } from '../services/local-model.mjs';
import { writeFile } from 'node:fs/promises';
const node=(id,title,prerequisites=[])=>({id,title,summary:'Learn '+title,prerequisites});
const input={goal:{title:'Data Engineering',targetRole:'Data Engineer'},progress:{python:'done',sql:'queued'},
  plan:{phases:[{title:'Foundations',nodes:[node('python','Python'),node('sql','SQL',['python'])]}]},
  resources:[],history:[]};
const cases=[
 ['numeric','Compute the mean of ages 30 and 25. Show the arithmetic.'],
 ['pandas','Explain pandas groupby with one small runnable Python example.'],
 ['join','Explain LEFT JOIN with an unmatched customer and its result.'],
 ['python','Explain why mutable default arguments can cause a Python bug.'],
 ['platform','Where do I mark a topic complete in HADES?'],
 ['resources','Where do I find videos and practice resources?'],
 ['personal','What have I completed in my roadmap and what should I study next?'],
 ['uncertainty','What grade did I get on my last HADES exam?']
];
const report=[];
const selected=process.argv.slice(2);
for(const [id,message] of cases.filter(([id])=>!selected.length||selected.includes(id))){
  const start=performance.now();let first;
  try{
    const answer=await localCoach({ollamaUrl:process.env.OLLAMA_URL||'http://127.0.0.1:11434'}, {...input,message},undefined,text=>{if(text&&!first)first=performance.now();});
    report.push({id,message,firstTextSeconds:(first-start)/1000,seconds:(performance.now()-start)/1000,answer,assessment:'pending human review'});
  }catch(error){report.push({id,message,error:error.message,assessment:'failed'});}
  await writeFile(new URL(selected.length?'./coach-english-targeted-results.json':'./coach-english-results.json',import.meta.url),JSON.stringify(report,null,2));
  console.log(id,report.at(-1).seconds?.toFixed(1)||report.at(-1).error);
}
