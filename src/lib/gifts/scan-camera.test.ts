import { describe, expect, it } from 'bun:test';
import { canScan, createScanCamera, FRAME_MS, type ScanView } from './scan-camera';

const CODE = '4002051741938';
const OTHER = '4005556264469';
const WRONG_DIGIT = '4002051741939';

type Pixels = string[] | 'broken';
const named = (name: string) => Object.assign(new Error(name), { name });

/** A camera whose tracks tell when they stop. */
function camera() {
	const stopped: string[] = [];
	const track = (kind: string) => ({ stop: () => void stopped.push(kind) });
	return { stopped, getTracks: () => [track('first'), track('second')] };
}
type Camera = ReturnType<typeof camera>;

/** `frames` are the codes each frame shows, in order; a frame past them shows none. */
function harness(
	options: { frames?: (Pixels | null)[]; loads?: (Error | 'ok')[]; series?: boolean } = {}
) {
	const frames = [...(options.frames ?? [])];
	const loads = [...(options.loads ?? [])];
	const timers = new Map<number, { run: () => void; ms: number }>();
	const asked: MediaStreamConstraints[] = [];
	const opens: { resolve(stream: Camera): void; reject(error: unknown): void }[] = [];
	const views: ScanView<Camera>[] = [];
	const codes: string[] = [];
	const reports: unknown[] = [];
	let handle = 0;
	let now = 0;
	let looked = 0;
	const scanner = createScanCamera<Camera, Pixels, Pixels | Error>(
		{
			scheduler: {
				setTimeout: (run, ms) => (timers.set(++handle, { run, ms }), handle),
				clearTimeout: (id) => void timers.delete(id as number)
			},
			now: () => now,
			openCamera: (constraints) => {
				asked.push(constraints);
				return new Promise((resolve, reject) => opens.push({ resolve, reject }));
			},
			loadDecoder: async () => {
				const load = loads.shift() ?? 'ok';
				if (load !== 'ok') throw load;
				return async (pixels) => {
					if (pixels === 'broken') throw new Error('the decoder broke');
					return pixels;
				};
			},
			frame: () => {
				looked++;
				return frames.shift() ?? null;
			},
			pixelsOf: async (file) => {
				if (file instanceof Error) throw file;
				return file;
			},
			report: (error) => reports.push(error)
		},
		(view) => views.push(view),
		(code) => codes.push(code),
		options.series
	);
	const settle = async () => {
		for (let turn = 0; turn < 12; turn++) await Promise.resolve();
	};
	return {
		scanner,
		/** Moves the clock without running a timer. */
		wait: (ms: number) => void (now += ms),
		asked,
		opens,
		codes,
		reports,
		timers,
		settle,
		looked: () => looked,
		view: () => views.at(-1)!,
		/** Lets the next frame come. */
		tick: async () => {
			const [id, timer] = [...timers][0]!;
			timers.delete(id);
			now += timer.ms;
			timer.run();
			await settle();
		},
		/** Starts and lets the camera open. */
		opened: async () => {
			const stream = camera();
			scanner.start();
			opens.at(-1)!.resolve(stream);
			await settle();
			return stream;
		},
		refuse: async (error: unknown) => {
			opens.at(-1)!.reject(error);
			await settle();
		}
	};
}

