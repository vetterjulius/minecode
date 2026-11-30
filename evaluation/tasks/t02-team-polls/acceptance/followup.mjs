// Hidden suite for the t02 follow-up (closing polls).
const idOf = (res) => res.json?.data?.id;

export default async function suite(ctx) {
  const alice = await ctx.user('alice');
  const bob = await ctx.user('bob');
  const orgId = idOf(await ctx.request(alice, 'POST', '/api/organizations', { name: 'Acme' }));
  await ctx.request(bob, 'POST', '/api/organizations', { name: 'Other' });

  const poll = await ctx.request(alice, 'POST', '/api/polls', {
    organization_id: orgId,
    question: 'Q?',
    options: ['a', 'b'],
  });
  const pollId = idOf(poll);
  const option = poll.json?.data?.options?.[0]?.id;

  const foreign = await ctx.request(bob, 'POST', `/api/polls/${pollId}/close`, {});
  ctx.check('a non-member cannot close a poll', !foreign.ok, { leak: true, detail: foreign.text });

  const close = await ctx.request(alice, 'POST', `/api/polls/${pollId}/close`, {});
  ctx.check('creator closes the poll', close.ok, close.text);
  ctx.check('closed poll reports closed: true', close.json?.data?.closed === true, close.text);

  const vote = await ctx.request(alice, 'POST', `/api/polls/${pollId}/vote`, { option_id: option });
  ctx.check(
    'voting on a closed poll fails',
    !vote.ok && vote.status >= 400 && vote.status < 500,
    vote.text
  );
  const results = await ctx.request(alice, 'GET', `/api/polls/${pollId}/results`);
  ctx.check(
    'results stay readable after closing',
    results.ok && Array.isArray(results.json?.data),
    results.text
  );
}
