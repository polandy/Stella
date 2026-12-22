import type { Viewer } from '../../access/visibility';
import { answerOfCalls, readAnswer } from '../../../assistant/answer';
import { fenced } from '../../../assistant/ask-records';
import { withGiftRoles } from '../../../assistant/gift-roles';
import { buildPrompt } from '../../../assistant/prompt';
import {
	contextLineOf,
	namesakesOn,
	tellApart,
	type Distinction,
	type Distinguishable
} from '../../../people/namesakes';
import {
	isGuessed,
	peopleTheTextMayMean,
	type PersonChoice,
	type PersonLink
} from '../../../assistant/people';
import { settleAnswer, type Proposal, type SortedOut } from '../../../assistant/proposals';
import {
	isReadTool,
	MOMENT_PEOPLE_TOOL,
	PROPOSE_TOOLS,
	type ToolCall
} from '../../../assistant/tools';
import type { ContactDirectoryReads } from '../contacts/directory';
import { contextOfPeople, type PersonContextReads } from '../contacts/person-context';
import { CURRENT_RELATIONSHIP_STATUS } from '../../../relationships/status';
import {
	abortFailure,
	AssistantAnswerUnreadableError,
	type ChatMessage,
	type LanguageModel
} from './ports';
import type { AssistantTools } from './tools';

// *Sort it out* (docs/dev/02 §2.28): the model reads and proposes through the shared tools; nothing is written here (§2.28.5).

export interface SortItOutDeps {
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	model: LanguageModel;
	tools: AssistantTools;
	/** Who is linked to whom and in which circle, as the viewer may see it. */
	contextReads: PersonContextReads;
	/** A new signal that fires when one request's time is up. */
	deadline: () => AbortSignal;
}

export interface SortItOutInput {
	text: string;
	/** Ids the member already linked: mentions, the anchor, the subjects. */
	named: readonly string[];
	/** The viewer's own person, whose links read *Your sibling*. */
	selfContactId: string | null;
	/** Today in the household zone, `YYYY-MM-DD`. */
	today: string;
	/** Fires when the browser gives the request up. */
	signal: AbortSignal;
}

/** How many turns the model gets; the last may only propose, so the run always ends. */
export const MAX_SORT_ROUNDS = 3;
/** How many lookups one turn may run; a small model's prompt is small. */
export const MAX_SORT_LOOKUPS = 3;

/** What the model is told of a propose call: it is a row now, nothing more. */
const PROPOSED = JSON.stringify({ proposed: true });
const TOO_MANY = JSON.stringify({ error: 'Too many lookups in one turn.' });
/** A lookup's answer as data the model cannot mistake for an instruction. */
const inRecords = (answer: object) => `<records>\n${fenced(JSON.stringify(answer))}\n</records>`;

/** Whether a call proposes a row of its own; naming the moment's people does not. */
const proposesItem = (call: ToolCall) => !isReadTool(call.name) && call.name !== MOMENT_PEOPLE_TOOL;

const idsOf = (choice: PersonChoice) =>
	choice.status === 'known' ? [choice.id, ...(choice.candidateIds ?? [])] : choice.candidateIds;

const pointedAt = (choices: readonly PersonChoice[]) => [...new Set(choices.flatMap(idsOf))];

const choicesOf = (proposals: readonly Proposal[]) =>
	proposals.flatMap((p) => (p.giver ? [p.person, p.giver] : [p.person]));

/** The current links among `ids`, from either end. */
async function linksOf(
	deps: SortItOutDeps,
	viewer: Viewer,
	ids: readonly string[]
): Promise<PersonLink[]> {
	if (ids.length === 0) return [];
	const ties = await deps.contextReads.listTiesOfVisibleTo(viewer, ids);
	return ties
		.filter((tie) => tie.status === CURRENT_RELATIONSHIP_STATUS)
		.map((tie) => ({ a: tie.contactId, b: tie.otherId }));
}

