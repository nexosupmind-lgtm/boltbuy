import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {onRequest} from '../server/commercial-workspace.js';
const clientId='00000000-0000-4000-8000-000000000001';
const school=()=>({schools:[{id:clientId,slug:'escola-a',name:'Escola A',students:[],staff:[],classes:[],attendance:[],grades:[],finance:[]}],logs:[],plans:[]});
function harness({master=false,member=true,status='active',missing=false,auth=true,metadata={},features=null}={}){
 const calls=[],states=new Map();
 const fetch=async(input,options={})=>{const url=new URL(input);calls.push({url,options});const json=(data,status=200)=>new Response(JSON.stringify(data),{status});
 if(url.pathname==='/auth/v1/user')return auth?json({id:'user-a',email:'admin@a.test',user_metadata:metadata}):json({},401);
 const table=url.pathname.split('/').at(-1);
 if(table==='bolt_commercial_clients')return json([{id:url.searchParams.get('slug')==='eq.escola-b'?'00000000-0000-4000-8000-000000000002':clientId,name:'Escola A',slug:'escola-a',product:'class',status}]);
 if(table==='bolt_master_admins')return json(master?[{user_id:'user-a'}]:[]);
 if(table==='bolt_commercial_memberships')return json(member&&url.searchParams.get('client_id')==='eq.'+clientId?[{role:'owner'}]:[]);
 if(table==='bolt_client_subscriptions')return json(features?[{plan_id:'plan-a'}]:[]);
 if(table==='bolt_platform_plans')return json(features?[{features}]:[]);
 if(['bolt_client_branding','bolt_client_studio_settings','bolt_client_subscriptions','bolt_platform_plans'].includes(table))return json([]);
 assert.equal(table,'bolt_commercial_workspaces');if(missing)return json({},404);
 if(!options.method)return json(states.has(clientId)?[states.get(clientId)]:[]);
 const row=JSON.parse(options.body);if(options.method==='POST'){if(states.has(clientId))return json({},409);states.set(clientId,row);return json([row],201)}
 const current=states.get(clientId);if(!current||'eq.'+current.revision!==url.searchParams.get('revision'))return json([]);states.set(clientId,{...current,...row});return json([states.get(clientId)]);
 };
 return {calls,states,async request(method='GET',body,query='product=class&slug=escola-a',token=true){const old=globalThis.fetch;globalThis.fetch=fetch;try{return await onRequest({env:{SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-only'},request:new Request('https://bolt.test/api/commercial-workspace?'+query,{method,headers:token?{authorization:'Bearer signed-token'}:{},...(body?{body:JSON.stringify(body)}:{})})})}finally{globalThis.fetch=old}}};
}
test('Authentication, membership and paused-client gates run before private data access',async()=>{
 for(const [options,token,status] of [[{},false,401],[{auth:false},true,401],[{member:false},true,403],[{status:'paused'},true,403]]){const h=harness(options);assert.equal((await h.request('GET',null,undefined,token)).status,status);assert(!h.calls.some(x=>x.url.pathname.endsWith('bolt_commercial_workspaces')))}
});
test('Fresh client is empty, writes persist, concurrent updates cannot overwrite',async()=>{const h=harness();assert.equal((await (await h.request()).json()).data,null);let res=await h.request('PUT',{data:school(),revision:0});assert.equal(res.status,200);assert.equal((await res.json()).revision,1);assert.equal((await h.request('PUT',{data:school(),revision:0})).status,409);const data=school();data.schools[0].students.push({id:'student-a',name:'Aluno A'});assert.equal((await h.request('PUT',{data,revision:1})).status,200);assert.equal((await (await h.request()).json()).data.schools[0].students.length,1);assert.equal((await h.request('PUT',{data:school(),revision:1})).status,409);assert.equal(h.states.get(clientId).payload.schools[0].students.length,1)});
test('Reject wrong school ID, product, malformed data and oversize payload',async()=>{const h=harness();const data=school();data.schools[0].id='other-client';assert.equal((await h.request('PUT',{data,revision:0})).status,400);assert.equal((await h.request('GET',null,'product=buy&slug=test')).status,400);assert.equal((await h.request('PUT',{data:{},revision:-1})).status,400);assert.equal((await h.request('PUT',{data:{big:'x'.repeat(4*1024*1024)},revision:0})).status,413)});
test('Missing migration fails closed with explicit setup error',async()=>{const h=harness({missing:true});const r=await h.request();assert.equal(r.status,503);assert.match((await r.json()).error,/V33/)});
class Element{constructor(){this.style={setProperty(){}};this.classList={add(){},remove(){},toggle(){}};this.dataset={};this.innerHTML='';this.children=[]}append(...xs){this.children.push(...xs);return xs[0]}appendChild(x){this.children.push(x);return x}replaceChildren(...xs){this.children=xs}insertAdjacentHTML(_,x){this.innerHTML+=x}setAttribute(){}removeAttribute(){}querySelector(){return null}querySelectorAll(){return []}addEventListener(){}}
function dom(bundle){const elements=new Map(),events={},errors=[],saves=[];const get=k=>{if(!elements.has(k))elements.set(k,new Element());return elements.get(k)};const document={body:get('body'),head:get('head'),documentElement:get('html'),getElementById:get,querySelector:s=>get(s==='#app'?'app':s),querySelectorAll:()=>[],createElement:()=>new Element(),addEventListener:(e,f)=>(events[e]||=[]).push(f)};const context={document,console,structuredClone,URL,URLSearchParams,Intl,Date,crypto:globalThis.crypto,setTimeout,clearTimeout,Blob,location:{search:'?slug=escola-a',origin:'https://bolt.test'},alert:m=>errors.push(m),confirm:()=>false,localStorage:{getItem(){throw Error('Business data must not read browser storage')},setItem(){throw Error('Business data must not write browser storage')}},navigator:{},BOLT_WORKSPACE:{open:async()=>({bundle,save:d=>{saves.push(structuredClone(d));return true},persist:async d=>saves.push(structuredClone(d)),flush:async()=>true}),client:()=>({auth:{signOut:async()=>{}}}),fail:e=>errors.push(e.message)},scrollTo(){}};context.window=context;context.addEventListener=(e,f)=>(events[e]||=[]).push(f);return {context:vm.createContext(context),get,events,errors,saves}}
const inline=path=>[...readFileSync(path,'utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).filter(x=>x.trim()).join('\n');
const fresh=()=>({client:{id:clientId,name:'Escola A',slug:'escola-a'},user:{id:'user-a',email:'admin@a.test'},branding:{},settings:{},data:null,revision:0});
test('Class boots without demos or browser data; modules retain online changes',async()=>{const h=dom(fresh());let code=inline('SITE/Boltclass/index.html');code=code.replace('render();\n})().catch',"window.testState={db,save,navigate:p=>{page=p;render()}};render();\n})().catch");vm.runInContext(code,h.context);await new Promise(setImmediate);assert.deepEqual(h.errors,[]);const state=h.context.testState;assert(state);const s=state.db.schools[0];assert.equal(s.id,clientId);for(const k of ['students','staff','classes','attendance','grades','finance','subjects','enrollments'])assert.equal(s[k].length,0);assert.equal(s.logo,'');assert.equal(s.color,'#475569');state.navigate('students');assert.match(h.get('root').innerHTML,/Nenhum aluno/);assert(!h.get('root').innerHTML.includes('Inserir dados fictícios'));s.students.push({id:'s1',name:'Aluno real'});state.save();assert.equal(h.saves[0].schools[0].students.length,1);
const next=fresh();next.data=JSON.parse(JSON.stringify(state.db));const second=dom(next);vm.runInContext(code,second.context);await new Promise(setImmediate);assert.deepEqual(second.errors,[]);assert.equal(second.context.testState.db.schools[0].students[0].name,'Aluno real');});
test('Church boots with empty collections, no PIB profile/records or local data access',async()=>{const b=fresh();b.client.name='Igreja A';const h=dom(b);vm.runInContext(inline('SITE/Boltchurch/index.html'),h.context);await new Promise(setImmediate);assert.deepEqual(h.errors,[]);const db=vm.runInContext('db',h.context);for(const k of ['members','ministries','events','notices','courses','enrollments','attendance','devotionals'])assert.equal(db[k].length,0);vm.runInContext("db.members.push({id:'m1',name:'Membro A'});save()",h.context);await new Promise(setImmediate);assert.equal(h.saves[0].members[0].name,'Membro A')});
test('Delivery defaults are empty and never change existing local records',()=>{const source=readFileSync('SITE/Salgaditos/app.js','utf8'),storage=new Map();storage.set('bolt_shop_salgaditos',JSON.stringify({products:[{id:'p1'}],orders:[{id:'o1'}],storeName:'Salgaditos',fee:9}));for(const slug of ['nova-loja','salgaditos']){const c=vm.createContext({URLSearchParams,location:{search:'?tenant='+slug},window:{BOLT_TENANT:{name:slug}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)}});vm.runInContext(source,c);const d=vm.runInContext('load()',c);if(slug==='nova-loja'){assert.equal(d.products.length,0);assert.equal(d.orders.length,0);assert.equal(d.promotions.length,0);assert.equal(d.storeAvatar,'');assert.equal(d.adminName,'');assert.equal(d.fee,0)}else{assert.equal(d.products.length,1);assert.equal(d.orders.length,1);assert.equal(d.fee,9)}}});
test('Workspace runtime serializes saves, retries failures and blocks stale-revision overwrite',async()=>{
 const h=dom(fresh());h.context.location.search='?slug=escola-a';const writes=[];let mode='ok',revision=0,release;
 h.context.document.createTextNode=textContent=>({textContent});h.context.BOLT_CONFIG={supabaseUrl:'https://test.supabase.co',supabaseAnonKey:'public'};h.context.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'signed'}}})}})};
 h.context.fetch=async(_,opts)=>{if(opts.method==='GET')return {ok:true,json:async()=>({...fresh(),ok:true})};const body=JSON.parse(opts.body);writes.push(body);if(mode==='delay')await new Promise(resolve=>release=resolve);if(mode==='offline')throw Error('Offline');return {ok:mode!=='conflict',status:mode==='conflict'?409:200,json:async()=>mode==='conflict'?{error:'Outra sessão salvou alterações'}:{ok:true,revision:++revision}}};
 vm.runInContext(readFileSync('SITE/bolt-workspace.js','utf8'),h.context);const w=await h.context.BOLT_WORKSPACE.open('class');assert.equal(h.context.document.body.children.length,0);
 mode='delay';w.save({n:1});await new Promise(setImmediate);w.save({n:2});assert.equal(writes.length,1);mode='ok';release();assert.equal(await w.flush(),true);assert.deepEqual(writes.map(x=>[x.data.n,x.revision]),[[1,0],[2,1]]);assert.equal(w.bundle.data.n,2);assert.equal(w.bundle.revision,2);
 mode='offline';w.save({n:3});assert.equal(await w.flush(),false);assert.equal(h.context.document.body.children.length,1);assert.equal(h.context.document.body.children[0].hidden,false);mode='ok';assert.equal(await w.flush(),true);assert.equal(h.context.document.body.children[0].hidden,true);assert.equal(h.context.document.body.children[0].style.display,'none');assert.equal(writes.at(-1).revision,2);
 mode='conflict';w.save({n:4});assert.equal(await w.flush(),false);const count=writes.length;mode='ok';w.save({n:5});assert.equal(await w.flush(),false);assert.equal(writes.length,count);assert.equal(await w.logout(),false);
});
test('Provisioning a delivery user does not update an existing tenant or catalog',async()=>{
 const code=readFileSync('SITE/functions/api/create-user.js','utf8');const {onRequestPost}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));const calls=[];const original=globalThis.fetch;
 globalThis.fetch=async(url,opts={})=>{calls.push({url,opts});const j=x=>new Response(JSON.stringify(x));if(url.includes('/auth/v1/user'))return j({id:'master'});if(url.includes('bolt_master_admins'))return j([{user_id:'master'}]);if(url.includes('bolt_tenants?slug='))return j([{id:clientId,slug:'existing',status:'ativo'}]);if(url.includes('role=eq.owner'))return j([]);if(url.includes('/auth/v1/admin/users'))return j({id:'new-owner'});if(url.includes('bolt_memberships?on_conflict='))return j([]);throw Error('Unexpected write '+url)};
 try{const r=await onRequestPost({env:{SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-only'},request:new Request('https://bolt.test/api/create-user',{method:'POST',headers:{authorization:'Bearer master'},body:JSON.stringify({tenant:{slug:'existing',name:'Existing'},email:'admin@example.test',password:'temporary-password'})})});assert.equal(r.status,201);assert(!calls.some(c=>c.url.includes('bolt_tenants')&&c.opts.method));assert(!calls.some(c=>c.url.includes('bolt_products')))}finally{globalThis.fetch=original}
});
test('Changing the URL to another client never reads that client workspace',async()=>{const h=harness();const r=await h.request('GET',null,'product=class&slug=escola-b');assert.equal(r.status,403);assert(!h.calls.some(c=>c.url.pathname.endsWith('bolt_commercial_workspaces')));assert(h.calls.some(c=>c.url.pathname.endsWith('bolt_commercial_memberships')&&c.url.searchParams.get('user_id')==='eq.user-a'))});
test('Church API validates its own empty structure and persists privately',async()=>{const h=harness();const data=Object.fromEntries(['members','ministries','events','notices','courses','enrollments','attendance','devotionals'].map(k=>[k,[]]));assert.equal((await h.request('PUT',{data:{},revision:0},'product=church&slug=igreja-a')).status,400);assert.equal((await h.request('PUT',{data,revision:0},'product=church&slug=igreja-a')).status,200);assert.equal(h.states.get(clientId).payload.ministries.length,0)});
test('Portal opens the correct operational app only after server authorization',async()=>{
 for(const [product,path] of [['class','Boltclass'],['church','Boltchurch']]){const h=dom(fresh());const redirects=[],requests=[];h.context.location={search:'?product='+product+'&slug=cliente-teste',assign:url=>redirects.push(url)};h.get('login').querySelector=()=>h.get('button');h.get('email').value='admin@example.test';h.get('password').value='temp-password';h.context.BOLT_WORKSPACE.client=()=>({auth:{signInWithPassword:async()=>({data:{session:{access_token:'commercial-session'}}})}});let authorized=true;h.context.fetch=async(url,options)=>{requests.push({url,options});return {ok:authorized,json:async()=>authorized?{ok:true}:{error:'Conta não autorizada'}}};vm.runInContext(inline('SITE/portal.html'),h.context);await h.get('login').onsubmit({preventDefault(){}});assert.equal(redirects[0],'/'+path+'/index.html?slug=cliente-teste');assert.equal(requests[0].options.headers.authorization,'Bearer commercial-session');assert.equal(h.get('password').value,'');authorized=false;await h.get('login').onsubmit({preventDefault(){}});assert.equal(redirects.length,1);assert.equal(h.get('msg').textContent,'Conta não autorizada')}
});
test('Cloudflare repository-root Functions match the SITE deployment functions',()=>{
 assert.match(readFileSync('functions/api/commercial-workspace.js','utf8'),/\.\.\/\.\.\/server\/commercial-workspace.js/);
 assert.match(readFileSync('SITE/functions/api/commercial-workspace.js','utf8'),/\.\.\/\.\.\/\.\.\/server\/commercial-workspace.js/);
for(const name of ['create-user.js'])assert.equal(readFileSync('functions/api/'+name,'utf8'),readFileSync('SITE/functions/api/'+name,'utf8'))});
test('Class groups start closed, toggle closed again, and Bolt has branded controls',async()=>{
 const h=dom(fresh());vm.runInContext(inline('SITE/Boltclass/index.html'),h.context);await new Promise(setImmediate);assert.deepEqual(h.errors,[]);const nav=()=>h.get('.navitems').innerHTML;
 assert(!nav().includes('aria-expanded="true"'));assert(!nav().includes('nav nav-child'));assert(!h.get('root').innerHTML.includes('assets/bolt-class-brand.png'));assert.match(h.get('root').innerHTML,/school-brand-initial/);assert(!h.get('root').innerHTML.includes('Supabase'));assert.match(nav(),/Sair da conta/);
 async function click(value){const b={dataset:{v5:value}};const e={target:{closest:selector=>selector==='[data-v5]'?b:null},preventDefault(){},stopImmediatePropagation(){}};for(const fn of h.events.click)await fn(e)}
 await click('group:academico');assert.match(nav(),/group:academico" aria-expanded="true"/);assert.match(nav(),/Alunos/);
 await click('group:academico');assert(!nav().includes('aria-expanded="true"'));assert(!nav().includes('nav nav-child'));
 await click('group:principal');await click('group:pessoas');assert.match(nav(),/group:principal" aria-expanded="false"/);assert.match(nav(),/group:pessoas" aria-expanded="true"/);
 h.get('.main').innerHTML='';await click('assistant');assert.match(h.get('.main').innerHTML,/Olá! Sou o Bolt/);assert.match(h.get('.main').innerHTML,/assets\/bolt-avatar.png/);assert.match(h.get('.main').innerHTML,/Fechar Bolt/);
 h.get('.main').innerHTML='';await click('assistant');assert(!h.get('.main').innerHTML.includes('Olá! Sou o Bolt'));
});
test('School identity and authenticated user replace product branding inside Class',async()=>{
 const b=fresh();b.client.name='Escola Identidade';b.branding={logo_url:'https://images.test/school.png',primary_color:'#cc2244',secondary_color:'#ffffff'};b.user.name='João Vitor';const h=dom(b);
 vm.runInContext(inline('SITE/Boltclass/index.html'),h.context);await new Promise(setImmediate);assert.deepEqual(h.errors,[]);
 assert.match(h.get('root').innerHTML,/src="https:\/\/images.test\/school.png"/);assert.match(h.get('root').innerHTML,/João Vitor!/);assert(!h.get('root').innerHTML.includes('assets/bolt-class-brand.png'));
 assert.match(h.get('.main').innerHTML,/Conectado como/);assert.match(h.get('.main').innerHTML,/João Vitor/);assert.match(h.get('.main').innerHTML,/bolt-eye/);
 const source=readFileSync('SITE/Boltclass/index.html','utf8');assert.match(source,/bolt-double-blink 15s/);assert.match(source,/96\.3%,96\.6%,98%,98\.3%/);assert.match(source,/prefers-reduced-motion:reduce/);
});
test('Class and Church login use their monochrome product logos',async()=>{
 for(const product of ['class','church']){const h=dom(fresh());let applied=false;h.context.document.body.classList.add=name=>{if(name==='class-login')applied=true};h.context.location.search='?product='+product+'&slug=cliente-teste';h.get('login').querySelector=()=>h.get('button');vm.runInContext(inline('SITE/portal.html'),h.context);assert.equal(applied,true);if(product==='class'){assert.equal(h.get('class-login-logo').src,'/Boltclass/assets/bolt-class-brand.png');assert.equal(h.get('class-login-logo').hidden,false)}}
 const portal=readFileSync('SITE/portal.html','utf8');assert.match(portal,/filter:url\(#bolt-login-white\)/);assert.match(portal,/operator="in"/);
});
test('Visible user name comes from the authenticated identity',async()=>{const h=harness({metadata:{full_name:'João Vitor'}});const r=await h.request();assert.equal((await r.json()).user.name,'João Vitor')});

test('Commercial plan module restrictions are enforced before persisted state changes',async()=>{const h=harness({features:['students']});const data=school();h.states.set(clientId,{payload:structuredClone(data),revision:1});data.schools[0].finance.push({id:'unauthorized',value:1});assert.equal((await h.request('PUT',{data,revision:1})).status,403);assert.equal(h.states.get(clientId).revision,1);data.schools[0].finance=[];data.schools[0].students.push({id:'allowed',name:'Aluno'});assert.equal((await h.request('PUT',{data,revision:1})).status,200);assert.equal(h.states.get(clientId).revision,2)});

test('Studio import requires Master and retains the revision guard',async()=>{
 const query='product=class&slug=escola-a&studio=import';
 assert.equal((await harness().request('GET',null,query)).status,403);
 const h=harness({master:true,member:false});
 assert.equal((await h.request()).status,403);
 assert.equal((await h.request('GET',null,query)).status,200);
 assert.equal((await h.request('PUT',{data:school(),revision:0},query)).status,200);
 assert.equal((await h.request('PUT',{data:school(),revision:0},query)).status,409);
});

test('Owner can edit an imported student with missing legacy fields',async()=>{
 const bundle=fresh();
 bundle.data=school();
 bundle.data.schools[0].modules=['students'];
 bundle.data.schools[0].students=[{id:'legacy:student:1',name:'Aluno importado',guardianEmail:'Contato fictício',sourceId:'A1'}];
 const h=dom(bundle);
 h.context.FormData=class{constructor(form){this.values=form.values}*[Symbol.iterator](){yield* Object.entries(this.values)}};
 const code=inline('SITE/Boltclass/index.html').replace('render();\n})().catch',"page='students';render();\n})().catch");
 vm.runInContext(code,h.context);
 await new Promise(setImmediate);
 assert.deepEqual(h.errors,[]);
 assert.match(h.get('root').innerHTML,/data-action="rowedit:students:legacy:student:1"[^>]*>Editar aluno/);
 const button={dataset:{action:'profile:students:legacy:student:1'},getAttribute(){return this.dataset.action}};
 for(const handler of h.events.click)await handler({target:{closest:selector=>selector.includes('[data-action]')?button:null},preventDefault(){},stopImmediatePropagation(){}});
 assert.match(h.get('root').innerHTML,/data-action="rowedit:students:legacy:student:1"[^>]*>Editar ficha/);
 button.dataset.action='rowedit:students:legacy:student:1';
 for(const handler of h.events.click)await handler({target:{closest:selector=>selector.includes('[data-action]')?button:null},preventDefault(){},stopImmediatePropagation(){}});
 assert.match(h.get('root').innerHTML,/id="studentform" data-id="legacy:student:1"/);
 const form={id:'studentform',dataset:{id:'legacy:student:1'},values:{name:'Aluno atualizado',guardianEmail:'Contato fictício',guardian:'',phone:'',birth:'',classId:''}};
 for(const handler of h.events.submit)await handler({target:form,preventDefault(){},stopImmediatePropagation(){}});
 assert.deepEqual(h.errors,[]);
 assert.equal(h.saves.length,1);
 assert.equal(h.saves[0].schools[0].students[0].name,'Aluno atualizado');
 assert.equal(h.saves[0].schools[0].students[0].sourceId,'A1');
 assert.match(h.get('root').innerHTML,/Aluno atualizado/);
});
test('Workspace writes cannot bypass plan gates through nested school-life data',async()=>{
 const h=harness({features:['students']});
 const initial=school();await h.request('PUT',{data:initial,revision:0});
 const next=structuredClone(initial);next.schools[0].schoolLife={pix:{key:'blocked@example.test'}};
 assert.equal((await h.request('PUT',{data:next,revision:1})).status,403);
 assert.equal(h.states.get(clientId).payload.schools[0].schoolLife,undefined);
});

test('Church dashboard renders each tenant name and logo with the profile in the header',async()=>{
 for(const [name,logo] of [['Igreja A & B','https://assets.example/igreja-a.png'],['Igreja C','']]){
  const bundle=fresh();
  bundle.client.name=name;
  bundle.branding.logo_url=logo;
  const h=dom(bundle);
  vm.runInContext(inline('SITE/Boltchurch/index.html'),h.context);
  await new Promise(setImmediate);
  assert.deepEqual(h.errors,[]);
  const html=h.get('app').innerHTML;
  assert(html.includes('<h1><span>Bem-vindo ao painel de gestão da</span><strong>'+name.replace('&','&amp;')+'</strong></h1>'));
  assert(html.includes('src="'+(logo||'/assets/apps/church-brand.png')+'"'));
  assert.match(html,/<div class="actions church-session">.*Administrador.*admin@a\.test/);
  assert.match(html,/<header class="mobile-appbar">.*church-mobile-profile.*Administrador/);
  assert.doesNotMatch(html,/<aside[^>]*>.*class="church-profile".*<\/aside>/);
 }
});
