import ts from 'typescript';

export type Chunk = {start:number; end:number; content:string};
/** Prefer top-level TypeScript/JavaScript declarations; split oversized units on lines. */
export function chunkText(text:string, limit:number, source:string):Chunk[] {
  if (!Number.isSafeInteger(limit) || limit < 1) throw Error('Invalid chunk limit');
  if (!text) return [];
  const boundaries:number[]=[];
  if (/\.(?:[cm]?[jt]sx?)(?:#|$)/i.test(source)) {
    const file=ts.createSourceFile(source,text,ts.ScriptTarget.Latest,true, /\.tsx(?:#|$)/i.test(source)?ts.ScriptKind.TSX:/\.jsx(?:#|$)/i.test(source)?ts.ScriptKind.JSX:/\.[cm]?js(?:#|$)/i.test(source)?ts.ScriptKind.JS:ts.ScriptKind.TS);
    for(const node of file.statements) if(node.end>0)boundaries.push(node.end);
  }
  const chunks:Chunk[]=[];let start=0;
  while(start<text.length){
    const maximum=Math.min(start+limit,text.length);
    let end=maximum;
    if(maximum<text.length){
      const structural=boundaries.filter(b=>b>start && b<=maximum).pop();
      if(structural!==undefined)end=structural;
      else {const newline=text.lastIndexOf('\n',maximum-1);if(newline>=start)end=newline+1;}
    }
    chunks.push({start,end,content:text.slice(start,end)});start=end;
  }
  return chunks;
}
