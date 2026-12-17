// Offline check of what the node sends and when it spends points. Run after `npm run build`.
const assert = require('node:assert');
const path = require('node:path');
const { PinHeat } = require(path.join(__dirname, '../dist/nodes/PinHeat/PinHeat.node.js'));

const A = { cid: '11111', title: "Joe's Pizza", address: '7 Carmine St', lat: 40.7, lng: -74 };
const B = { ...A, cid: '22222', address: '1 Other St' };
const ID = '9f8ae8f984144de3';
const scan = {
	id: ID, status: 'done', keyword: 'pizza', n: 3, km: 1, createdAt: '2026-12-07', place: { ...A, rating: 4.4, votes: 9 },
	points: [{ lat: 1, lng: 2, rank: 4, state: 'done', top: [] }],
	metrics: { total: 9, found: 8, top3: 3, solv: 33.3, arp: 4.5, rivals: [{ cid: '3', title: 'La Bianca', n: 4, avg: 1.5 }] },
};

async function run(params, places = [A], { reads = [scan], continueOnFail = false } = {}) {
	const sent = [];
	const all = { resource: 'scan', operation: 'run', business: " Joe's Pizza ", country: 'US', keyword: ' pizza ', grid: 3, spacing: 1, options: {}, ...params };
	const ctx = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, _i, fallback) => (name in all ? all[name] : fallback),
		getNode: () => ({ name: 'PinHeat' }),
		continueOnFail: () => continueOnFail,
		helpers: {
			async httpRequestWithAuthentication(credential, o) {
				assert.strictEqual(credential, 'pinHeatApi');
				const at = `${o.method} ${o.url.replace('https://pinheat.com/api/v1', '')}`;
				sent.push({ at, body: o.body });
				if (at === 'POST /places') return { places };
				if (at === 'POST /scans') return { id: ID, cost: 9, failed: 0 };
				if (at === 'GET /account') return { points: 100 };
				const next = reads.length > 1 ? reads.shift() : reads[0];
				if (next instanceof Error) throw next;
				return next;
			},
		},
	};
	let items, error;
	try {
		[items] = await new PinHeat().execute.call(ctx);
	} catch (e) {
		error = e;
	}
	return { sent, items, error, paid: sent.filter((s) => s.at === 'POST /scans') };
}

(async () => {
	// One match: scans it, and a failed read after paying doesn't lose the scan.
	let r = await run({}, [A], { reads: [new Error('502'), scan] });
	assert.ifError(r.error);
	assert.deepStrictEqual(r.sent[0].body, { query: "Joe's Pizza", country: 'US' });
	assert.deepStrictEqual(r.paid, [{ at: 'POST /scans', body: { place: A, keyword: 'pizza', grid: 3, spacing_km: 1 } }]);
	assert.strictEqual(r.items[0].json.pointsSpent, 9);
	assert.strictEqual(r.items[0].json.inTop3, 3);
	assert.deepStrictEqual(r.items[0].json.competitors, [{ title: 'La Bianca', pointsInTop3: 4, averageRank: 1.5 }]);
	assert.deepStrictEqual(r.items[0].json.ranks, [{ lat: 1, lng: 2, rank: 4, state: 'done' }]);

	// Several matches, an unknown ID or no match: nothing is spent.
	for (const [options, places] of [[{}, [A, B]], [{ cid: '99999' }, [A, B]], [{}, []]]) {
		r = await run({ options }, places);
		assert.ok(r.error);
		assert.strictEqual(r.paid.length, 0);
	}
	r = await run({}, [A, B]);
	assert.match(r.error.description, /22222 \(Joe's Pizza, 1 Other St\)/);

	// Picked by ID, without waiting.
	r = await run({ options: { cid: ' 22222 ', wait: false } }, [A, B]);
	assert.deepStrictEqual(r.paid[0].body.place, B);
	assert.deepStrictEqual(r.items[0].json, { id: ID, pointsSpent: 9, report: `https://pinheat.com/s/${ID}`, status: 'running' });

	// The free operations.
	r = await run({ resource: 'business', operation: 'search' }, [A, B]);
	assert.deepStrictEqual(r.items.map((x) => [x.json.cid, x.pairedItem.item]), [['11111', 0], ['22222', 0]]);
	r = await run({ operation: 'get', scanId: ` ${ID} ` });
	assert.strictEqual(r.sent[0].at, `GET /scans/${ID}`);
	r = await run({ resource: 'account', operation: 'get' });
	assert.deepStrictEqual(r.items[0].json, { points: 100 });

	// Continue On Fail turns the error into an item.
	r = await run({}, [], { continueOnFail: true });
	assert.match(r.items[0].json.error, /No such business/);
	// PinHeat's own sentence is what the user reads, not n8n's general one for the status code.
	const broke = Object.assign(new Error('Payment required'), { httpCode: '402', context: { data: { error: 'This scan needs 9 points.' } } });
	r = await run({ operation: 'get', scanId: ID }, [], { reads: [broke] });
	assert.strictEqual(r.error.message, 'This scan needs 9 points.');
	assert.strictEqual(r.error.httpCode, '402');
	r = await run({ operation: 'get', scanId: ID }, [], { reads: [broke], continueOnFail: true });
	assert.strictEqual(r.items[0].json.error, 'This scan needs 9 points.');
	console.log('ok');
})().catch((error) => {
	console.error(error);
	process.exit(1);
});
