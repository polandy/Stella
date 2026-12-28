import type { Clock } from '../clock';
import type { AssistantTools } from '../domain/assistant/tools';
import {
	confirmChanges,
	proposeChanges,
	undoChanges,
	type ProposalDeps
} from '../domain/change-sets/proposals';
import type { McpChanges } from '../mcp/protocol';
import { ulidGenerator } from '../id';
import { createAssistantToolLayer } from './assistant';
import type { AssistantWiring } from './assistant';
import type { ChangeSetServices } from './change-sets';

// The `mcp` context (docs/dev/02 §2.28.10): the shared reads and propose, confirm, undo, which an MCP client calls with an API token, there whether or not this instance has a model.
export interface McpServices {
	tools: AssistantTools;
	/** Propose, confirm, undo, over `proposalDeps`. */
	changes: McpChanges;
	/** What a proposal is weighed, kept, confirmed and undone through. */
	proposalDeps: ProposalDeps;
	/** The build's version, which the endpoint names itself with. */
	version: string;
	/** What the member's today is read from. */
	clock: Clock;
}

export interface McpWiring extends Pick<AssistantWiring, 'directory' | 'reads' | 'ownPeople'> {
	/** A confirmation applies as the preview's change set does. */
	changeSets: ChangeSetServices;
	clock: Clock;
	version: string;
}

export function createMcpServices(wiring: McpWiring): McpServices {
	const { tools } = createAssistantToolLayer(wiring);
	const { changeSets, clock, ownPeople, version } = wiring;
	const proposalDeps: ProposalDeps = {
		proposals: changeSets.proposals,
		changeSets: changeSets.changeSetDeps,
		ownPeople,
		moments: wiring.reads.moments,
		// A proposal's and a command's id is a ULID (`CommandIdSchema`), whatever ids the records are given.
		ids: ulidGenerator
	};
	return {
		tools,
		changes: {
			propose: (actor, args, today) => proposeChanges(proposalDeps, actor, args, today),
			confirm: (actor, args, today) => confirmChanges(proposalDeps, actor, args, today),
			undo: (actor, args) => undoChanges(proposalDeps, actor, args)
		},
		proposalDeps,
		version,
		clock
	};
}
