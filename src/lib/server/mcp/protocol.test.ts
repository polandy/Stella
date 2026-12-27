import { describe, expect, it } from 'bun:test';
import type { AssistantTools } from '../domain/assistant/tools';
import {
	answerMcp,
	JSON_RPC_ERROR,
	MCP_PROTOCOL_VERSIONS,
	INSTRUCTIONS,
	READ_ONLY_TOKEN,
	type McpCaller,
	type McpChanges
} from './protocol';

const today = '2026-12-20';

function endpoint(access: McpCaller['access']) {
	const calls: string[] = [];
	const tools: AssistantTools = {
		read: async (_viewer, call, day, options) => {
			calls.push(`read ${call.name} ${day} ids=${options?.ids}`);
			return { records: [] };
		},
		weigh: async () => []
	};
	const changes: McpChanges = {
		propose: async (actor, args, day) => {
			calls.push(`propose ${actor.locale} ${day} ${JSON.stringify(args)}`);
			return { proposalId: 'p1' };
		},
		confirm: async (actor, args, day) => {
			calls.push(`confirm ${actor.locale} ${day} ${JSON.stringify(args)}`);
			return { changeSetId: 'p1' };
		},
		undo: async (actor, args) => {
			calls.push(`undo ${actor.locale} ${JSON.stringify(args)}`);
			return { error: 'too late' };
		}
	};
	const caller: McpCaller = {
		viewer: { id: 'u1', householdId: 'h1' },
		actor: { userId: 'u1', householdId: 'h1', locale: 'de' },
		access,
		today
	};
	const answer = (message: unknown) =>
		answerMcp(
			{ tools, changes, version: '9.9.9' },
			caller,
			typeof message === 'string' ? message : JSON.stringify(message)
		);
	return { answer, calls };
}

const request = (method: string, params?: object, id: unknown = 1) => ({
	jsonrpc: '2.0',
	id,
	method,
	params
});

