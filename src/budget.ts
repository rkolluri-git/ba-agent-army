export type Stage = 'extraction'|'gap'|'challenge';
export function allocateCalls(total:number):Record<Stage,number> {
 const extraction=Math.floor(total*0.6),gap=Math.floor(total*0.15);
 return {extraction,gap,challenge:total-extraction-gap};
}
