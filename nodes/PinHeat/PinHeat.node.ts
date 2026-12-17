import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError, sleep } from 'n8n-workflow';

import { countries } from './countries';

// PinHeat's REST API: https://pinheat.com/docs/api
const SITE = 'https://pinheat.com';
const POLL_MS = 5_000;
const MAX_WAIT_MS = 6 * 60_000; // a scan takes 1 to 5 minutes

const show = (resource: string[], operation: string[]) => ({ show: { resource, operation } });

const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Account', value: 'account' },
			{ name: 'Business', value: 'business' },
			{ name: 'Scan', value: 'scan' },
		],
		default: 'scan',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get the account',
				description: 'Get the points balance',
			},
		],
		default: 'get',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['business'] } },
		options: [
			{
				name: 'Search',
				value: 'search',
				action: 'Search for a business',
				description: 'Find a business on Google Maps, one item per match. Free.',
			},
		],
		default: 'search',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['scan'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get a scan',
				description: 'Get the ranks of a scan by its ID. Free.',
			},
			{
				name: 'Run',
				value: 'run',
				action: 'Run a rank scan',
				description:
					'Check where a business ranks on Google Maps from a grid of points around it. Costs one point per grid point.',
			},
		],
		default: 'run',
	},
	{
		displayName: 'Business Name and City',
		name: 'business',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Franklin Barbecue Austin',
		description: 'Add the street if the business has several locations',
		displayOptions: show(['business', 'scan'], ['search', 'run']),
	},
	{
		displayName: 'Country',
		name: 'country',
		type: 'options',
		options: countries,
		default: 'US',
		description: 'Country the business is in',
		displayOptions: show(['business', 'scan'], ['search', 'run']),
	},
	{
		displayName: 'Keyword',
		name: 'keyword',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. pizza',
		description: 'The search a customer types, 2 to 80 characters',
		displayOptions: show(['scan'], ['run']),
	},
	{
		displayName: 'Grid Size',
		name: 'grid',
		type: 'options',
		options: [3, 5, 7, 9, 11, 13, 15].map((n) => ({
			name: `${n} × ${n} (${n * n} Points)`,
			value: n,
		})),
		default: 5,
		description: 'How many places to search from. Each one costs one point.',
		displayOptions: show(['scan'], ['run']),
	},
	{
		displayName: 'Spacing',
		name: 'spacing',
		type: 'options',
		options: [0.5, 1, 2, 3, 5].map((km) => ({ name: `${km} Km`, value: km })),
		default: 1,
		description: 'Distance between grid points',
		displayOptions: show(['scan'], ['run']),
	},
	{
		displayName: 'Scan ID',
		name: 'scanId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 9f8ae8f984144de3',
		description: 'The last part of a pinheat.com/s/ link',
		displayOptions: show(['scan'], ['get']),
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(['scan'], ['run']),
		options: [
			{
				displayName: 'Google Maps ID (CID)',
				name: 'cid',
				type: 'string',
				default: '',
				description:
					'Picks one business when several match the name. Business > Search returns it as cid.',
			},
			{
				displayName: 'Wait for Results',
				name: 'wait',
				type: 'boolean',
				default: true,
				description:
					'Whether to wait until the scan is done, 1 to 5 minutes. When off, read it later with Scan > Get.',
			},
		],
	},
];

