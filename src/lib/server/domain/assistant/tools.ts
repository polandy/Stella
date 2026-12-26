import { holdingPartner } from '../../../people/identity-card';
import type { RelationshipTieReads } from '../relationships/relationships';
import * as v from 'valibot';
import type { Viewer } from '../../access/visibility';
import { cut, TEXT_LIMIT, type AskRecord } from '../../../assistant/ask-records';
import {
	againstRecord,
	PERSON_FACT_KINDS,
	type RecordedFacts,
	type RecordedPerson
} from '../../../assistant/person-facts';
import {
	datedProposal,
	isPersonChange,
	isPersonRecord,
	isRelated,
	type Proposal
} from '../../../assistant/proposals';
import { ARGUMENTS_NOT_FITTING, type ToolCall } from '../../../assistant/tools';
import { awaitsBirthday } from '../../../assistant/when';
import { namesADay } from '../../../dates/partial-date';
import { getContact, type ContactLookupDeps } from '../contacts/contacts';
import type { PersonStandingReads } from '../contacts/remove-contact';
import type { ContactFieldRepository } from '../contact-fields/contact-fields';
import type { ImportantDateRepository } from '../dates/important-dates';
import type { HomeReads } from '../homes/homes';
import { daysOf, type AskLookups } from './ask';
import { recordedTiesOf, weighRelated, type RelatedReads } from './weigh-links';
import { RELATIONS } from '../../../assistant/reading';
import { isCurrent, isRelation } from '../../../assistant/relations';
import { weighRecords, type RecordReads } from './weigh-records';

// The handlers behind the shared read tools (docs/dev/02 §2.28.10): each read runs as the member through the access layer, and nothing here writes; `writes.ts` does.

/** What is on record of a person, as the member may read it. */
export interface PersonFactReads {
	recordedFacts(viewer: Viewer, contactId: string): Promise<RecordedFacts>;
	/** Name, job, death and every way to reach them; null for a person the member does not see. */
	recordedPerson(viewer: Viewer, contactId: string): Promise<RecordedPerson | null>;
}

export interface AssistantToolDeps {
	lookups: AskLookups;
	facts: PersonFactReads;
	/** Links, circles and tags, and what today's guards judge a link by. */
	related: RelatedReads;
	/** The records a change to one may mean. */
	records: RecordReads;
	/** What a delete loses and a merge brings across. */
	standings: PersonStandingReads;
}

/** A record as a read tool hands it back. */
export interface ToolRecord {
	kind: AskRecord['kind'];
	person: string;
	text: string;
	day: string | null;
	/** The member's own private entry; left off a shared one. */
	private?: true;
	/** Asked for with `ids`: the person's id, which a write tool names them by. */
	personId?: string;
	/** Asked for with `ids`: the record's own id, which an edit names it by; null for a person or a date. */
	id?: string | null;
}

/** How a read tool answers: `ids` for a client that writes too. */
export interface ReadOptions {
	ids?: boolean;
}

/** Everything a change names on one person, by id, for a client that writes (docs/dev/02 §2.28.10). */
export interface PersonDetails {
	personId: string;
	name: string;
	dates: { id: string; kind: string; label: string | null; day: string }[];
	/** Ways to reach them; an address of a shared home carries the home's id. */
	fields: { id: string; kind: string; label: string | null; value: string }[];
	job: { title: string | null; company: string | null };
	/** `relation` is what this person is to the other, as `relation_set` takes it. */
	relationships: {
		id: string;
		otherId: string;
		otherName: string;
		relation: string;
		current: boolean;
	}[];
	circles: { id: string; name: string }[];
	tags: { id: string; name: string }[];
}

/** What a read tool answers: the records, with `ids` each person's details too, the circles, or why it ran none. */
export type ToolResult =
	| { records: ToolRecord[]; people?: PersonDetails[] }
	| { circles: { id: string; name: string }[] }
	| { error: string };

export interface AssistantTools {
	/** Runs one read tool as `viewer`; a tool it does not know, or arguments that do not fit, is an error result, never a throw. */
	read(
		viewer: Viewer,
		call: Pick<ToolCall, 'name' | 'arguments'>,
		today: string,
		options?: ReadOptions
	): Promise<ToolResult>;
	/** The proposals weighed against the record: person facts nothing new are left out, the rest carry the value they replace; a given gift, and a to-do or outing told by a birthday, gets the day its words name, and a change to the person what is on record of everyone it may be about; one to their whole record also what stands on each. A link gets the links on record and the family they make, a circle or a tag those its name may mean, a change to a record, and a gift given, the records of everyone they may be about that their words fit. `pickable` is everyone the member may settle an open name on. */
	weigh(
		viewer: Viewer,
		proposals: readonly Proposal[],
		today: string,
		pickable?: readonly string[]
	): Promise<Proposal[]>;
}

const Words = v.pipe(v.string(), v.trim(), v.minLength(1));
const PersonArgs = v.object({ name: Words });
const UpcomingArgs = v.object({ days: v.optional(v.nullable(v.number()), null) });
const SearchArgs = v.object({ words: Words });