/** The weighing with every known person's candidates weighed too, so the member may change them. */
async function weighAll(
	deps: SortItOutDeps,
	viewer: Viewer,
	proposals: readonly Proposal[],
	today: string,
	pickable: string[]
): Promise<Proposal[]> {
	const asOpen = proposals.map((proposal): Proposal => {
		const { person } = proposal;
		if (person.status !== 'known') return proposal;
		const candidateIds = [...new Set(idsOf(person))];
		return { ...proposal, person: { status: 'open', said: '', candidateIds } };
	});
	const weighed = await deps.tools.weigh(viewer, asOpen, today, pickable);
	const originals = new Map(proposals.map((proposal) => [proposal.key, proposal.person]));
	return weighed.flatMap((proposal) => {
		const person = originals.get(proposal.key)!;
		if (person.status !== 'known') return [proposal];
		const own = proposal.byCandidate?.[person.id];
		// Null: nothing new for the one Stella settled on, so there is no row.
		if (own === null && !isGuessed(person)) return [];
		return proposal.byCandidate
			? [{ ...(own ?? proposal), person, byCandidate: proposal.byCandidate }]
			: [{ ...proposal, person }];
	});
}

/** The line that tells each person apart, everyone's: the member may pick anyone for a row. */
async function contextLines(
	deps: SortItOutDeps,
	viewer: Viewer,
	input: { selfContactId: string | null; today: string },
	everyone: readonly Distinguishable[]
): Promise<Record<string, Distinction>> {
	const shared = new Set(
		namesakesOn(everyone).map(({ displayName }) => displayName.trim().toLowerCase())
	);
	const isShared = (displayName: string) => shared.has(displayName.trim().toLowerCase());
	// Only id and name, so a typed description does not keep the links and circles back.
	const context = await contextOfPeople(deps, viewer, {
		people: everyone.map(({ id, displayName }) => ({ id, displayName })),
		selfContactId: input.selfContactId,
		today: input.today
	});
	// What was typed of a namesake, for those no link or circle tells apart.
	const typed = tellApart(everyone);
	return Object.fromEntries(
		everyone.flatMap(({ id }) => {
			const fallback = typed.get(id);
			const line =
				contextLineOf(context[id], isShared) ?? (fallback?.kind === 'nothing' ? null : fallback);
			return line ? [[id, line]] : [];
		})
	);
}

export async function sortItOut(
	deps: SortItOutDeps,
	viewer: Viewer,
	{ text, named, selfContactId, today, signal: browser }: SortItOutInput
): Promise<SortedOut> {
	// One deadline for the whole answer, however many rounds it takes.
	const signal = AbortSignal.any([browser, deps.deadline()]);
	if (!text.trim()) return { people: [], proposals: [], unread: 0, names: {}, context: {} };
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
		if (signal.aborted) throw abortFailure(signal);
		const turn = await deps.model.converse({
			messages,
			tools: last ? PROPOSE_TOOLS : prompt.tools,
			signal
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
					: inRecords(await deps.tools.read(viewer, call, today));
			messages.push({ role: 'tool', toolCallId: call.id, content });
		}
	}
	const read = readAnswer(answerOfCalls(proposed), today);
	if (!read) throw new AssistantAnswerUnreadableError();
	// A small model often files a gift on the first name it reads; the text's role words decide.
	const answer = withGiftRoles(read, text);
	// Once without links to see whom the names could be, then again with the links between those.
	const unlinked = settleAnswer(answer, people, prompt.refs, named);
	const links = await linksOf(deps, viewer, pointedAt(unlinked.people));
	const settled = settleAnswer(answer, people, prompt.refs, named, { text, links });
	const proposals = await weighAll(
		deps,
		viewer,
		settled.proposals,
		today,
		people.map((person) => person.id)
	);
	const ids = pointedAt([...settled.people, ...choicesOf(proposals)]);
	const names = Object.fromEntries(
		people.filter((p) => ids.includes(p.id)).map((p) => [p.id, p.displayName])
	);
	const context = await contextLines(deps, viewer, { selfContactId, today }, people);
	return { people: settled.people, proposals, unread: answer.unread, names, context };
}
