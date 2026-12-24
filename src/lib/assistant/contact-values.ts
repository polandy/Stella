import type { ContactFieldKind } from '../people/contact-fields';
import { foldAddress, isSameAddress } from '../people/same-address';

// What the text of a *contact_set* or *contact_remove* is (docs/dev/02 §2.28.11): the first rule that fits decides, and the member can choose another kind on the row.

/** What a contact change can set; everything but the job is a contact field. */
export const CONTACT_KINDS = ['phone', 'email', 'address', 'url', 'social', 'job'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

/** A contact detail as it would be stored; `null` in a job part means the text says nothing of it. */
export interface ContactValue {
	kind: ContactKind;
	value: string;
	/** The service of a social profile. */
	label: string | null;
	jobTitle: string | null;
	company: string | null;
}

const EMAIL = /[^\s@<>(),;]+@[^\s@<>(),;]*\.[^\s@<>(),;]*[^\s@<>(),;.]/u;
const WEB_ADDRESS = /(?:https?:\/\/|www\.)\S*[^\s.,;)]/iu;
/** *greta.ch*; the ending is in small letters, so *St.Gallen* is none. */
const BARE_DOMAIN =
	/(?<![\p{L}\d.])[\p{L}\d-]{2,}(?:\.[\p{L}\d-]+)*\.[a-z]{2,}(?:\/\S*)?(?![\p{L}\d])/u;
