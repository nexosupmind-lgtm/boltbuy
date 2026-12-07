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
    const url = (env.SUPABASE_URL || '').replace(/\/$/, '');
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!/^https:\/\/[^/]+\.supabase\.co$/.test(url) || !key) fail(503, 'Serviço indisponível.');
    const token = request.headers.get('authorization');
    if (!/^Bearer \S+$/.test(token || '')) fail(401, 'Entre para acessar o Movimento.');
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
      if (!response.ok) fail(503, 'Não foi possível consultar os dados do Movimento.');
      return response.json();
    }
    const [church] = await read('bolt_commercial_clients?product=eq.church&slug=eq.' + slug + '&select=id,name,status');
    if (!church || church.status === 'paused') fail(403, 'Organização indisponível.');
    const filter = 'client_id=eq.' + encodeURIComponent(church.id);
    const membership = await read('bolt_commercial_memberships?' + filter
      + '&user_id=eq.' + encodeURIComponent(user.id) + '&select=role');
    if (!membership.some(entry => entry.role === 'owner')) fail(403, 'Acesso exclusivo da administração da igreja.');
    const [saved] = await read('bolt_church_movements?' + filter + '&select=payload,revision');
    if (!saved) fail(404, 'Movimento indisponível para esta igreja.');
    const data = saved.payload;
    const view = () => reply(200, { church: church.name, ...data });
    if (request.method === 'GET') return view();
    const raw = await request.text();
    if (raw.length > 4096) fail(413, 'Solicitação muito grande.');
    let input;
    try { input = JSON.parse(raw); } catch { fail(400, 'Solicitação inválida.'); }
    if (!input || !uuid.test(input.operationId || '')) fail(400, 'Solicitação inválida.');
    const operationId = input.operationId;
    const name = clean(input.name, 140);
    const actor = clean(user.user_metadata?.full_name, 120) || clean(user.email, 254) || user.id;
    const recordedAt = new Date().toISOString();
    const month = /^20\d{2}-(0[1-9]|1[0-2])$/;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' }).format(new Date());
    if (input.action === 'campaign') {
      if (data.campaigns.some(entry => entry.id === operationId)) return view();
      if (!name) fail(400, 'Informe o nome do movimento.');
      if (data.campaigns.length >= 100) fail(409, 'Limite de movimentos atingido.');
      data.campaigns.push({ id: operationId, name, recordedAt, actor });
    } else if (input.action === 'booklet') {
      if (data.booklets.some(entry => entry.id === operationId)) return view();
      if (!data.campaigns.some(entry => entry.id === input.campaignId)) fail(404, 'Movimento não encontrado.');
      const { dueDay, firstMonth, monthlyCents } = input;
      const code = clean(input.code, 40);
      if (!name || !positive(dueDay) || dueDay < 1 || dueDay > 31 || !month.test(firstMonth || '')
        || !positive(monthlyCents) || monthlyCents < 1 || monthlyCents > 100000000) {
        fail(400, 'Confira nome completo, primeiro mês, dia e valor mensal.');
      }
      if (code && data.booklets.some(entry => entry.campaignId === input.campaignId && entry.code.toLowerCase() === code.toLowerCase())) {
        fail(409, 'Já existe um carnê com esse número neste movimento.');
      }
      if (data.booklets.length >= 1000) fail(409, 'Limite de carnês atingido.');
      data.booklets.push({ id: operationId, campaignId: input.campaignId, name, code, dueDay, firstMonth, monthlyCents, payments: [], recordedAt, actor });
    } else if (input.action === 'pay' || input.action === 'reverse') {
      const booklet = data.booklets.find(entry => entry.id === input.bookletId);
      if (!booklet) fail(404, 'Carnê não encontrado.');
      if (input.action === 'pay') {
        if (booklet.payments.some(entry => entry.id === operationId)) return view();
        const { installment, amountCents, paidOn } = input;
        const date = typeof paidOn === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(paidOn) ? new Date(paidOn+'T00:00:00Z') : null;
        if (!positive(installment) || installment < 1 || installment > 30 || !positive(amountCents) || amountCents < 1
          || !date || Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== paidOn || paidOn > today) {
          fail(400, 'Confira parcela, valor e data do pagamento.');
        }
        const received = booklet.payments.filter(entry => !entry.reversed && entry.installment === installment)
          .reduce((total, entry) => total + entry.amountCents, 0);
        if (amountCents > booklet.monthlyCents - received) fail(409, 'O valor excede o saldo da parcela.');
        if (booklet.payments.length >= 300) fail(409, 'Limite de lançamentos neste carnê atingido.');
        booklet.payments.push({ id: operationId, installment, amountCents, paidOn, recordedAt, actor, note:clean(input.note,200) });
      } else {
        const payment = booklet.payments.find(entry => entry.id === input.paymentId);
        if (!payment) fail(404, 'Pagamento não encontrado.');
        if (payment.reversed?.id === operationId) return view();
        if (payment.reversed) fail(409, 'Pagamento já estornado.');
        const reason = clean(input.note, 200);
        if (!reason) fail(400, 'Informe o motivo do estorno.');
        payment.reversed = { id: operationId, reason, recordedAt, actor };
      }
    } else fail(400, 'Ação inválida.');
    const result = await rest('bolt_church_movements?' + filter + '&revision=eq.' + saved.revision, {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ revision: saved.revision + 1, payload: data })
    });
    if (result.status === 409 || (result.ok && !(await result.json()).length)) {
      fail(409, 'O painel recebeu outra atualização. Recarregue antes de tentar novamente.');
    }
    if (!result.ok) fail(503, 'Não foi possível confirmar a gravação.');
    return view();
  } catch (error) {
    return reply(error.status || 503, { error: error.status ? error.message : 'Serviço indisponível.' });
  }
}
