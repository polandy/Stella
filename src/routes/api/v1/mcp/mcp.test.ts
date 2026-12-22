import { describe, expect, it } from 'bun:test';
import type { ApiAccess } from '#lib/server/auth/api-tokens.js';
import type { AppServices } from '#lib/server/services/app-services.js';
import { createServices } from '#lib/server/services/app-services.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
import { MEMBER, routeEvent } from '#lib/server/testing/route-event.js';
import { DELETE, GET, POST } from './+server';

const demoAppServices = () => createServices(demoServicesWiring());

// MCP spoken over the route as a client speaks it, against the whole graph over the demo household.

const ADMIN = { ...MEMBER, id: 'demo-user-admin', householdId: 'demo-household' };
const URL_PATH = '/api/v1/mcp';
const NOAH = 'demo-c-noah';

type PostEvent = Parameters<typeof POST>[0];

function client(services: AppServices, access: ApiAccess | null = 'full') {
	let next = 0;
	const post = (message: object, headers: Record<string, string> = {}) =>
		POST(
			routeEvent<PostEvent>({
				services,
				user: access ? ADMIN : null,
				apiAccess: access,
				url: URL_PATH,
				body: JSON.stringify(message),
				headers: { 'content-type': 'application/json', ...headers }
			})
		);
	async function rpc(method: string, params?: object) {
		const response = await post({ jsonrpc: '2.0', id: ++next, method, params });
		expect(response.status).toBe(200);
		return (await response.json()) as {
			result?: Record<string, unknown>;
			error?: { code: number; message: string };
		};
	}
	async function call(name: string, args: object) {
		const { result } = await rpc('tools/call', { name, arguments: args });
		const [content] = result?.content as [{ type: string; text: string }];
		return { isError: result?.isError, value: JSON.parse(content.text) };
	}
	return { post, rpc, call };
}

const recordsOf = (value: { records: { kind: string; text: string; id: string | null }[] }) =>
	value.records;