const HANDLE = /(?<!\S)@[\p{L}\d_.]*[\p{L}\d_]/u;
const SERVICES = ['Instagram', 'Facebook', 'LinkedIn', 'Mastodon', 'TikTok', 'Threema'] as const;
const PHONE = /^[\d\s+/()[\]-]+$/;
const PHONE_DIGITS = 6;
/** *Rosenstrasse 4*, *Am Bach 12a*: the word before the number has a capital, unlike in *bei 20 Minuten*. */
const HOUSE_NUMBER = /\p{Lu}[\p{L}.'’-]*\s+\d{1,4}\s?[a-zA-Z]?(?=$|[\s,;])/u;
/** *4 Rose Street*. */
const HOUSE_NUMBER_FIRST = /^\d{1,4}[a-zA-Z]?,?\s+\p{Lu}\p{L}+/u;
const POSTAL_CODE = /(?<!\d)\d{4,5}\s+\p{Lu}\p{L}+/u;

const digits = (text: string) => text.replace(/\D/g, '');
const isPhone = (text: string) => PHONE.test(text) && digits(text).length >= PHONE_DIGITS;
const isAddress = (text: string) =>
	[HOUSE_NUMBER, HOUSE_NUMBER_FIRST, POSTAL_CODE].some((rule) => rule.test(text));

const serviceIn = (text: string): string | null =>
	SERVICES.find((service) => new RegExp(`\\b${service}\\b`, 'i').test(text)) ?? null;

/** Whether two profiles are at the same service, told by their labels; two without one are alike. */
export function isSameService(a: string | null, b: string | null): boolean {
	return (a && serviceIn(a)) === (b && serviceIn(b));
}

/** The profile without the name of its service: *Instagram: greta_m*. */
function profileOf(text: string): string {
	const handle = HANDLE.exec(text)?.[0];
	if (handle) return handle;
	const bare = SERVICES.reduce(
		(rest, service) => rest.replace(new RegExp(`\\b${service}\\b`, 'i'), ''),
		text
	);
	return bare.replace(/^[\s:,–-]+|[\s:,–-]+$/g, '') || text;
}

/** *bei der Post*, *at the city hospital*: the word that names an employer, and its article. */
const EMPLOYER = /(?:^|\s)(?:bei|beim|at|for)\s+(?:(?:der|dem|den|the)\s+)?/iu;
const AS_A = /^(?:als|as)\s+(?:(?:eine?|an?)\s+)?/iu;

/** Whether the text says `value` right after *bei*, *at* or *for*. */
function isEmployerIn(said: string, value: string): boolean {
	const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const spoken = new RegExp(`${EMPLOYER.source}${escaped}(?![\\p{L}\\d])`, 'iu');
	return spoken.test(said);
}

/** A job as title and company: what follows *bei*, *at* or *for* is the company, all else the title. */
function jobIn(text: string, said: string): Pick<ContactValue, 'jobTitle' | 'company'> {
	const [, title = '', company = ''] =
		new RegExp(`^(.*?)${EMPLOYER.source}(.+)$`, 'iu').exec(text) ?? [];
	if (company) return { jobTitle: title.replace(AS_A, '').trim() || null, company: company.trim() };
	return isEmployerIn(said, text)
		? { jobTitle: null, company: text }
		: { jobTitle: text.replace(AS_A, ''), company: null };
}

function kindIn(text: string): ContactKind {
	if (EMAIL.test(text)) return 'email';
	if (WEB_ADDRESS.test(text) || BARE_DOMAIN.test(text)) return 'url';
	if (HANDLE.test(text) || serviceIn(text)) return 'social';
	if (isPhone(text)) return 'phone';
	return isAddress(text) ? 'address' : 'job';
}

/** `text` read as a `kind`; `said` is the member's own sentence, which tells a service and an employer. */
export function contactValueAs(kind: ContactKind, text: string, said: string): ContactValue {
	const none = { label: null, jobTitle: null, company: null };
	const value = text.trim();
	switch (kind) {
		case 'email':
			return { kind, ...none, value: EMAIL.exec(value)?.[0] ?? value };
		case 'url':
			return {
				kind,
				...none,
				value: (WEB_ADDRESS.exec(value) ?? BARE_DOMAIN.exec(value))?.[0] ?? value
			};
		case 'social':
			return {
				kind,
				...none,
				value: profileOf(value),
				label: serviceIn(value) ?? serviceIn(said)
			};
		case 'job':
			return { kind, value, label: null, ...jobIn(value, said) };
		default:
			return { kind, ...none, value };
	}
}

/** What `text` is, by the first rule that fits; null when it is empty. */
export function contactValueOf(text: string, said: string): ContactValue | null {
	return text.trim() ? contactValueAs(kindIn(text.trim()), text, said) : null;
}

/** What a text wants taken off: a kind, perhaps the value itself; `kind` null leaves it to the member. */
export interface ContactRemoval {
	kind: ContactKind | null;
	value: string | null;
	label: string | null;
}

/** *Arbeitsmail* is a mail, but *Ismail*, *Mailänder Strasse* and *Weber* are names. */
const KIND_WORDS: readonly [RegExp, ContactKind][] = [
	// Before email, whose words it holds; an *Invoicemail* is none.
	[/(?<!in)voice[- ]?mail/i, 'phone'],
	[/e-?mail|mail-?adress|(?:(?<!\p{L})g?|\p{L}{3})mails?(?!\p{L})/iu, 'email'],
	[
		/web(?:site|seite|page|link|-?ad)|(?<!\p{L})web(?!\p{L})|internet|homepage|\blink\b|\burl\b/iu,
		'url'
	],
	[/nummer|number|telefon|phone|handy|natel|mobile/i, 'phone'],
	[/adress|address|anschrift|wohnort/i, 'address'],
	[/beruf|\bjob\b|arbeit|stelle|employer|firma|company|occupation/i, 'job']
];

/** The kind and value a removal names: *die alte Nummer*, *044 555 12 34*, *Instagram*. */
export function contactRemovalOf(text: string, said: string): ContactRemoval {
	const words = KIND_WORDS.find(([word]) => word.test(text))?.[1];
	const read = contactValueOf(text, said);
	if (read && read.kind !== 'job') {
		const names = read.kind === 'social' && !HANDLE.test(text);
		return { kind: read.kind, value: names ? null : read.value, label: read.label };
	}
	const kind = words ?? KIND_WORDS.find(([word]) => word.test(said))?.[1] ?? null;
	return { kind, value: null, label: null };
}

/** +41 44 … and 044 … are one number: the country code stands for the leading zero. */
function isSamePhone(a: string, b: string): boolean {
	const dialled = (number: string) =>
		number.trim().startsWith('+') ? `00${digits(number)}` : digits(number);
	const [one, two] = [dialled(a), dialled(b)];
	if (one === two) return true;
	const [abroad, home] = one.startsWith('00') ? [one, two] : [two, one];
	if (!abroad.startsWith('00') || !/^0[1-9]/.test(home)) return false;
	const code = abroad.length - '00'.length - (home.length - 1);
	return code >= 1 && code <= 3 && abroad.endsWith(home.slice(1));
}

const site = (url: string) =>
	url
		.trim()
		.toLowerCase()
		.replace(/^https?:\/\//, '')
		.replace(/^www\./, '')
		.replace(/\/+$/, '');

/** Whether two values of a kind say the same: a number whatever its spaces, an address whatever its commas. */
export function sameContact(kind: ContactFieldKind, a: string, b: string): boolean {
	switch (kind) {
		case 'phone':
			return digits(a) !== '' && isSamePhone(a, b);
		case 'url':
			return site(a) === site(b);
		case 'address':
			return isSameAddress(a, b);
		case 'social':
			return foldAddress(a.replace(/^@/, '')) === foldAddress(b.replace(/^@/, ''));
		default:
			return a.trim().toLowerCase() === b.trim().toLowerCase();
	}
}
