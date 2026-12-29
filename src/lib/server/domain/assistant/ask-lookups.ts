import type { Viewer } from '../../access/visibility';
import type { AskRecord } from '../../../assistant/ask-records';
import { isCalled } from '../../../assistant/people';
import { MENTION_TOKEN_RE } from '../../../mentions/mentions';
import { contactSectionPath, journalEntryPath } from '../../../people/sections';
import { getContact, type Contact, type ContactLookupDeps } from '../contacts/contacts';
import type { ContactDirectoryReads } from '../contacts/directory';
import type { ImportantDateRepository } from '../dates/important-dates';
import { upcomingDates, type UpcomingDate } from '../dates/upcoming';
import { listGiftsForContact, type Gift, type GiftDeps } from '../gifts/gifts';
import { listNotesForContact, type NoteDeps } from '../notes/notes';
import { listPlansForContact, type PlanDeps } from '../plans/plans';
import { search, type SearchDeps } from '../search/search';
import { listStoryPage, type StoryDeps } from '../story/story';
import { listOpenTodosForContact, type TodoDeps } from '../todos/todos';
import type { AskLookups } from './ask';

// Each lookup *Ask* runs (docs/dev/02 §2.28.9) is a read a page already makes for the member, so the access layer decides what the model may read.

export interface AskLookupDeps {
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	contacts: ContactLookupDeps;
	notes: Pick<NoteDeps, 'notes'>;
	gifts: Pick<GiftDeps, 'gifts'>;
	todos: Pick<TodoDeps, 'todos'>;
	plans: Pick<PlanDeps, 'plans'>;
	story: StoryDeps;
	dates: Pick<ImportantDateRepository, 'listSourcesVisibleTo'>;
	search: SearchDeps;
}

/** How many of each kind a person's lookup reads; a model's prompt is small. */
const PER_KIND = 10;
/** How many people a name may fit before the lookup only lists them. */
const NAMESAKES = 5;
/** How many dates *upcoming* lists at most. */
const DATES = 20;

const isPrivate = (record: { visibility: string }) => record.visibility === 'private';
const personPath = (contactId: string) => `/contacts/${contactId}`;
const joined = (...parts: (string | null | undefined)[]) =>
	parts.filter((part): part is string => !!part?.trim()).join(' — ');

/** A stored body with each mention token read as the name, as the member sees it. */
function nameMentions(body: string, names: ReadonlyMap<string, string>): string {
	return body.replace(MENTION_TOKEN_RE, (_, id: string) => names.get(id) ?? 'someone');
}

function personRecord(contact: Pick<Contact, 'id' | 'displayName'> & Partial<Contact>): AskRecord {
	const job = joined(contact.jobTitle, contact.company && `at ${contact.company}`);
	const met = joined(contact.howWeMet, contact.metPlace && `met in ${contact.metPlace}`);
	return {
		key: `person:${contact.id}`,
		kind: 'person',
		person: contact.displayName,
		personId: contact.id,
		text: joined(
			contact.displayName,
			contact.nickname && `called ${contact.nickname}`,
			contact.description,
			job,
			met,
			contact.birthDate && `born ${contact.birthDate}`,
			contact.isDeceased ? 'deceased' : null
		),
		label: contact.displayName,
		day: null,
		href: personPath(contact.id),
		private: contact.visibility === 'private'
	};
}

function giftText(gift: Pick<Gift, 'state' | 'title' | 'note'>): string {
	return joined(`${gift.state}: ${gift.title}`, gift.note);
}

/** A date has no visibility of its own: it is as private as its contact. */
function dateRecord(date: UpcomingDate, privateIds: ReadonlySet<string>): AskRecord {
	const what = date.kind === 'custom' ? (date.label ?? 'date') : date.kind;
	const words = date.kind === 'custom' ? (date.label ?? '') : '';
	return {
		key: `date:${date.contactId}:${date.kind}:${date.label ?? ''}:${date.date}`,
		kind: 'date',
		person: date.contactName,
		personId: date.contactId,
		text: joined(
			what,
			date.turning === null ? null : `turns ${date.turning}`,
			date.daysUntil === 0 ? 'today' : `in ${date.daysUntil} days`
		),
		label: words,
		...(words ? {} : { occasion: date.kind }),
		day: date.date,
		href: personPath(date.contactId),
		private: privateIds.has(date.contactId)
	};
}