describe('POST /api/v1/mcp', () => {
	it('initializes, takes the client’s notification, and lists only the read tools to a read-only token', async () => {
		const { post, rpc } = client(demoAppServices(), 'read');
		const init = await rpc('initialize', {
			protocolVersion: '2025-06-18',
			capabilities: {},
			clientInfo: { name: 'test-client', version: '0' }
		});
		expect(init.result).toMatchObject({
			protocolVersion: '2025-06-18',
			capabilities: { tools: { listChanged: false } },
			serverInfo: { name: 'stella', version: '1.0.0' }
		});
		const notified = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
		expect(notified.status).toBe(202);
		expect(await notified.text()).toBe('');
		const listed = await rpc('tools/list');
		expect((listed.result?.tools as { name: string }[]).map((tool) => tool.name)).toEqual([
			'person',
			'upcoming',
			'search'
		]);
	});

	it('lists the write tools too to a token that may write', async () => {
		const { rpc } = client(demoAppServices(), 'full');
		const listed = await rpc('tools/list');
		expect((listed.result?.tools as { name: string }[]).map((tool) => tool.name)).toEqual([
			'person',
			'upcoming',
			'search',
			'add_moment',
			'add_note',
			'add_gift',
			'add_todo',
			'add_date',
			'add_plan',
			'set_birthday',
			'set_school',
			'mark_gift_given',
			'mark_gift_bought',
			'tick_todo'
		]);
	});

	it('reads a person with the ids a write names them by', async () => {
		const { call } = client(demoAppServices(), 'read');
		const { isError, value } = await call('person', { name: 'Noah' });
		expect(isError).toBe(false);
		expect(value.records[0]).toMatchObject({ kind: 'person', personId: NOAH, id: null });
	});

	it('refuses a write to a read-only token, and nothing is written', async () => {
		const services = demoAppServices();
		const { call } = client(services, 'read');
		expect(await call('add_note', { personId: NOAH, text: 'Collects river stones' })).toEqual({
			isError: true,
			value: { error: 'This token may only read; a write needs a token that may write.' }
		});
		const found = await call('search', { words: 'river stones' });
		expect(found).toEqual({ isError: false, value: { records: [] } });
		// The same search finds the note once a token that may write adds it.
		await client(services, 'full').call('add_note', {
			personId: NOAH,
			text: 'Collects river stones'
		});
		expect(recordsOf((await call('search', { words: 'river stones' })).value)).toMatchObject([
			{ kind: 'note', text: 'Collects river stones' }
		]);
	});

	it('writes each kind of record through its command, as the token’s member', async () => {
		const services = demoAppServices();
		const { call } = client(services, 'full');
		const written = async (name: string, args: object) => {
			const { isError, value } = await call(name, { personId: NOAH, ...args });
			expect({ name, isError }).toEqual({ name, isError: false });
			expect(value.written).toMatchObject({ tool: name, personId: NOAH });
			return value.written.id as string;
		};
		const moment = await written('add_moment', { text: 'Built a dam at the river', day: null });
		const idea = await written('add_gift', {
			title: 'Pocket knife',
			given: false,
			day: null,
			occasion: null
		});
		const kite = await written('add_gift', {
			title: 'Kite',
			given: true,
			day: '2026-11-20',
			occasion: 'birthday'
		});
		const todo = await written('add_todo', { text: 'Fix the bike', day: '2026-12-10' });
		const note = await written('add_note', { text: 'Collects river stones' });
		await written('set_birthday', { day: '2016-05-04', age: null });
		await written('set_school', { text: '5. Klasse' });

		const before = recordsOf((await call('person', { name: 'Noah' })).value);
		expect(before).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					kind: 'moment',
					id: moment,
					text: 'Built a dam at the river',
					day: '2026-12-02'
				}),
				expect.objectContaining({ kind: 'gift', id: idea, text: 'idea: Pocket knife' }),
				expect.objectContaining({ kind: 'gift', id: kite, text: 'given: Kite', day: '2026-11-20' }),
				expect.objectContaining({ kind: 'todo', id: todo, text: 'Fix the bike' }),
				expect.objectContaining({ kind: 'note', id: note, text: 'Collects river stones' }),
				expect.objectContaining({
					kind: 'date',
					text: expect.stringContaining('birthday'),
					day: '2027-05-04'
				})
			])
		);
		const fields = await services.records.contactFieldDeps.fields.listForContactVisibleTo(
			{ id: ADMIN.id, householdId: ADMIN.householdId },
			NOAH
		);
		expect(fields.filter((field) => field.kind === 'school').map((field) => field.value)).toEqual([
			'5. Klasse (2026/27)'
		]);

		expect(
			await written('mark_gift_given', { giftId: idea, day: null, occasion: 'christmas' })
		).toBe(idea);
		expect(await written('tick_todo', { todoId: todo })).toBe(todo);
		const after = recordsOf((await call('person', { name: 'Noah' })).value);
		expect(after.find((record) => record.id === idea)).toMatchObject({
			text: 'given: Pocket knife',
			day: '2026-12-02'
		});
		expect(after.some((record) => record.id === todo)).toBe(false);
		expect(after.some((record) => record.id === note)).toBe(true);
	});

	it('keeps a gift given on a coming day as given, the added and the marked one', async () => {
		const services = demoAppServices();
		const { call } = client(services, 'full');
		const later = { day: '2026-12-24', occasion: 'christmas' };
		const idOf = async (name: string, args: object) => {
			const { isError, value } = await call(name, { personId: NOAH, ...args });
			expect({ name, isError }).toEqual({ name, isError: false });
			return value.written.id as string;
		};
		const kite = await idOf('add_gift', { title: 'Kite', given: true, ...later });
		const idea = await idOf('add_gift', { title: 'Compass', given: false });
		await idOf('mark_gift_given', { giftId: idea, ...later });
		const records = recordsOf((await call('person', { name: 'Noah' })).value);
		expect(records.filter((record) => record.id === kite || record.id === idea)).toHaveLength(2);
		for (const [id, title] of [
			[kite, 'Kite'],
			[idea, 'Compass']
		])
			expect(records.find((record) => record.id === id)).toMatchObject({
				text: `given: ${title}`,
				day: '2026-12-24'
			});
	});

	it('writes a date, an outing, a gift bought and who gives a gift, each through its command', async () => {
		const services = demoAppServices();
		const { call } = client(services, 'full');
		const viewer = { id: ADMIN.id, householdId: ADMIN.householdId };
		const written = async (name: string, args: object) => {
			const { isError, value } = await call(name, { personId: NOAH, ...args });
			expect({ name, isError, value }).toMatchObject({ name, isError: false });
			expect(value.written).toMatchObject({ tool: name, personId: NOAH });
			return value.written.id as string;
		};
		const dateId = await written('add_date', {
			text: 'First swim badge',
			day: '2025-07-03',
			dateKind: 'custom'
		});
		const planId = await written('add_plan', { text: 'Climbing hall', month: '2027-02' });
		const giftId = await written('add_gift', {
			title: 'Telescope',
			given: false,
			from: 'demo-c-peter',
			coGivers: ['demo-c-hans']
		});
		expect(await written('mark_gift_bought', { giftId, place: 'Attic', value: 120 })).toBe(giftId);

		const dates = await services.records.importantDateDeps.dates.listForContactVisibleTo(
			viewer,
			NOAH
		);
		expect(dates.find((date) => date.id === dateId)).toMatchObject({
			kind: 'custom',
			label: 'First swim badge',
			date: '2025-07-03'
		});
		const plans = await services.plans.planDeps.plans.listForContactVisibleTo(viewer, NOAH);
		expect(plans.find((plan) => plan.id === planId)).toMatchObject({
			title: 'Climbing hall',
			when: { kind: 'in_month', on: '2027-02' }
		});
		const gift = await services.gifts.giftDeps.gifts.findVisibleTo(viewer, NOAH, giftId);
		expect(gift).toMatchObject({
			state: 'bought',
			storedAt: 'Attic',
			value: 120,
			giverContactId: 'demo-c-peter',
			giverIsHousehold: false,
			coGivers: [expect.objectContaining({ contactId: 'demo-c-hans' })]
		});
	});

	it('answers the command’s refusal as an error result', async () => {
		const { call } = client(demoAppServices(), 'full');
		expect(await call('tick_todo', { personId: NOAH, todoId: 'no-such-todo' })).toEqual({
			isError: true,
			value: { error: 'This to-do is no longer there.' }
		});
		expect(await call('add_note', { personId: 'no-such-person', text: 'x' })).toEqual({
			isError: true,
			value: { error: 'Contact not found' }
		});
	});

	it('refuses every write on a person kept private by another member, as the page would', async () => {
		let sqlite: Parameters<NonNullable<Parameters<typeof demoServicesWiring>[0]>>[0] | undefined;
		const services = createServices(demoServicesWiring((db) => (sqlite = db)));
		const { call } = client(services, 'full');
		const idOf = async (name: string, args: object) =>
			(await call(name, { personId: NOAH, ...args })).value.written.id as string;
		const giftId = await idOf('add_gift', {
			title: 'Kite',
			given: false,
			day: null,
			occasion: null
		});
		const todoId = await idOf('add_todo', { text: 'Fix the bike', day: null });
		const writes: [string, object][] = [
			['add_moment', { text: 'Lost a tooth' }],
			['add_note', { text: 'Collects river stones' }],
			['add_gift', { title: 'Pocket knife', given: false }],
			['add_todo', { text: 'Call the school' }],
			['set_birthday', { day: null, age: 10 }],
			['set_birthday', { day: '2016-05-04', age: null }],
			['set_school', { text: '5. Klasse' }],
			['add_date', { text: 'Name day', day: '--06-21', dateKind: 'custom' }],
			['add_plan', { text: 'Climbing hall' }],
			['mark_gift_bought', { giftId }],
			['mark_gift_given', { giftId }],
			['tick_todo', { todoId }]
		];
		// A gift or to-do of a hidden person is not there for the member, as on the page.
		const refusalOf = (name: string) =>
			({
				mark_gift_given: 'This gift is no longer there.',
				mark_gift_bought: 'This gift is no longer there.',
				tick_todo: 'This to-do is no longer there.'
			})[name] ?? 'Contact not found';
		const outcomes = async () => {
			const answers = [];
			for (const [name, args] of writes)
				answers.push({ name, ...(await call(name, { personId: NOAH, ...args })) });
			return answers;
		};
		const [{ visibility, createdBy }] = sqlite!
			.query('SELECT visibility, created_by AS createdBy FROM contact WHERE id = ?')
			.all(NOAH) as [{ visibility: string; createdBy: string }];
		sqlite!.run(
			"UPDATE contact SET visibility = 'private', created_by = 'demo-user-member' WHERE id = ?",
			[NOAH]
		);
		expect(await outcomes()).toEqual(
			writes.map(([name]) => ({ name, isError: true, value: { error: refusalOf(name) } }))
		);
		sqlite!.run('UPDATE contact SET visibility = ?, created_by = ? WHERE id = ?', [
			visibility,
			createdBy,
			NOAH
		]);
		// Visible again, each write goes through; the estimate meets Noah's seeded birthday instead.
		expect((await outcomes()).map(({ name, value }) => ({ name, error: value.error }))).toEqual(
			writes.map(([name, args]) => ({
				name,
				error:
					'age' in args && args.age !== null
						? 'The profile already has this birthday with its day. Add the birthday with its year instead.'
						: undefined
			}))
		);
	});

	it('refuses a gift or to-do of another person under this one’s id', async () => {
		const { call } = client(demoAppServices(), 'full');
		const idOf = async (name: string, args: object) =>
			(await call(name, { personId: NOAH, ...args })).value.written.id as string;
		const giftId = await idOf('add_gift', { title: 'Kite', given: false });
		const todoId = await idOf('add_todo', { text: 'Fix the bike' });
		const OTHER = 'demo-c-peter';
		expect(await call('mark_gift_given', { personId: OTHER, giftId })).toEqual({
			isError: true,
			value: { error: 'This gift is no longer there.' }
		});
		expect(await call('tick_todo', { personId: OTHER, todoId })).toEqual({
			isError: true,
			value: { error: 'This to-do is no longer there.' }
		});
		expect(await call('mark_gift_given', { personId: NOAH, giftId })).toMatchObject({
			isError: false
		});
	});

	it('answers an unknown tool and an unknown method as JSON-RPC errors', async () => {
		const { rpc } = client(demoAppServices(), 'full');
		expect(await rpc('tools/call', { name: 'drop_table', arguments: {} })).toMatchObject({
			error: { code: -32602, message: 'Unknown tool: drop_table' }
		});
		expect(await rpc('resources/list')).toMatchObject({
			error: { code: -32601, message: 'Unknown method: resources/list' }
		});
	});

	it('turns away a request with no token, and one a browser sent from another site', async () => {
		const services = demoAppServices();
		const nobody = await client(services, null).post({ jsonrpc: '2.0', id: 1, method: 'ping' });
		expect(nobody.status).toBe(401);
		expect(await nobody.json()).toEqual({ error: { code: 'unauthorized' } });
		const foreign = await client(services, 'full').post(
			{ jsonrpc: '2.0', id: 1, method: 'ping' },
			{ origin: 'https://elsewhere.test' }
		);
		expect(foreign.status).toBe(403);
		expect(await foreign.json()).toEqual({ error: { code: 'foreignOrigin' } });
		const own = await client(services, 'full').post(
			{ jsonrpc: '2.0', id: 1, method: 'ping' },
			{ origin: 'http://stella.test' }
		);
		expect(await own.json()).toEqual({ jsonrpc: '2.0', id: 1, result: {} });
	});

	it('has no stream to GET and no session to DELETE', async () => {
		for (const handler of [GET, DELETE]) {
			const response = await handler(routeEvent({ services: {}, url: URL_PATH }));
			expect(response.status).toBe(405);
			expect(response.headers.get('allow')).toBe('POST');
		}
	});
});
