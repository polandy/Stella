import type { Viewer } from '../../access/visibility';
import {
	contextLineOf,
	namesakesOn,
	tellApart,
	type Distinction,
	type Distinguishable
} from '../../../people/namesakes';
import { isGuessed, type PersonChoice, type PersonLink } from '../../../assistant/people';
import type { Proposal, SortedOut } from '../../../assistant/proposals';
import { readingPrompt, readReading } from '../../../assistant/reading';
import { proposalsOf, settle } from '../../../assistant/settle';
import type { ContactDirectoryReads } from '../contacts/directory';
import { contextOfPeople, type PersonContextReads } from '../contacts/person-context';
import { CURRENT_RELATIONSHIP_STATUS } from '../../../relationships/status';
import { AssistantAnswerUnreadableError, type LanguageModel } from './ports';
import type { AssistantTools } from './tools';

// *Sort it out* (docs/dev/02 §2.28): the model reads the text in one call, Stella settles what it read; nothing is written here (§2.28.5).

export interface SortItOutDeps {
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	model: LanguageModel;
	tools: Pick<AssistantTools, 'weigh'>;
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

const idsOf = (choice: PersonChoice) =>
	choice.status === 'known' ? [choice.id, ...(choice.candidateIds ?? [])] : choice.candidateIds;

const pointedAt = (choices: readonly PersonChoice[]) => [...new Set(choices.flatMap(idsOf))];

const choicesOf = (proposals: readonly Proposal[]) =>
	proposals.flatMap((p) => (p.giver ? [p.person, p.giver] : [p.person]));

const NOTHING: SortedOut = {
	intent: 'moment',
	people: [],
	proposals: [],
	notYet: [],
	unread: 0,
	names: {},
	context: {}
};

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
	// One deadline for the whole answer.
	const signal = AbortSignal.any([browser, deps.deadline()]);
	if (!text.trim()) return NOTHING;
	const reading = readReading(await deps.model.complete({ ...readingPrompt(text), signal }));
	if (!reading) throw new AssistantAnswerUnreadableError();
	const people = await deps.directory.listVisibleTo(viewer);
	const settleWith = (links: readonly PersonLink[]) =>
		settle(reading.changes, text, today, { people, links, named });
	// Once without links to see whom the names could be, then again with the links between those.
	const links = await linksOf(deps, viewer, pointedAt(settleWith([]).people));
	const settled = settleWith(links);
	const { proposals: unweighed, notYet, unread } = proposalsOf(settled.changes, today);
	const everyone = people.map((person) => person.id);
	const weighed = await weighAll(deps, viewer, unweighed, today, everyone);
	// The same for every change to a person, so it goes out once.
	const records = weighed.find((proposal) => proposal.records)?.records;
	const proposals = weighed.map(({ records: _once, ...proposal }) => proposal);
	const ids = pointedAt([...settled.people, ...choicesOf(proposals)]);
	const names = Object.fromEntries(
		people.filter((p) => ids.includes(p.id)).map((p) => [p.id, p.displayName])
	);
	const context = await contextLines(deps, viewer, { selfContactId, today }, people);
	return {
		intent: reading.intent,
		people: settled.people,
		proposals,
		notYet,
		unread: reading.unread + settled.unread + unread,
		names,
		context,
		...(records && { records })
	};
}
