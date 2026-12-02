import * as v from 'valibot';
import { DATE_SHAPE, FULL_DATE_SHAPE, isRealCalendarDay } from '#lib/dates/calendar.js';
import { CIRCLE_KINDS } from '#lib/server/domain/circles/circles.js';
import { CONTACT_FIELD_KINDS } from '#lib/people/contact-fields.js';
import type {
	ApiCircle,
	ApiExistingCircle,
	ApiImportDocument,
	ApiPerson
} from '#lib/server/domain/import/api/document.js';

// Strict objects (docs/dev/02 §2.16.1): an unknown field is refused, so `birthday` for `birthDate` never vanishes; `message` is Valibot's English diagnostic, `path` the contract.

/** A ref or a source: short, and safe as part of a record id and a URL. */
const HANDLE = /^[A-Za-z0-9_-]{1,64}$/;
/** Enough for any real class list or family, and a stop for a runaway script. */
const MAX_PEOPLE = 5000;
const MAX_RELATIONSHIPS = 10000;
const MAX_CIRCLES = 200;
const MAX_FIELDS_PER_PERSON = 50;
const MAX_TEXT = 1000;
const MAX_ID = 128;

const handle = v.pipe(v.string(), v.regex(HANDLE, 'Use 1–64 letters, digits, "-" or "_".'));
const text = v.optional(v.nullable(v.pipe(v.string(), v.maxLength(MAX_TEXT))), null);
const recordId = v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_ID));
const realDayOf = (shape: RegExp, expected: string) =>
	v.pipe(
		v.string(),
		v.regex(shape, `Expected ${expected}.`),
		v.check(isRealCalendarDay, 'That day does not exist.')
	);
const realDay = (shape: RegExp, expected: string) =>
	v.optional(v.nullable(realDayOf(shape, expected)), null);
const fullDay = realDayOf(FULL_DATE_SHAPE, 'YYYY-MM-DD');
const day = realDay(FULL_DATE_SHAPE, 'YYYY-MM-DD');
const birthDate = realDay(DATE_SHAPE, 'YYYY-MM-DD, or --MM-DD when the year is unknown');

const field = v.strictObject({
	kind: v.picklist(CONTACT_FIELD_KINDS),
	value: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MAX_TEXT)),
	label: text
});

interface NameFields {
	displayName: string | null;
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
}

const hasAName = (p: NameFields) =>
	[p.displayName, p.firstName, p.lastName, p.nickname].some((name) => (name ?? '').trim() !== '');

const fields = v.optional(v.pipe(v.array(field), v.maxLength(MAX_FIELDS_PER_PERSON)), []);
/** By ref; left out, they live wherever their fields say. */
const home = v.optional(v.strictObject({ with: handle }));

const newPerson = v.pipe(
	v.strictObject({
		ref: handle,
		displayName: text,
		firstName: text,
		lastName: text,
		nickname: text,
		description: text,
		birthDate,
		fields,
		home
	}),
	v.check(
		(person) => hasAName(person),
		'A person needs a displayName, firstName, lastName or nickname.'
	)
);

const existingPerson = v.strictObject({ ref: handle, existingId: recordId, fields, home });

const membership = v.strictObject({
	person: handle,
	role: text,
	startDate: day,
	endDate: day
});
const members = v.optional(v.pipe(v.array(membership), v.maxLength(MAX_PEOPLE)), []);

const circleName = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MAX_TEXT));

const newCircle = v.strictObject({
	ref: handle,
	name: circleName,
	kind: v.optional(v.nullable(v.picklist(CIRCLE_KINDS)), null),
	description: text,
	startDate: day,
	endDate: day,
	parent: v.optional(v.nullable(handle), null),
	members
});

// On an existing circle a missing key keeps a detail and `null` clears it; nothing has a default, and a name and kind cannot be cleared.
const existingCircle = v.pipe(
	v.strictObject({
		ref: handle,
		existingId: recordId,
		members,
		name: v.optional(circleName),
		kind: v.optional(v.picklist(CIRCLE_KINDS)),
		description: v.optional(
			v.nullable(
				v.pipe(
					v.string(),
					v.maxLength(MAX_TEXT),
					v.transform((text) => text.trim() || null)
				)
			)
		),
		startDate: v.optional(v.nullable(fullDay)),
		endDate: v.optional(v.nullable(fullDay)),
		parent: v.optional(v.nullable(handle))
	}),
	v.transform(({ ref, existingId, members, ...details }): ApiExistingCircle => ({
		ref,
		existingId,
		members,
		details: Object.fromEntries(
			Object.entries(details).filter(([, value]) => value !== undefined)
		) as ApiExistingCircle['details']
	}))
);

