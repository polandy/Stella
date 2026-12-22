import { describe, expect, it } from 'bun:test';
import type { AssistantTools } from '../domain/assistant/tools';
import type { AssistantWrites } from '../domain/assistant/writes';
import {
	answerMcp,
	JSON_RPC_ERROR,
	MCP_PROTOCOL_VERSIONS,
	READ_ONLY_TOKEN,
	type McpCaller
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
	const writes: AssistantWrites = {
		write: async (actor, call, day) => {
			calls.push(`write ${call.name} ${actor.locale} ${day}`);
			return { written: { tool: call.name, personId: 'c1', id: 'n1' } };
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
			{ tools, writes, version: '9.9.9' },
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

	it('reads with ids for a read-only token, and refuses its write without running one', async () => {
		const { answer, calls } = endpoint('read');
		expect(
			await answer(request('tools/call', { name: 'search', arguments: { words: 'Kite' } }))
		).toMatchObject({
			body: { result: { content: [{ type: 'text', text: '{"records":[]}' }], isError: false } }
		});
		expect(
			await answer(
				request('tools/call', { name: 'add_note', arguments: { personId: 'c1', text: 'x' } })
			)
		).toEqual({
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
		expect(calls).toEqual([`read search ${today} ids=true`]);
	});

	it('writes as the member for a token that may write', async () => {
		const { answer, calls } = endpoint('full');
		expect(
			await answer(
				request('tools/call', { name: 'add_note', arguments: { personId: 'c1', text: 'x' } })
			)
		).toMatchObject({
			body: { result: { isError: false } }
		});
		expect(calls).toEqual([`write add_note de ${today}`]);
	});

	it('lists each tool with its input schema and whether it only reads', async () => {
		const { answer } = endpoint('full');
		const reply = await answer(request('tools/list'));
		const tools =
			'body' in reply
				? (reply.body as { result: { tools: Record<string, unknown>[] } }).result.tools
				: [];
		expect(tools.map((tool) => tool.name)).toEqual([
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
		expect(tools.find((tool) => tool.name === 'search')).toMatchObject({
			inputSchema: { type: 'object', required: ['words'] },
			annotations: { readOnlyHint: true, destructiveHint: false }
		});
		expect(tools.find((tool) => tool.name === 'tick_todo')).toMatchObject({
			inputSchema: { type: 'object', required: ['personId', 'todoId'] },
			annotations: { readOnlyHint: false, destructiveHint: false }
		});
		// The two writes that replace what is on record say so.
		expect(
			tools
				.filter(
					(tool) =>
						(tool as { annotations: { destructiveHint: boolean } }).annotations.destructiveHint
				)
				.map((tool) => (tool as { name: string }).name)
		).toEqual(['set_birthday', 'set_school']);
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
