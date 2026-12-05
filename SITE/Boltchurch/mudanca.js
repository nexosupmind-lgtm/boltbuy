(() => {
 'use strict';
 const slug = 'pibinhumas';
 const root = document.querySelector('#move');
 const dialog = document.querySelector('#move-dialog');
 const client = window.BOLT_WORKSPACE.client();
 const panel = '/Boltchurch/?slug=' + slug;
 const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
 }[char]));
 const actions = { send: 'Saída da igreja', receive: 'Chegada ao destino', inventory: 'Ajuste do inventário' };
 const time = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
 });
 let state;
 let selected = '';
 let search = '';
 let saving = false;
 dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });

 async function api(data) {
  const session = (await client.auth.getSession()).data?.session;
  if (!session) throw Object.assign(Error('Entre para acessar a mudança.'), { status: 401 });
  const response = await fetch('/api/church-move?slug=' + slug, {
   method: data ? 'POST' : 'GET',
   headers: { authorization: 'Bearer ' + session.access_token, 'content-type': 'application/json' },
   ...(data ? { body: JSON.stringify(data) } : {})
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(Error(result.error || 'Serviço indisponível.'), { status: response.status });
  return result;
 }
 function login(message) {
  root.innerHTML = `<section class="move-panel move-login">
   <h1>Controle da mudança</h1>
   <p class="move-status" role="status">${escape(message)}</p>
   <form id="move-login">
    <label>E-mail<input type="email" name="email" autocomplete="username" required></label>
    <label>Senha<input type="password" name="password" autocomplete="current-password" required></label>
    <button class="move-primary">Entrar</button>
   </form>
  </section>`;
  root.querySelector('form').onsubmit = async event => {
   event.preventDefault();
   const form = event.currentTarget;
   const button = form.querySelector('button');
   button.disabled = true;
   try {
    const { error } = await client.auth.signInWithPassword(Object.fromEntries(new FormData(form)));
    if (error) throw Error('Confira seu e-mail e sua senha.');
    await load();
   } catch (error) {
    root.querySelector('.move-status').textContent = error.message;
   } finally { button.disabled = false; }
  };
 }
 async function load() {
  try { state = await api(); render(); }
  catch (error) {
   if ([401,403].includes(error.status)) login(error.message);
   else if (state) root.querySelector('.move-status').textContent = error.message;
   else root.innerHTML = `<p role="alert">${escape(error.message)}</p><button onclick="location.reload()">Tentar novamente</button>`;
  } finally { root.removeAttribute('aria-busy'); }
 }
 function itemView(item) {
  const origin = item.quantity - item.sent;
  const transit = item.sent - item.received;
  return `<article class="move-item">
   <div class="move-bar"><div><h3>${escape(item.name)}</h3><small>Origem: ${escape(item.origin)}</small></div>
   <div class="move-actions">
    <button data-action="send" data-id="${item.id}" ${origin ? '' : 'disabled'}>Registrar saída</button>
    <button data-action="receive" data-id="${item.id}" ${transit ? '' : 'disabled'}>Confirmar chegada</button>
    ${state.admin ? `<button data-action="inventory" data-id="${item.id}">Ajustar total</button>` : ''}
   </div></div>
   <div class="move-states"><span>Total <strong>${item.quantity}</strong></span><span>Na origem <strong>${origin}</strong></span>
    <span>Em transporte <strong>${transit}</strong></span><span>No destino <strong>${item.received}</strong></span></div>
  </article>`;
 }
 function groups() {
  const query = search.trim().toLocaleLowerCase('pt-BR');
  const filtered = state.groups.filter(group => !selected || group.id === selected);
  root.querySelector('#move-groups').innerHTML = filtered.map(group => {
   const items = state.items.filter(item => item.groupId === group.id && (item.name+' '+item.origin).toLocaleLowerCase('pt-BR').includes(query));
   return `<section class="move-panel move-group">
    <div class="move-bar">
     <div><h2>${escape(group.name)}</h2><p>Responsável: ${escape(group.responsible)}</p></div>
     ${state.admin ? `<div class="move-actions">
      <button data-action="group" data-id="${group.id}">Editar grupo</button>
      <button data-action="item" data-id="${group.id}">Cadastrar item</button>
      <button data-action="access" data-id="${group.id}">Acesso do responsável</button>
     </div>` : ''}
    </div>
    ${group.people ? `<p>Equipe: ${escape(group.people)}</p>` : ''}
    ${state.admin && group.loginEmail ? `<small>Login vinculado: ${escape(group.loginEmail)}</small>` : ''}
    <div class="move-items">${items.map(itemView).join('') || '<p>Nenhum item nesta lista.</p>'}</div>
   </section>`;
  }).join('') || '<p>Nenhum grupo cadastrado.</p>';
 }
 function render() {
  const total = state.items.reduce((sum,item) => sum + item.quantity, 0);
  const sent = state.items.reduce((sum,item) => sum + item.sent, 0);
  const arrived = state.items.reduce((sum,item) => sum + item.received, 0);
  const items = new Map(state.items.map(item => [item.id,item]));
  root.innerHTML = `<header>
   <div><h1>Controle da mudança</h1><p>${escape(state.church)}</p></div>
   <div class="move-actions">
    ${state.admin ? `<a class="move-button" href="${panel}">Painel da igreja</a>` : ''}
    <button data-action="refresh">Atualizar</button><button data-action="logout">Sair</button>
   </div>
  </header>
  <div class="move-metrics" aria-label="Quantidades por etapa">
   <div><small>Total</small><strong>${total}</strong></div><div><small>Na origem</small><strong>${total-sent}</strong></div>
   <div><small>Em transporte</small><strong>${sent-arrived}</strong></div><div><small>No destino</small><strong>${arrived}</strong></div>
  </div>
  <div class="move-progress"><small>${arrived} de ${total} unidades recebidas no destino</small><progress aria-label="Recebimento" value="${arrived}" max="${total || 1}"></progress></div>
  <section class="move-panel">
   <div class="move-bar"><h2>Grupos e inventário</h2>
    <div class="move-actions">
     ${state.admin ? '<button class="move-primary" data-action="group">Criar grupo</button>' : ''}
     ${state.admin ? '<button data-action="copy">Copiar link dos responsáveis</button>' : ''}
    </div>
   </div>
   <div class="move-actions" style="margin-top:12px">
    <label>Grupo<select id="move-filter"><option value="">Todos os grupos</option>${state.groups.map(group => `<option value="${group.id}">${escape(group.name)}</option>`).join('')}</select></label>
    <label>Buscar item ou local<input type="search" id="move-search" value="${escape(search)}"></label>
   </div>
   <p class="move-status" role="status"></p>
  </section>
  <div id="move-groups"></div>
  <section class="move-panel"><h2>Histórico de conferência</h2>
   ${state.history.length ? `<ol class="move-history">${state.history.map(event => `<li><strong>${escape(items.get(event.itemId)?.name)}</strong> · ${actions[event.action]}: ${event.quantity}<br><small>${time.format(new Date(event.at))} · ${escape(event.by)}${event.note ? ' · '+escape(event.note) : ''}</small></li>`).join('')}</ol>` : '<p>Nenhuma movimentação registrada.</p>'}
  </section>`;
  root.querySelector('#move-filter').value = selected;
  root.querySelector('#move-filter').onchange = event => { selected = event.target.value; groups(); };
  root.querySelector('#move-search').oninput = event => { search = event.target.value; groups(); };
  groups();
 }
 function openForm(action,id) {
  const group = state.groups.find(entry => entry.id === id);
  const item = state.items.find(entry => entry.id === id);
  const config = {
   group: [group ? 'Editar grupo' : 'Criar grupo', `<label>Nome do grupo<input name="name" required maxlength="100" value="${escape(group?.name)}"></label>
    <label>Responsável<input name="responsible" required maxlength="120" value="${escape(group?.responsible)}"></label>
    <label>Pessoas envolvidas <small>Um nome por linha</small><textarea name="people" rows="4" maxlength="1500">${escape(group?.people)}</textarea></label>`],
   item: ['Cadastrar item · '+group?.name, '<label>Item<input name="name" required maxlength="120"></label><label>Local na igreja de origem<input name="origin" required maxlength="100"></label><label>Quantidade<input name="quantity" type="number" min="1" max="100000" required></label>'],
   access: ['Acesso · '+group?.name, `<label>E-mail<input name="email" type="email" required value="${escape(group?.loginEmail)}"></label>
    <label>Tipo de acesso<select name="mode"><option value="new">Criar login</option><option value="existing">Vincular conta existente</option></select></label>
    <label data-password>Senha provisória<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label>
    <p>O acesso fica limitado a este grupo. Vincular conta existente preserva a senha atual.</p>`],
   revoke: ['Remover acesso do grupo', '<p>O responsável perderá o acesso a este grupo. A conta poderá continuar usando outros acessos vinculados.</p>']
  };
  if (item) {
   const max = action === 'send' ? item.quantity-item.sent : action === 'receive' ? item.sent-item.received : 100000;
   const min = action === 'inventory' ? Math.max(1,item.sent) : 1;
   config[action] = [actions[action]+' · '+item.name, `<label>Quantidade<input name="quantity" type="number" min="${min}" max="${max}" required value="${action==='inventory'?item.quantity:''}"></label>
     <label>Observação (opcional)<input name="note" maxlength="250"></label>`];
  }
  const entry = config[action];
  if (!entry) return;
  dialog.innerHTML = `<h2>${escape(entry[0])}</h2><form>${entry[1]}<p class="move-status" role="status"></p>
   <div class="move-actions"><button type="button" data-close>Cancelar</button>
    <button class="move-primary" type="submit">${action==='revoke'?'Remover acesso':'Salvar'}</button>
    ${action==='access' && group.loginEmail ? '<button type="button" data-revoke>Remover acesso</button>' : ''}
   </div></form>`;
  if (!dialog.open) dialog.showModal();
  const form = dialog.querySelector('form');
  const button = form.querySelector('[type=submit]');
  const cancel = dialog.querySelector('[data-close]');
  cancel.onclick = () => dialog.close();
  const revoke = dialog.querySelector('[data-revoke]');
  if (revoke) revoke.onclick = () => openForm('revoke',id);
  if (action === 'access') form.elements.mode.onchange = () => {
   const existing = form.elements.mode.value === 'existing';
   dialog.querySelector('[data-password]').hidden = existing;
   form.elements.password.disabled = existing;
   form.elements.password.required = !existing;
  };
  let movementKey, movementId;
  form.onsubmit = async event => {
   event.preventDefault();
   if (saving) return;
   const data = Object.fromEntries(new FormData(form));
   const input = { ...data, action, groupId: group?.id, itemId: item?.id, existing: data.mode === 'existing' };
   if (data.quantity) input.quantity = Number(data.quantity);
   if (item) {
    const key = JSON.stringify(input);
    if (movementKey !== key) { movementKey = key; movementId = crypto.randomUUID(); }
    input.operationId = movementId;
   }
   saving = true;
   button.disabled = cancel.disabled = true;
   if (revoke) revoke.disabled = true;
   try { state = await api(input); dialog.close(); render(); }
   catch (error) { dialog.querySelector('.move-status').textContent = error.message; }
   finally { saving = false; button.disabled = cancel.disabled = false; if (revoke) revoke.disabled = false; }
  };
 }
 root.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const { action, id } = button.dataset;
  if (action === 'refresh') await load();
  else if (action === 'logout') { await client.auth.signOut(); state = null; login('Sessão encerrada.'); }
  else if (action === 'copy') {
   const link = location.origin + '/Boltchurch/mudanca.html';
   try { await navigator.clipboard.writeText(link); root.querySelector('.move-status').textContent = 'Link copiado.'; }
   catch { root.querySelector('.move-status').textContent = link; }
  } else openForm(action,id);
 });
 void load();
})();
