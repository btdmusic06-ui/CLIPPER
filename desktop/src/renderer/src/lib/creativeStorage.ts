import type { DesignDocument } from './creativeDesign';
const DB_NAME='clipex-creative-local-v1', STORE='designs';
type Row={key:string;owner:string;doc:DesignDocument};
function requireOwner(owner:string):void {if(!/^[a-f0-9]{64}$/.test(owner))throw new Error('Persistent design storage requires an authenticated workspace.');}
function database():Promise<IDBDatabase> {
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(DB_NAME,1);
  request.onupgradeneeded=()=>{const store=request.result.createObjectStore(STORE,{keyPath:'key'});store.createIndex('by_owner','owner',{unique:false});};
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error('Local design storage unavailable.'));
 });
}
function operation<T>(db:IDBDatabase,mode:IDBTransactionMode,run:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),request=run(tx.objectStore(STORE));
  tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error||request.error);tx.onabort=()=>reject(tx.error||new Error('Local storage transaction aborted.'));
 });
}
export async function listLocalDesigns(owner:string):Promise<DesignDocument[]>{
 requireOwner(owner);const db=await database();
 try {const rows=await operation<Row[]>(db,'readonly',s=>s.index('by_owner').getAll(IDBKeyRange.only(owner)));
  return rows.filter(r=>r.owner===owner&&r.key===owner+':'+r.doc?.id&&r.doc?.version===1).map(r=>r.doc).sort((a,b)=>b.updatedAt-a.updatedAt);
 }finally{db.close();}
}
export async function saveLocalDesign(owner:string,doc:DesignDocument):Promise<void>{
 requireOwner(owner);const db=await database();try{await operation(db,'readwrite',s=>s.put({key:owner+':'+doc.id,owner,doc} satisfies Row));}finally{db.close();}
}
export async function deleteLocalDesign(owner:string,id:string):Promise<void>{
 requireOwner(owner);const db=await database();
 try{await operation(db,'readwrite',s=>s.delete(owner+':'+id));}finally{db.close();}
}
