import { describe, expect, test } from 'bun:test';
import type { JsonCommand } from '../commands/commands';
import { saveKept, type Keepable, type SaveDeps } from './kept-save';
import type { KeptPhoto } from './outbox';
import type { Delivery } from './outbox-delivery';

const COMMAND: JsonCommand = {
	id: '01J00000000000000000000001',
	issuedAt: Date.parse('2050-06-15T12:00:00Z'),
	type: 'note.add',
	payload: { contactId: 'mira', body: 'Likes tea', visibility: 'shared', isPinned: false }
};
const PHOTO: KeptPhoto = {
	id: 'p1',
	image: new Blob(['i']),
	thumb: new Blob(['t']),
	width: 4,
	height: 3
};

/** A form and a browser that write down, in order, what they were told. */
function setUp(
	world: { reachable?: boolean; delivery?: Delivery },
	over: Partial<Keepable> = {},
	without: ('onQueued' | 'onRefused' | 'pending')[] = []
) {
	const log: unknown[] = [];
	const deps: SaveDeps = {
		reachable: () => world.reachable ?? true,
		outbox: {
			async add(command, photos, about) {
				log.push(['add', command.id, photos.map((p) => p.id), about]);
			},
			async submit(command, photos, about, onQueued) {
				log.push(['submit', command.id, photos.map((p) => p.id), about]);
				onQueued?.();
				if (!world.delivery) throw new Error('storage blocked');
				return world.delivery;
			}
		},
		showFailure: async (data) => void log.push(['failure', data]),
		showSaved: async () => void log.push('saved')
	};
	const keep: Keepable = {
		toCommand: () => COMMAND,
		about: 'Mira',
		errorKey: 'noteError',
		onQueued: () => void log.push('queued'),
		onRefused: (reason) => void log.push(['refused', reason]),
		onApplied: (result, command) => void log.push(['applied', result, command.id]),
		onKept: (command) => void log.push(['kept', command.id]),
		pending: { begin: () => void log.push('begin'), end: () => void log.push('end') },
		...over
	};
	for (const part of without) delete keep[part];
	const save = (data = new FormData()) => saveKept(keep, COMMAND, data, deps);
	return { log, save };
}

const submitted = ['submit', COMMAND.id, [], 'Mira'];

describe('a save out of reach', () => {
	test('is queued once the device holds it, then told as kept, and never counts as on its way', async () => {
		const { log, save } = setUp({ reachable: false });
		await save();
		expect(log).toEqual([['add', COMMAND.id, [], 'Mira'], 'queued', ['kept', COMMAND.id]]);
	});

	test('needs no onQueued', async () => {
		const { log, save } = setUp({ reachable: false }, {}, ['onQueued']);
		await save();
		expect(log).toEqual([
			['add', COMMAND.id, [], 'Mira'],
			['kept', COMMAND.id]
		]);
	});
});

describe('a save in reach', () => {
	test('applied: queued first, the page read again before the form hears the result', async () => {
		const { log, save } = setUp({ delivery: { status: 'applied', result: { id: 'n1' } } });
		await save();
		expect(log).toEqual([
			'begin',
			submitted,
			'queued',
			'saved',
			['applied', { id: 'n1' }, COMMAND.id],
			'end'
		]);
	});

	test('refused: the reason stands under the form’s error key before the form hears it', async () => {
		const { log, save } = setUp({ delivery: { status: 'refused', reason: 'Too long' } });
		await save();
		expect(log).toEqual([
			'begin',
			submitted,
			'queued',
			['failure', { noteError: 'Too long' }],
			['refused', 'Too long'],
			'end'
		]);
	});

	test('refused for some people: they are named beside the reason', async () => {
		const refusals = [{ targetId: 'mira', reason: 'Archived' }];
		const { log, save } = setUp(
			{ delivery: { status: 'refused', reason: 'Not all', refusals } },
			{},
			['onRefused']
		);
		await save();
		expect(log).toContainEqual(['failure', { noteError: 'Not all', refusals }]);
	});

	test('unanswered: told as kept, the page is not read again', async () => {
		const { log, save } = setUp({ delivery: { status: 'kept' } });
		await save();
		expect(log).toEqual(['begin', submitted, 'queued', ['kept', COMMAND.id], 'end']);
	});

	test('a failing outbox reaches the caller and ends the count', async () => {
		const { log, save } = setUp({});
		await expect(save()).rejects.toThrow('storage blocked');
		expect(log.at(-1)).toBe('end');
	});

	test('needs no pending sink', async () => {
		const { log, save } = setUp({ delivery: { status: 'kept' } }, {}, ['pending']);
		await save();
		expect(log).toEqual([submitted, 'queued', ['kept', COMMAND.id]]);
	});
});

describe('what goes with a save', () => {
	test('its photos, and who it is about as read off the form', async () => {
		const { log, save } = setUp(
			{ reachable: false },
			{ photos: async () => [PHOTO], about: (data) => String(data.get('who')) }
		);
		const data = new FormData();
		data.set('who', 'Jonas');
		await save(data);
		expect(log[0]).toEqual(['add', COMMAND.id, ['p1'], 'Jonas']);
	});

	test('photos that could not be processed: nothing is saved and nobody is told', async () => {
		const { log, save } = setUp(
			{ delivery: { status: 'kept' } },
			{ photos: () => Promise.resolve(null) }
		);
		await save();
		expect(log).toEqual([]);
	});
});