describe('answerMcp', () => {
	it('agrees on the client’s protocol revision when it speaks it, else offers the newest', async () => {
		const { answer } = endpoint('read');
		for (const version of MCP_PROTOCOL_VERSIONS)
			expect(await answer(request('initialize', { protocolVersion: version }))).toMatchObject({
				status: 200,
				body: {
					result: { protocolVersion: version, serverInfo: { name: 'stella', version: '9.9.9' } }
				}
			});
		expect(await answer(request('initialize', { protocolVersion: '1999-01-01' }))).toMatchObject({
			body: { result: { protocolVersion: MCP_PROTOCOL_VERSIONS[0] } }
		});
	});

	it('answers a ping, and takes a notification or a client’s response with a bare 202', async () => {
		const { answer } = endpoint('read');
		expect(await answer(request('ping', undefined, 'p-1'))).toEqual({
			status: 200,
			body: { jsonrpc: '2.0', id: 'p-1', result: {} }
		});
		expect(await answer({ jsonrpc: '2.0', method: 'notifications/cancelled' })).toEqual({
			status: 202
		});
		expect(await answer({ jsonrpc: '2.0', id: 4, result: {} })).toEqual({ status: 202 });
	});

	it('tells the client to show the proposal before confirming', async () => {
		const { answer } = endpoint('full');
		expect(await answer(request('initialize', {}))).toMatchObject({
			body: { result: { instructions: INSTRUCTIONS } }
		});
		expect(INSTRUCTIONS).toContain(
			'show that proposal to your user, and call confirm_changes only with the keys they agreed to'
		);
	});

	it('reads with ids for a read-only token, and refuses each change tool without running one', async () => {
		const { answer, calls } = endpoint('read');
		expect(
			await answer(request('tools/call', { name: 'search', arguments: { words: 'Kite' } }))
		).toMatchObject({
			body: { result: { content: [{ type: 'text', text: '{"records":[]}' }], isError: false } }
		});
		for (const name of ['propose_changes', 'confirm_changes', 'undo_changes'])
			expect(await answer(request('tools/call', { name, arguments: {} }))).toEqual({
				status: 200,
				body: {
					jsonrpc: '2.0',
					id: 1,
					result: {
						content: [{ type: 'text', text: JSON.stringify({ error: READ_ONLY_TOKEN }) }],
						isError: true
					}
				}
			});
		await answer(request('tools/call', { name: 'circles', arguments: {} }));
		expect(calls).toEqual([`read search ${today} ids=true`, `read circles ${today} ids=true`]);
	});

	it('proposes, confirms and undoes as the member for a token that may write', async () => {
		const { answer, calls } = endpoint('full');
		const call = (name: string, args: object) =>
			answer(request('tools/call', { name, arguments: args }));
		expect(await call('propose_changes', { changes: [] })).toMatchObject({
			body: { result: { content: [{ text: '{"proposalId":"p1"}' }], isError: false } }
		});
		await call('confirm_changes', { proposalId: 'p1', keep: ['a'] });
		expect(await call('undo_changes', { changeSetId: 'p1' })).toMatchObject({
			body: { result: { isError: true } }
		});
		expect(calls).toEqual([
			`propose de ${today} {"changes":[]}`,
			`confirm de ${today} {"proposalId":"p1","keep":["a"]}`,
			'undo de {"changeSetId":"p1"}'
		]);
	});

	it('knows no direct write tool any more', async () => {
		const { answer, calls } = endpoint('full');
		for (const name of ['add_note', 'add_gift', 'tick_todo'])
			expect(await answer(request('tools/call', { name, arguments: {} }))).toMatchObject({
				body: { error: { code: JSON_RPC_ERROR.invalidParams, message: `Unknown tool: ${name}` } }
			});
		expect(calls).toEqual([]);
	});

	const listOf = async (access: McpCaller['access']) => {
		const reply = await endpoint(access).answer(request('tools/list'));
		const body = 'body' in reply ? JSON.stringify(reply.body) : '{}';
		const read: {
			result: { tools: { name: string; annotations: object; inputSchema: object }[] };
		} = JSON.parse(body);
		return read.result.tools;
	};

	it('lists the reads and, for a full token, propose, confirm and undo with their hints', async () => {
		const tools = await listOf('full');
		expect(tools.map((tool) => tool.name)).toEqual([
			'person',
			'upcoming',
			'search',
			'circles',
			'list_stock',
			'suggest_stock',
			'propose_changes',
			'confirm_changes',
			'undo_changes'
		]);
		const hints = Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]));
		expect(hints).toEqual({
			person: { readOnlyHint: true, destructiveHint: false },
			upcoming: { readOnlyHint: true, destructiveHint: false },
			search: { readOnlyHint: true, destructiveHint: false },
			circles: { readOnlyHint: true, destructiveHint: false },
			list_stock: { readOnlyHint: true, destructiveHint: false },
			suggest_stock: { readOnlyHint: true, destructiveHint: false },
			propose_changes: { readOnlyHint: true, destructiveHint: false },
			confirm_changes: { readOnlyHint: false, destructiveHint: true },
			undo_changes: { readOnlyHint: false, destructiveHint: true }
		});
		expect(tools.find((tool) => tool.name === 'confirm_changes')?.inputSchema).toMatchObject({
			type: 'object',
			required: ['proposalId', 'keep']
		});
	});

	it('describes a change by its own fields, a yearly day also without its year', async () => {
		const [propose] = (await listOf('full')).filter((tool) => tool.name === 'propose_changes');
		const schema: {
			properties: {
				changes: {
					maxItems: number;
					items: {
						oneOf: { properties: Record<string, { description?: string; enum?: string[] }> }[];
					};
				};
			};
		} = JSON.parse(JSON.stringify(propose?.inputSchema ?? {}));
		const { changes } = schema.properties;
		const dayOf = (action: string) =>
			changes.items.oneOf.find(
				(one) => JSON.stringify(one.properties.action) === `{"const":"${action}"}`
			)?.properties.day?.description;
		expect(changes.maxItems).toBe(30);
		const offered = changes.items.oneOf.map((one) => JSON.stringify(one.properties.action));
		expect(offered).toContain('{"const":"person_archive"}');
		expect(offered).toContain('{"const":"person_restore"}');
		// What cannot be taken back is no client's to ask for.
		expect(offered.filter((one) => /person_(delete|remove|merge)/.test(one))).toEqual([]);
		expect([
			dayOf('yearly_date_add'),
			dayOf('birthday_set'),
			dayOf('todo_add'),
			dayOf('note_add')
		]).toEqual([
			'--MM-DD, or YYYY-MM-DD when the year is known.',
			'--MM-DD, or YYYY-MM-DD when the year is known.',
			'YYYY-MM-DD.',
			undefined
		]);
		const kindOf = (action: string) =>
			changes.items.oneOf.find(
				(one) => JSON.stringify(one.properties.action) === `{"const":"${action}"}`
			)?.properties.kind?.enum;
		expect([kindOf('contact_remove'), kindOf('contact_set')]).toEqual([
			['job'],
			['phone', 'email', 'address', 'url', 'social', 'custom', 'job']
		]);
	});

	it('lists only the reads for a read token', async () => {
		expect((await listOf('read')).map((tool) => tool.name)).toEqual([
			'person',
			'upcoming',
			'search',
			'circles',
			'list_stock',
			'suggest_stock'
		]);
	});

	it('answers a call without a name or an arguments object as invalid params, and runs nothing', async () => {
		const { answer, calls } = endpoint('full');
		for (const params of [{}, { name: 'search', arguments: 'Kite' }, { name: 7 }])
			expect(await answer(request('tools/call', params))).toMatchObject({
				status: 200,
				body: {
					error: {
						code: JSON_RPC_ERROR.invalidParams,
						message: 'tools/call needs a name and an arguments object.'
					}
				}
			});
		expect(calls).toEqual([]);
		// Arguments left out are none at all.
		await answer(request('tools/call', { name: 'upcoming' }));
		expect(calls).toEqual([`read upcoming ${today} ids=true`]);
	});

	it('answers a body that is no single JSON-RPC message with a 400', async () => {
		const { answer } = endpoint('full');
		expect(await answer('{"jsonrpc":')).toEqual({
			status: 400,
			body: {
				jsonrpc: '2.0',
				id: null,
				error: { code: JSON_RPC_ERROR.parse, message: 'The body is not JSON.' }
			}
		});
		const invalid = (message: string) => ({
			status: 400 as const,
			body: { jsonrpc: '2.0', id: null, error: { code: JSON_RPC_ERROR.invalidRequest, message } }
		});
		expect(await answer([request('ping')])).toEqual(
			invalid('The body is not one JSON-RPC 2.0 message.')
		);
		expect(await answer({ id: 1, method: 'ping' })).toEqual(
			invalid('The body is not one JSON-RPC 2.0 message.')
		);
		expect(await answer({ jsonrpc: '2.0', id: 1 })).toEqual(invalid('The message has no method.'));
		expect(await answer(request('ping', undefined, { nested: true }))).toEqual(
			invalid('The id is neither a string nor a whole number.')
		);
		expect(await answer(request('ping', undefined, 1.5))).toEqual(
			invalid('The id is neither a string nor a whole number.')
		);
	});
});
