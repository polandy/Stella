import type { Clock } from '../clock';
import { dispatchCommand, type CommandDeps } from '../domain/commands/dispatch';
import type { AssistantTools } from '../domain/assistant/tools';
import { createAssistantWrites, type AssistantWrites } from '../domain/assistant/writes';
import { ulidGenerator } from '../id';
import { createAssistantToolLayer } from './assistant';
import type { AssistantWiring } from './assistant';

// The `mcp` context (docs/dev/02 §2.28.10): the shared tools an MCP client calls with an API token, there whether or not this instance has a model.
export interface McpServices {
	tools: AssistantTools;
	writes: AssistantWrites;
	/** The build's version, which the endpoint names itself with. */
	version: string;
	/** What the member's today is read from. */
	clock: Clock;
}

export interface McpWiring extends Pick<AssistantWiring, 'directory' | 'reads'> {
	/** The offline context's command deps: a write applies as the page's form would. */
	commandDeps: CommandDeps;
	clock: Clock;
	version: string;
}

export function createMcpServices(wiring: McpWiring): McpServices {
	const { tools } = createAssistantToolLayer(wiring);
	const { commandDeps, clock, version } = wiring;
	return {
		tools,
		writes: createAssistantWrites({
			dispatch: (actor, command) => dispatchCommand(commandDeps, actor, command),
			// A command id is a ULID (`CommandIdSchema`), whatever ids the records are given.
			ids: ulidGenerator,
			clock
		}),
		version,
		clock
	};
}
