import fs from 'node:fs';
import path from 'node:path';
import {hash} from './core.js';
import {writeJson} from './local-workflow.js';
function main():void {
 const [command,dir,id,decision,reviewer]=process.argv.slice(2);
 if(!dir || !['decide','export'].includes(command))throw Error('Usage: node dist/review.js decide RUN CLAIM_ID approved|rejected REVIEWER  OR  export RUN');
 const read=(f:string)=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
 const graph=read('knowledge-graph.json'),review=read('review.json');
 if(hash(JSON.stringify({nodes:graph.nodes,evidence:graph.evidence}))!==review.snapshotHash)throw Error('Snapshot changed; review is invalid');
 const challengeFile=path.join(dir,'challenges.json');
 if(!review.challengeHash || !fs.existsSync(challengeFile) || hash(fs.readFileSync(challengeFile,'utf8'))!==review.challengeHash)throw Error('Challenge results missing or changed; review is invalid. Run a new analysis.');
 const challenges=read('challenges.json');
 const assessment=(claimId:string)=>{const found=Array.isArray(challenges.challenges)?challenges.challenges.filter((x:any)=>x.claimId===claimId):[];return found.length===1?found[0].assessment:'missing';};
 if(command==='decide'){
  if(!['approved','rejected'].includes(decision)||!reviewer?.trim())throw Error('Decision and reviewer are required');
  const entry=review.claims.find((x:any)=>x.id===id);if(!entry)throw Error('Claim not found');
  if(decision==='approved' && assessment(id)!=='supported')throw Error(`Cannot approve: challenge assessment is ${assessment(id)}; only supported claims may be approved`);
  entry.status=decision;entry.reviewer=reviewer;entry.reviewedAt=new Date().toISOString();
  review.status=review.claims.every((x:any)=>x.status!=='pending')?'reviewed':'in_review';
  review.publication='blocked';writeJson(path.join(dir,'review.json'),review);
  console.log(`Recorded ${decision} for ${id}.`);return;
 }
 const approved=new Set(review.claims.filter((x:any)=>x.status==='approved').map((x:any)=>x.id));
 if(!approved.size)throw Error('No approved claims to export');
 for(const claimId of approved)if(assessment(String(claimId))!=='supported')throw Error(`Cannot export ${claimId}: challenge assessment is ${assessment(String(claimId))}`);
 const output={version:1,createdAt:new Date().toISOString(),snapshotHash:review.snapshotHash,claims:graph.nodes.filter((n:any)=>approved.has(n.id)).map((n:any)=>({...n,challenge:challenges.challenges.find((x:any)=>x.claimId===n.id)})),note:'Human-reviewed local handoff; no publication has occurred.'};
 const exportDir=path.join(dir,'exports');fs.mkdirSync(exportDir,{recursive:true});const file=path.join(fs.mkdtempSync(path.join(exportDir,'export-')),'approved.json');writeJson(file,output);console.log(`Approved handoff written to ${file}`);
}
try{main();}catch(e){console.error(e instanceof Error?e.message:String(e));process.exitCode=1;}
