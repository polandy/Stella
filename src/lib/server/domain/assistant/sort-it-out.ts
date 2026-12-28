import { foldName } from '../../../immich/match';
import type { Viewer } from '../../access/visibility';
import {
	contextLineOf,
	namesakesOn,
	tellApart,
	type Distinction,
	type Distinguishable
} from '../../../people/namesakes';
import { isGuessed, type PersonChoice, type PersonLink } from '../../../assistant/people';
import {
	isMembership,
	isRelated,
	type Proposal,
	type SortedOut,
	type UnknownGroup
} from '../../../assistant/proposals';
import { readingPrompt, readReading } from '../../../assistant/reading';
import { proposalsOf } from '../../../assistant/filing';
import { settle } from '../../../assistant/settle';
import type { ContactDirectoryReads } from '../contacts/directory';
import { contextOfPeople, type PersonContextReads } from '../contacts/person-context';
import { peopleToKeepFrom, type OwnPersonReads } from '../shared/idea-on-person';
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
	/** Whom a gift somebody gives is kept from (§2.25.12). */
	ownPeople: OwnPersonReads;
	/** A new signal that fires when one request's time is up. */
	deadline: () => AbortSignal;
}

export interface SortItOutInput {
	text: string;
	/** Ids the member already linked: mentions, the anchor, the subjects. */
	named: readonly string[];
	/** The viewer's own person, whose links read *Your sibling*. */
	selfContactId: string | null;
	/** Whether the member may delete and merge people; left out, they may not. */
	isAdmin?: boolean;
	/** Today in the household zone, `YYYY-MM-DD`. */
	today: string;
	/** Fires when the browser gives the request up. */
	signal: AbortSignal;
}

const idsOf = (choice: PersonChoice) =>
	choice.status === 'known' ? [choice.id, ...(choice.candidateIds ?? [])] : choice.candidateIds;

const pointedAt = (choices: readonly PersonChoice[]) => [...new Set(choices.flatMap(idsOf))];

const choicesOf = (proposals: readonly Proposal[]) =>
	proposals.flatMap((p) =>
		[p.person, p.giver, p.other, ...(p.together ?? []), ...(p.coGivers ?? [])].filter(
			(choice) => !!choice
		)
	);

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
		if (person.status !== 'known' || isRelated(proposal.kind)) return proposal;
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
			? [
					{
						...(own ?? proposal),
						...(proposal.found && { found: proposal.found }),
						...(proposal.hiddenTitles && { hiddenTitles: proposal.hiddenTitles }),
						person,
						byCandidate: proposal.byCandidate
					}
				]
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

/** A circle or a tag nobody has is said; an unknown circle to join stays a proposal, which *Create it* turns into rows. */
function unknownGroups(proposals: readonly Proposal[]) {
	const isUnknown = ({ kind, groups }: Proposal) =>
		isMembership(kind) && kind !== 'circleCreate' && !groups?.length;
	const isJoin = ({ kind }: Proposal) => kind === 'circleJoin';
	const said = new Set(
		proposals.filter(({ kind }) => kind === 'circleCreate').map(({ text }) => foldName(text))
	);
	const unknown = proposals
		.filter(isUnknown)
		// A circle the text asks to make is no surprise.
		.filter((one) => !(isJoin(one) && said.has(foldName(one.text))))
		.map(({ kind, text, person, key }): UnknownGroup => ({
			kind: kind === 'tagAdd' || kind === 'tagRemove' ? 'tag' : 'circle',
			name: text.replace(/^#/, ''),
			personId: person.status === 'known' ? person.id : null,
			...(kind === 'circleJoin' && { key })
		}));
	return { known: proposals.filter((one) => !isUnknown(one) || isJoin(one)), unknown };
}

export async function sortItOut(
	deps: SortItOutDeps,
	viewer: Viewer,
	{ text, named, selfContactId, isAdmin = false, today, signal: browser }: SortItOutInput
): Promise<SortedOut> {
	// One deadline for the whole answer.
	const signal = AbortSignal.any([browser, deps.deadline()]);
	if (!text.trim()) return NOTHING;
	const reading = readReading(await deps.model.complete({ ...readingPrompt(text), signal }));
	if (!reading) throw new AssistantAnswerUnreadableError();
	const people = await deps.directory.listVisibleTo(viewer);
	const settleWith = (links: readonly PersonLink[]) =>
		settle(reading.changes, text, today, { people, links, named, selfId: selfContactId });
	// Once without links to see whom the names could be, then again with the links between those.
	const links = await linksOf(deps, viewer, pointedAt(settleWith([]).people));
	const settled = settleWith(links);
	const { proposals: unweighed, notYet, unread } = proposalsOf(settled.changes, today);
	const everyone = people.map((person) => person.id);
	const weighed = await weighAll(deps, viewer, unweighed, today, everyone);
	const { known, unknown } = unknownGroups(weighed);
	// The same for every change to a person, so it goes out once.
	const records = known.find((proposal) => proposal.records)?.records;
	const standings = known.find((proposal) => proposal.standings)?.standings;
	const linked = known.find((proposal) => proposal.links)?.links;
	const proposals = known.map(
		({ records: _once, links: _too, standings: _also, ...proposal }) => proposal
	);
	const ids = pointedAt([...settled.people, ...choicesOf(proposals)]);
	const names = Object.fromEntries(
		people.filter((p) => ids.includes(p.id)).map((p) => [p.id, p.displayName])
	);
	const context = await contextLines(deps, viewer, { selfContactId, today }, people);
	const kept = await peopleToKeepFrom(deps.ownPeople, viewer);
	const keepFrom = kept.filter((id) => everyone.includes(id));
	return {
		intent: reading.intent,
		people: settled.people,
		proposals,
		notYet,
		unread: reading.unread + settled.unread + unread,
		names,
		context,
		...(records && { records }),
		...(standings && { standings, member: { isAdmin, selfId: selfContactId } }),
		...(linked && { links: linked }),
		...(unknown.length > 0 && { unknown }),
		...(keepFrom.length > 0 && { keepFrom })
	};
}
