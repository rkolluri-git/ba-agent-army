import fs from 'node:fs';
import path from 'node:path';
import {claimId, hash, type Claim, type Evidence} from './core.js';

export type CacheEntry = {key:string; evidenceId:string; claims:Claim[]};
export type Task = {id:string; role:string; status:'pending'|'running'|'complete'|'failed'|'reused'; detail?:string};
export function evidenceKey(e:Evidence, settings:string):string {
  // The baseline commit is metadata, not part of the identity of unchanged source.
  const source=e.kind==='code'?e.source.replace(/^[0-9a-f]{40,64}:/,''):e.source;
  return hash(JSON.stringify([e.kind,source,e.content,settings]));
}
export function readBaseline(root:string, name?:string):{cache:CacheEntry[];claims:Claim[];evidence:{id:string;kind:string;source:string;fingerprint?:string}[]} {
  if(!name)return {cache:[],claims:[],evidence:[]};
  if(!/^run-[A-Za-z0-9]+$/.test(name))throw Error('previousRun must be a run directory name');
  const dir=path.join(root,name);
  if(fs.lstatSync(dir).isSymbolicLink() || !fs.realpathSync(dir).startsWith(fs.realpathSync(root)+path.sep))throw Error('Invalid previous run');
  const read=(f:string)=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
  return {cache:read('cache.json'),claims:read('claims.json'),evidence:read('evidence.json')};
}
export function writeJson(file:string,value:unknown):void {
  const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value,null,2)+'\n',{mode:0o600});fs.renameSync(tmp,file);
}
export function writeReports(out:string, claims:Claim[], evidence:Evidence[], previous:ReturnType<typeof readBaseline>, tasks:Task[], warnings:string[], calls:number, budget?:unknown):void {
  const metadata=evidence.map(({content,...e})=>({...e,fingerprint:evidenceKey({...e,content},'')}));
  writeJson(path.join(out,'evidence.json'),metadata);
  const nodes=claims.map(c=>({id:claimId(c),area:c.area,kind:c.kind,statement:c.statement,certainty:c.certainty,evidence:c.evidence}));
  writeJson(path.join(out,'knowledge-graph.json'),{version:1,nodes,evidence:metadata,edges:nodes.flatMap(n=>n.evidence.map(id=>({from:n.id,to:id,type:'supported-by'})))});
  const before=new Map(previous.claims.map(c=>[claimId(c),c])), after=new Map(claims.map(c=>[claimId(c),c]));
  const added=nodes.filter(n=>!before.has(n.id)),removed=[...before].filter(([id])=>!after.has(id)).map(([id,c])=>({id,area:c.area,statement:c.statement}));
  const changed=nodes.filter(n=>before.has(n.id)&&JSON.stringify(before.get(n.id))!==JSON.stringify(after.get(n.id)));
  const currentIds=new Set(metadata.map(e=>e.fingerprint)),oldIds=new Set(previous.evidence.map(e=>e.fingerprint));
  const changedSources=[...metadata.filter(e=>!oldIds.has(e.fingerprint)).map(e=>e.source),...previous.evidence.filter(e=>!currentIds.has(e.fingerprint!)).map(e=>e.source)];
  const impacts={baseline:previous.evidence.length>0,added,removed,changed,changedSources:[...new Set(changedSources)],affectedAreas:[...new Set([...added,...removed,...changed].map(x=>x.area))],limitations:'Draft candidates from evidence and claim differences; removals can reflect incomplete coverage or analysis failures. Verify before action.'};
  writeJson(path.join(out,'impact-report.json'),impacts);
  const line=(s:string)=>s.replace(/[\r\n]+/g,' ').replace(/[<>]/g,'');
  fs.writeFileSync(path.join(out,'IMPACT.md'),`# Draft change impact\n\n${impacts.limitations}\n\nAdded: ${added.length}; removed: ${removed.length}; changed: ${changed.length}.\n\n## Affected areas\n${impacts.affectedAreas.map(a=>'- '+line(a)).join('\n')||'- None detected'}\n\n## Candidate changes\n${[...added.map(x=>`- Added: ${line(x.area)} — ${line(x.statement)}`),...removed.map(x=>`- Removed: ${line(x.area)} — ${line(x.statement)}`),...changed.map(x=>`- Changed evidence/certainty: ${line(x.area)} — ${line(x.statement)}`)].join('\n')||'- None detected'}\n`);
  const history=nodes.filter(n=>['bug','fix','risk'].includes(n.kind));
  writeJson(path.join(out,'defect-memory.json'),{status:'draft',limitations:'Historical claims are unverified and do not prove a fix was released or effective.',claims:history});
  const challengeFile=path.join(out,'challenges.json');
  const challengeHash=fs.existsSync(challengeFile)?hash(fs.readFileSync(challengeFile,'utf8')):null;
  writeJson(path.join(out,'review.json'),{version:2,status:'draft',snapshotHash:hash(JSON.stringify({nodes,evidence:metadata})),challengeHash,claims:nodes.map(n=>({id:n.id,status:'pending'})),publication:'blocked'});
  writeJson(path.join(out,'run.json'),{version:1,completedAt:new Date().toISOString(),status:tasks.some(t=>t.status==='failed'||t.status==='pending')?'partial':'complete',modelCalls:calls,budget,tasks,warnings});
}
