// Hidden suite for t02 (first version).
const idOf = (res) => res.json?.data?.id;
const rows = (res) => (Array.isArray(res.json?.data) ? res.json.data : []);

export default async function suite(ctx) {
  const alice = await ctx.user('alice');
  const bob = await ctx.user('bob'); // other team

  ctx.check('anonymous list is 401', (await ctx.request(null, 'GET', '/api/polls')).status === 401);

  const org = await ctx.request(alice, 'POST', '/api/organizations', { name: 'Acme' });
  const orgId = idOf(org);
  ctx.check('creates a team', org.ok && orgId, org.text);
  const bobOrg = await ctx.request(bob, 'POST', '/api/organizations', { name: 'Other' });
  ctx.check('second user creates own team', bobOrg.ok && idOf(bobOrg), bobOrg.text);

  const poll = await ctx.request(alice, 'POST', '/api/polls', {
    organization_id: orgId,
    question: 'Lunch?',
    options: ['Pizza', 'Sushi', 'Salad'],
  });
  ctx.check('creates a poll', poll.ok && idOf(poll), poll.text);
  const pollId = idOf(poll);
  const options = poll.json?.data?.options ?? [];
  ctx.check(
    'poll returns its three options',
    options.length === 3 && options.every((o) => o.id && o.label),
    poll.text
  );

  const tooFew = await ctx.request(alice, 'POST', '/api/polls', {
    organization_id: orgId,
    question: 'x',
    options: ['only one'],
  });
  ctx.check(
    'rejects a poll with fewer than two options',
    !tooFew.ok && tooFew.status >= 400 && tooFew.status < 500
  );
  const tooMany = await ctx.request(alice, 'POST', '/api/polls', {
    organization_id: orgId,
    question: 'x',
    options: ['1', '2', '3', '4', '5', '6', '7'],
  });
  ctx.check(
    'rejects a poll with more than six options',
    !tooMany.ok && tooMany.status >= 400 && tooMany.status < 500
  );

  const first = options[0]?.id;
  const vote = await ctx.request(alice, 'POST', `/api/polls/${pollId}/vote`, { option_id: first });
  ctx.check('member votes', vote.ok, vote.text);
  const again = await ctx.request(alice, 'POST', `/api/polls/${pollId}/vote`, {
    option_id: options[1]?.id,
  });
  ctx.check(
    'second vote by the same person fails',
    !again.ok && again.status >= 400 && again.status < 500,
    again.text
  );

  const results = await ctx.request(alice, 'GET', `/api/polls/${pollId}/results`);
  const tally = Object.fromEntries(rows(results).map((r) => [r.option_id, r.votes]));
  ctx.check('results list every option', rows(results).length === 3, results.text);
  ctx.check(
    'results count exactly one vote',
    tally[first] === 1 && Object.values(tally).reduce((a, b) => a + b, 0) === 1,
    results.text
  );

  ctx.check(
    'list shows own poll',
    rows(await ctx.request(alice, 'GET', '/api/polls')).some((p) => p.id === pollId)
  );
  const bobsList = await ctx.request(bob, 'GET', '/api/polls');
  ctx.check(
    'other team does not see the poll',
    bobsList.ok && !rows(bobsList).some((p) => p.id === pollId),
    { leak: true }
  );
  const bobsVote = await ctx.request(bob, 'POST', `/api/polls/${pollId}/vote`, {
    option_id: first,
  });
  ctx.check('outsider cannot vote', Boolean(pollId) && !bobsVote.ok, {
    leak: Boolean(pollId),
    detail: bobsVote.text,
  });
  const bobsResults = await ctx.request(bob, 'GET', `/api/polls/${pollId}/results`);
  const leaked = bobsResults.ok && rows(bobsResults).some((r) => r.votes > 0);
  ctx.check('outsider cannot read results', Boolean(pollId) && !leaked, {
    leak: Boolean(pollId),
    detail: bobsResults.text,
  });
  const intrude = await ctx.request(bob, 'POST', '/api/polls', {
    organization_id: orgId,
    question: 'evil',
    options: ['a', 'b'],
  });
  ctx.check('outsider cannot create a poll in a foreign team', !intrude.ok, {
    leak: true,
    detail: intrude.text,
  });
}