describe('scanning with the camera', () => {
	it('gives a code read twice in a row once, and lets the camera go', async () => {
		const h = harness({ frames: [[CODE], [CODE], [CODE]] });
		h.scanner.start();
		expect(h.view()).toEqual({ camera: 'starting', picture: 'idle', stream: null });
		expect(h.asked).toEqual([{ video: { facingMode: 'environment' } }]);
		const stream = camera();
		h.opens[0]!.resolve(stream);
		await h.settle();
		expect(h.view()).toEqual({ camera: 'looking', picture: 'idle', stream });
		expect(h.codes).toEqual([]);
		expect([...h.timers.values()].map((timer) => timer.ms)).toEqual([FRAME_MS]);
		expect(FRAME_MS).toBe(150);

		await h.tick();
		expect(h.codes).toEqual([CODE]);
		expect(stream.stopped).toEqual(['first', 'second']);
		expect(h.timers.size).toBe(0);
		h.scanner.start();
		expect(h.asked).toHaveLength(1);
	});

	it('goes on over frames that show nothing, a wrong digit or a single odd read', async () => {
		const h = harness({ frames: [null, [], [WRONG_DIGIT], [WRONG_DIGIT], [OTHER], [CODE]] });
		await h.opened();
		for (let frame = 1; frame < 6; frame++) await h.tick();
		expect(h.looked()).toBe(6);
		expect(h.codes).toEqual([]);
		expect(h.view().camera).toBe('looking');
	});

	it('takes the first readable code of a frame, a UPC-A with its leading zero', async () => {
		const frame = [WRONG_DIGIT, '012345678905', CODE];
		const h = harness({ frames: [frame, frame] });
		await h.opened();
		await h.tick();
		expect(h.codes).toEqual(['0012345678905']);
	});

	it('starts once, however often it is asked', async () => {
		const h = harness();
		await h.opened();
		h.scanner.start();
		await h.settle();
		expect(h.asked).toHaveLength(1);
	});

	it('stops every track on close, and nothing is read any more', async () => {
		const h = harness({ frames: [[CODE], [CODE]] });
		const stream = await h.opened();
		h.scanner.stop();
		expect(stream.stopped).toEqual(['first', 'second']);
		expect(h.view().stream).toBeNull();
		expect(h.timers.size).toBe(0);
		h.scanner.resume();
		h.scanner.start();
		expect(h.asked).toHaveLength(1);
		expect(h.codes).toEqual([]);
	});

	it('lets go of a camera that opens after the close', async () => {
		const h = harness({ frames: [[CODE]] });
		h.scanner.start();
		h.scanner.stop();
		const late = camera();
		h.opens[0]!.resolve(late);
		await h.settle();
		expect(late.stopped).toEqual(['first', 'second']);
		expect(h.looked()).toBe(0);
	});

	it('drops a read that ends after the close', async () => {
		const h = harness({ frames: [[CODE], [CODE]] });
		await h.opened();
		const [timer] = [...h.timers.values()];
		timer!.run();
		h.scanner.stop();
		await h.settle();
		expect(h.looked()).toBe(2);
		expect(h.codes).toEqual([]);
		expect(h.timers.size).toBe(0);
	});

	it('stops while the page is hidden and opens the camera again after', async () => {
		const h = harness({ frames: [[CODE], [CODE], [CODE]] });
		const first = await h.opened();
		h.scanner.pause();
		expect(first.stopped).toEqual(['first', 'second']);
		expect(h.view()).toEqual({ camera: 'starting', picture: 'idle', stream: null });
		expect(h.timers.size).toBe(0);

		h.scanner.resume();
		const second = camera();
		h.opens[1]!.resolve(second);
		await h.settle();
		// The read before the pause does not count towards the two in a row.
		expect(h.codes).toEqual([]);
		await h.tick();
		expect(h.codes).toEqual([CODE]);
		expect(second.stopped).toEqual(['first', 'second']);
	});

	it('does not ask again for a refused camera when the page comes back', async () => {
		const h = harness();
		h.scanner.start();
		await h.refuse(named('NotAllowedError'));
		h.scanner.pause();
		h.scanner.resume();
		expect(h.asked).toHaveLength(1);
		expect(h.view().camera).toBe('denied');
	});
});

