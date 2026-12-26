import { describe, expect, it } from 'bun:test';
import { contactKindOf } from './contact-kinds';

describe('contactKindOf', () => {
	it.each([
		['Gestern mit Anna telefoniert', 'call'],
		['Oma angerufen', 'call'],
		['I phoned Rosa', 'call'],
		['Rosa called me', 'call'],
		['video chat with Tim', 'video'],
		['FaceTime mit Nina', 'video'],
		['Zoom call with Sophie', 'video'],
		['Text from Ben', 'message'],
		['Ben sent an SMS', 'message'],
		['Kurzer Chat mit Mia', 'message'],
		['Mail von Hans', 'message'],
		['Lea hat mir geschrieben', 'message'],
		['A message from Leo', 'message'],
		['Ein Brief von Vreni', 'letter'],
		['Got a card from Emma', 'letter'],
		['Eine Karte aus Rom', 'letter'],
		['A letter came', 'letter'],
		['Visit at Nora', 'met'],
		['Besuch bei Nora, halte fest', 'met']
	] as const)('%s is a %s', (text, kind) => {
		expect(contactKindOf(text)).toBe(kind);
	});

	it.each([['Mit Anna gesprochen'], ['Wir haben uns gehört'], ['Recalled the videoteque'], ['']])(
		'%s says no kind',
		(text) => expect(contactKindOf(text)).toBeNull()
	);
});
