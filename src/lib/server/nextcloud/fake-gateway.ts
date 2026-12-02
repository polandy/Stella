import {
	AddressBookUnreachableError,
	type AddressBookGateway,
	type BookChanges,
	type PutOutcome,
	type RemoteCard
} from '../domain/nextcloud/address-book';

// In-memory address book (docs/dev/02 §2.16.3) for tests and `NEXTCLOUD_DEMO`: a token is a revision, a write names its etag, and `phone` edits from aside.

export const FAKE_BOOK_PATH = '/remote.php/dav/addressbooks/users/family/contacts/';

interface Stored extends RemoteCard {
	/** The book's revision when this card last changed. */
	rev: number;
}

export interface FakeAddressBook extends AddressBookGateway {
	/** Edits from aside; each moves the book to a new revision. */
	phone: {
		/** A file name in the book; returns its path. */
		save(name: string, vcard: string): string;
		delete(name: string): void;
	};
	/** Ordered by path. */
	cards(): RemoteCard[];
	/** Every call fails until set back to false. */
	setUnreachable(unreachable: boolean): void;
	/** As after Nextcloud cleaned up its change log. */
	forgetTokens(): void;
}

export function createFakeAddressBook(initial: Record<string, string> = {}): FakeAddressBook {
	const cards = new Map<string, Stored>();
	const deletedAt = new Map<string, number>();
	let rev = 0;
	// Tokens older than this were forgotten; a sync from one reads the whole book.
	let oldestKnown = 0;
	let unreachable = false;

	const token = (n: number) => `fake-sync/${n}`;
	const revOf = (t: string): number | null => {
		const n = Number(/^fake-sync\/(\d+)$/.exec(t)?.[1] ?? NaN);
		return Number.isInteger(n) && n >= oldestKnown && n <= rev ? n : null;
	};
	const reachable = () => {
		if (unreachable) throw new AddressBookUnreachableError('fake book set unreachable');
	};
	const copy = ({ href, etag, vcard }: Stored): RemoteCard => ({ href, etag, vcard });

	function store(href: string, vcard: string): string {
		rev += 1;
		const etag = `"${rev}"`;
		cards.set(href, { href, etag, vcard, rev });
		deletedAt.delete(href);
		return etag;
	}

	for (const [name, vcard] of Object.entries(initial)) store(FAKE_BOOK_PATH + name, vcard);

	return {
		async changesSince(since): Promise<BookChanges> {
			reachable();
			const from = since === null ? null : revOf(since);
			const all = [...cards.values()].sort((a, b) => a.href.localeCompare(b.href));
			if (from === null) {
				return { token: token(rev), changed: all.map(copy), deleted: [], complete: true };
			}
			return {
				token: token(rev),
				changed: all.filter((c) => c.rev > from).map(copy),
				deleted: [...deletedAt].filter(([, at]) => at > from).map(([href]) => href),
				complete: false
			};
		},

		async put(href, vcard, etag): Promise<PutOutcome> {
			reachable();
			const card = cards.get(href);
			if (!card) return 'gone';
			if (card.etag !== etag) return 'stale';
			return { etag: store(href, vcard) };
		},

		phone: {
			save: (name, vcard) => {
				const href = FAKE_BOOK_PATH + name;
				store(href, vcard);
				return href;
			},
			delete: (name) => {
				const href = FAKE_BOOK_PATH + name;
				if (!cards.delete(href)) return;
				rev += 1;
				deletedAt.set(href, rev);
			}
		},

		cards: () => [...cards.values()].sort((a, b) => a.href.localeCompare(b.href)).map(copy),
		setUnreachable: (value) => {
			unreachable = value;
		},
		forgetTokens: () => {
			// A fresh revision, so the token the next full read hands out is one it knows again.
			rev += 1;
			oldestKnown = rev;
		}
	};
}