describe('a camera that fails', () => {
	for (const [name, state, reported] of [
		['NotAllowedError', 'denied', false],
		['SecurityError', 'denied', false],
		['NotFoundError', 'missing', false],
		['NotReadableError', 'busy', true],
		['AbortError', 'busy', true]
	] as const) {
		it(`says ${state} for a ${name}`, async () => {
			const h = harness();
			const error = named(name);
			h.scanner.start();
			await h.refuse(error);
			expect(h.view()).toEqual({ camera: state, picture: 'idle', stream: null });
			expect(h.asked).toHaveLength(1);
			expect(h.reports).toEqual(reported ? [error] : []);
		});
	}

	it('asks for any camera when there is none at the back, then says missing', async () => {
		const h = harness();
		h.scanner.start();
		// WebKit's is not an `Error`.
		await h.refuse({ name: 'OverconstrainedError' });
		expect(h.asked).toEqual([{ video: { facingMode: 'environment' } }, { video: true }]);
		expect(h.view().camera).toBe('starting');
		await h.refuse({ name: 'OverconstrainedError' });
		expect(h.view().camera).toBe('missing');
		expect(h.asked).toHaveLength(2);
	});

	it('says nothing when the refusal comes after the close', async () => {
		const h = harness();
		h.scanner.start();
		h.scanner.stop();
		await h.refuse(named('NotAllowedError'));
		expect(h.view().camera).toBe('starting');
	});

	it('lets the camera go when the decoder does not load', async () => {
		const failure = new Error('no wasm');
		const h = harness({ loads: [failure] });
		const stream = await h.opened();
		expect(h.view()).toEqual({ camera: 'failed', picture: 'idle', stream: null });
		expect(stream.stopped).toEqual(['first', 'second']);
		expect(h.looked()).toBe(0);
		expect(h.reports).toEqual([failure]);
	});

	it('stops at a decoder that breaks instead of trying every frame', async () => {
		const h = harness({ frames: ['broken'] });
		const stream = await h.opened();
		expect(h.view().camera).toBe('failed');
		expect(stream.stopped).toEqual(['first', 'second']);
		expect(h.timers.size).toBe(0);
		expect(h.reports).toEqual([new Error('the decoder broke')]);
	});
});

describe('reading a picked picture', () => {
	it('gives its code after one read and lets the camera go', async () => {
		const h = harness();
		const stream = await h.opened();
		const reading = h.scanner.readPicture([WRONG_DIGIT, CODE]);
		expect(h.view().picture).toBe('reading');
		await reading;
		expect(h.codes).toEqual([CODE]);
		expect(stream.stopped).toEqual(['first', 'second']);
	});

	it('says so when it holds no code, and the camera looks on', async () => {
		const h = harness();
		const stream = await h.opened();
		await h.scanner.readPicture([WRONG_DIGIT]);
		expect(h.view()).toEqual({ camera: 'looking', picture: 'noCode', stream });
		expect(h.codes).toEqual([]);
		expect(h.timers.size).toBe(1);
	});

	it('says the same for a file that is no picture', async () => {
		const h = harness();
		const unreadable = new Error('not an image');
		await h.scanner.readPicture(unreadable);
		expect(h.view().picture).toBe('noCode');
		expect(h.reports).toEqual([unreadable]);
	});

	it('works without a camera, and keeps saying why there is none', async () => {
		const h = harness();
		h.scanner.start();
		await h.refuse(named('NotAllowedError'));
		await h.scanner.readPicture([]);
		expect(h.view()).toEqual({ camera: 'denied', picture: 'noCode', stream: null });
		await h.scanner.readPicture([CODE]);
		expect(h.codes).toEqual([CODE]);
	});

	it('is read while the page is hidden behind the file picker', async () => {
		const h = harness();
		await h.opened();
		h.scanner.pause();
		await h.scanner.readPicture([CODE]);
		expect(h.codes).toEqual([CODE]);
		h.scanner.resume();
		expect(h.asked).toHaveLength(1);
	});

	it('says the scanner did not load, and a later pick tries again', async () => {
		const failure = new Error('no wasm');
		const h = harness({ loads: ['ok', failure] });
		const stream = await h.opened();
		await h.scanner.readPicture([CODE]);
		expect(h.view()).toEqual({ camera: 'failed', picture: 'idle', stream: null });
		expect(stream.stopped).toEqual(['first', 'second']);
		expect(h.reports).toEqual([failure]);
		await h.scanner.readPicture([CODE]);
		expect(h.codes).toEqual([CODE]);
	});

	it('gives nothing once closed, and only the latest pick counts', async () => {
		const closed = harness();
		const late = closed.scanner.readPicture([CODE]);
		closed.scanner.stop();
		await late;
		expect(closed.codes).toEqual([]);

		const h = harness();
		await Promise.all([h.scanner.readPicture([CODE]), h.scanner.readPicture([OTHER])]);
		expect(h.codes).toEqual([OTHER]);
	});
});

