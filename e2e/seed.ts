import { expect, test, type Page } from '@playwright/test';
import type { RelationshipStatus } from '../src/lib/relationships/status';
import { BUILT_IN_RELATIONSHIP_TYPES } from '../src/lib/server/domain/relationships/built-in-types';
import { DOCUMENT_ENTRY } from '../src/lib/server/domain/archive/archive';
import { tarEntry, tarTrailer } from '../src/lib/archive/tar';
import { ARCHIVE_FORMAT, ARCHIVE_VERSION } from '../src/lib/server/domain/archive/document';

// Seeds people and links through the archive restore (docs/dev/02 §2.15), one request instead of a form post each; for a case's setting, never the step under test. The tar uses the app's writer (alias-free for that reason), and JSON is YAML.

/** The built-in relationship types the seed can write, by their stable id. */
export const LINK = {
	siblingOf: 'sibling',
	parentOf: 'parent_child',
	partnerOf: 'partner',
	spouseOf: 'spouse',
	friendOf: 'friend',
	colleagueOf: 'colleague',
	connectedTo: 'other'
} as const;

// A renamed built-in would otherwise surface as a restore warning and an empty review.
for (const id of Object.values(LINK)) {
	if (!BUILT_IN_RELATIONSHIP_TYPES.some((type) => type.id === id)) {
		throw new Error(`"${id}" is not a built-in relationship type; e2e/seed.ts needs updating.`);
	}
}

/** A symmetric household type the forms cannot make, such as one an older import created under its own id. */
export interface SeedType {
	id: string;
	key: string;
	label: string;
	category: string;
}

export interface SeedLink {
	/** Full names, as `people` spells them. */
	from: string;
	to: string;
	/** A built-in by its id, or the id of one of the seeded `types`. */
	type: (typeof LINK)[keyof typeof LINK] | SeedType['id'];
	/** The day it began, in ISO. */
	since?: string;
	/** The day it ended, in ISO. */
	until?: string;
	/** Left out, it is current, as a link entered through the form is. */
	status?: RelationshipStatus;
}

/** A gift idea and its when, or one given, as `gift` stores it (docs/dev/03 §gift); days in ISO. */
export interface SeedGift {
	title: string;
	when?:
		| { kind: 'from_age' | 'at_age' | 'christmas_at_age'; age: number }
		| { kind: 'on_date'; on: string }
		| { kind: 'later' };
	createdAt?: string;
	/** The day it was given, in ISO: a gift given rather than an idea. */
	givenOn?: string;
	/** Private makes it the signed-in account's own: the household's other member cannot see it. */
	visibility?: 'shared' | 'private';
}

/** A dated fact of a person, as `important_date` stores it (docs/dev/03 §important_date); days in ISO. */
export interface SeedDate {
	kind: string;
	date: string;
	/** The name a custom date carries. */
	label?: string;
	/** False is a muted one: Home no longer shows it. */
	remind: boolean;
}

/** An outing idea and its when, as `activity_idea` stores it (docs/dev/03 §activity_idea). */
export interface SeedPlan {
	title: string;
	when?:
		{ kind: 'from_age' | 'at_age'; age: number } | { kind: 'on_date' | 'in_month'; on: string };
	/** Booked, in ISO. */
	bookedAt?: string;
	/** Private makes it the signed-in account's own: the household's other member cannot see it. */
	visibility?: 'shared' | 'private';
}

export interface SeedCircle {
	/** The circle's id on the map is `circleIdOf(name)`. */
	name: string;
	members: readonly { person: string; role: string }[];
	/** The name of the seeded circle this one is nested in. */
	parent?: string;
	/** The circle's period, ISO dates; open on a side left out. */
	start?: string;
	end?: string;
	/** Private makes it the signed-in account's own: the household's other member cannot see it. */
	visibility?: 'shared' | 'private';
}

