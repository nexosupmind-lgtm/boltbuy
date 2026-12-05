import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../server/church-move.js';

const env = { SUPABASE_URL: 'https://move-test.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test' };
const endpoint = 'https://bolt.test/api/church-move?slug=pibinhumas';

test('Move access is restricted by church and group, and partial quantities reconcile', async t => {
 let saved = { revision: 0, payload: { groups: [], items: [], history: [] } };
 let stale = false;
 let createCount = 0;
 t.mock.method(globalThis, 'fetch', async (address, options) => {
  const url = new URL(address);
  const table = url.pathname.split('/').at(-1);
  if (table === 'user') return Response.json({ id: options.headers.authorization.slice(7), email: 'test@example.test' });
  if (table === 'bolt_commercial_clients') return Response.json([{ id: 'church-id', name: 'PIB', status: 'active' }]);
  if (table === 'bolt_commercial_memberships') {
   return Response.json(url.searchParams.get('user_id') === 'eq.owner' ? [{ role: 'owner' }] : []);
  }
  if (table === 'users') {
   createCount++;
   return Response.json({ id: 'leader' });
  }
  if (table === 'bolt_church_move_account') return Response.json('leader');
  assert.equal(table, 'bolt_church_moves');
  if (options.method !== 'PATCH') return Response.json([saved]);
  if (stale) return Response.json([]);
  assert.equal(url.searchParams.get('revision'), 'eq.' + saved.revision);
  saved = JSON.parse(options.body);
  return Response.json([saved]);
 });
 async function call(user, body, url = endpoint) {
  const request = new Request(url, { headers: { authorization: 'Bearer ' + user },
   ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
  const result = await onRequest({ request, env });
  return { status: result.status, body: await result.json() };
 }
 assert.equal((await call('owner', null, endpoint.replace('pibinhumas','other'))).status,404);
 assert.equal((await call('leader')).status,403);
 const first = await call('owner',{ action:'group', name:'Cozinha', responsible:'Ana', people:'Equipe' });
 const groupId = first.body.groups[0].id;
 const second = await call('owner',{ action:'group', name:'Som', responsible:'Paulo' });
 await call('owner',{ action:'item', groupId:second.body.groups[1].id, name:'Mesa de som', origin:'Templo', quantity:1, operationId:crypto.randomUUID() });
 const item = await call('owner',{ action:'item', groupId, name:'Cadeiras', origin:'Cozinha', quantity:10, operationId:crypto.randomUUID() });
 const itemId = item.body.items[1].id;
 assert.equal((await call('owner',{ action:'access', groupId, email:'leader@example.test', password:'temporary-1234' })).status,200);
 assert.equal(createCount,1);
 const access = await call('leader');
 assert.equal(access.body.items.length,1);
 assert.equal(access.body.groups[0].loginEmail,undefined);
 assert.equal((await call('leader',{ action:'group', name:'Outro', responsible:'Ana' })).status,403);
 assert.equal((await call('leader',{ action:'send', itemId:item.body.items[0].id, quantity:1, operationId:crypto.randomUUID() })).status,404);
 const send = { action:'send', itemId, quantity:6, operationId:crypto.randomUUID() };
 assert.equal((await call('leader',send)).body.items[0].sent,6);
 assert.equal((await call('leader',send)).body.items[0].sent,6);
 assert.equal((await call('leader',{ action:'receive', itemId, quantity:7, operationId:crypto.randomUUID() })).status,409);
 stale = true;
 assert.equal((await call('leader',{ action:'receive', itemId, quantity:2, operationId:crypto.randomUUID() })).status,409);
 stale = false;
 const arrived = await call('leader',{ action:'receive', itemId, quantity:2, operationId:crypto.randomUUID() });
 assert.equal(arrived.body.items[0].received,2);
 assert.equal(arrived.body.history.length,3);
 assert.equal((await call('owner',{ action:'revoke', groupId })).status,200);
 assert.equal((await call('leader')).status,403);
 assert.equal((await call('owner',{ action:'access', groupId, email:'leader@example.test', existing:true })).status,200);
 assert.equal(createCount,1);
 assert.equal((await call('leader')).body.items[0].sent,6);
 const ownLink = endpoint + '&group=' + groupId;
 const otherId = second.body.groups[1].id;
 const otherLink = endpoint + '&group=' + otherId;
 assert.equal((await call('leader',null,otherLink)).status,403);
 assert.equal((await call('leader',null,ownLink)).body.items.length,1);
 await call('owner',{ action:'access', groupId:otherId, email:'leader@example.test', existing:true });
 assert.equal((await call('leader')).body.items.length,2);
 const scoped = await call('leader',null,ownLink);
 assert.deepEqual(scoped.body.groups.map(group => group.id),[groupId]);
 assert.deepEqual(scoped.body.items.map(item => item.id),[itemId]);
 assert(scoped.body.history.every(event => event.itemId === itemId));
 assert.equal((await call('leader',{ action:'send', itemId:item.body.items[0].id, quantity:1, operationId:crypto.randomUUID() },ownLink)).status,404);
 assert.equal((await call('owner',null,ownLink)).body.admin,false);
 assert.equal((await call('owner',null,ownLink)).body.canManage,true);
 assert.equal((await call('owner',{ action:'revoke', groupId },ownLink)).status,403);
 const register = { action:'item', groupId, name:'Caixas', origin:'Cozinha', quantity:3, operationId:crypto.randomUUID() };
 assert.equal((await call('leader',{ ...register, groupId:otherId },ownLink)).status,404);
 const created = await call('leader',register,ownLink);
 assert.equal(created.status,200);
 assert.equal(created.body.items[1].quantity,3);
 assert.equal(created.body.history[0].action,'item');
 assert.equal(created.body.history[0].by,'test@example.test');
 assert.equal((await call('leader',register,ownLink)).body.items.length,2);

 const remove = {action:'remove', itemId:created.body.items[1].id, note:'Cadastro duplicado', operationId:crypto.randomUUID()};
 assert.equal((await call('leader',{...remove,itemId:item.body.items[0].id},ownLink)).status,404);
 assert.equal((await call('leader',{...remove,itemId},ownLink)).status,403);
 assert.equal((await call('leader',{...remove,note:''},ownLink)).status,400);
 const removed = await call('leader',remove,ownLink);
 assert.equal(removed.status,200);
 assert.deepEqual(removed.body.items.map(entry=>entry.id),[itemId]);
 assert.equal(removed.body.history[0].itemName,'Caixas');
 assert.equal(removed.body.history[0].note,'Cadastro duplicado');
 assert.equal((await call('leader',remove,ownLink)).body.history.length,removed.body.history.length);
 assert.equal((await call('leader',{...send,itemId:remove.itemId},ownLink)).status,404);
 const adminRemoval = await call('owner',{...remove,itemId,operationId:crypto.randomUUID()});
 assert.equal(adminRemoval.status,200);
 assert(!adminRemoval.body.items.some(entry=>entry.id===itemId));
 assert(adminRemoval.body.history.some(entry=>entry.itemId===itemId && entry.action==='receive'));

});
