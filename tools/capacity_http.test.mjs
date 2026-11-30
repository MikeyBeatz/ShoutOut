import test from 'node:test';
import assert from 'node:assert/strict';
import { localCapacityHttp } from './capacity_http.mjs';

test('loopback probe counts encoded HTTP bodies/headers and surfaces failed handlers', async t => {
  const http = await localCapacityHttp(data => {
    if (data.fail) throw Object.assign(Error('synthetic'), { code: 'failed-precondition' });
    return { rows: Array.from({ length: 50 }, () => data.text) };
  });
  t.after(() => http.close());
  const results = [];
  for (const encoding of ['identity', 'gzip', 'br']) {
    const reply = await http.call({ text: 'Synthetic HTTP payload '.repeat(50) }, encoding);
    assert.equal(reply.result.rows.length, 50);
    assert(reply.transfer.requestHttpBytes > reply.transfer.requestBodyBytes);
    assert(reply.transfer.responseHttpBytes > reply.transfer.responseBodyBytes);
    results.push(reply.transfer);
    await assert.rejects(http.call({ fail: true }, encoding), error => error.code === 'failed-precondition');
  }
  assert.equal(results[0].responseBodyBytes, results[0].responseJsonBytes);
  assert(results.slice(1).every(row => row.responseBodyBytes < results[0].responseBodyBytes));
});