/** Restore is add-only and keyed by id, so an id that is a function of the name is idempotent. */
const idOf = (name: string) => `e2e-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/** The id a seeded person gets, so a spec can find their node on the map. */
export const personIdOf = (name: string) => idOf(name);

/** The id a seeded circle gets, so a spec can find its node on the map. */
export const circleIdOf = (name: string) => idOf(`circle ${name}`);

/** The `restore` action of the archive screen; a plain form post, answered with the report. */
const RESTORE_ACTION = '/settings/import/archive?/restore';

/** Writes `people` (full names) and their `links`, and waits for the restore report to say every person was added. */
export async function seedHousehold(
	page: Page,
	people: readonly string[],
	links: readonly SeedLink[] = [],
	/** A gender for whoever needs one, as the setting of a case rather than the step under test. */
	genders: Readonly<Record<string, 'male' | 'female'>> = {},
	/** Circles with their members' roles, likewise the setting of a case. */
	circles: readonly SeedCircle[] = [],
	/** Types of the household's own that `links` may name, likewise the setting of a case. */
	types: readonly SeedType[] = [],
	/** Who has died, by full name, likewise the setting of a case. */
	deceased: readonly string[] = [],
	/** Birthdays in ISO (a bare year is an estimate, `age`), by full name, likewise the setting of a case. */
	births: Readonly<Record<string, string>> = {},
	/** Job title and company, by full name, likewise the setting of a case. */
	jobs: Readonly<Record<string, { title?: string; company?: string }>> = {},
	/** An own address, by full name, likewise the setting of a case. */
	addresses: Readonly<Record<string, string>> = {},
	/** Gift ideas, by full name, likewise the setting of a case. */
	gifts: Readonly<Record<string, readonly SeedGift[]>> = {},
	/** Outing ideas, by full name, likewise the setting of a case. */
	plans: Readonly<Record<string, readonly SeedPlan[]>> = {},
	/** Who is private, by full name: the signed-in account's own, unseen by the other member. */
	privatePeople: readonly string[] = [],
	/** Dated facts besides the birthday, by full name, likewise the setting of a case. */
	dates: Readonly<Record<string, readonly SeedDate[]>> = {}
): Promise<void> {
	const document = {
		format: ARCHIVE_FORMAT,
		version: ARCHIVE_VERSION,
		household: 'e2e seed',
		people: people.map((name) => {
			const [first, ...rest] = name.split(' ');
			return {
				id: idOf(name),
				display_name: name,
				first_name: first,
				last_name: rest.join(' '),
				gender: genders[name] ?? null,
				deceased: deceased.includes(name) ? true : null,
				visibility: privatePeople.includes(name) ? 'private' : 'shared',
				birth_date: births[name] ?? null,
				...(/^\d{4}$/.test(births[name] ?? '') && { birth_date_precision: 'age' }),
				job_title: jobs[name]?.title ?? null,
				company: jobs[name]?.company ?? null,
				fields:
					addresses[name] === undefined
						? []
						: [{ id: idOf(`${name} address`), kind: 'address', value: addresses[name] }],
				gifts: (gifts[name] ?? []).map((gift) => ({
					id: idOf(`${name} gift ${gift.title}`),
					state: gift.givenOn === undefined ? 'idea' : 'given',
					title: gift.title,
					...(gift.givenOn !== undefined && { given_on: gift.givenOn }),
					when_kind: gift.when?.kind ?? null,
					when_on: gift.when?.kind === 'on_date' ? gift.when.on : null,
					when_age: gift.when && 'age' in gift.when ? gift.when.age : null,
					visibility: gift.visibility ?? 'shared',
					...(gift.createdAt !== undefined && { created_at: gift.createdAt })
				})),
				important_dates: (dates[name] ?? []).map((fact) => ({
					id: idOf(`${name} date ${fact.kind}${fact.label ? ` ${fact.label}` : ''}`),
					kind: fact.kind,
					...(fact.label !== undefined && { label: fact.label }),
					date: fact.date,
					recurs_yearly: true,
					remind: fact.remind
				})),
				plans: (plans[name] ?? []).map((plan) => ({
					id: idOf(`${name} plan ${plan.title}`),
					title: plan.title,
					when_kind: plan.when?.kind ?? null,
					when_on: plan.when && 'on' in plan.when ? plan.when.on : null,
					when_age: plan.when && 'age' in plan.when ? plan.when.age : null,
					booked_at: plan.bookedAt ?? null,
					visibility: plan.visibility ?? 'shared'
				}))
			};
		}),
		relationship_types: types.map((type) => ({
			id: type.id,
			key: type.key,
			forward_label: type.label,
			reverse_label: type.label,
			category: type.category,
			symmetric: true
		})),
		relationships: links.map((link) => ({
			id: idOf(`${link.from} ${link.type} ${link.to}`),
			from: idOf(link.from),
			to: idOf(link.to),
			type: link.type,
			since: link.since ?? null,
			until: link.until ?? null,
			// The status a link entered through the form gets (docs/dev/03 §relationship).
			status: link.status ?? ('current' satisfies RelationshipStatus)
		})),
		circles: circles.map((circle) => ({
			id: circleIdOf(circle.name),
			name: circle.name,
			parent: circle.parent === undefined ? null : circleIdOf(circle.parent),
			start: circle.start ?? null,
			end: circle.end ?? null,
			visibility: circle.visibility ?? 'shared',
			members: circle.members.map((member) => ({
				id: idOf(`${circle.name} ${member.person}`),
				person: idOf(member.person),
				role: member.role
			}))
		}))
	};
	const text = new TextEncoder().encode(JSON.stringify(document));
	const archive = Buffer.concat([tarEntry(DOCUMENT_ENTRY, text, 0), tarTrailer()]);

	const response = await page.request.post(RESTORE_ACTION, {
		// SvelteKit refuses a form post from an unknown origin; a browser would send this itself.
		headers: { origin: appOrigin() },
		multipart: {
			archive: {
				name: 'seed.tar',
				mimeType: 'application/x-tar',
				buffer: archive
			}
		}
	});
	expect(response.status()).toBe(200);
	// A refused archive answers 200 too, so the report's counts are the signal.
	const report = restoreReportFrom(await response.text());
	// A count the report leaves out is a zero.
	expect(report.added.contact ?? 0).toBe(people.length);
	expect(report.added.relationship ?? 0).toBe(links.length);
	expect(report.added.circle ?? 0).toBe(circles.length);
	expect(report.added.circle_membership ?? 0).toBe(
		circles.reduce((sum, circle) => sum + circle.members.length, 0)
	);
}

/** The app's own origin, from the project config — not from whatever page happens to be open. */
function appOrigin(): string {
	const baseURL = test.info().project.use.baseURL;
	if (!baseURL) throw new Error('The e2e project has no baseURL; e2e/seed.ts needs one.');
	return new URL(baseURL).origin;
}

/** The counts the restore report carries for the kinds of record the seed writes. */
interface RestoreCounts {
	added: {
		contact: number;
		relationship: number;
		circle: number;
		circle_membership: number;
	};
}

/** Playwright asks for JSON, so the action answers as for `use:enhance`: `data` is a devalue-flattened array of indexes. */
function restoreReportFrom(body: string): RestoreCounts {
	const result = JSON.parse(body) as { type: string; data?: string };
	expect(result.type).toBe('success');
	const flat = JSON.parse(result.data ?? '[]') as unknown[];
	const record = (index: unknown) => flat[index as number] as Record<string, number>;
	const count = (index: unknown) => flat[index as number] as number;
	const added = record(record(record(0).report).added);
	return {
		added: {
			contact: count(added.contact),
			relationship: count(added.relationship),
			circle: count(added.circle),
			circle_membership: count(added.circle_membership)
		}
	};
}
