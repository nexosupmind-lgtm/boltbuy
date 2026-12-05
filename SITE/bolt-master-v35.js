(()=>{'use strict';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),bytes=n=>n==null?'Não medido':n<1024?Number(n).toFixed(0)+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
const names={buy:'BOLT Buy',class:'BOLT Class',church:'BOLT Church',barber:'BOLT Barber'},states={open:'Aberto',in_progress:'Em atendimento',resolved:'Resolvido',closed:'Encerrado',active:'Ativo',ativo:'Ativo',paused:'Pausado',suspenso:'Suspenso',prospect:'Prospecto',teste:'Teste',trial:'Teste',cancelled:'Cancelado'};
let data=null,usage=null,loading=null,planProduct='buy',ticketFilter='all';const filters={buy:{q:'',status:'all'},class:{q:'',status:'all'},church:{q:'',status:'all'},barber:{q:'',status:'all'}};
async function api(action,body){const s=(await window.BOLT_SUPABASE?.auth.getSession())?.data?.session;if(!s)throw Error('Entre no Master.');const r=await fetch('/api/platform?action='+action,{method:body?'POST':'GET',headers:{authorization:'Bearer '+s.access_token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||'Não foi possível confirmar a operação.');return d}
function notice(message){const el=$('v35-notice');if(el){el.textContent=message;el.hidden=!message}}
async function refresh(){if(loading)return loading;notice('Atualizando informações…');loading=(async()=>{try{data=await api('overview');paint();notice('')}catch(e){notice(e.message);document.querySelectorAll('.v35-root').forEach(r=>{if(!r.children.length)r.innerHTML='<div class="v35-empty">Dados indisponíveis até a instalação da estrutura V35.</div>'})}finally{loading=null}})();return loading}
function clientFor(s){return data.clients.find(c=>c.id===(s.tenant_id||s.client_id))}
function sub(c){return data.subscriptions.find(s=>(s.tenant_id||s.client_id)===c.id)}
function topbar(title,description,actions=''){return `<div class="v35-heading"><div><span class="v35-eyebrow">BOLT / ADMINISTRAÇÃO</span><h2>${title}</h2><p>${description}</p></div><div class="v35-actions">${actions}<button class="btn alt" data-v35="refresh">Atualizar</button></div></div>`}
function metric(label,value,hint,cls=''){return `<article class="v35-metric ${cls}"><span>${label}</span><strong>${value}</strong><small>${hint}</small></article>`}
function revenueChart(){
 const now=new Date();
 const months=Array.from({length:6},(_,index)=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-5+index,1)));
 const totals=months.map(month=>{
  const key=month.toISOString().slice(0,7);
  return data.invoices.reduce((total,invoice)=>invoice.paid_at?.startsWith(key)?total+Number(invoice.amount||0):total,0);
 });
 const max=Math.max(1,...totals);
 const points=totals.map((value,index)=>[32+index*104,132-104*value/max]);
 const line=points.map(point=>point.join(',')).join(' ');
 return `<div class="v35-card v37-graph"><h3>Recebimentos · últimos 6 meses</h3>
  <svg viewBox="0 0 584 160" role="img" aria-label="Evolução mensal dos recebimentos">
  <defs><linearGradient id="v37-revenue-fill" x2="0" y2="1"><stop stop-color="#a78bfa" stop-opacity=".38"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></linearGradient></defs>
  ${[28,54,80,106,132].map(y=>`<path d="M32 ${y}H552" stroke="#879ac538" stroke-dasharray="3 6"/>`).join('')}
  <polygon points="32,132 ${line} 552,132" fill="url(#v37-revenue-fill)"/>
  <polyline points="${line}" fill="none" stroke="#aa8cff" stroke-width="3"/>
  ${points.map(([x,y],index)=>`<circle cx="${x}" cy="${y}" r="4" fill="#75e5ff"><title>${money(totals[index])}</title></circle>`).join('')}
  </svg><div class="v37-chart-labels">${months.map((month,index)=>`<span>${month.toLocaleDateString('pt-BR',{month:'short',timeZone:'UTC'})}<strong>${money(totals[index])}</strong></span>`).join('')}</div></div>`;
}
function dashboard(){if(window.BOLT_MASTER_REFERENCE){$('v35-dashboard').innerHTML=window.BOLT_MASTER_REFERENCE.dashboard(data);return;}const m=data.metrics,open=data.tickets.filter(t=>['open','in_progress'].includes(t.status)),latest=[...data.tickets].slice(0,4);$('v35-dashboard').innerHTML=topbar('Visão da operação','Clientes, receita e atendimento em uma visão consolidada.')+`<div class="v35-metrics">${metric('Clientes',m.clients,`${m.active_clients} com cadastro ativo`)}${metric('Receita recorrente prevista',money(m.mrr),'Assinaturas ativas · por mês')}${metric('Recebido neste mês',money(m.received),'Pagamentos registrados · UTC')}${metric('Clientes inadimplentes',m.overdue_clients,money(m.overdue_amount)+' em cobranças vencidas',m.overdue_clients?'v35-alert':'')}${metric('Chamados em aberto',open.length,'Abertos e em atendimento')}${metric('Sem assinatura configurada',m.unconfigured,'Cadastros sem controle financeiro')}</div><div class="v35-two">${revenueChart()}<div class="v35-card v37-platform-graph"><h3>Clientes por plataforma</h3>${Object.entries(names).map(([p,n])=>{const count=data.clients.filter(c=>c.product===p).length;return `<button class="v35-distribution" data-niche="${p}"><span>${n}</span><div><i style="width:${Math.round(100*count/Math.max(1,m.clients))}%"></i></div><b>${count}</b></button>`}).join('')}<p class="v35-muted">Cada cliente mantém seu ambiente e sua identidade visual.</p></div></div><div class="v35-card"><h3>Prioridades do atendimento</h3>${latest.length?latest.map(t=>{const c=data.clients.find(c=>c.id===(t.client_id||t.tenant_id));return `<button class="v35-list-item" data-ticket="${t.id}"><span><strong>${esc(t.subject)}</strong><small>${esc(c?.name||'Cliente removido')}</small></span><span class="v35-badge">${states[t.status]}</span></button>`}).join(''):'<p class="v35-muted">Nenhum chamado recebido.</p>'}</div><div class="v35-card"><h3>Leitura dos indicadores</h3><p class="v35-muted">A receita prevista soma as assinaturas ativas. O recebido considera apenas pagamentos registrados. Inadimplência exige uma cobrança cadastrada, vencida e sem pagamento. Não há cobrança automática.</p><button class="btn alt" data-v35="billing">Gerenciar assinaturas e cobranças</button></div>`}
function clientRows(product){const f=filters[product],clients=data.clients.filter(c=>c.product===product),list=clients.filter(c=>(c.name+' '+c.slug).toLocaleLowerCase('pt-BR').includes(f.q.toLocaleLowerCase('pt-BR'))&&(f.status==='all'||c.status===f.status)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));return `<div class="v35-client-summary">${metric('Clientes',clients.length,names[product])}${metric('Ativos',clients.filter(c=>['active','ativo'].includes(c.status)).length,'Cadastros ativos')}${metric('Dados e arquivos atribuídos',usage?bytes(usage.clients.filter(c=>c.product===product).reduce((n,c)=>n+c.logical_bytes+c.storage_bytes,0)):'Não medido','Tamanho lógico + Storage')}</div><div class="v35-filters"><input data-client-search="${product}" aria-label="Pesquisar clientes" placeholder="Pesquisar nome ou identificador" value="${esc(f.q)}"><select data-client-status="${product}" aria-label="Filtrar situação"><option value="all">Todas as situações</option>${[...new Set(clients.map(c=>c.status))].map(s=>`<option value="${esc(s)}" ${f.status===s?'selected':''}>${esc(states[s]||s)}</option>`).join('')}</select><button class="btn alt" data-v35="usage">Medir consumo</button></div><div class="v35-table-scroll"><table class="v35-table v35-client-table"><thead><tr><th>Cliente</th><th>Situação</th><th>Assinatura</th><th>Consumo atribuído</th><th>Ações</th></tr></thead><tbody>${list.map(c=>{const s=sub(c),u=usage?.clients.find(u=>u.id===c.id&&u.product===product);return `<tr><td data-label="Cliente"><strong>${esc(c.name)}</strong><small>${esc(c.slug)}</small></td><td data-label="Situação"><span class="v35-badge">${esc(states[c.status]||c.status)}</span></td><td data-label="Assinatura">${s?money(s.monthly_fee)+' / mês':'Não configurada'}<small>${s?esc(data.plans.find(p=>p.id===s.plan_id)?.name||'Sem restrição de módulos'):''}</small></td><td data-label="Consumo atribuído">${u?bytes(u.logical_bytes+u.storage_bytes):'Não medido'}<small>${u?'Dados '+bytes(u.logical_bytes)+' · Arquivos '+bytes(u.storage_bytes):''}</small></td><td data-label="Ações"><div class="v35-actions">${product==='barber'?barberLinks(c):`<button class="btn small" data-edit-client="${c.id}">Editar</button>`}<button class="btn small alt" data-admin-access="${c.id}">Editar login</button><button class="btn small alt" data-subscription="${c.id}">Assinatura</button><button class="btn small alt" data-studio="${c.id}">Studio</button>${product==='barber'?'':`<button class="btn small danger" data-delete-client="${c.id}" data-delete-product="${product}">Excluir</button>`}</div></td></tr>`}).join('')||'<tr><td colspan="5">Nenhum cliente encontrado.</td></tr>'}</tbody></table></div><p class="v35-muted">Consumo por cliente: estimativa lógica de registros atribuíveis e tamanho dos arquivos nos buckets BOLT. Não inclui índices, Auth, estrutura do banco nem arquivos fora do prefixo individual.</p>`}
function barberLinks(client){
 const url='/Boltbarber/?tenant='+encodeURIComponent(client.slug);
 return `<a class="btn small" href="${url}&amp;view=admin" target="_blank" rel="noopener">Abrir administrativo</a><a class="btn small alt" href="${url}" target="_blank" rel="noopener">Abrir site</a>`;
}
async function installBarberDemo(button){
 button.disabled=true;
 try {
  const {data:{session}}=await window.BOLT_SUPABASE.auth.getSession();
  if(!session)throw Error('Entre no Master.');
  const response=await fetch('/api/barber?action=demo',{method:'POST',headers:{authorization:'Bearer '+session.access_token}});
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  await refresh();
 }catch(error){notice(error.message)}
 finally{button.disabled=false}
}
window.boltNewBarberClient=function(){
 const dialog=modal('Nova barbearia',`<form><label>Nome da empresa<input name="name" required maxlength="120"></label><label>Identificador do link<input name="slug" required maxlength="80" pattern="[a-z0-9]+(-[a-z0-9]+)*"></label><label>Plano<select name="plan_id" required>${(data?.plans||[]).filter(p=>p.product==='barber').map(p=>`<option value="${esc(p.id)}" ${p.name==='BRONZE'?'selected':''}>${esc(p.name)} · ${money(p.monthly_fee)}</option>`).join('')}</select></label><button class="btn" type="submit">Cadastrar barbearia</button><p role="status"></p></form>`);
 const form=dialog.querySelector('form'),status=form.querySelector('[role="status"]');
 const name=form.elements.name,slug=form.elements.slug;
 name.oninput=()=>{if(!slug.dataset.edited)slug.value=name.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80).replace(/-$/,'')};
 slug.oninput=()=>{slug.dataset.edited='1'};
 form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button');
  button.disabled=true;
  try{
   const {data:{session}}=await window.BOLT_SUPABASE.auth.getSession();
   if(!session)throw Error('Entre no Master.');
   const response=await fetch('/api/barber?action=create',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+session.access_token},body:JSON.stringify({name:name.value,slug:slug.value,plan_id:form.elements.plan_id.value})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error);
   dialog.close();
   await refresh();
   window.boltStudioCentralOpen('barber');
  }catch(error){status.textContent=error.message}
  finally{button.disabled=false}
 };
};
function niche(product){const id={buy:'companies',class:'classClients',church:'churchClients',barber:'barberClients'}[product];$('v35-'+id).innerHTML=topbar(names[product],'Clientes organizados por nome, situação e assinatura.',product==='barber'?('<button class="btn" data-new-client="barber">Nova barbearia</button>'+(data.clients.some(c=>c.product==='barber'&&c.slug==='boltbarber-demo')?'':'<button class="btn alt" data-install-barber>Configurar BOLTBARBER DEMO</button>')):`<button class="btn" data-new-client="${product}">Novo cliente</button>`)+clientRows(product)}
const barberPlanFields={implementation_fee:'Implantação (R$)',included_barbers:'Barbeiros inclusos',max_addons:'Máximo de barbeiros adicionais',addon_fee:'Mensalidade por adicional (R$)',customizations:'Personalizações por mês',monthly_commission:'Comissão mensal (R$)'};
function barberPlanInputs(){
 return `<fieldset><legend>Condições do plano Barber</legend>${Object.entries(barberPlanFields).map(([key,label])=>`<label>${label}<input name="${key}" type="number" min="${key==='included_barbers'?1:0}" step="${['implementation_fee','addon_fee','monthly_commission'].includes(key)?'0.01':'1'}" required value="${key==='included_barbers'?1:0}"></label>`).join('')}<p class="v35-muted">A mensalidade começa no segundo mês. Personalizações não acumulam. Correções de bugs valem para todos os planos.</p></fieldset>`;
}
function plans(){const p=planProduct;const root=$('v35-plans');root.innerHTML=topbar('Planos e permissões','Catálogos de planos por produto.')+`<div class="v35-tabs">${Object.entries(names).map(([k,n])=>`<button class="${p===k?'selected':''}" data-plan-product="${k}">${n}</button>`).join('')}</div><div class="v35-two"><div class="v35-card"><h3>Configurar plano · ${names[p]}</h3><form id="v35-plan-form"><label>Nome do plano<input name="name" required maxlength="60"></label><label>Mensalidade padrão (R$)<input name="monthly_fee" type="number" min="0" step="0.01" required></label>${p==='barber'?barberPlanInputs():''}<fieldset><legend>Módulos disponíveis</legend><div class="v35-feature-grid">${Object.entries(data.modules[p]).map(([k,n])=>`<label><input type="checkbox" name="feature" value="${k}" ${p==='barber'&&['bookings','customers','catalog','finance'].includes(k)?'checked':''}> ${n}</label>`).join('')}</div></fieldset><button class="btn">Salvar plano</button><p class="v35-form-status" role="status"></p></form></div><div class="v35-card"><h3>Planos desta plataforma</h3>${data.plans.filter(x=>x.product===p).map(x=>`<article class="v35-plan"><div><strong>${esc(x.name)}</strong><span>${money(x.monthly_fee)} / mês</span></div><p class="v35-muted">${x.features.map(k=>esc(data.modules[p][k]||k)).join(' · ')||'Nenhum módulo contratado'}</p><button class="btn small alt" data-plan-edit="${x.id}">Editar</button></article>`).join('')||'<p class="v35-muted">Crie o primeiro plano. Os clientes atuais continuam com seu acesso existente até você vincular um plano.</p>'}<p class="v35-muted">O vínculo é feito na assinatura do cliente. Atualizar o preço padrão não altera o valor negociado nas assinaturas existentes.</p></div></div>`;
 root.querySelector('form').onsubmit=e=>saveForm(e,'plan',f=>({product:p,name:f.get('name'),monthly_fee:Number(f.get('monthly_fee')),features:f.getAll('feature'),...(p==='barber'?{barber_terms:Object.fromEntries(Object.keys(barberPlanFields).map(key=>[key,Number(f.get(key))]))}:{})}));}