async function upcomingFor(
	deps: AskLookupDeps,
	viewer: Viewer,
	today: string,
	horizonDays: number,
	privateIds: ReadonlySet<string>,
	contactId?: string
): Promise<AskRecord[]> {
	const sources = await deps.dates.listSourcesVisibleTo(viewer);
	const own = contactId ? sources.filter((s) => s.contactId === contactId) : sources;
	return upcomingDates(own, today, { horizonDays, limit: DATES }).map((date) =>
		dateRecord(date, privateIds)
	);
}

/** All the member may read of one person, the first of each kind as the person page lists them. */
async function summaryOf(
	deps: AskLookupDeps,
	viewer: Viewer,
	contact: Contact,
	names: ReadonlyMap<string, string>,
	today: string
): Promise<AskRecord[]> {
	const id = contact.id;
	const person = contact.displayName;
	const [notes, gifts, todos, plans, story, dates] = await Promise.all([
		listNotesForContact(deps.notes, viewer, id),
		listGiftsForContact(deps.gifts, viewer, id),
		listOpenTodosForContact(deps.todos, viewer, id),
		listPlansForContact(deps.plans, viewer, id),
		listStoryPage(deps.story, viewer, id, { limit: PER_KIND }),
		upcomingFor(deps, viewer, today, 366, new Set(isPrivate(contact) ? [id] : []), id)
	]);
	const of = <T>(rows: T[]) => rows.slice(0, PER_KIND);
	return [
		personRecord(contact),
		...dates,
		...of(notes).map((note) => ({
			key: `note:${note.id}`,
			kind: 'note' as const,
			person,
			personId: id,
			text: nameMentions(joined(note.title, note.body), names),
			label: nameMentions(joined(note.title, note.body), names),
			day: null,
			href: contactSectionPath(id, 'notes'),
			private: isPrivate(note)
		})),
		...of(gifts).map((gift) => ({
			key: `gift:${gift.id}`,
			kind: 'gift' as const,
			person,
			personId: id,
			text: giftText(gift),
			label: gift.title,
			day: gift.givenOn,
			href: contactSectionPath(id, 'gifts'),
			private: isPrivate(gift)
		})),
		...of(todos).map((todo) => ({
			key: `todo:${todo.id}`,
			kind: 'todo' as const,
			person,
			personId: id,
			text: todo.title,
			label: todo.title,
			day: todo.dueOn,
			href: contactSectionPath(id, 'todos'),
			private: isPrivate(todo)
		})),
		...of(plans.filter((plan) => plan.doneAt === null)).map((plan) => ({
			key: `plan:${plan.id}`,
			kind: 'plan' as const,
			person,
			personId: id,
			text: joined(plan.title, plan.note),
			label: plan.title,
			day: null,
			href: contactSectionPath(id, 'plans'),
			private: isPrivate(plan)
		})),
		...story.items.flatMap((item) =>
			item.kind === 'journal'
				? [
						{
							key: `moment:${item.entry.id}`,
							kind: 'moment' as const,
							person,
							personId: id,
							text: nameMentions(joined(item.entry.title, item.entry.body), names),
							label: nameMentions(joined(item.entry.title, item.entry.body), names),
							day: item.entry.entryDate,
							href: journalEntryPath(item.entry.contactId, item.entry.id),
							private: isPrivate(item.entry)
						}
					]
				: []
		)
	];
}

