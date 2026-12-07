(() => {
 'use strict';
 window.BOLT_MOVEMENT = { mount };
 function mount(container) {
 if (!container) return;
 const root = container.querySelector('#movement');
 const dialog = container.querySelector('#movement-dialog');
 const client = window.BOLT_WORKSPACE.client();
 const endpoint = '/api/church-movement?slug=pibinhumas';
 const currency = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const localDate = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',dateStyle:'short'});
 const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money = cents => currency.format(cents/100);
 const brDate = iso => iso.split('-').reverse().join('/');
 const today = () => localDate.format(new Date());
 const monthOf = (first,index) => {
  const [year,month] = first.split('-').map(Number);
  const date = new Date(Date.UTC(year,month-1+index,1));
  return date.toISOString().slice(0,7);
 };
 function schedule(booklet) {
  const totals = new Map();
  for (const payment of booklet.payments) if (!payment.reversed) {
   totals.set(payment.installment,(totals.get(payment.installment)||0)+payment.amountCents);
  }
  return Array.from({length:30},(_,index) => {
   const month = monthOf(booklet.firstMonth,index);
   const [year,number] = month.split('-').map(Number);
   const day = Math.min(booklet.dueDay,new Date(Date.UTC(year,number,0)).getUTCDate());
   const due = month+'-'+String(day).padStart(2,'0');
   const paid = totals.get(index+1)||0;
   return { number:index+1, due, paid, remaining:booklet.monthlyCents-paid };
  });
 }
 let state, campaignId, query = '', saving = false;
 let month = today().slice(0,7);
 dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
 async function api(input) {
  const session = (await client.auth.getSession()).data?.session;
  if (!session) throw Error('Entre pelo painel administrativo da igreja para acessar o Movimento.');
  const response = await fetch(endpoint,{
   method:input?'POST':'GET', headers:{authorization:'Bearer '+session.access_token,'content-type':'application/json'},
   ...(input ? {body:JSON.stringify(input)} : {})
  });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw Error(data.error || 'Movimento indisponível.');
  return data;
 }
 function render() {
  if (!state.campaigns.some(entry=>entry.id===campaignId)) campaignId = state.campaigns[0]?.id;
  const booklets = state.booklets.filter(entry=>entry.campaignId===campaignId);
  const now = today();
  const totals = { expected:0, received:0, monthDue:0, monthPaid:0, late:0 };
  for (const booklet of booklets) {
   totals.expected += booklet.monthlyCents*30;
   for (const payment of booklet.payments) if (!payment.reversed) {
    totals.received += payment.amountCents;
    if(payment.paidOn.startsWith(month)) totals.monthPaid += payment.amountCents;
   }
   for (const installment of schedule(booklet)) {
    if(installment.due.startsWith(month)) totals.monthDue += booklet.monthlyCents;
    if(installment.due < now) totals.late += installment.remaining;
   }
  }
  const metrics = [
   ['Total previsto',totals.expected],['Total recebido',totals.received,'received'],['Saldo a receber',totals.expected-totals.received],
   ['Vencimentos no mês',totals.monthDue],['Recebido no mês',totals.monthPaid,'received'],['Em atraso hoje',totals.late,'late']
  ];
  const progress = totals.expected ? Math.min(100,Math.round(totals.received/totals.expected*100)) : 0;
  const title = state.campaigns.find(entry=>entry.id===campaignId)?.name;
  root.innerHTML = `<header class="movement-hero">
   <div><span>${esc(state.church)}</span><h1>Movimento</h1><p>${title ? esc(title) : 'Campanhas e contribuições da igreja'}</p></div>
   <div class="movement-actions"><button data-action="refresh">Atualizar</button>
    ${campaignId ? '<button data-action="booklet" class="movement-primary">+ Novo carnê</button>' : '<button data-action="campaign" class="movement-primary">+ Criar movimento</button>'}
   </div>
   ${campaignId ? `<div class="movement-progress"><div><small>Progresso da arrecadação</small><strong>${progress}%</strong></div>
    <progress aria-label="Progresso da arrecadação" max="100" value="${progress}"></progress></div>` : ''}
  </header>
  ${campaignId ? `<section class="movement-panel movement-filters">
   <label>Movimento<select id="movement-campaign">${state.campaigns.map(entry=>`<option value="${esc(entry.id)}">${esc(entry.name)}</option>`).join('')}</select></label>
   <label>Mês de referência<input id="movement-month" type="month" value="${esc(month)}"></label>
   <button data-action="campaign">+ Criar movimento</button>
  </section>
  <div class="movement-metrics">${metrics.map(([label,value,tone])=>`<article class="movement-panel" data-tone="${tone||''}"><small>${label}</small><strong>${money(value)}</strong></article>`).join('')}</div>
  <section class="movement-panel">
   <div class="movement-bar"><div><h2>Carnês e participantes</h2><small>${booklets.length} carnê(s)</small></div>
    <label>Buscar participante ou carnê<input id="movement-query" type="search" value="${esc(query)}"></label></div>
   <div class="movement-list"></div>
  </section>` : `<section class="movement-panel movement-empty"><h2>Crie seu primeiro movimento</h2><p>Em seguida, cadastre os carnês da campanha para acompanhar as parcelas e os pagamentos.</p></section>`}
  <p role="status" class="move-status"></p>`;
  if(!campaignId) return;
  const selector = root.querySelector('#movement-campaign');
  selector.value = campaignId;
  selector.onchange = () => { campaignId = selector.value; query=''; render(); };
  const period = root.querySelector('#movement-month');
  period.onchange = () => { if(period.value) month=period.value; render(); };
  function list() {
   const text = query.trim().toLocaleLowerCase('pt-BR');
   root.querySelector('.movement-list').innerHTML = booklets
    .filter(entry=>(entry.name+' '+entry.code).toLocaleLowerCase('pt-BR').includes(text))
    .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
    .map(entry=>{
     const installments=schedule(entry);
     const next=installments.find(part=>part.remaining>0);
     const initials=entry.name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
     return `<article class="movement-entry">
      <div class="movement-person"><span aria-hidden="true">${esc(initials)}</span><div><strong>${esc(entry.name)}</strong><small>${entry.code ? 'Carnê '+esc(entry.code)+' · ' : ''}${installments.filter(part=>!part.remaining).length}/30 quitadas</small></div></div>
      <div><small>Valor mensal</small><strong>${money(entry.monthlyCents)}</strong></div>
      <div><small>Próxima em aberto</small><strong>${next ? brDate(next.due) : 'Quitado'}</strong></div>
      <button data-action="open" data-id="${esc(entry.id)}">Ver parcelas</button>
     </article>`;
    }).join('') || '<p>Nenhum carnê nesta lista.</p>';
  }
  root.querySelector('#movement-query').oninput = event => { query=event.target.value; list(); };
  list();
 }
 async function load() {
  try { state = await api(); if(root.isConnected) render(); }
  catch(error) {
   if(state && root.querySelector('.move-status')) root.querySelector('.move-status').textContent=error.message;
   else root.innerHTML = `<section class="movement-panel"><h1>Movimento</h1><p role="alert">${esc(error.message)}</p><div class="movement-actions"><button data-action="refresh">Tentar novamente</button></div></section>`;
  } finally { root.removeAttribute('aria-busy'); }
 }
 function content(title,html,wide=false) {
  dialog.classList.toggle('movement-wide',wide);
  dialog.innerHTML = `<h2 id="movement-dialog-title">${esc(title)}</h2>${html}`;
  if(!dialog.open) dialog.showModal();
 }
 function openBooklet(booklet) {
  const now=today();
  content(booklet.name,`<div class="movement-summary">
   <p>${booklet.code ? 'Carnê '+esc(booklet.code)+' · ' : ''}30 parcelas de ${money(booklet.monthlyCents)} · Vencimento no dia ${booklet.dueDay}</p>
   <button data-close>Fechar</button>
   <details open><summary>Parcelas</summary><div class="movement-rows">${schedule(booklet).map(part=>{
    const status=part.remaining===0?'Paga':part.due<now?(part.paid?'Parcial em atraso':'Vencida'):(part.paid?'Parcial':'Em aberto');
    return `<div class="movement-installment"><div><strong>Parcela ${part.number}/30</strong> · <small>${brDate(part.due)}</small>
     <span class="movement-tag" data-status="${status}">${status}</span><br><small>${part.remaining ? 'Saldo '+money(part.remaining) : money(part.paid)+' recebido'}</small></div>
     ${part.remaining?`<button data-pay="${part.number}">Registrar pagamento</button>`:''}</div>`;
   }).join('')}</div></details>
   <details><summary>Histórico de pagamentos</summary>
    ${booklet.payments.length ? `<ul class="movement-history">${[...booklet.payments].reverse().map(entry=>`<li>
     <strong>${money(entry.amountCents)}</strong> · Parcela ${entry.installment} · ${brDate(entry.paidOn)}<br>
     <small>Registrado por ${esc(entry.actor)}${entry.note?' · '+esc(entry.note):''}</small>
     ${entry.reversed ? `<p>Estornado por ${esc(entry.reversed.actor)} · ${esc(entry.reversed.reason)}</p>` : `<button data-reverse="${esc(entry.id)}">Estornar</button>`}
    </li>`).join('')}</ul>` : '<p>Nenhum pagamento registrado.</p>'}</details>
  </div>`,true);
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.querySelectorAll('[data-pay]').forEach(button=>button.onclick=()=>form('pay',booklet,Number(button.dataset.pay)));
  dialog.querySelectorAll('[data-reverse]').forEach(button=>button.onclick=()=>form('reverse',booklet,button.dataset.reverse));
 }
 function form(action,booklet,id) {
  const part = action==='pay' ? schedule(booklet)[id-1] : null;
  const config = {
   campaign:['Criar movimento','<label>Nome do movimento<input name="name" required maxlength="140"></label>','Criar movimento'],
   booklet:['Novo carnê',`<label>Nome completo<input name="name" required maxlength="140" autocomplete="off"></label>
    <label>Número do carnê (opcional)<input name="code" maxlength="40"></label>
    <label>Valor mensal (R$)<input name="monthlyCents" type="number" step="0.01" min="0.01" max="1000000" required></label>
    <label>Melhor dia para pagar<input name="dueDay" type="number" min="1" max="31" required></label>
    <label>Mês da primeira parcela<input name="firstMonth" type="month" required value="${today().slice(0,7)}"></label>
    <p>Serão geradas 30 parcelas. Nos meses mais curtos, o vencimento cai no último dia do mês.</p>`,'Criar carnê'],
   pay:['Registrar pagamento',part?`<p>Parcela ${id}/30 · Saldo ${money(part.remaining)}</p>
    <label>Valor recebido (R$)<input name="amountCents" type="number" step="0.01" min="0.01" max="${part.remaining/100}" required value="${(part.remaining/100).toFixed(2)}"></label>
    <label>Data do pagamento<input name="paidOn" type="date" required value="${today()}" max="${today()}"></label>
    <label>Observação (opcional)<input name="note" maxlength="200"></label>`:'','Registrar pagamento'],
   reverse:['Estornar pagamento','<p>O valor voltará ao saldo em aberto. O registro original ficará no histórico.</p><label>Motivo do estorno<input name="note" required maxlength="200"></label>','Confirmar estorno']
  };
  const [title,fields,label]=config[action];
  content(title,`<form>${fields}<p class="move-status" role="status"></p><div class="movement-actions">
   <button type="button" data-close>Cancelar</button><button class="movement-primary" type="submit">${label}</button></div></form>`);
  const cancel=dialog.querySelector('[data-close]');
  const submit=dialog.querySelector('[type=submit]');
  cancel.onclick=()=>booklet?openBooklet(booklet):dialog.close();
  let operationId, signature;
  dialog.querySelector('form').onsubmit=async event=>{
   event.preventDefault();
   if(saving)return;
   const input={...Object.fromEntries(new FormData(event.currentTarget)), action, campaignId, bookletId:booklet?.id};
   for(const field of ['monthlyCents','amountCents']) if(input[field]) input[field]=Math.round(Number(input[field])*100);
   if(input.dueDay) input.dueDay=Number(input.dueDay);
   if(action==='pay') input.installment=id;
   if(action==='reverse') input.paymentId=id;
   const nextSignature=JSON.stringify(input);
   if(signature!==nextSignature){ signature=nextSignature; operationId=crypto.randomUUID(); }
   saving=cancel.disabled=submit.disabled=true;
   try {
    state=await api({...input,operationId});
    if(action==='campaign') campaignId=operationId;
    render();
    if(booklet || action==='booklet') openBooklet(state.booklets.find(entry=>entry.id===(booklet?.id||operationId)));
    else dialog.close();
   } catch(error){dialog.querySelector('.move-status').textContent=error.message;}
   finally {saving=cancel.disabled=submit.disabled=false;}
  };
 }
 root.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');
  if(!button)return;
  const {action,id}=button.dataset;
  if(action==='refresh') void load();
  else if(action==='open') openBooklet(state.booklets.find(entry=>entry.id===id));
  else form(action);
 });
 void load();
 }
})();
