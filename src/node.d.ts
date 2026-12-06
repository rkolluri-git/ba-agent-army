declare module 'node:fs' { const fs:any; export default fs; }
declare module 'node:path' { const path:any; export default path; }
declare module 'node:child_process' { export function execFileSync(...args:any[]):string; }
declare module 'node:crypto' { export function createHash(...args:any[]):any; }
declare const process:any;
