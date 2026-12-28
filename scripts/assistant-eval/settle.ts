import { isMembership, type Proposal, type SettledChange } from '../../src/lib/assistant/proposals';
import type { Match, PersonChoice } from '../../src/lib/assistant/people';
import { NOBODY } from '../../src/lib/assistant/person-facts';
import type { Intent } from '../../src/lib/assistant/reading';
import type { LanguageModel } from '../../src/lib/server/domain/assistant/ports';
import { sortItOut, type SortItOutDeps } from '../../src/lib/server/domain/assistant/sort-it-out';
import { createAssistantTools } from '../../src/lib/server/domain/assistant/tools';
import type { ContextTieRow } from '../../src/lib/server/domain/contacts/person-context';
import { inMemoryContactDirectory, somebody } from '../../src/lib/server/domain/testing/contacts';
import { relatedReads } from '../../src/lib/server/domain/testing/related';
import type { Action, Expected } from './cases';
import { LINKS, PEOPLE, type Relation } from './household';
import { recordReads, NO_STOCK } from './records';

// The invented household behind the shipped *Sort it out*, and its result as the score compares it: every variant is settled by the product's own rules.

/** One change as the variants compare it: ids for settled people, a list of candidates for open ones. */
export interface Actual {
	action: Action;
	person: Match | null;
	other: Match | null;
	relation: Relation | null;
	text: string;
	day: string | null;
	occasion: Expected['occasion'];
}

const VIEWER = { id: 'member', householdId: 'household' };
const TIES: ContextTieRow[] = LINKS.flatMap(({ a, b, relation }) =>
	[
		[a, b],
		[b, a]
	].map(([contactId = '', otherId = '']) => ({
		contactId,
		otherId,
		otherName: PEOPLE.find((person) => person.id === otherId)?.displayName ?? '',
		typeKey: relation,
		side: 'forward' as const,
		label: relation,
		category: 'family' as const,
		sortOrder: 0,
		status: 'current',
		createdAt: 0
	}))
);
const directory = inMemoryContactDirectory(
	PEOPLE.map(({ id, displayName, firstName, lastName, nickname, formerName }) =>
		somebody(id, displayName, { firstName, lastName, nickname, formerName })
	)
);
const contextReads: SortItOutDeps['contextReads'] = {
	listTiesOfVisibleTo: async (_viewer, ids) => TIES.filter((tie) => ids.includes(tie.contactId)),
	listMembershipsOfVisibleTo: async () => []
};
const ownPeople: SortItOutDeps['ownPeople'] = {
	memberWhoseOwnPerson: async () => null,
	membersOwnPeople: async () => []
};
const lookups = {
	person: async () => [],
	upcoming: async () => [],
	search: async () => []
};
const toolsWhereBirthday = (birthdayOf: (id: string) => string | null) =>
	createAssistantTools({
		lookups,
		facts: {
			recordedFacts: async (_viewer, id) => ({
				birthday: birthdayOf(id),
				birthYear: null,
				school: null
			}),
			// Nothing on record but the name, so every change said still counts as one.
			recordedPerson: async (_viewer, id) => {
				const found = PEOPLE.find((person) => person.id === id);
				return found ? { ...NOBODY, ...found } : null;
			}
		},
		related: relatedReads(),
		records: recordReads,
		// Nothing stands on anybody here, so the counts play no part in the score.
		standings: { standingsOf: async () => ({}) },
		stock: NO_STOCK
	});
const recorded = toolsWhereBirthday((id) => PEOPLE.find((p) => p.id === id)?.birthday ?? null);
const blank = toolsWhereBirthday(() => null);
/** Every circle and tag said is there, and no link is on record; the birthdays on record date a gift, while a birthday told again still counts as a change here. */
const tools: SortItOutDeps['tools'] = {
	weigh: async (viewer, proposals, today, pickable) =>
		(
			await Promise.all(
				proposals.map((proposal) =>
					isMembership(proposal.kind)
						? [{ ...proposal, groups: [{ id: proposal.text, name: proposal.text, members: [] }] }]
						: (proposal.kind === 'birthday' ? blank : recorded).weigh(
								viewer,
								[proposal],
								today,
								pickable
							)
				)
			)
		).flat()
};

const KIND_ACTIONS: Record<Proposal['kind'], Action> = {
	note: 'note.add',
	gift: 'gift.idea',
	todo: 'todo.add',
	date: 'date.add',
	plan: 'plan.add',
	birthday: 'birthday.set',
	school: 'school.set',
	name: 'name.set',
	contact: 'field.set',
	contactRemove: 'field.remove',
	death: 'person.died',
	personArchive: 'person.archive',
	personDelete: 'person.delete',
	personMerge: 'person.merge',
	link: 'relationship.set',
	linkEnd: 'relationship.end',
	linkRemove: 'relationship.remove',
	circleJoin: 'circle.join',
	circleLeave: 'circle.leave',
	tagAdd: 'tag.add',
	tagRemove: 'tag.remove',
	giftBought: 'gift.bought',
	giftGiven: 'gift.given',
	giftRemove: 'gift.remove',
	todoDone: 'todo.done',
	todoRemove: 'todo.remove',
	planDone: 'plan.done',
	planRemove: 'plan.remove',
	noteRemove: 'note.remove',
	dateRemove: 'date.remove',
	contactLog: 'interaction.log',
	giftGroup: 'giftGroup.add',
	stock: 'stock.add',
	stockGive: 'stock.assign',
	giftAssign: 'gift.assign',
	giftEdit: 'gift.edit',
	todoEdit: 'todo.edit',
	planEdit: 'plan.edit',
	planBook: 'plan.book',
	momentChange: 'journal.edit',
	momentRemove: 'journal.remove',
	noteChange: 'note.edit',
	describe: 'description.set',
	gender: 'gender.set',
	circleCreate: 'circle.create',
	circleRename: 'circle.rename',
	circleRole: 'circle.setRole'
};
const matchOf = (choice: PersonChoice): Match =>
	choice.status === 'known'
		? { status: 'known', id: choice.id, corrected: choice.said !== undefined }
		: { status: 'open', candidateIds: choice.candidateIds };
const matchOrNull = (choice: PersonChoice | null) => choice && matchOf(choice);
const ofProposal = (p: Proposal): Actual => ({
	action: p.given ? 'gift.given' : KIND_ACTIONS[p.kind],
	person: matchOf(p.person),
	// A group's second recipient stands where a link has its other end.
	other: matchOrNull(p.giver ?? p.other ?? p.together?.[0] ?? null),
	relation: p.relation ?? null,
	// A rewording is scored by the old words and the new ones.
	text: p.renamed ? `${p.text} -> ${p.renamed}` : p.text,
	day: p.day ?? p.month ?? p.birthYear,
	occasion: p.occasion
});
const ofNotYet = (change: SettledChange): Actual => ({
	action: change.action,
	person: matchOf(change.person),
	other: change.other && matchOf(change.other),
	relation: change.relation,
	text: change.text,
	day: change.day ?? change.month,
	occasion: change.occasion
});

/** What the shipped *Sort it out* makes of a text with this model. */
export async function sorted(
	model: LanguageModel,
	text: string,
	today: string,
	signal: AbortSignal
): Promise<{ intent: Intent; changes: Actual[] }> {
	const result = await sortItOut(
		{ directory, model, tools, contextReads, ownPeople, deadline: () => signal },
		VIEWER,
		{ text, named: [], selfContactId: null, today, signal }
	);
	return {
		intent: result.intent,
		changes: [...result.proposals.map(ofProposal), ...result.notYet.map(ofNotYet)]
	};
}
