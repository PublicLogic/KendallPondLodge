import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { stayControl } from '../lib/pj-stay-control.mjs';

const token = 'a'.repeat(40),
  key = randomUUID();
const environment = {
  KPL_STORE_URL: 'https://pj.example/api/stayos/booking',
  KPL_STORE_KEY: 'p'.repeat(40),
  NODE_ENV: 'production',
};
test('the stay exchange returns only the action offer and session expiry', async () => {
  const result = await stayControl('session', token, undefined, environment, async (url, init) => {
    assert.equal(String(url), 'https://pj.example/api/stayos/stay/session');
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, 'no-store');
    assert.deepEqual(JSON.parse(init.body), { stay_token: token });
    return Response.json({
      ok: true,
      data: {
        indoorPauseAvailable: true,
        accessValidUntil: '2030-04-15T17:00:00Z',
        arrival: { doorCode: 'synthetic-private' },
      },
    });
  });
  assert.deepEqual(result, { kind: 'session', available: true, until: '2030-04-15T17:00:00Z' });
});
test('pause goes only to the PJ property service, with a stable key and a projected receipt', async () => {
  const result = await stayControl('indoor-pause', token, key, environment, async (url, init) => {
    assert.equal(String(url), 'https://pj.example/api/stayos/stay/indoor-pause');
    assert.equal(init.headers.Authorization, 'Bearer ' + environment.KPL_STORE_KEY);
    assert.equal(init.headers['X-PuddleJumper-Request'], 'true');
    assert.deepEqual(JSON.parse(init.body), { stay_token: token, request_id: key });
    return Response.json({
      ok: true,
      data: { status: 'confirmed', reason: 'speaker_reports_paused', internal: 'private reference' },
    });
  });
  assert.deepEqual(result, { kind: 'receipt', status: 'confirmed', reason: 'speaker_reports_paused' });
});
test('expired access, uncertain delivery and a malformed receipt stay distinct', async () => {
  const run = (f) => stayControl('indoor-pause', token, key, environment, f);
  assert.deepEqual(await run(async () => new Response(null, { status: 404 })), { kind: 'ended' });
  assert.deepEqual(
    await run(async () => {
      throw Error('private upstream details');
    }),
    { kind: 'unavailable' },
  );
  assert.deepEqual(await run(async () => Response.json({ ok: true, data: { status: 'confirmed' } })), {
    kind: 'unavailable',
  });
});
test('unknown routes, missing guest authority and invalid operation keys cannot reach a provider', async () => {
  let calls = 0;
  const net = async () => {
    calls++;
    throw Error();
  };
  await stayControl('free-command', token, key, environment, net);
  await stayControl('indoor-pause', '', key, environment, net);
  await stayControl('indoor-pause', token, 'bad', environment, net);
  await stayControl(
    'indoor-pause',
    token,
    key,
    { ...environment, KPL_STORE_URL: 'http://pj.example/api/stayos/booking' },
    net,
  );
  assert.equal(calls, 0);
});
