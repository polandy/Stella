import { describe, expect, it } from 'bun:test';
import {
	codeStrip,
	descriptionAfterAnswer,
	descriptionButton,
	NO_DESCRIPTION,
	NO_PICTURE,
	pictureAfterAnswer,
	shownPicture,
	tapSlot,
	titleAfterAnswer,
	titleToSave,
	type CodeAnswer,
	type DescriptionState,
	type PictureState
} from './code-form';

const A = '4002051741938';
const WRONG = '4002051741939';
const D = 'Ein Kartenspiel ab 7 Jahren.';
const E = 'Ein Legespiel ab 5 Jahren.';
const PIC = 'data:image/jpeg;base64,AAAA';

const found = {
	status: 'found',
	title: 'Abgestaubt! (Kosmos)',
	source: 'dnb',
	picture: null,
	description: null
} satisfies CodeAnswer;
const stocked: CodeAnswer = {
	status: 'inStock',
	item: {
		id: 's1',
		title: 'Abgestaubt! (Kosmos)',
		count: 2,
		free: 1,
		storedAt: 'Attic',
		photoId: null
	}
};
const unknown: CodeAnswer = { status: 'unknown' };
const unavailable: CodeAnswer = { status: 'unavailable' };
const off: CodeAnswer = { status: 'off' };
const withD: CodeAnswer = { ...found, description: D };
const withE: CodeAnswer = { ...found, description: E };
const withPic: CodeAnswer = { ...found, picture: PIC };

describe('codeStrip', () => {
	const strip = (text: string, online: boolean, answer: CodeAnswer | null) =>
		codeStrip({ text, online, answer });

	it('hints while nothing is typed, online or not', () => {
		expect(strip('', true, null)).toBe('hint');
		expect(strip('  ', false, null)).toBe('hint');
	});

	it('calls a wrong code bad, offline too and whatever was answered', () => {
		expect(strip(WRONG, true, null)).toBe('bad');
		expect(strip('12345', true, null)).toBe('bad');
		expect(strip(WRONG, false, null)).toBe('bad');
		expect(strip(WRONG, true, found)).toBe('bad');
	});

	it('keeps a good code for later without a connection', () => {
		expect(strip(A, false, null)).toBe('later');
	});

	it('keeps showing an answer it has when the connection goes', () => {
		expect(strip(A, false, found)).toBe('found');
	});

	it('is looking until the answer is in', () => {
		expect(strip(A, true, null)).toBe('looking');
	});

	it('follows the answer', () => {
		expect(strip(A, true, found)).toBe('found');
		expect(strip(A, true, stocked)).toBe('inStock');
		expect(strip(A, true, unknown)).toBe('unknown');
		expect(strip(A, true, unavailable)).toBe('later');
		expect(strip(A, true, off)).toBe('byHand');
	});
});

describe('titleToSave', () => {
	it('takes the typed title, trimmed', () => {
		expect(titleToSave({ typedTitle: ' Catan ', text: A })).toBe('Catan');
	});

	it('takes the normalised code when no title is typed', () => {
		expect(titleToSave({ typedTitle: '', text: ' 4 002051 741938 ' })).toBe(A);
		expect(titleToSave({ typedTitle: '  ', text: '746775036744' })).toBe('0746775036744');
	});

	it('has nothing to save without a title or a good code', () => {
		expect(titleToSave({ typedTitle: '', text: WRONG })).toBe('');
		expect(titleToSave({ typedTitle: '', text: '' })).toBe('');
	});
});

describe('titleAfterAnswer', () => {
	const after = (current: string, touched: boolean, answer: CodeAnswer | null) =>
		titleAfterAnswer({ current, touched, answer });

	it('fills an untouched field from a found answer', () => {
		expect(after('', false, found)).toBe('Abgestaubt! (Kosmos)');
	});

	it("never overwrites or empties the member's own words", () => {
		for (const answer of [found, stocked, unknown, unavailable, off, null])
			expect(after('My own name', true, answer)).toBe('My own name');
	});

	it('takes an untouched looked-up title away again for any other answer, or none yet', () => {
		for (const answer of [stocked, unknown, unavailable, off, null])
			expect(after('Abgestaubt! (Kosmos)', false, answer)).toBe('');
	});
});

