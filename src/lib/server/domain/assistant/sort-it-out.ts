import type { Viewer } from '../../access/visibility';
import { answerOfCalls, readAnswer } from '../../../assistant/answer';
import { withGiftRoles } from '../../../assistant/gift-roles';
import { buildPrompt } from '../../../assistant/prompt';
import { peopleTheTextMayMean, type PersonChoice } from '../../../assistant/people';
import { settleAnswer, type SortedOut } from '../../../assistant/proposals';
import {
	isReadTool,
	MOMENT_PEOPLE_TOOL,
	PROPOSE_TOOLS,
	type ToolCall
} from '../../../assistant/tools';
import type { ContactDirectoryReads } from '../contacts/directory';
import { AssistantAnswerUnreadableError, type ChatMessage, type LanguageModel } from './ports';
import type { AssistantTools } from './tools';

// *Sort it out* (docs/dev/02 §2.28): the model reads and proposes through the shared tools; nothing is written here (§2.28.5).

export interface SortItOutDeps {
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	model: LanguageModel;
	tools: AssistantTools;
}

export interface SortItOutInput {
	text: string;
	/** Ids the member already linked: mentions, the anchor, the subjects. */
	named: readonly string[];
	/** Today in the household zone, `YYYY-MM-DD`. */
	today: string;
}

/** How many turns the model gets; the last may only propose, so the run always ends. */
export const MAX_SORT_ROUNDS = 3;
/** How many lookups one turn may run; a small model's prompt is small. */
export const MAX_SORT_LOOKUPS = 3;

/** What the model is told of a propose call: it is a row now, nothing more. */
const PROPOSED = JSON.stringify({ proposed: true });
const TOO_MANY = JSON.stringify({ error: 'Too many lookups in one turn.' });

/** Whether a call proposes a row of its own; naming the moment's people does not. */
const proposesItem = (call: ToolCall) => !isReadTool(call.name) && call.name !== MOMENT_PEOPLE_TOOL;

const idsOf = (choice: PersonChoice) =>
	choice.status === 'known' ? [choice.id] : choice.candidateIds;

export async function sortItOut(
	deps: SortItOutDeps,
	viewer: Viewer,
	{ text, named, today }: SortItOutInput
): Promise<SortedOut> {
	if (!text.trim()) return { people: [], proposals: [], unread: 0, names: {} };
	const people = await deps.directory.listVisibleTo(viewer);
	// Only the people the text may mean go to the model; the answer is still settled against everyone.
	const prompt = buildPrompt({
		text,
		today,
		people: peopleTheTextMayMean(people, text, named),
		named
	});
	const messages: ChatMessage[] = [
		{ role: 'system', content: prompt.system },
		{ role: 'user', content: prompt.user }
	];
	const proposed: ToolCall[] = [];
	for (let round = 1; round <= MAX_SORT_ROUNDS; round++) {
		const last = round === MAX_SORT_ROUNDS;
		const turn = await deps.model.converse({
			messages,
			tools: last ? PROPOSE_TOOLS : prompt.tools
		});
		if (!turn) throw new AssistantAnswerUnreadableError();
		const reads = turn.toolCalls.filter((call) => isReadTool(call.name));
		proposed.push(...turn.toolCalls.filter((call) => !isReadTool(call.name)));
		// A lookup needs the model again, and so does a turn that only named the people: a model
		// often waits for that call's answer before it proposes anything (recorded 2026-12-20).
		const waiting = turn.toolCalls.length > 0 && !proposed.some(proposesItem);
		if (last || (reads.length === 0 && !waiting)) break;
		// A call that names no tool cannot be answered; it is already counted as left out.
		const answerable = turn.toolCalls.filter((call) => call.name);
		messages.push({ role: 'assistant', content: turn.content, toolCalls: answerable });
		let looked = 0;
		for (const call of answerable) {
			const content = !isReadTool(call.name)
				? PROPOSED
				: ++looked > MAX_SORT_LOOKUPS
					? TOO_MANY
					: JSON.stringify(await deps.tools.read(viewer, call, today));
			messages.push({ role: 'tool', toolCallId: call.id, content });
		}
	}
	const read = readAnswer(answerOfCalls(proposed), today);
	if (!read) throw new AssistantAnswerUnreadableError();
	// A small model often files a gift on the first name it reads; the text's role words decide.
	const answer = withGiftRoles(read, text);
	const settled = settleAnswer(answer, people, prompt.refs, named);
	const proposals = await deps.tools.weigh(
		viewer,
		settled.proposals,
		today,
		people.map((person) => person.id)
	);
	const pointedAt = new Set(
		[
			...settled.people,
			...proposals.flatMap((p) => (p.giver ? [p.person, p.giver] : [p.person]))
		].flatMap(idsOf)
	);
	const names = Object.fromEntries(
		people.filter((p) => pointedAt.has(p.id)).map((p) => [p.id, p.displayName])
	);
	return { people: settled.people, proposals, unread: answer.unread, names };
}
