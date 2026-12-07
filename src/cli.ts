import {allocateCalls} from './budget.js';
import {SYSTEM_PROMPT, EXTRACTION_SUFFIX, EXTRACTION_SCHEMA_VERSION, CHALLENGE_PROMPT} from './prompts.js';
import {readBaseline,evidenceKey,writeJson,writeReports,type CacheEntry,type Task} from './local-workflow.js';
import fs from 'node:fs';
import path from 'node:path';
import {hash, collect, Model, validateClaims, validateGaps, writeKnowledge, mergeClaims, claimId, type Config, type Claim, type Gap} from './core.js';
import {resolveRoles} from './roles.js';
import {checkEndpoint} from './security.js';

function validateConfig(c: Config): void {
  if (!c.repo || !c.documents || !c.output) throw Error('repo, documents and output required');
  for (const [name, value, max] of [['maxFiles',c.maxFiles,100000],['maxCommits',c.maxCommits,100000],['maxCalls',c.maxCalls,100000],['chunkChars',c.chunkChars,10000],['batchSize',c.batchSize,10]] as const) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 1 || value > max)) throw Error(`Invalid ${name}`);
  }
  if (c.sourceCache !== undefined && typeof c.sourceCache !== 'boolean') throw Error('sourceCache must be a boolean');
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

function hashArea(area:string):string { return hash(area); }