async function saveForm(e,action,body){e.preventDefault();const f=e.target,b=f.querySelector('button[type="submit"]')||f.querySelector('button'),s=f.querySelector('.v35-form-status');b.disabled=true;s.textContent='Salvando…';try{await api(action,body(new FormData(f)));await refresh();if(action==='plan')notice('Plano salvo.');else s.textContent='Confirmado no servidor.';return true}catch(err){s.textContent=err.message;return false}finally{b.disabled=false}}
async function editAdminAccess(client){
 if(!client)return;
 const dialog=modal('Login administrativo · '+client.name,`<p data-access-status role="status">Carregando acesso…</p>
 <form hidden><label>Nome<input name="name" required maxlength="120"></label>
 <label>E-mail de login<input name="email" type="email" required maxlength="254"></label>
 <label>Nova senha (opcional)<input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password"></label>
 <button class="btn">Salvar login</button></form>`);
 const status=dialog.querySelector('[data-access-status]'),form=dialog.querySelector('form');
 const url='/api/admin-access?'+new URLSearchParams({product:client.product,id:client.id});
 async function request(method,body,path=url){
  const session=(await window.BOLT_SUPABASE.auth.getSession()).data?.session;
  if(!session?.access_token)throw Error('Entre novamente no Master.');
  const response=await fetch(path,{method,headers:{authorization:'Bearer '+session.access_token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const result=await response.json();
  if(!response.ok){
   const error=Error(result.error||'Não foi possível atualizar o acesso.');
   error.code=result.code;
   throw error;
  }
  return result;
 }
 try{
  const account=await request('GET');
  form.elements.name.value=account.name;
  form.elements.email.value=account.email;
  form.hidden=false;
  status.textContent='Preencha a nova senha apenas se quiser alterá-la.';
  form.onsubmit=async event=>{
   event.preventDefault();
   const button=form.querySelector('button');
   button.disabled=true;
   status.textContent='Salvando…';
   try{
    await request('PUT',{...Object.fromEntries(new FormData(form)),user_id:account.id});
    form.elements.password.value='';
    status.textContent='Login atualizado.';
   }catch(error){status.textContent=error.message}
   finally{button.disabled=false}
  };
 }catch(error){
  if(error.code!=='no_admin_access'||client.product!=='church'){
   status.textContent=error.message;
   return;
  }
  const button=form.querySelector('button');
  const password=form.elements.password;
  form.elements.name.value=client.owner_name||'';
  form.elements.email.value=client.contact_email||'';
  password.required=true;
  password.closest('label').firstChild.textContent='Senha provisória (mínimo de 12 caracteres)';
  button.textContent='Criar login administrativo';
  form.hidden=false;
  status.textContent='O login será criado e vinculado a esta igreja ao salvar.';
  form.onsubmit=async event=>{
   event.preventDefault();
   if(button.disabled)return;
   button.disabled=true;
   status.textContent='Criando login…';
   try{
    await request('POST',{...Object.fromEntries(new FormData(form)),product:'church',slug:client.slug},'/api/provision-commercial');
    password.value='';
    form.hidden=true;
    status.textContent='Login criado e vinculado à igreja.';
   }catch(error){status.textContent=error.message}
   finally{button.disabled=false}
  };
 }
}
function modal(title,html){$('v35-dialog')?.remove();const d=document.createElement('dialog');d.id='v35-dialog';d.className='bolt-shell-dialog';d.innerHTML=`<header><h2>${esc(title)}</h2><button type="button" data-close aria-label="Fechar">×</button></header>${html}`;document.body.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());d.showModal();return d}
function subscription(id){const c=data.clients.find(c=>c.id===id);if(!c)return;const s=sub(c),d=modal('Assinatura · '+c.name,`<form><label>Plano<select name="plan_id"><option value="">Sem restrição de módulos</option>${data.plans.filter(p=>p.product===c.product).map(p=>`<option value="${p.id}" ${s?.plan_id===p.id?'selected':''}>${esc(p.name)} · ${money(p.monthly_fee)}</option>`).join('')}</select></label><label>Valor mensal negociado (R$)<input name="monthly_fee" type="number" min="0" step="0.01" required value="${s?.monthly_fee??c.monthly_fee??0}"></label>${c.product==='barber'&&data.plans.some(p=>p.barber_terms)?`<label>Barbeiros adicionais<input name="barber_addons" type="number" min="0" step="1" required value="${s?.barber_addons??0}"></label>`:''}<label>Situação<select name="status">${['active','trial','paused','cancelled'].map(k=>`<option value="${k}" ${s?.status===k?'selected':''}>${states[k]}</option>`).join('')}</select></label><p>Este controle registra o contrato. Pausar o acesso ao sistema é feito no cadastro do cliente.</p><button type="submit">Salvar assinatura</button><p class="v35-form-status" role="status"></p></form>`);const f=d.querySelector('form');const suggest=()=>{const p=data.plans.find(p=>p.id===f.elements.plan_id.value),addons=f.elements.barber_addons;if(!p)return;if(addons){addons.max=p.barber_terms?.max_addons??0;addons.value=Math.min(Number(addons.value),Number(addons.max));}f.elements.monthly_fee.value=(Number(p.monthly_fee)+Number(addons?.value??0)*Number(p.barber_terms?.addon_fee??0)).toFixed(2)};f.elements.plan_id.onchange=suggest;if(f.elements.barber_addons)f.elements.barber_addons.onchange=suggest;f.onsubmit=async e=>{if(await saveForm(e,'subscription',f=>({product:c.product,slug:c.slug,plan_id:f.get('plan_id'),monthly_fee:Number(f.get('monthly_fee')),status:f.get('status'),...(f.has('barber_addons')?{barber_addons:Number(f.get('barber_addons'))}:{})})))d.close()}}
function billing(){const r=$('v35-billing');const financial=r.querySelector?.('[data-commercial-finance]');r.innerHTML=topbar('Assinaturas e recebimentos','Controle manual, persistido no servidor. Sem processamento de cobranças.')+`<div class="v35-card"><h3>Assinaturas cadastradas</h3><div class="v35-table-scroll"><table class="v35-table"><thead><tr><th>Cliente</th><th>Plataforma</th><th>Contrato</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${data.subscriptions.map(s=>{const c=clientFor(s);return c?`<tr><td>${esc(c.name)}</td><td>${names[c.product]}</td><td>${money(s.monthly_fee)} / mês</td><td>${states[s.status]}</td><td><div class="v35-actions"><button class="btn small alt" data-subscription="${c.id}">Editar</button><button class="btn small" data-invoice="${s.id}">Adicionar cobrança</button></div></td></tr>`:''}).join('')||'<tr><td colspan="5">Abra um cliente e configure a assinatura para começar.</td></tr>'}</tbody></table></div></div><div class="v35-card"><h3>Cobranças e pagamentos</h3><div class="v35-table-scroll"><table class="v35-table"><thead><tr><th>Cliente</th><th>Vencimento</th><th>Valor</th><th>Situação</th><th>Ação</th></tr></thead><tbody>${data.invoices.map(i=>{const s=data.subscriptions.find(s=>s.id===i.subscription_id),c=s&&clientFor(s);return `<tr><td>${esc(c?.name||'Cliente removido')}</td><td>${esc(i.due_date)}</td><td>${money(i.amount)}</td><td>${i.paid_at?'Pago em '+new Date(i.paid_at).toLocaleDateString('pt-BR'):i.due_date<new Date().toISOString().slice(0,10)?'Vencida':'Em aberto'}</td><td>${!i.paid_at?`<button class="btn small" data-payment="${i.id}">Registrar recebimento</button>`:'Confirmado'}</td></tr>`}).join('')||'<tr><td colspan="5">Nenhuma cobrança registrada.</td></tr>'}</tbody></table></div><p class="v35-muted">Pagamentos antigos salvos apenas neste navegador continuam no backup anterior; não foram importados automaticamente para evitar duplicidade.</p></div><div data-commercial-finance><button type="button" data-open-finance>Abrir financeiro por produto</button> <a href="/parceiros.html">Portal de parceiros</a></div>`;
 const slot=r.querySelector?.('[data-commercial-finance]');if(slot&&financial?.dataset?.loaded)slot.replaceWith(financial);
}
function invoice(id){const s=data.subscriptions.find(s=>s.id===id);if(!s)return;const c=clientFor(s),d=modal('Adicionar cobrança · '+c.name,`<form><label>Vencimento<input name="due_date" type="date" required></label><label>Valor (R$)<input name="amount" type="number" min="0" step="0.01" value="${s.monthly_fee}" required></label>${c.product==='barber'&&data.plans.find(p=>p.id===s.plan_id)?.barber_terms?`<label>Tipo<select name="billing_kind"><option value="implementation">Implantação</option><option value="monthly">Mensalidade</option></select></label>`:''}<p>Cadastre uma cobrança por vencimento. Ela não será enviada nem debitada automaticamente.</p><button type="submit">Criar cobrança</button><p class="v35-form-status" role="status"></p></form>`);const f=d.querySelector('form'),kind=f.elements.billing_kind;if(kind){const plan=data.plans.find(p=>p.id===s.plan_id);const suggest=()=>{f.elements.amount.value=kind.value==='implementation'?plan.barber_terms.implementation_fee:s.monthly_fee};kind.onchange=suggest;suggest()}f.onsubmit=async e=>{if(await saveForm(e,'invoice',form=>({subscription_id:id,due_date:form.get('due_date'),amount:Number(form.get('amount')),billing_kind:form.get('billing_kind')})))d.close()}}
function tickets(){const r=$('v35-support');r.innerHTML=topbar('Central de suporte','Origem, cliente, mensagem e andamento de cada chamado.')+`<div class="v35-tabs">${[['all','Todos'],['open','Abertos'],['in_progress','Em atendimento'],['resolved','Resolvidos'],['closed','Encerrados']].map(([k,n])=>`<button class="${ticketFilter===k?'selected':''}" data-ticket-filter="${k}">${n}</button>`).join('')}</div><div class="v35-card">${data.tickets.filter(t=>ticketFilter==='all'||ticketFilter===t.status).map(t=>{const c=data.clients.find(c=>c.id===(t.tenant_id||t.client_id));return `<button class="v35-list-item" data-ticket="${t.id}"><span><strong>${esc(t.subject)}</strong><small>${esc(c?.name||'Cliente removido')} · ${c?names[c.product]:''} · ${esc(t.source)} · ${esc(t.requester_name)}</small><small>${new Date(t.created_at).toLocaleString('pt-BR')} · ${t.verified?'Conta autenticada':'Contato público não verificado'}</small></span><span class="v35-badge">${states[t.status]}</span></button>`}).join('')||'<p class="v35-muted">Nenhum chamado neste filtro.</p>'}</div>`;
 const count=data.tickets.filter(t=>['open','in_progress'].includes(t.status)).length;$('v35-support-count').textContent=count?String(count):''}
function ticket(id){const t=data.tickets.find(t=>t.id===id);if(!t)return;const c=data.clients.find(c=>c.id===(t.tenant_id||t.client_id)),d=modal(t.subject,`<p><strong>${esc(c?.name||'Cliente removido')}</strong> · ${esc(t.requester_name)}<br>${esc(t.contact)} · ${esc(t.source)}</p><p style="white-space:pre-wrap">${esc(t.message)}</p><form><label>Situação<select name="status">${['open','in_progress','resolved','closed'].map(s=>`<option value="${s}" ${t.status===s?'selected':''}>${states[s]}</option>`).join('')}</select></label><label>Resposta ao solicitante<textarea name="response" maxlength="3000" rows="5">${esc(t.response)}</textarea></label><p>A resposta ficará no histórico do solicitante autenticado. Contatos públicos devem ser respondidos pelo contato informado.</p><button type="submit">Salvar atendimento</button><p class="v35-form-status" role="status"></p></form>`);d.querySelector('form').onsubmit=async e=>{if(await saveForm(e,'ticket',f=>({id,status:f.get('status'),response:f.get('response')})))d.close()}}
function capacity(){const r=$('v35-capacity');let budget={};try{budget=JSON.parse(localStorage.getItem('bolt_capacity_alerts_v35')||'{}')}catch{};r.innerHTML=topbar('Capacidade e consumo','Medição sob demanda. Use os limites do seu contrato para configurar os alertas.',`<button class="btn" data-v35="usage">Medir agora</button>`)+`<div class="v35-two">${[['database_bytes','Banco de dados'],['storage_bytes','Arquivos Storage']].map(([key,label])=>{const limit=Number(budget[key]||0)*1048576,value=usage?.[key],pct=limit&&value!=null?Math.round(value/limit*100):null;return `<div class="v35-card"><h3>${label}</h3><strong class="v35-capacity-value">${bytes(value)}</strong><p class="v35-muted">Total do projeto Supabase, inclusive outros aplicativos.</p>${pct!=null?`<div class="v35-capacity-bar"><i class="${pct>=80?'warn':''}" style="width:${Math.min(pct,100)}%"></i></div><p>${pct}% do limite informado${pct>=80?' · Atenção à capacidade disponível.':''}</p>`:'<p>Informe seu limite para visualizar um alerta.</p>'}</div>`}).join('')}</div><div class="v35-card"><form id="v35-budget-form"><h3>Limites para alerta neste dispositivo</h3><div class="v35-two"><label>Limite do banco (MB)<input name="database_bytes" type="number" min="1" value="${Number(budget.database_bytes)||''}" placeholder="Conforme seu contrato"></label><label>Limite de arquivos (MB)<input name="storage_bytes" type="number" min="1" value="${Number(budget.storage_bytes)||''}" placeholder="Conforme seu contrato"></label></div><button class="btn">Salvar limites de alerta</button></form><p class="v35-muted">${usage?'Medido em '+new Date(usage.measured_at).toLocaleString('pt-BR')+'. ':''}O banco mostra a alocação física total; os arquivos usam os tamanhos registrados no Storage. O consumo por cliente é uma estimativa lógica, não uma divisão da alocação física. Egress, conexões, CPU e limites de Auth devem ser acompanhados no painel Supabase. Os alertas aparecem ao atualizar esta tela, sem monitoramento em segundo plano.</p></div>`;r.querySelector('form').onsubmit=e=>{e.preventDefault();localStorage.setItem('bolt_capacity_alerts_v35',JSON.stringify(Object.fromEntries(new FormData(e.target))));capacity()}}
async function measure(button){if(button)button.disabled=true;notice('Medindo banco e arquivos…');try{usage=(await api('usage')).usage;paint();notice('Consumo atualizado.')}catch(e){notice(e.message)}finally{if(button)button.disabled=false}}
function paint(){if(!data)return;const barberCount=$('boltbarber-count');if(barberCount)barberCount.textContent=data.clients.filter(c=>c.product==='barber').length+' empresa(s)';dashboard();plans();billing();tickets();capacity();for(const p of Object.keys(names))niche(p)}
function go(id){window.page(id);if(id==='dashboard')$('title').textContent='Visão geral';if(id==='support')$('title').textContent='Central de suporte';if(id==='capacity')$('title').textContent='Capacidade e consumo'}
function animateSection(id){
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const section=$(id);if(!section?.animate)return;
 section.animate([{opacity:.2,transform:'translateY(14px)'},{opacity:1,transform:'translateY(0)'}],{duration:340,easing:'cubic-bezier(.2,.8,.2,1)'});
 section.querySelectorAll('.v35-metric,.v35-card,.commercial-tile').forEach((card,index)=>card.animate?.([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:420,delay:Math.min(index*35,175),fill:'backwards',easing:'cubic-bezier(.2,.8,.2,1)'}));
}
function setup(){
 document.body.classList.add('bolt-master-v35');document.title='BOLT Master · Administração';$('title').textContent='Visão geral';$('subtitle').textContent='Gestão do ecossistema BOLT';
 const mobileMenu=document.createElement('button');mobileMenu.className='v35-mobile-menu';mobileMenu.type='button';mobileMenu.textContent='Menu';mobileMenu.setAttribute('aria-label','Abrir menu do Master');mobileMenu.onclick=()=>{const d=modal('Navegação',Object.entries({dashboard:'Visão geral',commercial:'Comercial',create:'Novo cliente',plans:'Planos e permissões',billing:'Financeiro',support:'Central de suporte',capacity:'Capacidade e consumo',settings:'Backup'}).map(([id,label])=>'<p><button type="button" data-go-page="'+id+'">'+label+'</button></p>').join(''));d.querySelectorAll('[data-go-page]').forEach(b=>b.onclick=()=>{d.close();go(b.dataset.goPage)})};document.querySelector('.mobile-brand').append(mobileMenu);
 const aside=document.querySelector('aside');for(const [id,title]of [['support','Suporte'],['capacity','Capacidade e consumo'],['barberClients','BOLT Barber']]){const b=document.createElement('button');b.className='nav';b.innerHTML=title+(id==='support'?' <span id="v35-support-count"></span>':'');b.onclick=()=>go(id);aside.append(b);const section=document.createElement('section');section.id=id;section.className='hidden';document.querySelector('main').append(section)}
 const noticeEl=document.createElement('p');noticeEl.id='v35-notice';noticeEl.setAttribute('role','status');noticeEl.hidden=true;document.querySelector('main header').after(noticeEl);
 for(const id of ['dashboard','plans','billing','companies','classClients','churchClients','barberClients','support','capacity']){const root=document.createElement('div');root.id='v35-'+id;root.className='v35-root';root.innerHTML='<div class="v35-empty">Entre no Master para carregar os dados.</div>';$ (id).prepend(root);$(id).classList.add('v35-managed')}
 window.askBolt=q=>{q=String(q||'').trim();if(!q)return;const query=q.toLocaleLowerCase('pt-BR');let answer='Posso ajudar com clientes, planos, receita, inadimplência e chamados. Os valores são os da última atualização do painel.';if(!data)answer='Atualize o painel para consultar os dados da operação.';else if(/inadimpl|vencid/.test(query))answer=data.metrics.overdue_clients+' cliente(s) com cobrança vencida, totalizando '+money(data.metrics.overdue_amount)+'.';else if(/recebid|pagamento/.test(query))answer='Recebido neste mês: '+money(data.metrics.received)+'.';else if(/receita|faturamento/.test(query))answer='Receita mensal prevista: '+money(data.metrics.mrr)+'. Recebido neste mês: '+money(data.metrics.received)+'.';else if(/cliente|empresa/.test(query))answer='São '+data.clients.length+' clientes: '+Object.entries(names).map(([key,name])=>data.clients.filter(c=>c.product===key).length+' no '+name).join(', ')+'.';else if(/plano/.test(query))answer=data.plans.length+' plano(s) configurado(s) no ecossistema.';else if(/chamado|suporte/.test(query))answer=data.tickets.filter(t=>['open','in_progress'].includes(t.status)).length+' chamado(s) aguardando conclusão. Abra a Central de suporte para acompanhar.';$('boltMessages').textContent='Você: '+q+'\n\nBolt: '+answer;$('boltQuestion').value=''};
 const oldRender=window.render;window.render=function(...args){const r=oldRender?.apply(this,args);paint();return r};
 const oldPage=window.page;window.page=function(id,...args){const r=oldPage.call(this,id,...args);if(id==='dashboard')$('title').textContent='Visão geral';if(id==='support')$('title').textContent='Central de suporte';if(id==='capacity')$('title').textContent='Capacidade e consumo';animateSection(id);return r};
 const oldInit=window.boltCloudInit;window.boltCloudInit=function(...args){const r=oldInit?.apply(this,args);void refresh();return r};
 window.addEventListener('bolt:clients-refreshed',()=>{if(!document.documentElement.classList.contains('bolt-locked'))void refresh()});
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)b.animate?.([{opacity:.6,boxShadow:'0 0 0 0 #8b5cf688'},{opacity:1,boxShadow:'0 0 0 10px #8b5cf600'}],{duration:420,easing:'ease-out'});const ds=b.dataset;
 if(Object.hasOwn(ds,'openFinance')){const node=b.closest('[data-commercial-finance]');node.dataset.loaded='1';window.BOLT_COMMERCIAL_FINANCE?.mount(node,window.BOLT_SUPABASE)}
 if(ds.v35==='refresh')void refresh();if(ds.v35==='usage')void measure(b);if(ds.v35==='billing')go('billing');
 if(ds.niche)go({buy:'companies',class:'classClients',church:'churchClients',barber:'barberClients'}[ds.niche]);
 if(ds.planProduct){planProduct=ds.planProduct;plans()}
 if(ds.planEdit){const p=data.plans.find(p=>p.id===ds.planEdit),f=$('v35-plan-form');f.elements.name.value=p.name;f.elements.monthly_fee.value=p.monthly_fee;if(p.barber_terms)for(const key of Object.keys(barberPlanFields)){if(f.elements[key])f.elements[key].value=p.barber_terms[key]}f.querySelectorAll('[name=feature]').forEach(c=>c.checked=p.features.includes(c.value));f.elements.name.focus()}
 if(ds.subscription)subscription(ds.subscription);if(ds.invoice)invoice(ds.invoice);if(ds.ticket)ticket(ds.ticket);if(ds.ticketFilter){ticketFilter=ds.ticketFilter;tickets()}
 if(ds.payment){const i=data.invoices.find(i=>i.id===ds.payment),s=data.subscriptions.find(s=>s.id===i.subscription_id),c=clientFor(s);if(confirm('Confirmar recebimento de '+money(i.amount)+' de '+c.name+'?')){b.disabled=true;try{await api('payment',{id:i.id});await refresh()}catch(err){notice(err.message);b.disabled=false}}}
 if(Object.hasOwn(ds,'installBarber'))void installBarberDemo(b);
 if(ds.newClient){if(ds.newClient==='buy')go('create');else if(ds.newClient==='barber')window.boltNewBarberClient();else window.boltEditCommercial(ds.newClient)}
 if(ds.adminAccess)void editAdminAccess(data.clients.find(c=>c.id===ds.adminAccess));
 if(ds.editClient){const c=data.clients.find(c=>c.id===ds.editClient);if(c.product==='buy')window.edit(encodeURIComponent(c.slug));else window.boltEditCommercial(c.product,c.id)}
 if(ds.studio){const c=data.clients.find(c=>c.id===ds.studio);if(c.product==='buy')window.boltStudioOpen(c.slug);else if(c.product==='barber')window.boltStudioCentralOpen('barber',c.id);else window.boltStudioCentralOpen()}
 });
 document.addEventListener('input',e=>{const p=e.target.dataset.clientSearch;if(p){const value=e.target.value,start=e.target.selectionStart;filters[p].q=value;niche(p);const input=document.querySelector('[data-client-search="'+p+'"]');input.focus();input.setSelectionRange(start,start)}});
 document.addEventListener('change',e=>{const p=e.target.dataset.clientStatus;if(p){filters[p].status=e.target.value;niche(p)}});
 const afterDelete=window.boltAfterClientDelete;window.boltAfterClientDelete=function(...a){afterDelete?.apply(this,a);usage=null;void refresh()};
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup);else setup();
})();
