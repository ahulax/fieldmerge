import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lib } from './helpers.mjs';

function server(status, answer) {
	const calls = [];
	const request = async (options) => {
		calls.push(options);
		return { status, text: typeof answer === 'string' ? answer : JSON.stringify(answer) };
	};
	return { calls, request };
}
const purchase = (changes = {}) => ({ success: true, uses: 1, purchase: { refunded: false, disputed: false, dispute_won: false, chargebacked: false, ...changes } });

test('a good key unlocks and only the product ID and the key are sent', async () => {
	const { calls, request } = server(200, purchase());
	const result = await lib.verifyLicense('  AAAA-BBBB&x=1 ', request);
	assert.equal(result.unlocked, true);
	assert.equal(calls.length, 1);
	assert.equal(calls[0].url, 'https://api.gumroad.com/v2/licenses/verify');
	assert.equal(calls[0].method, 'POST');
	assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0].body)), {
		product_id: lib.GUMROAD_PRODUCT_ID,
		license_key: 'AAAA-BBBB&x=1',
		increment_uses_count: 'false',
	});
});

test('wrong, refunded, disputed and won-dispute keys', async () => {
	const check = async (status, answer) => lib.verifyLicense('KEY', server(status, answer).request);
	const cases = [
		[404, { success: false, message: 'That license does not exist.' }, false, /not valid/],
		[404, { success: false, message: 'This license key has been disabled.' }, false, /turned off/],
		[200, purchase({ refunded: true }), false, /refunded/],
		[200, purchase({ disputed: true }), false, /disputed/],
		[200, purchase({ chargebacked: true }), false, /disputed/],
		[200, purchase({ disputed: true, dispute_won: true }), true, /Unlocked/],
		[200, purchase({ refunded: true, dispute_won: true }), false, /refunded/],
		[500, 'oops', false, /right now/],
		[200, '<html>', false, /right now/],
		[200, { success: true }, false, /not valid/],
		[200, 'null', false, /right now/],
	];
	for (const [status, answer, unlocked, message] of cases) {
		const result = await check(status, answer);
		assert.equal(result.unlocked, unlocked, JSON.stringify(answer));
		assert.match(result.message, message);
	}
});

test('no connection and no key', async () => {
	const offline = await lib.verifyLicense('KEY', async () => {
		throw new Error('net::ERR_INTERNET_DISCONNECTED');
	});
	assert.deepEqual([offline.unlocked, /internet connection/.test(offline.message)], [false, true]);
	const { calls, request } = server(200, purchase());
	assert.equal((await lib.verifyLicense('   ', request)).unlocked, false);
	assert.equal(calls.length, 0);
});
