import {copyFile,cp,mkdir,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=join(root,'dist');
await rm(output,{recursive:true,force:true});
await mkdir(join(output,'brand'),{recursive:true});
await copyFile(join(root,'src','dashboard.html'),join(output,'index.html'));
await cp(join(root,'public'),join(output,'brand'),{recursive:true});
console.log('Hosted dashboard built at '+output);
