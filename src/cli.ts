import fs from 'node:fs';
import path from 'node:path';
import {collect, Model, validateClaims, validateGaps, writeKnowledge, mergeClaims, claimId, type Config, type Claim, type Gap} from './core.js';
import {resolveRoles} from './roles.js';
import {checkEndpoint} from './security.js';

function validateConfig(c: Config): void {
  if (!c.repo || !c.documents || !c.output) throw Error('repo, documents and output required');
  for (const [name, value, max] of [['maxFiles',c.maxFiles,100000],['maxCommits',c.maxCommits,100000],['maxCalls',c.maxCalls,100000],['chunkChars',c.chunkChars,10000],['batchSize',c.batchSize,10]] as const) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 1 || value > max)) throw Error(`Invalid ${name}`);
  }
  if (c.allowedEndpoints !== undefined && (!Array.isArray(c.allowedEndpoints) || !c.allowedEndpoints.every(x => typeof x === 'string'))) throw Error('allowedEndpoints must be an array of URLs');
  checkEndpoint(c.endpoint ?? 'http://localhost:11434/v1/chat/completions', c.allowedEndpoints);
  resolveRoles(c.roles);
}

function outputLocation(c: Config): string {
  const out = path.resolve(c.output);
  // Resolve existing ancestors so symlinks cannot conceal an output nested in an input.
  let ancestor = out;
  while (!fs.existsSync(ancestor)) ancestor = path.dirname(ancestor);
  const resolved = path.resolve(fs.realpathSync(ancestor), path.relative(ancestor,out));
  for (const source of [c.repo,c.documents]) {
    const root=fs.realpathSync(source);
    if (resolved===root || resolved.startsWith(root+path.sep) || root.startsWith(resolved+path.sep)) throw Error('Output and inputs must be separate directories');
  }
  return resolved;
}

async function main(): Promise<void> {
  const file=process.argv[2];
  if (!file) throw Error('Usage: npm start -- config.json [--inventory]');
  const c:Config=JSON.parse(fs.readFileSync(file,'utf8'));
  validateConfig(c);
  const root=outputLocation(c);
  const {evidence,warnings,commit}=collect(c);
  if(process.argv.includes('--inventory')) {
    console.log(JSON.stringify({commit,warnings,evidence:evidence.map(({content,...e})=>e)},null,2));
    return;
  }
  const model=new Model(c), roles=resolveRoles(c.roles), claims:Claim[]=[];
  let stopped=false;
  for(const kind of ['document','code','history'] as const) {
    const items=evidence.filter(e=>e.kind===kind), size=c.batchSize??1;
    for(let i=0;i<items.length;i+=size) {
      const batch=items.slice(i,i+size);
      try {
        const raw=await model.ask(roles[kind]+' Use functional area names from the suggested taxonomy where appropriate. Return objects with area, kind (requirement, behavior, rule, comment, bug, fix, decision, risk, question), statement, evidence (array of IDs), certainty (observed, inferred, historical, uncertain).',{areas:c.areas??[],evidence:batch});
        claims.push(...validateClaims(raw,new Set(batch.map(e=>e.id)),warnings));
      } catch (error) {
        const message=error instanceof Error?error.message:String(error);
        warnings.push(`Analysis incomplete: ${kind} batch ${i+1}: ${message}`);
        if(message==='Model call budget exceeded') {stopped=true;break;}
      }
    }
    if(stopped)break;
  }
  const unique=mergeClaims(claims), gaps:Gap[]=[];
  if(!stopped) for(const area of new Set(unique.map(x=>x.area))) {
    const subset=unique.filter(x=>x.area===area);
    if(subset.length>30) {warnings.push('Gap analysis skipped for oversized area '+area);continue;}
    try {
      const raw=await model.ask(roles.gap,subset.map(x=>({...x,id:claimId(x),sources:x.evidence.map(id=>evidence.find(e=>e.id===id)?.kind)})));
      gaps.push(...validateGaps(raw,subset));
    } catch(error) {
      const message=error instanceof Error?error.message:String(error);
      warnings.push(`Gap analysis incomplete for ${area}: ${message}`);
      if(message==='Model call budget exceeded') break;
    }
  }
  // Each run has its own folder; existing and reviewed files are never replaced.
  fs.mkdirSync(root,{recursive:true});
  const out=fs.mkdtempSync(path.join(root,'run-'));
  writeKnowledge(out,unique,gaps,evidence,warnings,commit);
  console.log(`Draft knowledge written to ${out}; model calls: ${model.calls}; warnings: ${warnings.length}`);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
