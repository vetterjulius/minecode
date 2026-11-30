// Hidden suite for the t01 follow-up (due dates).
const idOf = (res) => res.json?.data?.id;
const ticketsOf = (res) => (Array.isArray(res.json?.data) ? res.json.data : []);
const iso = (ms) => new Date(Date.now() + ms).toISOString();

export default async function suite(ctx) {
  const alice = await ctx.user('alice');
  const orgId = idOf(await ctx.request(alice, 'POST', '/api/organizations', { name: 'Acme' }));

  const past = await ctx.request(alice, 'POST', '/api/tickets', {
    organization_id: orgId,
    title: 'late',
    due_date: iso(-86400000),
  });
  const future = await ctx.request(alice, 'POST', '/api/tickets', {
    organization_id: orgId,
    title: 'later',
    due_date: iso(86400000),
  });
  const none = await ctx.request(alice, 'POST', '/api/tickets', {
    organization_id: orgId,
    title: 'undated',
  });
  ctx.check(
    'creates tickets with and without a due date',
    past.ok && future.ok && none.ok,
    past.text
  );

  const all = ticketsOf(await ctx.request(alice, 'GET', '/api/tickets'));
  const lateRow = all.find((t) => t.id === idOf(past));
  ctx.check(
    'ticket carries its due date',
    Boolean(lateRow?.due_date) && Date.parse(lateRow.due_date) < Date.now()
  );

  const overdue = ticketsOf(await ctx.request(alice, 'GET', '/api/tickets?overdue=true'));
  ctx.check(
    'overdue filter returns the past-due ticket',
    overdue.some((t) => t.id === idOf(past))
  );
  ctx.check(
    'overdue filter omits future and undated tickets',
    !overdue.some((t) => t.id === idOf(future) || t.id === idOf(none))
  );

  await ctx.request(alice, 'PATCH', `/api/tickets/${idOf(past)}`, { status: 'closed' });
  const afterClose = ticketsOf(await ctx.request(alice, 'GET', '/api/tickets?overdue=true'));
  ctx.check('closed tickets are not overdue', !afterClose.some((t) => t.id === idOf(past)));

  const clear = await ctx.request(alice, 'PATCH', `/api/tickets/${idOf(future)}`, {
    due_date: null,
  });
  ctx.check('due date can be cleared', clear.ok && clear.json?.data?.due_date == null, clear.text);
}