/** Kinds whose key is `<kind>:<id>`; a person's and a date's are not a record an edit names. */
const KEYED_BY_ID: readonly AskRecord['kind'][] = ['note', 'gift', 'todo', 'plan', 'moment'];

const idOf = (record: AskRecord) =>
	KEYED_BY_ID.includes(record.kind) ? record.key.slice(record.key.indexOf(':') + 1) : null;

const recordOf = (record: AskRecord, options: ReadOptions): ToolRecord => ({
	kind: record.kind,
	person: record.person,
	text: cut(record.text, TEXT_LIMIT),
	day: record.day,
	...(record.private ? { private: true as const } : {}),
	...(options.ids ? { personId: record.personId, id: idOf(record) } : {})
});

const NOT_FITTING = { error: ARGUMENTS_NOT_FITTING };

export function createAssistantTools(deps: AssistantToolDeps): AssistantTools {
	async function records(
		viewer: Viewer,
		call: Pick<ToolCall, 'name' | 'arguments'>,
		today: string
	) {
		switch (call.name) {
			case 'person': {
				const args = v.safeParse(PersonArgs, call.arguments);
				return args.success ? deps.lookups.person(viewer, args.output.name, today) : null;
			}
			case 'upcoming': {
				const args = v.safeParse(UpcomingArgs, call.arguments);
				return args.success
					? deps.lookups.upcoming(viewer, daysOf(args.output.days ?? ''), today)
					: null;
			}
			case 'search': {
				const args = v.safeParse(SearchArgs, call.arguments);
				return args.success ? deps.lookups.search(viewer, args.output.words) : null;
			}
			default:
				return undefined;
		}
	}

	return {
		async read(viewer, call, today, options = {}) {
			if (call.name === 'circles') {
				const circles = await deps.related.circles.listVisibleTo(viewer);
				return { circles: circles.map(({ id, name }) => ({ id, name })) };
			}
			const found = await records(viewer, call, today);
			if (found === undefined) return { error: `No read tool is called ${call.name}.` };
			if (found === null) return NOT_FITTING;
			const listed = { records: found.map((record) => recordOf(record, options)) };
			if (call.name !== 'person' || !options.ids) return listed;
			const ids = [
				...new Set(found.filter(({ kind }) => kind === 'person').map(({ personId }) => personId))
			];
			const people = await Promise.all(ids.map((id) => detailsOf(deps, viewer, id)));
			return { ...listed, people: people.filter((one): one is PersonDetails => one !== null) };
		},

		async weigh(viewer, proposals, today, pickable = []) {
			const related = proposals.flatMap((one) => {
				const { kind } = one;
				return isRelated(kind) ? [{ ...one, kind }] : [];
			});
			const byKey = new Map(
				(await weighRelated(deps.related, viewer, related, pickable)).map((one) => [one.key, one])
			);
			const recorded = new Map<string, Promise<RecordedFacts>>();
			const factsOf = (id: string) => {
				if (!recorded.has(id)) recorded.set(id, deps.facts.recordedFacts(viewer, id));
				return recorded.get(id)!;
			};
			const people = new Map<string, Promise<RecordedPerson | null>>();
			const personOf = (id: string) => {
				if (!people.has(id)) people.set(id, deps.facts.recordedPerson(viewer, id));
				return people.get(id)!;
			};
			const idsOf = ({ person, other }: Proposal) => [
				...new Set([
					...[person, ...(other ? [other] : [])].flatMap((one) =>
						one.status === 'known' ? [one.id] : one.candidateIds
					),
					...pickable
				])
			];
			const recordsOf = async (proposal: Proposal) => {
				const ids = idsOf(proposal);
				const read = await Promise.all(ids.map(async (id) => [id, await personOf(id)] as const));
				return Object.fromEntries(read.flatMap(([id, one]) => (one ? [[id, one]] : [])));
			};
			const weighed = await Promise.all(
				proposals.map(async (proposal): Promise<Proposal | null> => {
					if (isPersonChange(proposal.kind))
						return { ...proposal, records: await recordsOf(proposal) };
					if (isPersonRecord(proposal.kind)) {
						const standings = await deps.standings.standingsOf(viewer, idsOf(proposal));
						return { ...proposal, records: await recordsOf(proposal), standings };
					}
					if (isRelated(proposal.kind)) return byKey.get(proposal.key) ?? proposal;
					const { when } = proposal;
					const isFact = PERSON_FACT_KINDS.includes(proposal.kind);
					if (when === null && !isFact) return datedProposal(proposal, null, today);
					const weighedFor = async (id: string) => {
						const facts = await factsOf(id);
						return isFact
							? againstRecord(proposal, facts, today)
							: datedProposal(proposal, facts.birthday, today);
					};
					if (proposal.person.status === 'known') return weighedFor(proposal.person.id);
					const { candidateIds } = proposal.person;
					const others = awaitsBirthday(when, today)
						? pickable.filter((id) => !candidateIds.includes(id))
						: [];
					// Someone without a birthday on record gets the day the proposal has without one.
					const born = await Promise.all(
						others.map(async (id) => ((await factsOf(id)).birthday === null ? [] : [id]))
					);
					const byCandidate = await Promise.all(
						[...candidateIds, ...born.flat()].map(async (id) => [id, await weighedFor(id)] as const)
					);
					return {
						...datedProposal(proposal, null, today),
						byCandidate: Object.fromEntries(byCandidate)
					};
				})
			);
			const kept = weighed.filter((proposal): proposal is Proposal => proposal !== null);
			return weighRecords(deps.records, viewer, kept, pickable);
		}
	};
}