async function main(): Promise<void> {
  const file=process.argv[2];
  if (!file) throw Error('Usage: npm start -- config.json [--inventory]');
  const c:Config=JSON.parse(fs.readFileSync(file,'utf8'));
  validateConfig(c);
  const root=outputLocation(c);
  const previous=readBaseline(root,c.previousRun);
  let sourceBaseline={};
  if(c.sourceCache && c.previousRun){const cacheFile=path.join(root,c.previousRun,'source-cache.json');if(fs.existsSync(cacheFile)){const saved=JSON.parse(fs.readFileSync(cacheFile,'utf8'));if(saved.version===1)sourceBaseline=saved.entries;}}
  const {evidence,warnings,commit,sourceCache,cacheHits}=collect(c,sourceBaseline);
  const total=c.maxCalls??150;
  const limits=allocateCalls(total);
  const used={extraction:0,gap:0,challenge:0};
  const estimatedExtraction=['document','code','history'].reduce((sum,kind)=>sum+Math.ceil(evidence.filter(e=>e.kind===kind).length/(c.batchSize??1)),0);
  if(process.argv.includes('--inventory')) {
    console.log(JSON.stringify({commit,warnings,budget:{total,limits,estimatedExtractionCalls:estimatedExtraction,note:'Gap and challenge calls depend on extracted claims; reuse may reduce extraction calls.'},evidence:evidence.map(e=>({id:e.id,kind:e.kind,source:e.source}))},null,2));
    return;
  }
  fs.mkdirSync(root,{recursive:true});
  const out=fs.mkdtempSync(path.join(root,'run-'));
  if(c.sourceCache)writeJson(path.join(out,'source-cache.json'),{version:1,entries:sourceCache});
  const model=new Model(c), roles=resolveRoles(c.roles), claims:Claim[]=[], cache:CacheEntry[]=[], tasks:Task[]=[];
  const settings=JSON.stringify({roles,areas:c.areas??[],model:c.model??'qwen2.5-coder:7b',endpoint:c.endpoint??'http://localhost:11434/v1/chat/completions',chunkChars:c.chunkChars??3000,systemPrompt:SYSTEM_PROMPT,extractionSuffix:EXTRACTION_SUFFIX,extractionSchemaVersion:EXTRACTION_SCHEMA_VERSION,chunkerVersion:1,redactionVersion:2});
  const ask=async(stage:keyof typeof used,instruction:string,data:unknown)=>{if(used[stage]>=limits[stage])throw Error('Stage call budget exceeded');used[stage]++;return model.ask(instruction,data);};
  if(estimatedExtraction>limits.extraction)warnings.push(`Extraction may need ${estimatedExtraction} calls before reuse, exceeding its ${limits.extraction}-call allocation; output may be incomplete.`);
  const checkpoint=()=>{writeJson(path.join(out,'checkpoint.json'),{version:1,commit,claims,cache,tasks,warnings,modelCalls:model.calls,sourceCacheHits:cacheHits});};
  checkpoint();
  let stopped=false;
  for(const kind of ['document','code','history'] as const) {
    const items=evidence.filter(e=>e.kind===kind), size=c.batchSize??1;
    for(let i=0;i<items.length;i+=size) {
      const batch=items.slice(i,i+size);
      const task:Task={id:`${kind}-${i+1}`,role:kind,status:'pending'};tasks.push(task);checkpoint();
      const key=batch.length===1?evidenceKey(batch[0],settings):'';
      const cached=key?previous.cache.find(x=>x.key===key):undefined;
      if(cached){const reused=cached.claims.map(claim=>({...claim,evidence:claim.evidence.map(id=>id===cached.evidenceId?batch[0].id:id)}));claims.push(...reused);cache.push({key,evidenceId:batch[0].id,claims:reused});task.status='reused';checkpoint();continue;}
      try {
        task.status='running';checkpoint();
        const raw=await ask('extraction',roles[kind]+EXTRACTION_SUFFIX,{areas:c.areas??[],evidence:batch});
        const count=warnings.length;
        const accepted=validateClaims(raw,new Set(batch.map(e=>e.id)),warnings);
        claims.push(...accepted);
        if(key && warnings.length===count)cache.push({key,evidenceId:batch[0].id,claims:accepted});
        task.status=warnings.length===count?'complete':'failed';
        checkpoint();
      } catch (error) {
        const message=error instanceof Error?error.message:String(error);
        task.status='failed';task.detail=message;warnings.push(`Analysis incomplete: ${kind} batch ${i+1}: ${message}`);checkpoint();
        if(message==='Model call budget exceeded'||message==='Stage call budget exceeded') {stopped=true;break;}
      }
    }
    if(stopped)break;
  }
  const unique=mergeClaims(claims), gaps:Gap[]=[];
  for(const area of new Set(unique.map(x=>x.area))) {
    const subset=unique.filter(x=>x.area===area);
    if(subset.length>30) {warnings.push('Gap analysis skipped for oversized area '+area);continue;}
    const task:Task={id:`gap-${hashArea(area)}`,role:'gap',status:'running'};tasks.push(task);checkpoint();
    try {
      const raw=await ask('gap',roles.gap,subset.map(x=>({...x,id:claimId(x),sources:x.evidence.map(id=>evidence.find(e=>e.id===id)?.kind)})));
      gaps.push(...validateGaps(raw,subset));task.status='complete';checkpoint();
    } catch(error) {
      const message=error instanceof Error?error.message:String(error);
      task.status='failed';task.detail=message;warnings.push(`Gap analysis incomplete for ${area}: ${message}`);checkpoint();
      if(message==='Model call budget exceeded'||message==='Stage call budget exceeded') break;
    }
  }
  const challenges:{claimId:string;assessment:string;reason:string}[]=[];
  for(const claim of unique) {
    const task:Task={id:`challenge-${claimId(claim)}`,role:'challenge',status:'running'};tasks.push(task);checkpoint();
    try {
      const relevant=evidence.filter(e=>claim.evidence.includes(e.id));
      const result=await ask('challenge',CHALLENGE_PROMPT,{claim,evidence:relevant});
      const item=Array.isArray(result)?result[0]:null;
      if(!item||!['supported','unsupported','uncertain'].includes(item.assessment)||typeof item.reason!=='string'||!item.reason.trim())throw Error('Invalid challenge response');
      challenges.push({claimId:claimId(claim),assessment:item.assessment,reason:item.reason});task.status='complete';
    } catch(error) {
      const message=error instanceof Error?error.message:String(error);task.status='failed';task.detail=message;
      warnings.push(`Challenge incomplete for ${claimId(claim)}: ${message}`);
      if(message==='Model call budget exceeded'||message==='Stage call budget exceeded'){checkpoint();break;}
    }
    checkpoint();
  }
  writeJson(path.join(out,'challenges.json'),{status:'draft',limitations:'Model assessments are not proof; human review remains required.',challenges});
  if(challenges.length<unique.length)warnings.push(`Challenge coverage incomplete: ${challenges.length} of ${unique.length} claims assessed; unassessed claims cannot be approved or exported.`);
  writeKnowledge(out,unique,gaps,evidence,warnings,commit);
  writeJson(path.join(out,'cache.json'),cache);
  writeReports(out,unique,evidence,previous,tasks,warnings,model.calls,{limits,used});
  console.log(`Draft knowledge written to ${out}; model calls: ${model.calls}; warnings: ${warnings.length}`);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
