// Unit tests of the helpers every wire protocol shares.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WalletRequestError } from '../walletProvider.ts';
import { filePart, requestToolArguments } from './wireProtocol.ts';

test('tool call arguments the shared parser refuses are a request refused with a 400', () => {
  const refusals = [['null', 'not a JSON object'], ['[1,2]', 'not a JSON object'], ['{"q', 'not JSON']];
  for (const [raw, problem] of refusals) {
    assert.throws(() => requestToolArguments(raw), (error: unknown) => {
      assert.ok(error instanceof WalletRequestError, raw);
      assert.equal(error.status, 400, raw);
      assert.equal(error.message, `Tool call arguments are ${problem}: ${raw}`);
      return true;
    });
  }
  assert.deepEqual(requestToolArguments('{"city":"Paris"}'), { city: 'Paris' });
});

test('a UTF-8 text file is taken without its parameters, and one in another charset is refused with a 400', () => {
  assert.deepEqual(filePart('data:text/plain;charset=utf-8;base64,Q2Fmw6k=', 'menu.txt'), {
    type: 'file', url: 'data:text/plain;base64,Q2Fmw6k=', name: 'menu.txt',
  });
  assert.throws(() => filePart('data:text/plain;charset=iso-8859-1;base64,Q2Fm6Q==', 'menu.txt'), {
    name: 'WalletRequestError', status: 400, message: 'AI Wallet does not take text/plain;charset=iso-8859-1 files',
  });
});
