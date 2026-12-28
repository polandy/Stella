import type { Blocked } from '#lib/assistant/preview.js';
import type { MessageKey } from '#lib/i18n/translate.js';

/** Why the row cannot be saved, where the row says so; `wrong` is the member's to put right. */
export const BLOCKED = {
	onRecord: { say: 'assistant.onRecord', wrong: false },
	gone: { say: 'assistant.gone', wrong: false },
	newPerson: { say: 'assistant.needsNew', wrong: false },
	newCircle: { say: 'assistant.needsCircle', wrong: false },
	notInCircle: { say: 'assistant.notInCircle', wrong: false },
	noLastName: { say: 'assistant.noLastName', wrong: true },
	sharedHome: { say: 'assistant.sharedHome', wrong: false },
	noName: { say: 'errors.contact.emptyName', wrong: true },
	checkDay: { say: 'errors.date.checkDay', wrong: true },
	choose: { say: 'assistant.chooseFirst', wrong: false },
	noLink: { say: 'assistant.noLink', wrong: false },
	notMine: { say: 'assistant.notMine', wrong: false },
	hasPhotos: { say: 'assistant.error.momentHasPhotos', wrong: false },
	reword: { say: 'assistant.reword', wrong: false },
	notAdmin: { say: 'assistant.adminOnly', wrong: false },
	ownPerson: { say: 'errors.member.notYourself', wrong: false },
	photos: { say: 'assistant.photosFirst', wrong: false },
	// The merge's own sentence names both.
	wouldHide: null,
	revealsPrivate: null,
	badValue: { say: 'assistant.badValue', wrong: true },
	badCount: { say: 'assistant.badCount', wrong: true },
	chooseKind: { say: 'assistant.chooseKind', wrong: false },
	noGiver: { say: 'assistant.noGiver', wrong: false },
	groupOfOne: { say: 'assistant.groupOfOne', wrong: false },
	noneFree: { say: 'errors.stock.noneFree', wrong: false },
	holdsOne: { say: 'errors.stock.alreadyHasOne', wrong: false },
	noBirthday: { say: 'errors.stock.noBirthday', wrong: false },
	// Today's own words, in the row.
	refused: null,
	other: null,
	person: null,
	giver: null,
	empty: null,
	noPerson: null,
	// Told by its own sentence, which names the words and the person.
	noRecord: null
} as const satisfies Record<Blocked, { say: MessageKey; wrong: boolean } | null>;

/** Rows with nothing to keep or leave have no box. */
const BOXLESS: readonly (Blocked | null)[] = [
	'noLink',
	'noRecord',
	'notMine',
	'notAdmin',
	'hasPhotos'
];
export const isBoxless = (blocked: Blocked | null): boolean => BOXLESS.includes(blocked);
