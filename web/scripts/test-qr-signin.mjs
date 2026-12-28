import assert from 'node:assert/strict';
import test from 'node:test';
import qrcode from 'qrcode-generator';
import {
  QR_ORIGIN, parseChallenge, publicChallenge, parsePhoneRequest, isPairPath, isQrOrigin,
  fetchQrCapability, startQr, pollQr, cancelQr, getPhoneRequest, decidePhone,
  rememberPairReturn, takePairReturn, clearPairReturn
} from '../app/lib/qrSignIn.ts';

const id = 'a'.repeat(22), proof = 'b'.repeat(43), csrf = 'c'.repeat(64), code = '123456';
const expires = Math.floor(Date.now()/1000)+180;
const challenge = { pair_id:id, proof, code, expires_at:expires, approve_url:QR_ORIGIN+'/pair/'+id };

test('only the canonical production website offers QR sign-in',()=>{
  assert(isQrOrigin('https://clipper.chaseros.eu'));
  for(const origin of ['http://clipper.chaseros.eu','https://clipper-wheat.vercel.app','http://127.0.0.1:8000','https://clipper.chaseros.eu.evil.invalid','app://clipper'])assert(!isQrOrigin(origin));
});

test('strict QR challenge accepts only exact canonical public URL and short-lived opaque challenge', () => {
  assert.deepEqual(parseChallenge(challenge),challenge);
  assert.deepEqual(publicChallenge(challenge),{pair_id:id,code,expires_at:expires,approve_url:challenge.approve_url});
  assert(!Object.hasOwn(publicChallenge(challenge),'proof'));
  for(const candidate of [
    {...challenge,approve_url:'https://other.invalid/pair/'+id},
    {...challenge,approve_url:challenge.approve_url+'?proof='+proof},
    {...challenge,approve_url:challenge.approve_url+'#'+code},
    {...challenge,pair_id:'../login'},
    {...challenge,proof:'bad'},
    {...challenge,code:'bad'},
    {...challenge,expires_at:Math.floor(Date.now()/1000)-1}
  ]) assert.throws(()=>parseChallenge(candidate));
});
test('local QR generator creates a matrix using canonical URL without any proof or code', () => {
  const publicData=publicChallenge(challenge);
  assert(!publicData.approve_url.includes(proof));
  assert(!publicData.approve_url.includes(code));
  const qr=qrcode(0,'M');
  qr.addData(publicData.approve_url,'Byte');
  qr.make();
  assert(qr.getModuleCount()>21);
  assert(qr.isDark(0,0));
});
test('phone response exposes account, approximate device and cookie-bound CSRF only; no code or proof',()=>{
  const parsed=parsePhoneRequest({status:'pending',expires_at:expires,csrf,account:{email:'fixture@example.invalid',display_name:'Fixture'},device:'Chrome on Windows',code,proof});
  assert.equal(parsed.status,'pending');
  assert.equal(parsed.device,'Chrome on Windows');
  assert(!Object.hasOwn(parsed,'code'));
  assert(!Object.hasOwn(parsed,'proof'));
  assert.throws(()=>parsePhoneRequest({status:'pending',expires_at:expires,csrf:'test',account:{email:'a@example.invalid'}}));
  assert.deepEqual(parsePhoneRequest({status:'denied',csrf,account:{email:'fixture@example.invalid'}}),{status:'denied'});
});
test('capability false is fail-closed and all API operations are relative, same-origin, no-store',async()=>{
  const original=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async(path,options)=>{
    calls.push({path,options});
    assert(path.startsWith('/auth/qr/'));
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    const payload=path.endsWith('/capability')?{available:false}
      :path.endsWith('/start')?challenge
      :path.endsWith('/poll')?{status:'pending'}
      :path.endsWith('/cancel')?{status:'cancelled'}
      :path.endsWith('/approve')?{status:'approved'}
      :{status:'pending',expires_at:expires,csrf,account:{email:'fixture@example.invalid'},device:'Chrome on Windows'};
    return new Response(JSON.stringify(payload),{status:200,headers:{'Content-Type':'application/json'}});
  };
  try{
    assert.equal((await fetchQrCapability()).available,false);
    assert.deepEqual(await startQr(),challenge);
    assert.equal(await pollQr(id,proof),'pending');
    await cancelQr(id,proof,true);
    await getPhoneRequest(id);
    assert.equal(await decidePhone(id,csrf,'approve',code),'approved');
    await decidePhone(id,csrf,'deny');
    const count=calls.length;
    await assert.rejects(decidePhone(id,csrf,'approve','12345'));
    await assert.rejects(pollQr('not-a-pair',proof));
    assert.equal(calls.length,count);
    assert.deepEqual(JSON.parse(calls.find(x=>x.path.endsWith('/poll')).options.body),{proof});
    assert.deepEqual(JSON.parse(calls.find(x=>x.path.endsWith('/cancel')).options.body),{proof});
    const decisions=calls.filter(x=>x.path.endsWith('/approve')).map(x=>JSON.parse(x.options.body));
    assert.deepEqual(decisions,[{csrf,decision:'approve',code},{csrf,decision:'deny'}]);
  }finally{globalThis.fetch=original;}
});
test('OAuth return stores only validated public pair path for one-time, short lived phone redirect',()=>{
  const values=new Map();
  const original=globalThis.sessionStorage;
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)}});
  try{
    for(const bad of ['https://evil.invalid','//evil.invalid/pair/'+id,'/pair/'+id+'?proof='+proof,'/pair/'+id+'/','/login']) {
      assert(!isPairPath(bad));rememberPairReturn(bad);assert.equal(values.size,0);
    }
    const path='/pair/'+id;assert(isPairPath(path));rememberPairReturn(path);
    const stored=[...values.values()][0];
    assert(stored.includes(path));assert(!stored.includes(proof));assert(!stored.includes(code));assert(!stored.includes(csrf));
    assert.equal(takePairReturn(),path);assert.equal(takePairReturn(),null);
    rememberPairReturn(path);clearPairReturn();assert.equal(takePairReturn(),null);
  }finally{Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:original});}
});

