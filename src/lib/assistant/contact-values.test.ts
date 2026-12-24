import { describe, expect, it } from 'bun:test';
import {
	contactRemovalOf,
	contactValueAs,
	contactValueOf,
	sameContact,
	type ContactKind
} from './contact-values';

/** The text, what it is, and its value when that is not the text itself. */
const KINDS: [text: string, kind: ContactKind, value?: string][] = [
	['greta@example.ch', 'email'],
	['Mail greta.muster@example.ch.', 'email', 'greta.muster@example.ch'],
	['https://greta.example/blog', 'url'],
	['www.greta.example', 'url'],
	['greta.ch', 'url'],
	['@greta_m', 'social'],
	['Instagram greta_m', 'social', 'greta_m'],
	['LinkedIn: Greta Muster', 'social', 'Greta Muster'],
	['Threema ABCD1234', 'social', 'ABCD1234'],
	['044 555 12 34', 'phone'],
	['+41 (0)44 555-12-34', 'phone'],
	['123456', 'phone'],
	['Rosenstrasse 4', 'address'],
	['Rosenstrasse 12 in 8000 Zürich', 'address'],
	['Am Bach 12a, St.Gallen', 'address'],
	['4 Rose Street', 'address'],
	['8000 Zürich', 'address'],
	['12345', 'job'],
	['Pflegerin im Spital', 'job'],
	['nurse', 'job'],
	['Redaktorin bei 20 Minuten', 'job']
];

describe('contactValueOf', () => {
	it.each(KINDS.map(([text, kind, value = text]) => ({ text, kind, value })))(
		'$text is of the kind $kind',
		({ text, kind, value }) => {
			expect(contactValueOf(text, '')).toMatchObject({ kind, value });
		}
	);

	it('reads nothing out of an empty text', () => {
		expect(contactValueOf('  ', 'Greta hat eine neue Nummer')).toBeNull();
	});

	it('names the service of a profile from the value, else from the sentence, else not at all', () => {
		const labelOf = (text: string, said = '') => contactValueOf(text, said)?.label;
		expect(labelOf('mastodon @greta')).toBe('Mastodon');
		expect(labelOf('@greta_m', 'Greta ist auf Instagram als @greta_m')).toBe('Instagram');
		expect(labelOf('@greta_m', 'Greta heisst dort @greta_m')).toBeNull();
	});
});

describe('a job', () => {
	const NONE = null;
	it.each([
		['Pflegerin im Spital', 'Nina arbeitet als Pflegerin im Spital', 'Pflegerin im Spital', NONE],
		['nurse', 'Nina works as a nurse at the city hospital now', 'nurse', NONE],
		['nurse at the city hospital', '', 'nurse', 'city hospital'],
		['Lehrerin bei der Schule Muster', '', 'Lehrerin', 'Schule Muster'],
		['als Redaktorin bei 20 Minuten', '', 'Redaktorin', '20 Minuten'],
		['Novartis', 'Lea arbeitet jetzt bei Novartis.', NONE, 'Novartis'],
		['city hospital', 'Nina works at the city hospital now', NONE, 'city hospital'],
		['Example Ltd', 'Tom works for Example Ltd', NONE, 'Example Ltd'],
		['Post', 'Tom kommt bei Postfinance vorbei', 'Post', NONE],
		['bei Novartis', '', NONE, 'Novartis'],
		['Tierarzt (Kleintiere)', 'Jonas ist Tierarzt (Kleintiere)', 'Tierarzt (Kleintiere)', NONE]
	])('%s, said as "%s"', (text, said, jobTitle, company) => {
		expect(contactValueOf(text, said)).toMatchObject({ kind: 'job', jobTitle, company });
	});
});

it('reads a text as the kind the member chose', () => {
	expect(contactValueAs('job', 'Rosenstrasse 4', '')).toMatchObject({
		kind: 'job',
		jobTitle: 'Rosenstrasse 4'
	});
	expect(contactValueAs('phone', ' 117 ', '')).toEqual({
		kind: 'phone',
		value: '117',
		label: null,
		jobTitle: null,
		company: null
	});
});

describe('contactRemovalOf', () => {
	it.each([
		['044 555 12 34', '', 'phone', '044 555 12 34', null],
		['die alte Nummer', '', 'phone', null, null],
		['phone number', '', 'phone', null, null],
		['E-Mail', '', 'email', null, null],
		['old address', '', 'address', null, null],
		['die alte Mailadresse', '', 'email', null, null],
		['E-Mail-Adresse', '', 'email', null, null],
		['old email address', '', 'email', null, null],
		['', 'Die alte Mailadresse von Greta stimmt nicht mehr', 'email', null, null],
		['Internetadresse', '', 'url', null, null],
		['Webadresse', '', 'url', null, null],
		['die Adresse in Mailand', '', 'address', null, null],
		['die alte Adresse an der Mailänder Strasse', '', 'address', null, null],
		['die Mailbox-Nummer', '', 'phone', null, null],
		['die Voicemail-Nummer', '', 'phone', null, null],
		['die Voice-Mail-Nummer', '', 'phone', null, null],
		['the voice mail number', '', 'phone', null, null],
		['die Firmenvoicemail', '', 'phone', null, null],
		['', 'Lösch die Voicemail von Greta', 'phone', null, null],
		['die Invoice-Mail', '', 'email', null, null],
		['', 'Lösch die Nummer von Lea Maillard', 'phone', null, null],
		['', 'Lösch die Adresse von Lea Weber', 'address', null, null],
		['ihre Mails', '', 'email', null, null],
		['die alte Arbeitsmail', '', 'email', null, null],
		['die Firmen-Mail', '', 'email', null, null],
		['das Gmail-Konto', '', 'email', null, null],
		['', 'Lösch die Adresse von Ismail', 'address', null, null],
		['die Firmenwebsite', '', 'url', null, null],
		['die Arbeitsnummer', '', 'phone', null, null],
		['die Arbeitsadresse', '', 'address', null, null],
		['Webseite', '', 'url', null, null],
		['Website', '', 'url', null, null],
		['Instagram', '', 'social', null, 'Instagram'],
		['@greta_m', '', 'social', '@greta_m', null],
		['Beruf', '', 'job', null, null],
		['', 'Lösch die Adresse von Greta', 'address', null, null],
		['das da', 'Lösch das bei Greta', null, null, null]
	] as const)('%s, said as "%s"', (text, said, kind, value, label) => {
		expect(contactRemovalOf(text, said)).toEqual({ kind, value, label });
	});
});

describe('sameContact', () => {
	it.each([
		['phone', '044 555 12 34', '0445551234', true],
		['phone', '+41 44 555 12 34', '044 555 12 34', true],
		['phone', '0041445551234', '+41 44 555 12 34', true],
		['phone', '044 555 12 34', '044 555 12 35', false],
		['phone', '+41 44 555 12 34', '4 555 12 34', false],
		['phone', 'x', 'y', false],
		['email', 'Greta@Example.ch', 'greta@example.ch', true],
		['email', 'greta@example.ch', 'greta@example.com', false],
		['url', 'https://www.greta.example/', 'greta.example', true],
		['url', 'greta.example/a', 'greta.example/b', false],
		['social', '@Greta', 'greta', true],
		['address', 'Rosenstrasse 4, 3000 Bern', 'Rosenstrasse 4\n3000 Bern', true],
		['address', 'Rosenstrasse 4', 'Rosenstrasse 14', false]
	] as const)('%s: %s and %s', (kind, a, b, same) => {
		expect([sameContact(kind, a, b), sameContact(kind, b, a)]).toEqual([same, same]);
	});
});
