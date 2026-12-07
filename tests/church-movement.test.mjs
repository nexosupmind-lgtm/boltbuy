import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../server/church-movement.js';

test('Movement protects church data and records payment parts without duplicating a retry', async t => {
 const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test'};
 let saved={revision:0,payload:{campaigns:[],booklets:[]}};
 t.mock.method(globalThis,'fetch', async (input,options)=>{
  const url=new URL(input);
  if(url.pathname.endsWith('/user')) return Response.json({id:options.headers.authorization.slice(7)});
  if(url.pathname.endsWith('/bolt_commercial_clients')) return Response.json([{id:'church',name:'PIB',status:'active'}]);
  if(url.pathname.endsWith('/bolt_commercial_memberships')) return Response.json(url.searchParams.get('user_id')==='eq.owner'?[{role:'owner'}]:[]);
  assert(url.pathname.endsWith('/bolt_church_movements'));
  if(options.method!=='PATCH') return Response.json([saved]);
  assert.equal(url.searchParams.get('revision'),'eq.'+saved.revision);
  saved=JSON.parse(options.body);
  return Response.json([saved]);
 });
 async function call(input,user='owner',slug='pibinhumas') {
  const request=new Request('https://bolt.test/api/church-movement?slug='+slug,{
   headers:{authorization:'Bearer '+user},
   ...(input?{method:'POST',body:JSON.stringify(input)}:{})
  });
  const result=await onRequest({request,env});
  return {status:result.status,body:await result.json()};
 }
 assert.equal((await call(null,'leader')).status,403);
 assert.equal((await call(null,'owner','another')).status,404);
 const campaignId=crypto.randomUUID();
 assert.equal((await call({action:'campaign',operationId:campaignId,name:'Futuro da igreja'})).status,200);
 const bookletId=crypto.randomUUID();
 const booklet={action:'booklet',operationId:bookletId,campaignId,name:'Participante de teste',code:'01',dueDay:31,firstMonth:'2026-01',monthlyCents:10000};
 assert.equal((await call(booklet)).status,200);
 assert.equal((await call({...booklet,operationId:crypto.randomUUID()})).status,409);
 const pay={action:'pay',operationId:crypto.randomUUID(),bookletId,installment:30,amountCents:4500,paidOn:'2026-01-02'};
 assert.equal((await call({...pay,installment:31})).status,400);
 assert.equal((await call({...pay,paidOn:'2026-02-30'})).status,400);
 assert.equal((await call(pay)).status,200);
 assert.equal((await call(pay)).body.booklets[0].payments.length,1);
 assert.equal((await call({...pay,operationId:crypto.randomUUID(),amountCents:5501})).status,409);
 assert.equal((await call({...pay,operationId:crypto.randomUUID(),amountCents:5500})).status,200);
 const reversed=await call({action:'reverse',operationId:crypto.randomUUID(),bookletId,paymentId:pay.operationId,note:'Lançamento duplicado'});
 assert.equal(reversed.status,200);
 assert.equal(reversed.body.booklets[0].payments[0].reversed.reason,'Lançamento duplicado');
});
