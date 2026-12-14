import {openSync,writeFileSync,fsyncSync,closeSync,renameSync,readFileSync,unlinkSync,mkdirSync,existsSync,realpathSync,lstatSync} from 'node:fs';
import {dirname,resolve,sep} from 'node:path';
import {randomBytes} from 'node:crypto';

export function openRegistrationJournal(file,{allowedRoot,recover=false}={}) {
  if(!allowedRoot)throw Error('journal-root-required');
  mkdirSync(allowedRoot,{recursive:true});
  const root=realpathSync(allowedRoot),path=resolve(file);
  if(!path.startsWith(root+sep)||dirname(path)!==root||!path.endsWith('.json'))throw Error('journal-path');
  const lock=path+'.lock',nonce=randomBytes(16).toString('hex');
  const rejectLink=p=>{try{if(lstatSync(p).isSymbolicLink())throw Error('journal-symlink-rejected');}catch(e){if(e.code!=='ENOENT')throw e;}};
  rejectLink(path);rejectLink(lock);
  if(existsSync(lock)&&recover) {
    const old=JSON.parse(readFileSync(lock,'utf8'));
    if(!Number.isSafeInteger(old.pid)||old.pid<=0)throw Error('invalid-lock');
    let dead=false;try{process.kill(old.pid,0);}catch(e){if(e.code==='ESRCH')dead=true;else throw Error('lock-owner-unproven');}
    if(!dead)throw Error('journal-owned-by-live-process');
    unlinkSync(lock);
  }
  let fd;try{fd=openSync(lock,'wx',0o600);}catch{throw Error('journal-already-locked');}
  writeFileSync(fd,JSON.stringify({pid:process.pid,nonce}));fsyncSync(fd);closeSync(fd);
  let closed=false;
  return {
    load(){if(closed)throw Error('journal-closed');rejectLink(path);return existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;},
    async save(value){
      if(closed||JSON.parse(readFileSync(lock,'utf8')).nonce!==nonce)throw Error('journal-lock-lost');
      const text=JSON.stringify(value,null,2)+'\n';if(Buffer.byteLength(text)>262144)throw Error('journal-too-large');
      const temp=path+'.'+nonce+'.tmp';let output;
      try{output=openSync(temp,'wx',0o600);writeFileSync(output,text);fsyncSync(output);}finally{if(output!==undefined)closeSync(output);}
      renameSync(temp,path);
    },
    close(){if(closed)return;closed=true;if(JSON.parse(readFileSync(lock,'utf8')).nonce!==nonce)throw Error('journal-lock-lost');unlinkSync(lock);},
  };
}