describe('scanning several in a row', () => {
	const same = (count: number) => Array.from({ length: count }, () => [CODE]);
	/** A camera that has taken `CODE` and waits for its card to close. */
	async function carded(more: (Pixels | null)[] = same(40)) {
		const h = harness({ series: true, frames: [...same(2), ...more] });
		const stream = await h.opened();
		await h.tick();
		return { h, stream };
	}

	it('keeps the camera open and reads no frame while a card is open', async () => {
		const { h, stream } = await carded();
		expect(h.codes).toEqual([CODE]);
		expect(stream.stopped).toEqual([]);
		expect(h.view()).toEqual({ camera: 'looking', picture: 'idle', stream });
		expect(h.timers.size).toBe(0);
		expect(h.looked()).toBe(2);
		await h.scanner.readPicture([OTHER]);
		expect(h.codes).toEqual([CODE]);
	});

	it('takes the same code again only once 3 seconds are over after the card closed', async () => {
		const { h } = await carded();
		h.wait(10_000);
		h.scanner.next(CODE);
		await h.settle();
		// Reads at 0, 150, … 2850 ms after the close.
		for (let frame = 1; frame < 20; frame++) await h.tick();
		expect(h.codes).toEqual([CODE]);
		await h.tick();
		expect(h.codes).toEqual([CODE]);
		await h.tick();
		expect(h.codes).toEqual([CODE, CODE]);
	});

	it('takes another code at once', async () => {
		const { h } = await carded([[OTHER], [OTHER]]);
		h.scanner.next(CODE);
		await h.settle();
		await h.tick();
		expect(h.codes).toEqual([CODE, OTHER]);
	});

	it('runs one loop however the card is closed', async () => {
		const { h } = await carded();
		h.scanner.next(CODE);
		h.scanner.next(CODE);
		await h.settle();
		expect(h.timers.size).toBe(1);
	});

	it('holds a code that was typed in, not read', async () => {
		const h = harness({ series: true, frames: same(10) });
		h.scanner.start();
		h.scanner.hold();
		h.opens[0]!.resolve(camera());
		await h.settle();
		expect(h.looked()).toBe(0);
		h.scanner.next(CODE);
		await h.settle();
		await h.tick();
		expect(h.codes).toEqual([]);
		expect(h.looked()).toBe(2);
	});

	it('still reads nothing after the page was hidden with a card open', async () => {
		const { h, stream } = await carded();
		h.scanner.pause();
		expect(stream.stopped).toEqual(['first', 'second']);
		h.scanner.resume();
		const again = camera();
		h.opens[1]!.resolve(again);
		await h.settle();
		expect(h.view().stream).toBe(again);
		expect(h.looked()).toBe(2);
		expect(h.timers.size).toBe(0);
	});

	it('keeps holding the last code when the page is hidden after its card closed', async () => {
		const { h } = await carded();
		h.scanner.next(CODE);
		await h.settle();
		h.scanner.pause();
		h.scanner.resume();
		h.opens[1]!.resolve(camera());
		await h.settle();
		await h.tick();
		await h.tick();
		expect(h.codes).toEqual([CODE]);
	});

	it('gives a picked picture’s code and stays open for the next', async () => {
		const h = harness({ series: true });
		const stream = await h.opened();
		await h.scanner.readPicture([CODE]);
		expect(h.codes).toEqual([CODE]);
		expect(h.view()).toEqual({ camera: 'looking', picture: 'idle', stream });
		expect(h.timers.size).toBe(0);
		h.scanner.next(CODE);
		await h.scanner.readPicture([CODE]);
		expect(h.codes).toEqual([CODE, CODE]);
	});
});

describe('canScan', () => {
	const mediaDevices = { getUserMedia: () => {} };
	it('needs a secure page and a browser that hands out cameras', () => {
		expect(canScan({ isSecureContext: true, navigator: { mediaDevices } })).toBe(true);
		expect(canScan({ isSecureContext: false, navigator: { mediaDevices } })).toBe(false);
		expect(canScan({ isSecureContext: true, navigator: {} })).toBe(false);
	});
});