/** The ages a box names, as a record says them; none without any. */
function agesSaid({ ageFrom, ageTo }: { ageFrom: number | null; ageTo: number | null }) {
	if (ageFrom !== null && ageTo !== null) return `ages ${ageFrom} to ${ageTo}`;
	if (ageFrom !== null) return `from age ${ageFrom}`;
	return ageTo === null ? null : `up to age ${ageTo}`;
}

export function createAskLookups(deps: AskLookupDeps): AskLookups {
	async function namesFor(viewer: Viewer) {
		const people = await deps.directory.listVisibleTo(viewer);
		return { people, names: new Map(people.map((p) => [p.id, p.displayName])) };
	}

	return {
		async person(viewer, name, today) {
			const { people, names } = await namesFor(viewer);
			const fits = people.filter((p) => isCalled(p, name));
			if (fits.length !== 1) return fits.slice(0, NAMESAKES).map(personRecord);
			const contact = await getContact(deps.contacts, viewer, fits[0].id);
			return contact ? summaryOf(deps, viewer, contact, names, today) : [];
		},

		async upcoming(viewer, days, today) {
			const people = await deps.directory.listVisibleTo(viewer);
			const privateIds = new Set(people.filter(isPrivate).map((p) => p.id));
			return upcomingFor(deps, viewer, today, days, privateIds);
		},

		async search(viewer, words) {
			const [found, { names }] = await Promise.all([
				search(deps.search, viewer, words),
				namesFor(viewer)
			]);
			const read = (body: string) => nameMentions(body, names);
			return [
				...found.contacts.map(personRecord),
				...found.notes.map((hit) => ({
					key: `note:${hit.noteId}`,
					kind: 'note' as const,
					person: hit.contactName,
					personId: hit.contactId,
					text: read(joined(hit.title, hit.body)),
					label: read(joined(hit.title, hit.body)),
					day: null,
					href: contactSectionPath(hit.contactId, 'notes'),
					private: isPrivate(hit)
				})),
				...found.gifts.map((hit) => ({
					key: `gift:${hit.giftId}`,
					kind: 'gift' as const,
					person: hit.contactName,
					personId: hit.contactId,
					text: giftText({ state: hit.state, title: hit.title, note: null }),
					label: hit.title,
					day: hit.givenOn,
					href: contactSectionPath(hit.contactId, 'gifts'),
					private: isPrivate(hit)
				})),
				...found.moments.map((hit) => ({
					key: `moment:${hit.entryId}`,
					kind: 'moment' as const,
					person: hit.contactName,
					personId: hit.contactId,
					text: read(joined(hit.title, hit.body)),
					label: read(joined(hit.title, hit.body)),
					day: hit.entryDate,
					href: journalEntryPath(hit.contactId, hit.entryId),
					private: isPrivate(hit)
				})),
				...found.todos.map((hit) => ({
					key: `todo:${hit.todoId}`,
					kind: 'todo' as const,
					person: hit.contactName,
					personId: hit.contactId,
					text: hit.done ? `done: ${hit.title}` : hit.title,
					label: hit.title,
					day: hit.doneOn,
					href: contactSectionPath(hit.contactId, 'todos'),
					private: isPrivate(hit)
				})),
				...found.plans.map((hit) => ({
					key: `plan:${hit.planId}`,
					kind: 'plan' as const,
					person: hit.contactName,
					personId: hit.contactId,
					text: hit.done ? `done: ${hit.title}` : hit.title,
					label: hit.title,
					day: hit.doneOn,
					href: contactSectionPath(hit.contactId, 'plans'),
					private: isPrivate(hit)
				})),
				...found.stock.map((hit) => ({
					key: `stock:${hit.stockItemId}`,
					kind: 'stock' as const,
					person: '',
					personId: '',
					text: joined(
						hit.title,
						agesSaid(hit),
						`${hit.free} free`,
						hit.storedAt && `kept in ${hit.storedAt}`,
						hit.description
					),
					label: hit.title,
					day: null,
					href: '/gifts/stock',
					private: isPrivate(hit)
				}))
			].slice(0, 30);
		}
	};
}
