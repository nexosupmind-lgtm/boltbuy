(() => {
 'use strict';
 const slug = 'pibinhumas';
 const groupLink = new URLSearchParams(location.search).get('grupo');
 const root = document.querySelector('#move');
 const dialog = document.querySelector('#move-dialog');
 const client = window.BOLT_WORKSPACE.client();
 const panel = '/Boltchurch/?slug=' + slug;
 const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
 }[char]));
 const actions = { item: 'Cadastro no inventário', send: 'Saída da igreja', receive: 'Chegada ao destino', inventory: 'Ajuste do inventário', remove: 'Removido do inventário' };
 const time = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
 });
 let state;
 let viewer = '';
 let selected = '';
 let stage = '';
 let historyOpen = false;
 let search = '';
 let saving = false;
 dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });

 async function api(data) {
  const session = (await client.auth.getSession()).data?.session;
  if (!session) throw Object.assign(Error('Entre para acessar a mudança.'), { status: 401 });
  viewer = session.user?.user_metadata?.full_name || '';
  const query = new URLSearchParams({ slug });
  if (groupLink !== null) query.set('group', groupLink);
  const response = await fetch('/api/church-move?' + query, {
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
   <p>${groupLink === null ? 'Entre com sua conta da igreja.' : 'Entre com a conta vinculada a este grupo.'}</p>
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
   if ([401,403].includes(error.status)) { state = null; if (dialog.open) dialog.close(); login(error.message); }
   else if (state) root.querySelector('.move-status').textContent = error.message;
   else root.innerHTML = `<p role="alert">${escape(error.message)}</p><button onclick="location.reload()">Tentar novamente</button>`;
  } finally { root.removeAttribute('aria-busy'); }
 }
 const balances = {
  origin: item => item.quantity - item.sent,
  transit: item => item.sent - item.received,
  pending: item => item.quantity - item.received,
  received: item => item.received,
  complete: item => item.received === item.quantity
 };
 function summary(items) {
  return items.reduce((total,item) => ({
   total:total.total+item.quantity, origin:total.origin+balances.origin(item),
   transit:total.transit+balances.transit(item), received:total.received+item.received
  }), { total:0, origin:0, transit:0, received:0 });
 }
 function itemView(item) {
  const origin = item.quantity - item.sent;
  const transit = item.sent - item.received;
  const complete = balances.complete(item);
  const label = complete ? 'Conferido' : transit ? 'Em transporte' : item.received ? 'Recebido em parte' : 'Aguardando saída';
  return `<article class="move-item">
   <div class="move-item-heading">
    <div><h3>${escape(item.name)}</h3><small>${escape(item.origin)} · ${item.quantity} no inventário</small></div>
    <span class="move-pill ${complete ? 'move-complete' : ''}">${label}</span>
   </div>
   <div class="move-lanes" aria-label="Quantidades por etapa">
    <div><small>Na origem</small><strong>${origin}</strong>${origin ? `<button data-action="send" data-id="${item.id}">Dar saída</button>` : ''}</div>
    <div><small>Em transporte</small><strong>${transit}</strong>${transit ? `<button class="move-primary" data-action="receive" data-id="${item.id}">Dar chegada</button>` : ''}</div>
    <div><small>No destino</small><strong>${item.received}</strong><small>${complete ? 'Total conferido' : `Faltam chegar ${balances.pending(item)}`}</small></div>
   </div>
   ${state.admin || !item.sent ? `<div class="move-item-options">
    ${state.admin ? `<button class="move-text-button" data-action="inventory" data-id="${item.id}">Ajustar inventário</button>` : ''}
    <button class="move-text-button move-remove" data-action="remove" data-id="${item.id}">Apagar item</button>
   </div>` : ''}
  </article>`;
 }
 function groups() {
  const query = search.trim().toLocaleLowerCase('pt-BR');
  const filtered = state.groups.filter(group => !selected || group.id === selected);
  root.querySelector('#move-groups').innerHTML = filtered.map(group => {
   const assigned = state.items.filter(item => item.groupId === group.id);
   const counts = summary(assigned);
   const items = assigned.filter(item => (!stage || balances[stage](item))
    && (group.name+' '+item.name+' '+item.origin).toLocaleLowerCase('pt-BR').includes(query));
   const percent = counts.total ? Math.round(counts.received/counts.total*100) : 0;
   return `<section class="move-panel move-group">
    <div class="move-bar">
     <div class="move-group-title"><span class="move-group-icon" aria-hidden="true">▤</span><div><h2>${escape(group.name)}</h2><p>Responsável: <strong>${escape(group.responsible)}</strong></p></div></div>
     <div class="move-actions">
      ${state.admin ? `<details class="move-group-menu"><summary aria-label="Configurar grupo">⋯</summary><div>
       <button data-action="group" data-id="${group.id}">Editar equipe</button>
       <button data-action="access" data-id="${group.id}">Gerenciar acesso</button>
      </div></details>` : ''}
     </div>
    </div>
    ${group.people ? `<p>Equipe: ${escape(group.people)}</p>` : ''}
    ${state.admin && group.loginEmail ? `<small>Login vinculado: ${escape(group.loginEmail)}</small>` : ''}
    <div class="move-group-counts">
     <div><span aria-hidden="true">⌂</span><strong>${counts.origin}</strong><small>Na origem</small></div>
     <div><span aria-hidden="true">⇥</span><strong>${counts.transit}</strong><small>Em trânsito</small></div>
     <div><span aria-hidden="true">✓</span><strong>${counts.received}</strong><small>Recebidos</small></div>
    </div>
    <div class="move-progress move-group-progress">
     <small>Progresso do grupo</small><strong>${percent}%</strong>
     <progress aria-label="Recebimento do grupo" value="${counts.received}" max="${counts.total || 1}"></progress>
    </div>
    ${assigned.length ? `<details class="move-item-list" ${stage || query ? 'open' : ''}><summary>Itens do grupo <small>${items.length} de ${assigned.length}</small></summary>
     <div class="move-items">${items.map(itemView).join('') || '<p>Nenhum item corresponde aos filtros.</p>'}</div></details>` : ''}
    <div class="move-actions move-group-footer">
     ${state.admin && group.loginEmail ? `<button data-action="copy" data-id="${group.id}">Compartilhar acesso</button>` : ''}
     <button class="move-primary" data-action="item" data-id="${group.id}">+ Cadastrar item</button>
    </div>
   </section>`;
  }).join('') || '<p>Nenhum grupo cadastrado.</p>';
 }
 function render() {
  const { total, origin, transit, received: arrived } = summary(state.items);
  const heading = groupLink !== null ? state.groups[0]?.name || 'Controle da mudança' : 'Controle da mudança';
  const items = new Map(state.items.map(item => [item.id,item]));
  const percent = total ? Math.round(arrived/total*100) : 0;
  const metrics = [
   ['', 'Inventário total', total, '▦'], ['origin', 'Na igreja antiga', origin, '⌂'],
   ['transit', 'Em transporte', transit, '⇥'], ['received', 'Na nova igreja', arrived, '✓']
  ];
  const checkpoints = [[total > 0,'Inventário registrado'],[transit+arrived > 0,'Saídas registradas'],
   [arrived > 0,'Conferência no destino'],[total > 0 && arrived === total,'Finalização']];
  root.innerHTML = `<aside class="move-side">
   <div class="move-brand"><span aria-hidden="true">♱</span><strong>PIB Inhumas</strong><small>Central de operações</small></div>
   <nav aria-label="Navegação da mudança">
    <button data-jump="move-home" data-filter="">⌂ <span>Início</span></button>
    <button data-jump="move-groups" data-filter="">▤ <span>Grupos</span></button>
    <button data-jump="move-inventory" data-filter="">▦ <span>Inventário</span></button>
    <button data-jump="move-inventory" data-filter="transit">⇥ <span>Transporte</span></button>
    <button data-jump="move-inventory" data-filter="received">✓ <span>Recebimentos</span></button>
    <button data-jump="move-history">◷ <span>Histórico</span></button>
   </nav>
  </aside>
  <div id="move-home" class="move-topbar">
   <div><strong>${viewer ? 'Olá, '+escape(viewer.split(/\s+/)[0])+'!' : 'Controle da mudança'}</strong>
   <small>${state.admin ? 'Administração da mudança' : 'Acesso do responsável'}</small></div>
   <div class="move-actions move-toolbar">
    ${state.canManage ? `<a class="move-button" href="${state.admin ? panel : '/Boltchurch/mudanca.html'}">${state.admin ? 'Painel da igreja' : 'Visão geral'}</a>` : ''}
    <button data-action="refresh">Atualizar</button><button data-action="logout">Sair</button>
   </div>
  </div>
  <header class="move-hero">
   <div><span class="move-eyebrow">${groupLink !== null ? 'Controle da mudança' : escape(state.church)}</span><h1>${escape(heading)}</h1><p>${state.admin ? 'Acompanhe o inventário, as saídas e a conferência no destino.' : 'Cadastre o inventário do grupo, dê saída aos itens e confira a chegada.'}</p></div>
   <div class="move-progress move-hero-progress">
    <strong>${percent}% concluído</strong>
    <span>${arrived.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} unidades no destino</span>
    <progress aria-label="Recebimento" value="${arrived}" max="${total || 1}"></progress>
   </div>
  </header>
  <div class="move-metrics" aria-label="Quantidades por etapa">
   ${metrics.map(([key,label,value,icon]) => `<button data-stage="${key}"><span class="move-metric-icon" aria-hidden="true">${icon}</span>
    <small>${label}</small><strong>${value.toLocaleString('pt-BR')}</strong></button>`).join('')}
  </div>
  <div class="move-overview">
   <section class="move-panel move-flow"><h2>Fluxo da mudança</h2><ol>
    ${metrics.slice(1).map(([,label,value,icon]) => `<li><div aria-hidden="true">${icon}</div><strong>${value.toLocaleString('pt-BR')}</strong><small>${label}</small></li>`).join('')}
   </ol></section>
   <section class="move-panel move-checkpoints"><h2>Progresso geral</h2><div>
    <div class="move-ring" style="--progress:${percent}%"><strong>${percent}%</strong></div>
    <ul>${checkpoints.map(([done,label]) => `<li><span class="${done ? 'done' : ''}" aria-label="${done ? 'Concluído' : 'Pendente'}">${done ? '✓' : '○'}</span>${label}</li>`).join('')}</ul>
   </div></section>
  </div>
  <section id="move-inventory" class="move-panel move-inventory">
   <div class="move-bar"><h2>${state.admin ? 'Grupos e inventário' : 'Inventário do grupo'}</h2>
    <div class="move-actions">
     ${state.admin ? '<button class="move-primary" data-action="group">Criar grupo</button>' : ''}
    </div>
   </div>
   <div class="move-filters">
    ${state.groups.length > 1 ? `<label>Grupo<select id="move-filter"><option value="">Todos os grupos</option>${state.groups.map(group => `<option value="${group.id}">${escape(group.name)}</option>`).join('')}</select></label>` : ''}
    <label>Etapa<select id="move-stage"><option value="">Todas as etapas</option><option value="origin">Na igreja antiga</option><option value="transit">Em transporte</option><option value="received">Na nova igreja</option><option value="pending">Falta chegar</option><option value="complete">Conferido</option></select></label>
    <label>Buscar grupo, item ou local<input type="search" id="move-search" value="${escape(search)}"></label>
   </div>
   <p class="move-status" role="status"></p>
  </section>
  <div id="move-groups"></div>
  <details id="move-history" class="move-panel move-log" ${historyOpen ? 'open' : ''}><summary>Histórico de conferência <small>${state.history.length} registros</small></summary>
   ${state.history.length ? `<ol class="move-history">${state.history.map(event => `<li><strong>${escape(event.itemName ?? items.get(event.itemId)?.name)}</strong> · ${actions[event.action]}: ${event.quantity}<br><small>${time.format(new Date(event.at))} · ${escape(event.by)}${event.note ? ' · '+escape(event.note) : ''}</small></li>`).join('')}</ol>` : '<p>Nenhuma movimentação registrada.</p>'}
  </details>`;
  const filter = root.querySelector('#move-filter');
  if (filter) {
   filter.value = selected;
   filter.onchange = event => { selected = event.target.value; groups(); };
  } else selected = '';
  const stageFilter = root.querySelector('#move-stage');
  function setStage(value) {
   stage = stageFilter.value = value;
   root.querySelectorAll('[data-stage]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.stage === stage));
   });
   groups();
  }
  stageFilter.onchange = event => setStage(event.target.value);
  root.querySelectorAll('[data-jump]').forEach(button => {
   button.onclick = () => {
    root.querySelectorAll('[data-jump]').forEach(entry => entry.removeAttribute('aria-current'));
    button.setAttribute('aria-current','location');
    if (button.hasAttribute('data-filter')) setStage(button.dataset.filter);
    const target = root.querySelector('#'+button.dataset.jump);
    if (target.tagName === 'DETAILS') target.open = true;
    target.scrollIntoView({block:'start'});
   };
  });
  root.querySelector('[data-jump]').setAttribute('aria-current','location');
  root.querySelectorAll('[data-stage]').forEach(button => {
   button.onclick = () => setStage(button.dataset.stage);
  });
  root.querySelector('.move-log').ontoggle = event => { historyOpen = event.currentTarget.open; };
  root.querySelector('#move-search').oninput = event => { search = event.target.value; groups(); };
  setStage(stage);
 }
 function openForm(action,id) {
  const group = state.groups.find(entry => entry.id === id);
  const item = state.items.find(entry => entry.id === id);
  const config = {
   group: [group ? 'Editar grupo' : 'Criar grupo', `<label>Nome do grupo<input name="name" required maxlength="100" value="${escape(group?.name)}"></label>
    <label>Responsável<input name="responsible" required maxlength="120" value="${escape(group?.responsible)}"></label>
    <label>Pessoas envolvidas <small>Um nome por linha</small><textarea name="people" rows="4" maxlength="1500">${escape(group?.people)}</textarea></label>`],
   item: ['Cadastrar item · '+group?.name, '<label>Item<input name="name" required maxlength="120"></label><label>Local na igreja de origem<input name="origin" required maxlength="100"></label><label>Quantidade<input name="quantity" type="number" min="1" max="100000" required></label><label>Observação (opcional)<input name="note" maxlength="250"></label>'],
   access: ['Acesso · '+group?.name, `<label>E-mail<input name="email" type="email" required value="${escape(group?.loginEmail)}"></label>
    <label>Tipo de acesso<select name="mode"><option value="new">Criar login</option><option value="existing">Vincular conta existente</option></select></label>
    <label data-password>Senha provisória<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label>
    <p>O acesso fica limitado a este grupo. Vincular conta existente preserva a senha atual.</p>`],
   revoke: ['Remover acesso do grupo', '<p>O responsável perderá o acesso a este grupo. A conta poderá continuar usando outros acessos vinculados.</p>']
  };
  if (item && action === 'remove') {
   config.remove = ['Apagar item · '+item.name, `<p>As ${item.quantity} unidades sairão dos totais do inventário. O registro ficará no histórico.</p>
    ${item.sent ? `<p>Este item já tem ${item.sent} unidades despachadas e ${item.received} recebidas.</p>` : ''}
    <label>Motivo da remoção<input name="note" required maxlength="250"></label>`];
  } else if (item) {
   const max = action === 'send' ? item.quantity-item.sent : action === 'receive' ? item.sent-item.received : 100000;
   const min = action === 'inventory' ? Math.max(1,item.sent) : 1;
   config[action] = [actions[action]+' · '+item.name, `<label>Quantidade<input name="quantity" type="number" min="${min}" max="${max}" required value="${action==='inventory'?item.quantity:''}"></label>
     <label>Observação (opcional)<input name="note" maxlength="250"></label>`];
  }
  const entry = config[action];
  if (!entry) return;
  dialog.innerHTML = `<h2>${escape(entry[0])}</h2><form>${entry[1]}<p class="move-status" role="status"></p>
   <div class="move-actions"><button type="button" data-close>Cancelar</button>
    <button class="${action==='remove'?'move-danger':'move-primary'}" type="submit">${action==='remove'?'Apagar item':action==='revoke'?'Remover acesso':'Salvar'}</button>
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
   if (item || action === 'item') {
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
   const link = location.origin + '/Boltchurch/mudanca.html?' + new URLSearchParams({ grupo:id });
   try { await navigator.clipboard.writeText(link); button.textContent = 'Link copiado'; }
   catch {
    dialog.innerHTML = '<h2>Link do grupo</h2><label>Copie o endereço<input readonly></label><button type="button">Fechar</button>';
    const field = dialog.querySelector('input');
    field.value = link;
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.showModal();
    field.select();
   }
  } else openForm(action,id);
 });
 void load();
})();
