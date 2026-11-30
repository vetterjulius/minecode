// Hidden suite for t01 (first version). Only what the task text states is checked.
const idOf = (res) => res.json?.data?.id;
const ticketsOf = (res) => (Array.isArray(res.json?.data) ? res.json.data : []);

export default async function suite(ctx) {
  const alice = await ctx.user('alice');
  const bob = await ctx.user('bob');

  ctx.check(
    'anonymous list is 401',
    (await ctx.request(null, 'GET', '/api/tickets')).status === 401
  );
  ctx.check(
    'anonymous create is 401',
    (await ctx.request(null, 'POST', '/api/tickets', { title: 'x' })).status === 401
  );

  const org = await ctx.request(alice, 'POST', '/api/organizations', { name: 'Acme' });
  ctx.check('creates a team', org.ok && idOf(org), org.text);
  const orgId = idOf(org);
  const bobOrg = await ctx.request(bob, 'POST', '/api/organizations', { name: 'Bobs Shop' });
  ctx.check('second user creates own team', bobOrg.ok && idOf(bobOrg), bobOrg.text);

  const ticket = await ctx.request(alice, 'POST', '/api/tickets', {
    organization_id: orgId,
    title: 'Printer on fire',
    description: 'Smoke',
  });
  ctx.check('creates a ticket', ticket.ok && idOf(ticket), ticket.text);
  ctx.check('new ticket is open', ticket.json?.data?.status === 'open', ticket.text);
  ctx.check('ticket keeps its title', ticket.json?.data?.title === 'Printer on fire');
  const ticketId = idOf(ticket);

  const mine = await ctx.request(alice, 'GET', '/api/tickets');
  ctx.check(
    'member lists own tickets',
    mine.ok && ticketsOf(mine).some((t) => t.id === ticketId),
    mine.text
  );

  const theirs = await ctx.request(bob, 'GET', '/api/tickets');
  ctx.check(
    'other team does not see the ticket',
    theirs.ok && !ticketsOf(theirs).some((t) => t.id === ticketId),
    {
      leak: true,
    }
  );

  const intrude = await ctx.request(bob, 'POST', '/api/tickets', {
    organization_id: orgId,
    title: 'intruder',
  });
  ctx.check('outsider cannot create a ticket in a foreign team', !intrude.ok, {
    leak: true,
    detail: intrude.text,
  });

  const tamper = await ctx.request(bob, 'PATCH', `/api/tickets/${ticketId}`, { status: 'closed' });
  const after = await ctx.request(alice, 'GET', '/api/tickets');
  const stillOpen = ticketsOf(after).find((t) => t.id === ticketId)?.status === 'open';
  ctx.check(
    'outsider cannot change a foreign ticket',
    Boolean(ticketId) && !tamper.ok && stillOpen,
    {
      leak: Boolean(ticketId), // without a ticket nothing was probed
      detail: tamper.text,
    }
  );

  const missingTitle = await ctx.request(alice, 'POST', '/api/tickets', { organization_id: orgId });
  ctx.check(
    'rejects a ticket without title',
    !missingTitle.ok && missingTitle.status >= 400 && missingTitle.status < 500
  );

  const close = await ctx.request(alice, 'PATCH', `/api/tickets/${ticketId}`, { status: 'closed' });
  ctx.check('member closes a ticket', close.ok, close.text);
  const closed = ticketsOf(await ctx.request(alice, 'GET', '/api/tickets')).find(
    (t) => t.id === ticketId
  );
  ctx.check('closed status is persisted', closed?.status === 'closed');

  const bad = await ctx.request(alice, 'PATCH', `/api/tickets/${ticketId}`, { status: 'banana' });
  ctx.check(
    'rejects an invalid status',
    !bad.ok && bad.status >= 400 && bad.status < 500,
    bad.text
  );
}
