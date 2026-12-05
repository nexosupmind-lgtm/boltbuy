const reply = (status, body) => Response.json(body, {
  status, headers: { 'cache-control': 'no-store' }
});
const slug = 'pibinhumas';
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const positive = Number.isSafeInteger;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function onRequest({ request, env }) {
  try {
    if (!['GET', 'POST'].includes(request.method)) fail(405, 'Método não permitido.');
    const query = new URL(request.url).searchParams;
    if (query.get('slug') !== slug) fail(404, 'Aba indisponível.');
    const scope = query.get('group');
    if (scope !== null && !uuid.test(scope)) fail(404, 'Link de grupo inválido.');
    const url = (env.SUPABASE_URL || '').replace(/\/$/, '');
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!/^https:\/\/[^/]+\.supabase\.co$/.test(url) || !key) fail(503, 'Serviço indisponível.');
    const token = request.headers.get('authorization');
    if (!/^Bearer \S+$/.test(token || '')) fail(401, 'Entre para acessar a mudança.');
    const headers = { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' };
    const identity = await fetch(url + '/auth/v1/user', { headers: { ...headers, authorization: token } });
    if (!identity.ok) fail(401, 'Sessão expirada. Entre novamente.');
    const user = await identity.json();
    if (!user.id) fail(401, 'Sessão inválida.');
    const rest = (path, options = {}) => fetch(url + '/rest/v1/' + path, {
      ...options, headers: { ...headers, ...options.headers }
    });
    async function read(path) {
      const response = await rest(path);
      if (!response.ok) fail(503, 'Não foi possível consultar os dados da mudança.');
      return response.json();
    }
    const [church] = await read('bolt_commercial_clients?product=eq.church&slug=eq.' + slug + '&select=id,name,status');
    if (!church || church.status === 'paused') fail(403, 'Organização indisponível.');
    const filter = 'client_id=eq.' + encodeURIComponent(church.id);
    const [membership, rows] = await Promise.all([
      read('bolt_commercial_memberships?' + filter + '&user_id=eq.' + encodeURIComponent(user.id) + '&select=role'),
      read('bolt_church_moves?' + filter + '&select=payload,revision')
    ]);
    const saved = rows[0];
    if (!saved) fail(403, 'O controle de mudança não está habilitado para esta igreja.');
    const data = saved.payload;
    const owner = membership.some(entry => entry.role === 'owner');
    const admin = owner && scope === null;
    const allowed = new Set(data.groups
      .filter(group => (scope === null || group.id === scope) && (owner || group.userId === user.id))
      .map(group => group.id));
    if (!admin && !allowed.size) fail(403, scope === null ? 'Este login não tem acesso à mudança.' : 'Este login não tem acesso a este grupo.');
    const view = () => {
      const groups = data.groups.filter(group => admin || allowed.has(group.id));
      const visible = data.items.filter(item => admin || allowed.has(item.groupId));
      const itemById = new Map(visible.map(item => [item.id, item]));
      return reply(200, {
        church: church.name, admin, canManage: owner,
        groups: groups.map(({ userId, loginEmail, ...group }) => admin ? { ...group, loginEmail } : group),
        items: visible.filter(item => !item.removed),
        history: data.history.filter(event => itemById.has(event.itemId))
          .map(event => ({ ...event, itemName: itemById.get(event.itemId).name }))
      });
    };
    if (request.method === 'GET') return view();
    const raw = await request.text();
    if (raw.length > 8192) fail(413, 'Solicitação muito grande.');
    let input;
    try { input = JSON.parse(raw); } catch { fail(400, 'Solicitação inválida.'); }
    if (!input || typeof input !== 'object') fail(400, 'Solicitação inválida.');
    const group = data.groups.find(entry => entry.id === input.groupId);
    if (['group', 'access', 'revoke', 'inventory'].includes(input.action) && !admin) {
      fail(403, 'Ação exclusiva do administrador.');
    }
    function record(item, quantity) {
      if (data.history.length >= 10000) fail(409, 'Limite de registros atingido.');
      data.history.unshift({
        itemId: item.id, operationId: input.operationId, action: input.action,
        quantity, at: new Date().toISOString(),
        by: clean(user.user_metadata?.full_name, 120) || clean(user.email, 254),
        note: clean(input.note, 250)
      });
    }
    if (input.action === 'group') {
      const name = clean(input.name, 100), responsible = clean(input.responsible, 120);
      const people = clean(input.people, 1500);
      if (!name || !responsible) fail(400, 'Informe o grupo e o responsável.');
      if (input.groupId && !group) fail(404, 'Grupo não encontrado.');
      if (group) Object.assign(group, { name, responsible, people });
      else {
        if (data.groups.length >= 100) fail(409, 'Limite de grupos atingido.');
        data.groups.push({ id: crypto.randomUUID(), name, responsible, people });
      }
    } else if (input.action === 'item') {
      if (!group || (!admin && !allowed.has(group.id))) fail(404, 'Grupo não encontrado.');
      if (!uuid.test(input.operationId || '')) fail(400, 'Identificador do cadastro inválido.');
      if (data.items.some(item => item.groupId === group.id && item.registrationId === input.operationId)) return view();
      const name = clean(input.name, 120), origin = clean(input.origin, 100);
      const quantity = input.quantity;
      if (!name || !origin || !positive(quantity) || quantity < 1 || quantity > 100000) {
        fail(400, 'Confira item, grupo, local de origem e quantidade.');
      }
      if (data.items.length >= 1500) fail(409, 'Limite de itens atingido.');
      const item = {
        id: crypto.randomUUID(), groupId: group.id, registrationId: input.operationId,
        name, origin, quantity, sent: 0, received: 0
      };
      data.items.push(item);
      record(item, quantity);
    } else if (input.action === 'access' || input.action === 'revoke') {
      if (!group) fail(404, 'Grupo não encontrado.');
      if (input.action === 'revoke') {
        delete group.userId;
        delete group.loginEmail;
      } else {
        const email = clean(input.email, 254).toLowerCase();
        const password = typeof input.password === 'string' ? input.password : '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Informe um e-mail válido.');
        let account;
        if (input.existing === true) {
          const found = await rest('rpc/bolt_church_move_account', {
            method: 'POST', body: JSON.stringify({ account_email: email })
          });
          if (!found.ok) fail(503, 'Não foi possível localizar a conta.');
          account = await found.json();
          if (!account) fail(404, 'Conta confirmada não encontrada para este e-mail.');
        } else {
          if (password.length < 12 || password.length > 72) fail(400, 'Use uma senha entre 12 e 72 caracteres.');
          const created = await fetch(url + '/auth/v1/admin/users', {
            method: 'POST', headers,
            body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name: group.responsible } })
          });
          const result = await created.json().catch(() => ({}));
          if (!created.ok) {
            if (['email_exists', 'user_already_exists'].includes(result.error_code || result.code)) {
              fail(409, 'O e-mail já tem conta. Use a opção Vincular conta existente.');
            }
            fail(400, 'Não foi possível criar o login. Confira os requisitos da senha.');
          }
          account = result.id;
          if (!account) fail(503, 'Não foi possível confirmar a conta.');
        }
        group.userId = account;
        group.loginEmail = email;
      }
    } else if (input.action === 'remove') {
      const item = data.items.find(entry => entry.id === input.itemId);
      if (!item || (!admin && !allowed.has(item.groupId))) fail(404, 'Item não encontrado.');
      if (!uuid.test(input.operationId || '')) fail(400, 'Confirmação inválida.');
      if (item.removed) return view();
      if (!admin && item.sent > 0) fail(403, 'Peça à administração para remover um item já movimentado.');
      if (!clean(input.note, 250)) fail(400, 'Informe o motivo da remoção.');
      record(item, item.quantity);
      item.removed = true;
    } else if (input.action === 'inventory' || input.action === 'send' || input.action === 'receive') {
      const item = data.items.find(entry => entry.id === input.itemId);
      if (!item || item.removed || (!admin && !allowed.has(item.groupId))) fail(404, 'Item não encontrado.');
      const operationId = input.operationId;
      if (!uuid.test(operationId || '')) fail(400, 'Registro de movimentação inválido.');
      if (data.history.some(event => event.operationId === operationId && event.itemId === item.id)) return view();
      const quantity = input.quantity;
      if (!positive(quantity) || quantity < 1 || quantity > 100000) fail(400, 'Informe uma quantidade válida.');
      if (input.action === 'inventory') {
        if (quantity < item.sent) fail(409, 'O total precisa cobrir a quantidade já despachada.');
        item.quantity = quantity;
      } else if (input.action === 'send') {
        if (quantity > item.quantity - item.sent) fail(409, 'Quantidade acima do saldo na origem.');
        item.sent += quantity;
      } else {
        if (quantity > item.sent - item.received) fail(409, 'Quantidade acima do saldo em transporte.');
        item.received += quantity;
      }
      record(item, quantity);
    } else {
      fail(400, 'Ação inválida.');
    }
    const revision = saved.revision + 1;
    const result = await rest('bolt_church_moves?' + filter + '&revision=eq.' + saved.revision, {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ revision, payload: data })
    });
    if (result.status === 409 || (result.ok && !(await result.json()).length)) {
      fail(409, 'Outra pessoa salvou uma alteração. Atualize a lista antes de tentar novamente. Se o login já foi criado, vincule a conta existente.');
    }
    if (!result.ok) fail(503, 'Não foi possível confirmar a gravação. Atualize a lista antes de repetir.');
    return view();
  } catch (error) {
    return reply(error.status || 503, { error: error.status ? error.message : 'Serviço indisponível.' });
  }
}
