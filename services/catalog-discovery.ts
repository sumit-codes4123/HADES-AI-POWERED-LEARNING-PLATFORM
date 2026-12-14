import { createHash } from 'node:crypto';
import type { Database } from './support.ts';
import type { Resource } from './catalog-content.ts';

type Exercise = Resource & { exercise: string[] };
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export function topicTerms(topic: string) {
  const generic = new Set(['the','and','for','with','using','intro','introduction','basics','advanced','fundamentals','overview','understanding','getting','started','core','concept','concepts']);
  const words = topic.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? [];
  return [...new Set(words.filter(word => !generic.has(word)).map(word => word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0,-1) : word))];
}

export function relevant(topic: string, text: string) {
  const words = topicTerms(topic);
  const candidates = new Set(topicTerms(text));
  if (words.includes('network') && !candidates.has('network') && !candidates.has('networking')) return false;
  if (words.includes('access') && words.includes('list') && !candidates.has('list') && !candidates.has('acl')) return false;
  return words.length > 0 && words.filter(word => candidates.has(word)).length >= Math.ceil(words.length * 0.6);
}

// Compact search phrases keep provider titles independent of long roadmap prose.
export function searchPhrases(topic: string) {
  const clean = topic.replace(/\([^)]*\)/g,' ').replace(/\b(understanding|configuring|building|build|basic|using|implementing|introduction to|hands-on|practice|project|lab|tutorial)\b/gi,' ').replace(/\s+/g,' ').trim();
  const parts = clean.split(/[,;:–—]|\s+(?:and|with|via|using|for|to|&)\s+/i)
    .map(x=>x.trim().split(/\s+/).slice(0,5).join(' ')).filter(x=>x.length>2 && topicTerms(x).length);
  const specific = [...topic.matchAll(/\b(?:OSI model|IP addressing|subnetting|IPsec|TLS|Wireshark|access control lists?|network monitoring|VLANs?|TCP\/IP|network topology)\b/gi)].map(m=>m[0]);
  if (/access control lists?/i.test(topic)) specific.unshift('Cisco access control lists');
  if (/\bsecure network\b/i.test(topic)) specific.unshift('network security design');
  const example=topic.match(/\(e\.g\.,?\s*([A-Z][a-zA-Z0-9.+#-]{2,})\)/)?.[1];
  if (example) specific.push(example);
  const phrases=[...specific,...parts,clean.split(' ').slice(0,5).join(' ') || topic,topicTerms(clean).slice(0,3).join(' ')];
  return [...new Set(phrases.map(x=>x.replace(/^the /i,'').toLowerCase()))].filter(Boolean);
}

const guides: [RegExp,string,string,string][] = [
  [/\bosi\b/i,'IBM','The OSI model','https://www.ibm.com/think/topics/osi-model'],
  [/topolog|network architecture/i,'IBM','Network topology','https://www.ibm.com/think/topics/network-topology'],
  [/subnet|ip address|vlan/i,'Cisco','IP addresses and unique subnets','https://www.cisco.com/c/en/us/support/docs/ip/routing-information-protocol-rip/13788-3.html'],
  [/subnet|ip address|secure network/i,'RFC Editor','Private address allocation (RFC 1918)','https://www.rfc-editor.org/rfc/rfc1918.html'],
  [/ipsec/i,'RFC Editor','Security architecture for IP (RFC 4301)','https://www.rfc-editor.org/rfc/rfc4301.html'],
  [/\bTLS\b/i,'RFC Editor','TLS 1.3 (RFC 8446)','https://www.rfc-editor.org/rfc/rfc8446.html'],
  [/\bACLs?\b|access control list/i,'Cisco','IP access lists','https://www.cisco.com/c/en/us/support/docs/security/ios-firewall/23602-confaccesslists.html'],
  [/wireshark/i,'Wireshark','Wireshark user guide','https://www.wireshark.org/docs/wsug_html_chunked/'],
  [/network monitoring/i,'IBM','Network monitoring','https://www.ibm.com/think/topics/network-monitoring'],
  [/secure network|network security|access control lists?/i,'IBM','Network security','https://www.ibm.com/think/topics/network-security']
];

async function discoverReading(topic:string, language:string) {
  const readings = new Map<string,Resource>();
  function add(provider:string,title:string,url:string,type='Documentation') {
    readings.set(url,{id:'custom-'+digest(url),title,provider,format:'article',type,
      duration:'Self-paced',difficulty:'Unspecified',url,whyRecommended:'Reference for '+topic+'.',skillsCovered:[topic]});
  }
  for (const [pattern,provider,title,url] of guides) if(pattern.test(topic)) add(provider,title,url);
  const signal=AbortSignal.timeout(4500);
  const phrases=searchPhrases(topic).slice(0,2);
  async function search(query:string, provider:string, origin:string, path:string) {
    const response=await fetch(origin+path,{signal,redirect:'error',headers:{'User-Agent':'HADES-Learning/1.0'}});
    if(!response.ok) throw Error('Search unavailable');
    const data=await response.json();
    const items=data.results ?? data.documents ?? data.query?.search ?? [];
    let count=0;
    for (const item of items) {
      if(typeof item.title!=='string'||!relevant(query,item.title)||/disambiguation/i.test(item.title)) continue;
      const raw=provider==='Wikipedia'?'/wiki/'+encodeURIComponent(item.title.replaceAll(' ','_')):item.url ?? item.mdn_url;
      if(typeof raw!=='string') continue;
      const link=URL.parse(raw,origin);
      if(link?.origin!==origin||link.username||link.password||/\/answers\//i.test(link.pathname)) continue;
      link.hash='';
      add(provider,item.title,link.href,provider==='Wikipedia'?'Encyclopedia':'Documentation');
      if(++count>=2)break;
    }
  }
  const requests=phrases.flatMap(phrase=>{
    const q=encodeURIComponent(phrase);
    const jobs=[
      search(phrase,'Microsoft Learn','https://learn.microsoft.com','/api/search?locale='+(language==='en'?'en-us':language)+'&$top=10&search='+q),
      search(phrase,'Wikipedia','https://en.wikipedia.org','/w/api.php?action=query&list=search&format=json&srlimit=6&srsearch='+q)
    ];
    if(/\b(web|css|html|javascript|http|browser|react|dom|api|typescript)\b/i.test(topic))
      jobs.push(search(phrase,'MDN','https://developer.mozilla.org','/api/v1/search?locale=en-US&q='+q));
    return jobs;
  });
  const settled=await Promise.allSettled(requests);
  const resources=[...readings.values()].sort((a,b)=>Number(a.provider==='Wikipedia')-Number(b.provider==='Wikipedia')).slice(0,7);
  return {resources,retry:!resources.length||settled.some(r=>r.status==='rejected')};
}

export function exerciseSteps(topic:string,outcome:string) {
  const focus=searchPhrases(topic)[0];
  const tasks: [RegExp,string,string][] = [
    [/\bOSI\b/i,'Draw all seven OSI layers. Place a browser request, IP packet and Ethernet frame next to their layers.','Compare a disconnected cable and a wrong IP address. Identify which layer you would check first for each and why.'],
    [/subnet|ip addressing/i,'Sketch two imaginary office departments. Give each its own non-overlapping private subnet and label the gateways.','Choose a pair of addresses in one subnet and a pair in different subnets. Explain which pair needs a router.'],
    [/ipsec|\btls\b/i,'Make a table comparing TLS and IPsec by layer, protected traffic and endpoints.','Compare a browser session and an office VPN. Explain which protection fits each and what remains outside its scope.'],
    [/access control lists?|\bacls?\b/i,'Draw a fictional guest and staff network. Write down who should have access to a shared printer.','Trace one allowed and one denied request on paper. Explain the rule that determines each outcome.'],
    [/network monitoring|wireshark/i,'Draw a sample latency chart with five readings of 10, 12, 11, 90 and 10 ms. Label the baseline and spike.','Compare a single spike with sustained delay. Write down what further evidence you would need before drawing conclusions.'],
    [/secure network|network security/i,'Sketch a small office with separate guest and staff zones. Mark devices and permitted connections.','Trace a staff print job and a guest internet request. Explain why each path fits the access policy.']
  ];
  const task=tasks.find(([pattern])=>pattern.test(topic));
  if(task) return ['Goal — '+(outcome || topic),'Create — '+task[1],'Try — '+task[2],
    'Check — Verify both explanations against a linked reference. Fix any mismatch.',
    'Finish — Keep your work in your notes and mark complete when you can justify both answers. HADES saves progress only.'];
  return [
    'Goal — '+(outcome || 'Explain '+focus+' through a real example.'),
    'Create — In your notebook, draw a three-step diagram for '+focus+'. Name the input, what happens, and the result.',
    'Try — Pick one example. Predict the result, work through each step, then change one input and record what changes.',
    'Check — Compare both results with a reading or video. Correct one mistake or explain why the result matches.',
    'Finish — Keep the diagram and a two-sentence explanation in your notes. Mark complete when you can explain both cases without help. Only your progress is saved here.'
  ];
}

export async function customMaterials(db: Database, topic: string, outcome: string, language: string, level: string, matches: Resource[]) {
  const materials = matches.filter(item => relevant(topic, [item.title, ...item.skillsCovered].join(' ')));
  const key = digest(JSON.stringify(['discovery-v4',topic, outcome, language, level]));
  const cached = await db.query<{resources: Resource[]}>('SELECT resources FROM catalog.discovery WHERE id=$1 AND refresh_at>now()', [key]);
  if (cached.rows.length) return [...materials, ...cached.rows[0].resources];
  let extra: Resource[] = [];
  let retry = false;
  const found=await discoverReading(topic,language);
  extra=found.resources.filter(r=>!materials.some(m=>m.url===r.url));
  retry=found.retry;
  if (!materials.some(item => item.format === 'interactive')) {
    const exercise: Exercise = { id: 'custom-' + digest(JSON.stringify([topic,outcome,language,level])), title: topic + ' practice', provider: 'HADES', format: 'interactive',
      type: 'Guided exercise', duration: 'Self-paced', difficulty: level || 'Unspecified', url: '',
      skillsCovered: [topic], whyRecommended: 'Work through two examples in a notebook or notes app, then check the results.',
      exercise: exerciseSteps(topic,outcome) };
    extra.push(exercise);
  }
  for (const item of extra) await db.query('INSERT INTO catalog.discovered_resources VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET resource=excluded.resource', [item.id, JSON.stringify(item)]);
  await db.query('INSERT INTO catalog.discovery VALUES ($1,$2,now()+$3::interval) ON CONFLICT (id) DO UPDATE SET resources=excluded.resources,refresh_at=excluded.refresh_at',
    [key, JSON.stringify(extra), retry ? '5 minutes' : '24 hours']);
  return [...materials, ...extra];
}