// Picked by `existingId` rather than a Valibot union, so a problem stays at the wrong field.
const document = v.strictObject({
	source: handle,
	visibility: v.optional(v.nullable(v.picklist(['shared', 'private'])), null),
	people: v.optional(v.pipe(v.array(v.looseObject({})), v.maxLength(MAX_PEOPLE)), []),
	relationships: v.optional(
		v.pipe(
			v.array(
				v.strictObject({
					from: handle,
					to: handle,
					type: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_ID))
				})
			),
			v.maxLength(MAX_RELATIONSHIPS)
		),
		[]
	),
	circles: v.optional(v.pipe(v.array(v.looseObject({})), v.maxLength(MAX_CIRCLES)), [])
});

/** One problem per value: a day that is not `YYYY-MM-DD` is not also "a day that does not exist". */
const PARSE_CONFIG = { abortPipeEarly: true } as const;

export interface ApiDocumentProblem {
	code: 'invalid';
	/** Empty for the body as a whole. */
	path: string;
	message: string;
}

export type ApiDocumentReading =
	{ ok: true; document: ApiImportDocument } | { ok: false; problems: ApiDocumentProblem[] };

function pathOf(prefix: string, issue: v.BaseIssue<unknown>): string {
	let path = prefix;
	for (const item of issue.path ?? []) {
		path +=
			typeof item.key === 'number'
				? `[${item.key}]`
				: `${path === '' ? '' : '.'}${String(item.key)}`;
	}
	return path;
}

/** An unknown key is reported where it is, not on the object that holds it. */
function problemsOf(prefix: string, issues: readonly v.BaseIssue<unknown>[]): ApiDocumentProblem[] {
	return issues.map((issue) => {
		const unknownKey =
			issue.kind === 'schema' && issue.type === 'strict_object' && issue.expected === 'never';
		const path = pathOf(prefix, issue);
		return { code: 'invalid', path, message: unknownKey ? 'Unknown field.' : issue.message };
	});
}

function readEntry<S extends v.GenericSchema>(
	schema: S,
	entry: unknown,
	prefix: string,
	problems: ApiDocumentProblem[]
): v.InferOutput<S> | null {
	const result = v.safeParse(schema, entry, PARSE_CONFIG);
	if (result.success) return result.output;
	problems.push(...problemsOf(prefix, result.issues));
	return null;
}

const pointsAtExisting = (entry: object) => 'existingId' in entry;

/** The list's entries whatever else is wrong; a non-object is left to the outer reading, and positions are kept so paths stay right. */
const entriesOf = (body: object, key: string): [object, number][] => {
	const list: unknown = (body as Record<string, unknown>)[key];
	if (!Array.isArray(list)) return [];
	return list.flatMap((entry: unknown, index) =>
		typeof entry === 'object' && entry !== null ? [[entry, index] as [object, number]] : []
	);
};

/** A document, or everything wrong with its shape. */
export function readApiImportDocument(body: unknown): ApiDocumentReading {
	if (typeof body !== 'object' || body === null || Array.isArray(body)) {
		return {
			ok: false,
			problems: [{ code: 'invalid', path: '', message: 'Expected a JSON object.' }]
		};
	}
	const outer = v.safeParse(document, body, PARSE_CONFIG);
	// Every problem is reported together, so a script fixes its output in one round.
	const problems: ApiDocumentProblem[] = outer.success ? [] : problemsOf('', outer.issues);

	const people: ApiPerson[] = [];
	for (const [entry, index] of entriesOf(body, 'people')) {
		const read: ApiPerson | null = readEntry(
			pointsAtExisting(entry) ? existingPerson : newPerson,
			entry,
			`people[${index}]`,
			problems
		);
		if (read) people.push(read);
	}
	const circles: ApiCircle[] = [];
	for (const [entry, index] of entriesOf(body, 'circles')) {
		const read: ApiCircle | null = readEntry(
			pointsAtExisting(entry) ? existingCircle : newCircle,
			entry,
			`circles[${index}]`,
			problems
		);
		if (read) circles.push(read);
	}
	if (!outer.success || problems.length > 0) return { ok: false, problems: sortedByPath(problems) };

	const { source, visibility, relationships } = outer.output;
	return { ok: true, document: { source, visibility, people, relationships, circles } };
}

/** The body's own order: top-level keys as the document lists them, entries by position. */
const SECTION_ORDER = ['source', 'visibility', 'people', 'relationships', 'circles'];

function sortedByPath(problems: ApiDocumentProblem[]): ApiDocumentProblem[] {
	const rank = (path: string) => {
		const section = SECTION_ORDER.indexOf(/^[a-z]+/i.exec(path)?.[0] ?? '');
		const index = Number(/^\w+\[(\d+)\]/.exec(path)?.[1] ?? -1);
		return [section === -1 ? SECTION_ORDER.length : section, index] as const;
	};
	return [...problems].sort((a, b) => {
		const [sa, ia] = rank(a.path);
		const [sb, ib] = rank(b.path);
		return sa - sb || ia - ib;
	});
}