describe('descriptionAfterAnswer', () => {
	const shown: DescriptionState = { text: D, suggestion: D };
	const emptied: DescriptionState = { text: '', suggestion: D };
	const after = (state: DescriptionState, answer: CodeAnswer | null) =>
		descriptionAfterAnswer(Object.freeze({ ...state }), answer);

	it('fills an empty field', () => {
		expect(after(NO_DESCRIPTION, withD)).toEqual(shown);
		expect(after({ text: '  ', suggestion: null }, withD)).toEqual(shown);
	});

	it("keeps the member's own words and remembers the suggestion", () => {
		expect(after({ text: 'Mein Text', suggestion: null }, withD)).toEqual({
			text: 'Mein Text',
			suggestion: D
		});
		expect(after({ text: 'Mein Text', suggestion: D }, withE)).toEqual({
			text: 'Mein Text',
			suggestion: E
		});
		expect(after({ text: `${D} Toll!`, suggestion: D }, null)).toEqual({
			text: `${D} Toll!`,
			suggestion: null
		});
	});

	it('changes nothing for the same suggestion again, an emptied field included', () => {
		expect(descriptionAfterAnswer(shown, withD)).toBe(shown);
		expect(descriptionAfterAnswer(emptied, withD)).toBe(emptied);
		expect(descriptionAfterAnswer(NO_DESCRIPTION, found)).toBe(NO_DESCRIPTION);
		expect(descriptionAfterAnswer(NO_DESCRIPTION, null)).toBe(NO_DESCRIPTION);
	});

	it('replaces an untouched or emptied suggestion when the code was corrected', () => {
		expect(after(shown, withE)).toEqual({ text: E, suggestion: E });
		expect(after(emptied, withE)).toEqual({ text: E, suggestion: E });
	});

	it('takes the old text away when the new code brings none', () => {
		for (const answer of [null, found, unknown, unavailable, off, stocked]) {
			expect(after(shown, answer)).toEqual({ text: '', suggestion: null });
		}
	});
});

describe('descriptionButton', () => {
	it('empties a field that holds text', () => {
		expect(descriptionButton({ text: D, suggestion: D })).toBe('clear');
		expect(descriptionButton({ text: 'Mein Text', suggestion: null })).toBe('clear');
	});

	it('brings the suggestion back into an empty field', () => {
		expect(descriptionButton({ text: '', suggestion: D })).toBe('restore');
		expect(descriptionButton({ text: '  ', suggestion: D })).toBe('restore');
	});

	it('offers nothing with neither text nor suggestion', () => {
		expect(descriptionButton(NO_DESCRIPTION)).toBe('none');
	});
});

describe('the picture slot', () => {
	const suggested: PictureState = { own: false, suggestion: PIC, dropped: false };
	const dropped: PictureState = { own: false, suggestion: PIC, dropped: true };
	const own: PictureState = { own: true, suggestion: PIC, dropped: false };

	it('takes a suggested picture from a found answer', () => {
		expect(pictureAfterAnswer(NO_PICTURE, withPic)).toEqual(suggested);
		expect(pictureAfterAnswer({ own: true, suggestion: null, dropped: false }, withPic)).toEqual(
			own
		);
	});

	it('changes nothing when no suggestion comes or the same one again', () => {
		expect(pictureAfterAnswer(NO_PICTURE, found)).toBe(NO_PICTURE);
		expect(pictureAfterAnswer(NO_PICTURE, null)).toBe(NO_PICTURE);
		expect(pictureAfterAnswer(dropped, withPic)).toBe(dropped);
	});

	it('forgets a dropped suggestion when the code brings another answer', () => {
		for (const answer of [null, found, unknown, unavailable, off, stocked]) {
			expect(pictureAfterAnswer(dropped, answer)).toEqual(NO_PICTURE);
		}
		expect(pictureAfterAnswer(dropped, { ...found, picture: `${PIC}B` })).toEqual({
			own: false,
			suggestion: `${PIC}B`,
			dropped: false
		});
	});

	it('shows the own picture before the suggestion, and a dropped one not at all', () => {
		expect(shownPicture(NO_PICTURE)).toBe('none');
		expect(shownPicture(suggested)).toBe('suggestion');
		expect(shownPicture(dropped)).toBe('none');
		expect(shownPicture(own)).toBe('own');
		expect(shownPicture({ ...own, dropped: true })).toBe('own');
	});

	it('drops and restores a suggestion on a tap, and removes an own picture first', () => {
		expect(tapSlot(Object.freeze({ ...suggested }))).toEqual(dropped);
		expect(tapSlot(Object.freeze({ ...dropped }))).toEqual(suggested);
		expect(tapSlot(Object.freeze({ ...own }))).toEqual(suggested);
		expect(tapSlot({ ...own, dropped: true })).toEqual(dropped);
		expect(tapSlot(NO_PICTURE)).toEqual(NO_PICTURE);
	});
});
