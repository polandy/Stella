// A picker's unmatched query becomes the new person's name, client-side (docs/dev/02 §2.2.2).

/** First and last name as read out of a search query; either may be empty. */
export interface TypedName {
	firstName: string;
	lastName: string;
}

/** Below this, the query is still mid-typing and offering to create from it would be noise. */
const MIN_CREATABLE_LENGTH = 2;

/** The first word is the first name, the rest the surname, so `van der Berg` stays one. */
export function splitTypedName(query: string): TypedName {
	const words = query.trim().split(/\s+/).filter(Boolean);
	return { firstName: words[0] ?? '', lastName: words.slice(1).join(' ') };
}

/** Whether a query has enough in it to offer creating a person from it. */
export function isNameWorthCreating(query: string): boolean {
	return query.trim().length >= MIN_CREATABLE_LENGTH;
}

/** A first name alone asks for a line to know them by; only a nudge, saving without one stays allowed. */
export function wantsSomethingToKnowThemBy(name: TypedName): boolean {
	return name.firstName.trim() !== '' && name.lastName.trim() === '';
}

/** An all-lowercase name gets its first letter capitalised; any capital is kept. */
export function capitalisedIfTypedLowercase(name: string): string {
	if (name !== name.toLowerCase()) return name;
	return name.charAt(0).toUpperCase() + name.slice(1);
}

/** What a person being added by hand is named and described with; blank reads as missing. */
export interface PersonBeingAdded {
	displayName?: string | null;
	firstName?: string | null;
	lastName?: string | null;
	description?: string | null;
}

/** A last name or a description; the one rule the forms and `createContact` share, so a form never offers what the server refuses. */
export function isKnownByMoreThanAFirstName(person: PersonBeingAdded): boolean {
	if (person.description?.trim()) return true;
	if (person.firstName?.trim() || person.lastName?.trim()) return Boolean(person.lastName?.trim());
	return (person.displayName ?? '').trim().split(/\s+/).length > 1;
}

/** What the *Add person* form can be opened with (docs/dev/02 §2.2). */
export interface NewPersonRequest {
	/** A name typed elsewhere — a search that found nobody — to start the form from. */
	name?: string;
	/** The person being added is the member themselves (docs/dev/02 §2.1.3). */
	self?: boolean;
}

const NEW_PERSON_PATH = '/contacts/new';

/** The link that opens the *Add person* form as asked — the one place its parameters are spelled. */
export function newPersonHref(request: NewPersonRequest = {}): string {
	const params = new URLSearchParams();
	const name = request.name?.trim() ?? '';
	if (name) params.set('name', name);
	if (request.self) params.set('self', '1');
	const query = params.toString();
	return query ? `${NEW_PERSON_PATH}?${query}` : NEW_PERSON_PATH;
}

/** What a link made by {@link newPersonHref} asks of the form. */
export function readNewPersonRequest(params: URLSearchParams): {
	name: TypedName;
	isSelf: boolean;
} {
	return {
		name: splitTypedName(params.get('name') ?? ''),
		// Only the exact value: claiming a record as yourself is not something to infer.
		isSelf: params.get('self') === '1'
	};
}