export class PinHeat implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PinHeat',
		name: 'pinHeat',
		icon: { light: 'file:../../icons/pinheat.svg', dark: 'file:../../icons/pinheat.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Check where a business ranks on Google Maps from a grid of points around it',
		defaults: { name: 'PinHeat' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'pinHeatApi', required: true }],
		properties,
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let results: IDataObject[];
				if (resource === 'account') results = [await call(this, 'GET', '/account')];
				else if (resource === 'business') results = await findBusiness(this, i);
				else if (operation === 'run') results = [await runScan(this, i)];
				else {
					const id = (this.getNodeParameter('scanId', i) as string).trim();
					results = [summary(await call(this, 'GET', `/scans/${encodeURIComponent(id)}`))];
				}
				out.push(...results.map((json) => ({ json, pairedItem: { item: i } })));
			} catch (error) {
				// PinHeat says what's wrong in one sentence, such as too few points. n8n keeps it out of sight
				// under a general message for the status code, so it becomes the message here.
				const said = (error.context?.data as IDataObject | undefined)?.error as string | undefined;
				if (this.continueOnFail()) {
					out.push({ json: { error: said ?? error.message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
				}
				throw said
					? new NodeApiError(
							this.getNode(),
							{ message: said },
							{
								itemIndex: i,
								message: said,
								httpCode: String(error.httpCode),
							},
						)
					: new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [out];
	}
}

async function call(
	ctx: IExecuteFunctions,
	method: IHttpRequestOptions['method'],
	path: string,
	body?: IDataObject,
): Promise<IDataObject> {
	return (await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'pinHeatApi', {
		method,
		url: `${SITE}/api/v1${path}`,
		...(body ? { body } : {}),
		json: true,
	})) as IDataObject;
}

async function findBusiness(ctx: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const query = (ctx.getNodeParameter('business', i) as string).trim();
	const country = ctx.getNodeParameter('country', i) as string;
	return (await call(ctx, 'POST', '/places', { query, country })).places as IDataObject[];
}

async function runScan(ctx: IExecuteFunctions, i: number): Promise<IDataObject> {
	const options = ctx.getNodeParameter('options', i, {}) as { cid?: string; wait?: boolean };
	const cid = String(options.cid ?? '').trim();
	const found = await findBusiness(ctx, i);
	const matches = cid ? found.filter((place) => place.cid === cid) : found;
	// Stops before anything is spent: a scan of the wrong business costs the same as the right one.
	if (matches.length !== 1) {
		throw new NodeOperationError(
			ctx.getNode(),
			found.length
				? 'Several businesses match, so no scan was started'
				: 'No such business on Google Maps',
			{
				itemIndex: i,
				description: found.length
					? `Set Options > Google Maps ID (CID) to one of: ${found.map((p) => `${p.cid} (${p.title}, ${p.address})`).join('; ')}`
					: 'Check the name, the city and the country.',
			},
		);
	}

	const started = await call(ctx, 'POST', '/scans', {
		place: matches[0],
		keyword: (ctx.getNodeParameter('keyword', i) as string).trim(),
		grid: ctx.getNodeParameter('grid', i) as number,
		spacing_km: ctx.getNodeParameter('spacing', i) as number,
	});
	const id = started.id as string;
	const base = { id, pointsSpent: started.cost as number, report: `${SITE}/s/${id}` };
	if (options.wait === false) return { ...base, status: 'running' };

	// The points are spent by now, so a failed read is retried and the scan's ID is never lost.
	for (let waited = 0; waited < MAX_WAIT_MS; waited += POLL_MS) {
		await sleep(POLL_MS);
		try {
			const scan = await call(ctx, 'GET', `/scans/${id}`);
			if (scan.status === 'done') return { ...base, ...summary(scan) };
		} catch {
			continue;
		}
	}
	return { ...base, status: 'running' };
}

interface Point {
	lat: number;
	lng: number;
	rank: number | null;
	state: string;
}

/** The API's scan, cut to what a workflow uses: headline numbers, competitors and the rank at each point. */
function summary(scan: IDataObject): IDataObject {
	const metrics = scan.metrics as IDataObject;
	const place = scan.place as IDataObject;
	return {
		id: scan.id,
		status: scan.status,
		keyword: scan.keyword,
		business: place.title,
		address: place.address,
		rating: place.rating,
		reviews: place.votes,
		grid: `${scan.n}x${scan.n}`,
		spacingKm: scan.km,
		createdAt: scan.createdAt,
		points: metrics.total,
		found: metrics.found,
		inTop3: metrics.top3,
		top3SharePct: metrics.solv,
		averageRankWhereFound: metrics.arp,
		competitors: (metrics.rivals as IDataObject[])
			.slice(0, 10)
			.map(({ title, n, avg }) => ({ title, pointsInTop3: n, averageRank: avg })),
		// North to south, west to east. A null rank means not in the results checked at that point.
		ranks: (scan.points as unknown as Point[]).map(({ lat, lng, rank, state }) => ({
			lat,
			lng,
			rank,
			state,
		})),
		report: `${SITE}/s/${scan.id}`,
	};
}
