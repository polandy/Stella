import { describe, expect, it } from 'bun:test';
import type { KeptPhoto } from '../pwa/outbox';
import { saveKept } from '../pwa/kept-save';
import { pictureAfterAnswer, tapSlot, type CodeAnswer } from './code-form';
import {
	keptPictures,
	pickTurns,
	pictureChange,
	pictureSlot,
	suggestedPictures
} from './stock-picture-pick';

const picked = {
	photo: {
		id: 'p1',
		image: new Blob(['i']),
		thumb: new Blob(['t']),
		width: 4,
		height: 3
	} satisfies KeptPhoto,
	parentId: 'for-1'
};

describe('the picture kept with a new item', () => {
	it('is the picked file', () => {
		expect(keptPictures(pictureSlot('any'), picked)).toEqual([picked.photo]);
	});

	it('is none when nothing was picked, or what was picked was taken away again', () => {
		expect(keptPictures(pictureSlot(null), null)).toEqual([]);
		expect(keptPictures(tapSlot(pictureSlot('any')), picked)).toEqual([]);
	});

	it('goes with the add onto the device while Stella is out of reach', async () => {
		const added: KeptPhoto[][] = [];
		await saveKept(
			{
				toCommand: () => null,
				about: 'Kite',
				errorKey: 'stockAddError',
				photos: async () => keptPictures(pictureSlot('any'), picked),
				onApplied: () => {},
				onKept: () => {}
			},
			{ id: 'c1', type: 'stock.photoRemove', payload: { stockItemId: 's1' }, issuedAt: 1 },
			new FormData(),
			{
				reachable: () => false,
				outbox: {
					add: async (_command, photos) => void added.push(photos),
					submit: async () => ({ status: 'kept' })
				},
				showFailure: async () => {},
				showSaved: async () => {}
			}
		);
		expect(added).toEqual([[picked.photo]]);
	});
});

describe('what saving an existing item does with its picture', () => {
	it('leaves an untouched slot alone, with and without a stored picture', () => {
		expect(pictureChange(pictureSlot(null), null, null)).toEqual({ kind: 'none' });
		expect(pictureChange(pictureSlot('ph1'), null, 'ph1')).toEqual({ kind: 'none' });
	});

	it('sends a picked file, over a stored picture or none', () => {
		const set = { kind: 'set' as const, ...picked };
		expect(pictureChange(pictureSlot('p1'), picked, null)).toEqual(set);
		expect(pictureChange(pictureSlot('ph1'), picked, 'ph1')).toEqual(set);
	});

	it('removes a stored picture that was taken away, also after another was picked', () => {
		const emptied = tapSlot(pictureSlot('ph1'));
		expect(pictureChange(emptied, null, 'ph1')).toEqual({ kind: 'remove' });
		expect(pictureChange(emptied, picked, 'ph1')).toEqual({ kind: 'remove' });
	});

	it('does nothing when a pick is taken away from an item that had none', () => {
		expect(pictureChange(tapSlot(pictureSlot('p1')), picked, null)).toEqual({ kind: 'none' });
	});
});

describe('a file still being shrunk', () => {
	it('lands only while it is the latest pick', () => {
		const turns = pickTurns();
		const first = turns.next()!;
		expect(first()).toBe(true);
		const second = turns.next()!;
		expect(first()).toBe(false);
		expect(second()).toBe(true);
	});

	it('never lands once the form is closed, and no new pick starts', () => {
		const turns = pickTurns();
		const pending = turns.next()!;
		turns.close();
		expect(pending()).toBe(false);
		expect(turns.next()).toBeNull();
	});
});

describe("the lookup's picture kept with a new item", () => {
	const answer: CodeAnswer = {
		status: 'found',
		title: 'Kite',
		source: 'demo',
		picture: 'data:image/jpeg;base64,AQID',
		description: null
	};
	const suggested = pictureAfterAnswer(pictureSlot(null), answer);
	const rendered = async (file: Blob) => ({ image: file, thumb: file, width: 4, height: 3 });
	const never = async () => {
		throw new Error('must not render');
	};

	it('is the decoded suggestion, processed like a picked file', async () => {
		const [photo, ...rest] = await suggestedPictures(suggested, 'p2', rendered);
		expect(rest).toEqual([]);
		expect(photo).toMatchObject({ id: 'p2', width: 4, height: 3 });
		expect(photo!.image.type).toBe('image/jpeg');
		expect([...new Uint8Array(await photo!.image.arrayBuffer())]).toEqual([1, 2, 3]);
	});

	it('is none when the suggestion was left out, an own picture stands, or nothing was suggested', async () => {
		for (const slot of [tapSlot(suggested), { ...suggested, own: true }, pictureSlot(null)])
			expect(await suggestedPictures(slot, 'p2', never)).toEqual([]);
	});

	it('is none, and does not stop the save, when it cannot be read', async () => {
		const logged: unknown[] = [];
		const report = (error: unknown) => logged.push(error);
		expect(await suggestedPictures(suggested, 'p2', never, report)).toEqual([]);
		const broken = { ...suggested, suggestion: 'data:image/jpeg;base64,%%%' };
		expect(await suggestedPictures(broken, 'p2', rendered, report)).toEqual([]);
		expect(logged).toHaveLength(2);
	});
});