/** One person's dates, ways to reach them, job, links, circles and tags, as the member sees them; null for one they do not. */
async function detailsOf(
	deps: AssistantToolDeps,
	viewer: Viewer,
	personId: string
): Promise<PersonDetails | null> {
	const person = await deps.facts.recordedPerson(viewer, personId);
	if (!person) return null;
	const { related } = deps;
	const [dates, ties, circles, tags] = await Promise.all([
		deps.records.dates.listForContactVisibleTo(viewer, personId),
		recordedTiesOf(related, viewer, personId),
		related.circles.listVisibleTo(viewer),
		related.tags.listForContactVisibleTo(viewer, personId)
	]);
	const names = new Map(
		(await related.ties.listForContactVisibleTo(viewer, personId)).map((tie) => [
			tie.otherContactId,
			tie.otherDisplayName
		])
	);
	const inCircles = await Promise.all(
		circles.map(async (circle) => {
			const members = await related.memberships.listMembersVisibleTo(viewer, circle.id);
			return members.some((one) => one.contactId === personId)
				? [{ id: circle.id, name: circle.name }]
				: [];
		})
	);
	return {
		personId,
		name: person.displayName,
		dates: dates.map(({ id, kind, label, date }) => ({ id, kind, label, day: date })),
		fields: [
			...person.fields.map(({ id, kind, label, value }) => ({ id, kind, label, value })),
			...person.homes.map(({ id, label, value }) => ({ id, kind: 'address', label, value }))
		],
		job: { title: person.jobTitle, company: person.company },
		relationships: ties.map((tie) => ({
			id: tie.id,
			otherId: tie.b,
			otherName: names.get(tie.b) ?? '',
			relation: RELATIONS.find((relation) => isRelation(tie, relation)) ?? tie.label,
			current: isCurrent(tie)
		})),
		circles: inCircles.flat(),
		tags: tags.map(({ id, name }) => ({ id, name }))
	};
}

export interface PersonFactReadDeps {
	contacts: ContactLookupDeps;
	dates: Pick<ImportantDateRepository, 'listForContactVisibleTo'>;
	fields: Pick<ContactFieldRepository, 'listForContactVisibleTo'>;
	homeReads: Pick<HomeReads, 'listForContactVisibleTo'>;
	ties: Pick<RelationshipTieReads, 'listForContactVisibleTo'>;
}

/** The birthday the person page shows (an explicit row over the derived one), the estimate, and the school field. */
export function createPersonFactReads(deps: PersonFactReadDeps): PersonFactReads {
	return {
		async recordedFacts(viewer, contactId) {
			const [contact, dates, fields] = await Promise.all([
				getContact(deps.contacts, viewer, contactId),
				deps.dates.listForContactVisibleTo(viewer, contactId),
				deps.fields.listForContactVisibleTo(viewer, contactId)
			]);
			const born = contact?.birthDate ?? null;
			const day = born !== null && namesADay(contact!.birthDatePrecision);
			return {
				birthday: dates.find((date) => date.kind === 'birthday')?.date ?? (day ? born : null),
				birthYear: born !== null && !day ? born : null,
				school: fields.find((field) => field.kind === 'school')?.value ?? null
			};
		},
		async recordedPerson(viewer, contactId) {
			const contact = await getContact(deps.contacts, viewer, contactId);
			if (contact === null) return null;
			const [facts, fields, homes, ties] = await Promise.all([
				this.recordedFacts(viewer, contactId),
				deps.fields.listForContactVisibleTo(viewer, contactId),
				deps.homeReads.listForContactVisibleTo(viewer, contactId),
				deps.ties.listForContactVisibleTo(viewer, contactId)
			]);
			const { displayName, firstName, lastName, nickname, formerName, jobTitle, company } = contact;
			return {
				...{ displayName, firstName, lastName, nickname, formerName, jobTitle, company },
				deceased: contact.isDeceased,
				deathDay: contact.deathDate,
				archived: contact.archivedAt !== null,
				birthday: facts.birthday,
				fields: fields.map(({ id, kind, label, value }) => ({ id, kind, label, value })),
				homes: homes.map(({ livesWith, ...home }) => ({
					...home,
					livesWith: livesWith.map((mate) => mate.displayName)
				})),
				partner: holdingPartner(ties)
			};
		}
	};
}
