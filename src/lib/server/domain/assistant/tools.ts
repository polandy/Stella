import * as v from 'valibot';
import type { Viewer } from '../../access/visibility';
import { cut, TEXT_LIMIT, type AskRecord } from '../../../assistant/ask-records';
import {
	againstRecord,
	PERSON_FACT_KINDS,
	type RecordedFacts
} from '../../../assistant/person-facts';
import { datedGift, type Proposal } from '../../../assistant/proposals';
import { ARGUMENTS_NOT_FITTING, type ToolCall } from '../../../assistant/tools';
import { awaitsBirthday } from '../../../assistant/when';
import { namesADay } from '../../../dates/partial-date';
import { getContact, type ContactLookupDeps } from '../contacts/contacts';
import type { ContactFieldRepository } from '../contact-fields/contact-fields';
import type { ImportantDateRepository } from '../dates/important-dates';
import { daysOf, type AskLookups } from './ask';

// The handlers behind the shared read tools (docs/dev/02 §2.28.10): each read runs as the member through the access layer, and nothing here writes; `writes.ts` does.

/** What is on record of a person, as the member may read it. */
export interface PersonFactReads {
	recordedFacts(viewer: Viewer, contactId: string): Promise<RecordedFacts>;
}

export interface AssistantToolDeps {
	lookups: AskLookups;
	facts: PersonFactReads;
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

/** How a read tool answers: `ids` for a client that writes too; *Sort it out*'s small model reads better without. */
export interface ReadOptions {
	ids?: boolean;
}

/** What a read tool answers: the records, or why it ran none. */
export type ToolResult = { records: ToolRecord[] } | { error: string };

export interface AssistantTools {
	/** Runs one read tool as `viewer`; a tool it does not know, or arguments that do not fit, is an error result, never a throw. */
	read(
		viewer: Viewer,
		call: Pick<ToolCall, 'name' | 'arguments'>,
		today: string,
		options?: ReadOptions
	): Promise<ToolResult>;
	/** The proposals weighed against the record: person facts nothing new are left out, the rest carry the value they replace; a given gift gets the day its words name. `pickable` is everyone the member may settle an open name on. */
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
			const found = await records(viewer, call, today);
			if (found === undefined) return { error: `No read tool is called ${call.name}.` };
			return found === null
				? NOT_FITTING
				: { records: found.map((record) => recordOf(record, options)) };
		},

		async weigh(viewer, proposals, today, pickable = []) {
			const recorded = new Map<string, Promise<RecordedFacts>>();
			const factsOf = (id: string) => {
				if (!recorded.has(id)) recorded.set(id, deps.facts.recordedFacts(viewer, id));
				return recorded.get(id)!;
			};
			const weighed = await Promise.all(
				proposals.map(async (proposal): Promise<Proposal | null> => {
					// Only words of time may need the recipient's birthday.
					if (proposal.given && proposal.when === null) return datedGift(proposal, null, today);
					if (!proposal.given && !PERSON_FACT_KINDS.includes(proposal.kind)) return proposal;
					const weighedFor = async (id: string) => {
						const facts = await factsOf(id);
						return proposal.given
							? datedGift(proposal, facts.birthday, today)
							: againstRecord(proposal, facts, today);
					};
					if (proposal.person.status === 'known') return weighedFor(proposal.person.id);
					const { candidateIds } = proposal.person;
					const others =
						proposal.given && awaitsBirthday(proposal.when, today)
							? pickable.filter((id) => !candidateIds.includes(id))
							: [];
					// Someone without a birthday on record gets the gift's own day, today.
					const born = await Promise.all(
						others.map(async (id) => ((await factsOf(id)).birthday === null ? [] : [id]))
					);
					const byCandidate = await Promise.all(
						[...candidateIds, ...born.flat()].map(async (id) => [id, await weighedFor(id)] as const)
					);
					return {
						...datedGift(proposal, null, today),
						byCandidate: Object.fromEntries(byCandidate)
					};
				})
			);
			return weighed.filter((proposal): proposal is Proposal => proposal !== null);
		}
	};
}

export interface PersonFactReadDeps {
	contacts: ContactLookupDeps;
	dates: Pick<ImportantDateRepository, 'listForContactVisibleTo'>;
	fields: Pick<ContactFieldRepository, 'listForContactVisibleTo'>;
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
		}
	};
}
