import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { contact } from '#lib/server/db/schema/index.js';
import type { ApiAccess } from '#lib/server/auth/api-tokens.js';
import type { AppServices } from '#lib/server/services/app-services.js';
import { createServices } from '#lib/server/services/app-services.js';
import { DEMO_SERVICES_NOW, demoServicesWiring } from '#lib/server/testing/demo-services.js';
import { fixedClock } from '#lib/server/domain/testing/clock.js';
import { MEMBER, routeEvent } from '#lib/server/testing/route-event.js';
import { DELETE, GET, POST } from './+server';

const demoAppServices = () => createServices(demoServicesWiring());

// MCP spoken over the route as a client speaks it, against the whole graph over the demo household.

const ADMIN = { ...MEMBER, id: 'demo-user-admin', householdId: 'demo-household' };
const URL_PATH = '/api/v1/mcp';
const NOAH = 'demo-c-noah';
const HANS = 'demo-c-hans';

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
	const READS = ['person', 'upcoming', 'search', 'circles', 'list_stock', 'suggest_stock'];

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
		expect(init.result?.instructions).toContain('show that proposal to your user');
		const notified = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
		expect(notified.status).toBe(202);
		expect(await notified.text()).toBe('');
		const listed = await rpc('tools/list');
		expect((listed.result?.tools as { name: string }[]).map((tool) => tool.name)).toEqual(READS);
	});

	it('lists propose, confirm and undo too to a token that may write, and no direct write', async () => {
		const { rpc } = client(demoAppServices(), 'full');
		const listed = await rpc('tools/list');
		expect((listed.result?.tools as { name: string }[]).map((tool) => tool.name)).toEqual([
			...READS,
			'propose_changes',
			'confirm_changes',
			'undo_changes'
		]);
		expect(await rpc('tools/call', { name: 'add_note', arguments: {} })).toMatchObject({
			error: { code: -32602, message: 'Unknown tool: add_note' }
		});
	});

	it('reads a person with the ids a change names them, their links and circles by', async () => {
		const { call } = client(demoAppServices(), 'read');
		const { isError, value } = await call('person', { name: 'Noah' });
		expect(isError).toBe(false);
		expect(value.records[0]).toMatchObject({ kind: 'person', personId: NOAH, id: null });
		const [noah] = value.people;
		expect(noah).toMatchObject({ personId: NOAH, name: 'Noah Brunner' });
		expect(noah.relationships).toContainEqual(
			expect.objectContaining({
				otherId: 'demo-c-markus',
				otherName: 'Markus Brunner',
				relation: 'child'
			})
		);
		expect(noah.relationships).toContainEqual(
			expect.objectContaining({ otherId: 'demo-c-hans', relation: 'grandchild', current: true })
		);
		const circles = await call('circles', {});
		expect(circles.isError).toBe(false);
		const inCircles: string[] = noah.circles.map((one: { id: string }) => one.id);
		const listed: string[] = circles.value.circles.map((one: { id: string }) => one.id);
		expect(inCircles.length).toBe(2);
		expect(inCircles.every((id) => listed.includes(id))).toBe(true);
	});

	it('refuses to propose for a read-only token, and nothing is kept', async () => {
		const services = demoAppServices();
		const { call } = client(services, 'read');
		const changes = [{ key: 'n', action: 'note_add', personId: NOAH, text: 'Collects stones' }];
		for (const [name, args] of [
			['propose_changes', { changes }],
			['confirm_changes', { proposalId: 'x', keep: ['n'] }],
			['undo_changes', { changeSetId: 'x' }]
		] as const)
			expect(await call(name, args)).toEqual({
				isError: true,
				value: { error: 'This token may only read; a write needs a token that may write.' }
			});
		expect(await call('search', { words: 'Collects stones' })).toEqual({
			isError: false,
			value: { records: [] }
		});
	});

	it('files the Christmas gift in two calls: nothing before the confirmation, all of it after', async () => {
		const services = demoAppServices();
		const { call } = client(services, 'full');
		const gift = {
			key: 'gift',
			action: 'gift_given',
			personId: NOAH,
			otherId: HANS,
			text: 'Die unendliche Geschichte',
			day: '2026-12-24',
			occasion: 'christmas'
		};
		const proposed = await call('propose_changes', { changes: [gift] });
		expect(proposed.isError).toBe(false);
		expect(proposed.value).toMatchObject({
			expiresAt: new Date(DEMO_SERVICES_NOW + 10 * 60 * 1000).toISOString(),
			changes: [
				{
					key: 'gift',
					action: 'gift_given',
					person: { id: NOAH, name: 'Noah Brunner' },
					fields: [
						{ name: 'title', before: null, after: 'Die unendliche Geschichte' },
						{ name: 'from', before: null, after: HANS },
						{ name: 'given', before: null, after: '2026-12-24' },
						{ name: 'occasion', before: null, after: 'christmas' }
					],
					effects: [],
					risk: 'adds'
				}
			]
		});
		const titles = async () =>
			recordsOf((await call('person', { name: 'Noah' })).value)
				.filter((one) => one.kind === 'gift')
				.map((one) => one.text);
		expect((await titles()).some((text) => text.includes('unendliche'))).toBe(false);
		const { proposalId } = proposed.value;
		const confirmed = await call('confirm_changes', { proposalId, keep: ['gift'] });
		expect(confirmed).toEqual({
			isError: false,
			value: {
				changeSetId: proposalId,
				done: [{ key: 'gift', action: 'gift_given', personId: NOAH }],
				unchanged: []
			}
		});
		expect((await titles()).filter((text) => text.includes('unendliche'))).toHaveLength(1);
		// Asked again, the same answer, and nothing written twice.
		expect(await call('confirm_changes', { proposalId, keep: ['gift'] })).toEqual(confirmed);
		expect((await titles()).filter((text) => text.includes('unendliche'))).toHaveLength(1);
		expect(await call('undo_changes', { changeSetId: proposalId })).toEqual({
			isError: false,
			value: { undone: proposalId, kept: [] }
		});
		expect((await titles()).some((text) => text.includes('unendliche'))).toBe(false);
	});

	it('archives a person and brings them back, each in two calls', async () => {
		const wiring = demoServicesWiring();
		const { call } = client(createServices(wiring), 'full');
		const isArchived = () =>
			wiring.db.select().from(contact).where(eq(contact.id, NOAH)).get()?.archivedAt !== null;
		for (const [action, archived] of [
			['person_archive', true],
			['person_restore', false]
		] as const) {
			const proposed = await call('propose_changes', {
				changes: [{ key: 'a', action, personId: NOAH }]
			});
			expect([proposed.isError, isArchived()]).toEqual([false, !archived]);
			const { proposalId } = proposed.value;
			expect(await call('confirm_changes', { proposalId, keep: ['a'] })).toEqual({
				isError: false,
				value: {
					changeSetId: proposalId,
					done: [{ key: 'a', action, personId: NOAH }],
					unchanged: []
				}
			});
			expect(isArchived()).toBe(archived);
		}
	});

	it('knows no change that deletes or merges a person', async () => {
		const { call } = client(demoAppServices(), 'full');
		for (const action of ['person_delete', 'person_merge']) {
			const { isError, value } = await call('propose_changes', {
				changes: [{ key: 'x', action, personId: NOAH, otherId: HANS }]
			});
			expect(isError).toBe(true);
			expect(value.error).toEndWith(`but received "${action}".`);
		}
	});

	/** Proposes and confirms; the confirmation must write every change. */
	async function file(
		call: ReturnType<typeof client>['call'],
		changes: ({ key: string } & Record<string, unknown>)[]
	) {
		const proposed = await call('propose_changes', { changes });
		expect(proposed.value.error).toBeUndefined();
		const confirmed = await call('confirm_changes', {
			proposalId: proposed.value.proposalId,
			keep: changes.map((one) => one.key)
		});
		expect(confirmed.value.error).toBeUndefined();
		expect(confirmed.value.done).toHaveLength(changes.length);
		return confirmed.value;
	}

	it('logs a contact, files a group and the stock, and changes what is there, in two calls each', async () => {
		const { call } = client(demoAppServices(), 'full');
		await file(call, [
			{ key: 'log', action: 'contact_log', personId: NOAH, kind: 'call', text: 'Moving day' },
			{ key: 'group', action: 'gift_group', personIds: [NOAH, HANS], text: 'Tandem kite' },
			{ key: 'stock', action: 'stock_add', text: '3 Lego sets' },
			{ key: 'idea', action: 'gift_wish', personId: NOAH, text: 'Telescope' },
			{ key: 'todo', action: 'todo_add', personId: NOAH, text: 'Send the recipe' },
			{ key: 'plan', action: 'outing_add', personId: NOAH, text: 'Climbing hall' }
		]);
		const person = await call('person', { name: 'Noah' });
		const idOf = (text: string) =>
			recordsOf(person.value).find((one) => one.text.includes(text))?.id;
		const stock = await call('list_stock', {});
		const lego = stock.value.items.find((one: { title: string }) => one.title === 'Lego sets');
		expect(lego).toMatchObject({ count: 3, free: 3 });
		const on = { personId: NOAH };
		await file(call, [
			{ key: 'give', action: 'stock_give', ...on, recordId: lego.id, occasion: 'now' },
			{ key: 'by', action: 'gift_assign', ...on, recordId: idOf('Telescope'), otherId: HANS },
			{ key: 'due', action: 'todo_change', ...on, recordId: idOf('recipe'), day: '2030-01-05' },
			{ key: 'book', action: 'outing_book', ...on, recordId: idOf('Climbing'), day: '2030-05-01' }
		]);
		const changed = await file(call, [
			{ key: 'word', action: 'gift_change', ...on, recordId: idOf('Telescope'), text: 'Spyglass' },
			{
				key: 'move',
				action: 'outing_change',
				...on,
				recordId: idOf('Climbing'),
				text: 'Bouldering'
			}
		]);
		expect((await call('list_stock', { free: true })).value.items).toContainEqual(
			expect.objectContaining({ title: 'Lego sets', free: 2 })
		);
		const after = recordsOf((await call('person', { name: 'Noah' })).value).map((one) => one.text);
		expect(after.join('\n')).toContain('Spyglass');
		expect(after.join('\n')).toContain('Bouldering');
		expect((await call('undo_changes', { changeSetId: changed.changeSetId })).value).toMatchObject({
			kept: []
		});
	});

	it('shows who gives so far, and refuses a day or occasion an idea cannot hold', async () => {
		const { call } = client(demoAppServices(), 'full');
		await file(call, [{ key: 'idea', action: 'gift_wish', personId: NOAH, text: 'Telescope' }]);
		const person = await call('person', { name: 'Noah' });
		const recordId = recordsOf(person.value).find((one) => one.text.includes('Telescope'))?.id;
		const on = { personId: NOAH, recordId };
		await file(call, [{ key: 'by', action: 'gift_assign', ...on, otherId: HANS }]);
		const again = await call('propose_changes', {
			changes: [{ key: 'by', action: 'gift_assign', ...on, otherId: HANS }]
		});
		expect(again.value.changes[0].fields).toContainEqual(
			expect.objectContaining({ name: 'from', before: HANS, after: HANS })
		);
		for (const said of [{ occasion: 'christmas' }, { day: '2030-12-24' }]) {
			const refused = await call('propose_changes', {
				changes: [{ key: 'change', action: 'gift_change', ...on, ...said }]
			});
			expect(JSON.stringify(refused.value)).toContain(
				'only a gift given has a day and an occasion'
			);
		}
	});

	it('lets a read token look at the stock and never suggests the member themselves', async () => {
		const services = demoAppServices();
		await file(client(services, 'full').call, [
			{ key: 'stock', action: 'stock_add', text: 'Candle' }
		]);
		const { call } = client(services, 'read');
		const listed = await call('list_stock', {});
		expect(listed.isError).toBe(false);
		const candle = listed.value.items.find((one: { title: string }) => one.title === 'Candle');
		const forItem = await call('suggest_stock', { stockId: candle.id });
		expect(forItem.isError).toBe(false);
		const forPerson = await call('suggest_stock', { personId: NOAH });
		expect(forPerson.value.items).toContainEqual(expect.objectContaining({ title: 'Candle' }));
		for (const args of [{}, { stockId: candle.id, personId: NOAH }])
			expect((await call('suggest_stock', args)).isError).toBe(true);
	});

	it('refuses a proposal confirmed after 10 minutes', async () => {
		const clock = fixedClock(DEMO_SERVICES_NOW);
		const { call } = client(createServices({ ...demoServicesWiring(), clock }), 'full');
		const changes = [{ key: 'n', action: 'note_add', personId: NOAH, text: 'Collects stones' }];
		const { value } = await call('propose_changes', { changes });
		clock.advance(10 * 60 * 1000 + 1);
		expect(await call('confirm_changes', { proposalId: value.proposalId, keep: ['n'] })).toEqual({
			isError: true,
			value: { error: 'This proposal has expired; propose again.' }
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
