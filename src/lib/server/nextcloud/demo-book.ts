import { createFakeAddressBook, type FakeAddressBook } from './fake-gateway';

// The demo's book (`NEXTCLOUD_DEMO=true`): Markus and Thomas match seed phones, Petra is new; after Stella writes Markus's card a phone changes it once, so both ways a card comes back show.

const MARKUS = 'markus.vcf';

/** The demo seed has him born 1983-03-14. */
export const DEMO_DRIFT = { birthday: '1983-03-15', email: 'markus@familie-brunner.ch' } as const;

const card = (uid: string, ...lines: string[]) =>
	['BEGIN:VCARD', 'VERSION:3.0', `UID:${uid}`, ...lines, 'END:VCARD', ''].join('\r\n');

/** File name → vCard, a fresh copy each call. */
function demoCards(): Record<string, string> {
	return {
		[MARKUS]: card(
			'demo-markus',
			'FN:Markus Brunner',
			'N:Brunner;Markus;;;',
			'TEL;TYPE=CELL:+41 79 214 55 03',
			'EMAIL;TYPE=WORK:markus.brunner@schreinerei-brunner.ch'
		),
		'thomas.vcf': card(
			'demo-thomas',
			'FN:Thomas Widmer',
			'N:Widmer;Thomas;;;',
			'TEL;TYPE=CELL:+41 79 330 87 41',
			'BDAY:1984-03-02'
		),
		'petra.vcf': card(
			'demo-petra',
			'FN:Petra Gerber',
			'N:Gerber;Petra;;;',
			'TEL;TYPE=CELL:+41 76 410 22 19',
			'ADR;TYPE=HOME:;;Kramgasse 12;Bern;;3011;Schweiz'
		)
	};
}

/** Its birthday replaced, a home email added. */
function drifted(vcard: string): string {
	return vcard
		.replace(/^BDAY[;:].*\r?\n/gm, '')
		.replace(
			'END:VCARD',
			`BDAY:${DEMO_DRIFT.birthday}\r\nEMAIL;TYPE=HOME:${DEMO_DRIFT.email}\r\nEND:VCARD`
		);
}

export function createDemoAddressBook(): FakeAddressBook {
	const book = createFakeAddressBook(demoCards());
	// Until the phone has changed it; after that, never again.
	let written: string | null = null;
	let drifts = true;
	return {
		...book,
		async put(href, vcard, etag) {
			const outcome = await book.put(href, vcard, etag);
			if (drifts && href.endsWith('/' + MARKUS) && typeof outcome !== 'string') written = vcard;
			return outcome;
		},
		async changesSince(since) {
			if (written !== null) {
				book.phone.save(MARKUS, drifted(written));
				written = null;
				drifts = false;
			}
			return book.changesSince(since);
		}
	};
}
