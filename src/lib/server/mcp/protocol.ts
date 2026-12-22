import {
	isReadTool,
	isWriteTool,
	READ_TOOLS,
	WRITE_TOOLS,
	type ToolDefinition
} from '../../assistant/tools';
import type { Viewer } from '../access/visibility';
import { mayWrite, type ApiAccess } from '../auth/api-tokens';
import type { AssistantTools } from '../domain/assistant/tools';
import type { AssistantWrites } from '../domain/assistant/writes';
import type { CommandActor } from '../domain/commands/dispatch';

// The MCP endpoint's JSON-RPC (docs/dev/02 §2.28.10, Streamable HTTP without a session or a stream): one message per POST, each answered as JSON, the tools the shared ones.

/** The protocol revisions this endpoint speaks, newest first; a client asking for another gets the newest. */
export const MCP_PROTOCOL_VERSIONS = [
	'2025-11-25',
	'2025-06-18',
	'2025-03-26',
	'2024-11-05'
] as const;

/** The name the endpoint introduces itself with. */
export const MCP_SERVER_NAME = 'stella';

/** JSON-RPC 2.0's own error codes. */
export const JSON_RPC_ERROR = {
	parse: -32700,
	invalidRequest: -32600,
	methodNotFound: -32601,
	invalidParams: -32602
} as const;

/** What a read-only token hears when it calls a write tool. */
export const READ_ONLY_TOKEN = 'This token may only read; a write needs a token that may write.';

const INSTRUCTIONS =
	"Stella is a family's personal CRM. Look a person up with person or search first: a write tool names the person by the personId a read gave, a gift or to-do by its id.";

export interface McpDeps {
	tools: AssistantTools;
	writes: AssistantWrites;
	version: string;
}

/** Who calls, as the token's member, and what the token may do. */
export interface McpCaller {
	viewer: Viewer;
	actor: CommandActor;
	access: ApiAccess;
	/** The member's today, `YYYY-MM-DD`. */
	today: string;
}

/** The HTTP answer: 202 with no body for a notification or a response, else the JSON-RPC message. */
export type McpReply = { status: 202 } | { status: 200 | 400; body: object };

type Id = string | number;

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isId = (value: unknown): value is Id =>
	typeof value === 'string' || (typeof value === 'number' && Number.isInteger(value));

const failure = (status: 200 | 400, id: Id | null, code: number, message: string): McpReply => ({
	status,
	body: { jsonrpc: '2.0', id, error: { code, message } }
});

const success = (id: Id, result: object): McpReply => ({
	status: 200,
	body: { jsonrpc: '2.0', id, result }
});

/** The writes that replace a value on record instead of adding one. */
const REPLACES: ReadonlySet<string> = new Set(['set_birthday', 'set_school']);

/** A tool as MCP lists it; `destructiveHint` marks what may overwrite. */
const listed = (tool: ToolDefinition, readOnly: boolean) => ({
	name: tool.name,
	description: tool.description,
	inputSchema: tool.parameters,
	annotations: { readOnlyHint: readOnly, destructiveHint: REPLACES.has(tool.name) }
});

/** The tools `access` may call: every token reads, only a full one writes. */
export function toolsFor(access: ApiAccess) {
	return [
		...READ_TOOLS.map((tool) => listed(tool, true)),
		...(mayWrite(access) ? WRITE_TOOLS.map((tool) => listed(tool, false)) : [])
	];
}

/** A tool's answer as MCP content: the result as JSON text, an error result flagged. */
const toolResult = (result: object) => ({
	content: [{ type: 'text', text: JSON.stringify(result) }],
	isError: 'error' in result
});

async function callTool(
	deps: McpDeps,
	caller: McpCaller,
	id: Id,
	params: unknown
): Promise<McpReply> {
	const name = isObject(params) ? params.name : undefined;
	const args = isObject(params) ? (params.arguments ?? {}) : undefined;
	if (typeof name !== 'string' || !isObject(args))
		return failure(
			200,
			id,
			JSON_RPC_ERROR.invalidParams,
			'tools/call needs a name and an arguments object.'
		);
	if (isReadTool(name))
		return success(
			id,
			toolResult(
				await deps.tools.read(caller.viewer, { name, arguments: args }, caller.today, { ids: true })
			)
		);
	if (!isWriteTool(name))
		return failure(200, id, JSON_RPC_ERROR.invalidParams, `Unknown tool: ${name}`);
	if (!mayWrite(caller.access)) return success(id, toolResult({ error: READ_ONLY_TOKEN }));
	return success(
		id,
		toolResult(await deps.writes.write(caller.actor, { name, arguments: args }, caller.today))
	);
}

function initialize(deps: McpDeps, id: Id, params: unknown): McpReply {
	const asked = isObject(params) ? params.protocolVersion : undefined;
	const protocolVersion =
		MCP_PROTOCOL_VERSIONS.find((version) => version === asked) ?? MCP_PROTOCOL_VERSIONS[0];
	return success(id, {
		protocolVersion,
		capabilities: { tools: { listChanged: false } },
		serverInfo: { name: MCP_SERVER_NAME, version: deps.version },
		instructions: INSTRUCTIONS
	});
}

/** One POSTed body, `text`, answered as the caller; a body that is no JSON-RPC message is a 400. */
export async function answerMcp(deps: McpDeps, caller: McpCaller, text: string): Promise<McpReply> {
	let message: unknown;
	try {
		message = JSON.parse(text);
	} catch {
		return failure(400, null, JSON_RPC_ERROR.parse, 'The body is not JSON.');
	}
	// A batch is no longer MCP (2025-06-18); one message per POST.
	if (!isObject(message) || message.jsonrpc !== '2.0')
		return failure(
			400,
			null,
			JSON_RPC_ERROR.invalidRequest,
			'The body is not one JSON-RPC 2.0 message.'
		);
	const { method, id, params } = message;
	if (typeof method !== 'string') {
		// A client's response to a request of ours; we send none, so there is nothing to match it to.
		return isId(id) && ('result' in message || 'error' in message)
			? { status: 202 }
			: failure(400, null, JSON_RPC_ERROR.invalidRequest, 'The message has no method.');
	}
	if (id === undefined) return { status: 202 };
	if (!isId(id))
		return failure(
			400,
			null,
			JSON_RPC_ERROR.invalidRequest,
			'The id is neither a string nor a whole number.'
		);
	switch (method) {
		case 'initialize':
			return initialize(deps, id, params);
		case 'ping':
			return success(id, {});
		case 'tools/list':
			return success(id, { tools: toolsFor(caller.access) });
		case 'tools/call':
			return callTool(deps, caller, id, params);
		default:
			return failure(200, id, JSON_RPC_ERROR.methodNotFound, `Unknown method: ${method}`);
	}
}
