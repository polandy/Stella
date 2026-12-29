// The barcode camera of the scan sheet (docs/dev/02 §2.25.17): what it does with a stream, a decoder and the time, all injected.

import type { Scheduler } from '../undo/pending-removals';
import { readProductCode } from './product-code';
import { heldFrom, nextScan, OPEN_GATE } from './scan-gate';

/** The pause between two frames. */
export const FRAME_MS = 150;

/** `failed` is the decoder, the others but the first two are the camera. */
export type CameraState = 'starting' | 'looking' | 'denied' | 'missing' | 'busy' | 'failed';
/** What became of the last picked picture; one with a code ends the scan. */
export type PictureState = 'idle' | 'reading' | 'noCode';

/** What the scan sheet shows. */
export interface ScanView<Stream> {
	camera: CameraState;
	picture: PictureState;
	/** The picture to show; null while there is none. */
	stream: Stream | null;
}

interface Tracks {
	getTracks(): { stop(): void }[];
}

/** The digits of every barcode in a picture. */
export type Decode<Pixels> = (pixels: Pixels) => Promise<string[]>;

/** The browser as the scanner needs it. */
export interface ScanCameraDeps<Stream extends Tracks, Pixels, Picture> {
	scheduler: Scheduler;
	now(): number;
	openCamera(constraints: MediaStreamConstraints): Promise<Stream>;
	/** Asked at every use, so one that failed to load is tried again. */
	loadDecoder(): Promise<Decode<Pixels>>;
	/** What the camera shows now; null before its first frame. */
	frame(): Pixels | null;
	pixelsOf(picture: Picture): Promise<Pixels>;
	report(error: unknown): void;
}

const NO_REAR_CAMERA = 'OverconstrainedError';

const REFUSALS: Readonly<Record<string, CameraState>> = {
	NotAllowedError: 'denied',
	SecurityError: 'denied',
	NotFoundError: 'missing',
	[NO_REAR_CAMERA]: 'missing'
};

/** WebKit's `OverconstrainedError` is no `Error`. */
const nameOf = (error: unknown): string =>
	typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : '';

function firstCode(texts: readonly string[]): string | null {
	for (const text of texts) {
		const reading = readProductCode(text);
		if (reading.ok) return reading.code;
	}
	return null;
}

/** Whether to offer scanning at all: a browser hands out a camera only to a secure page. */
export function canScan(env: {
	isSecureContext: boolean;
	navigator: { mediaDevices?: unknown };
}): boolean {
	return env.isSecureContext && env.navigator.mediaDevices !== undefined;
}

/** Tells `onView` what to show and `onCode` the code it reads. After one it is done for good, or with `series` rests until `next()`. */
export function createScanCamera<Stream extends Tracks, Pixels, Picture>(
	deps: ScanCameraDeps<Stream, Pixels, Picture>,
	onView: (view: ScanView<Stream>) => void,
	onCode: (code: string) => void,
	series = false
) {
	let view: ScanView<Stream> = { camera: 'starting', picture: 'idle', stream: null };
	let closed = false;
	let paused = false;
	let running = false;
	/** Counts starts and halts: whatever began under another number no longer counts. */
	let run = 0;
	let pick = 0;
	let gate = OPEN_GATE;
	let timer: unknown;
	/** A card is open: no frame is read. */
	let held = false;
	let decoder: Decode<Pixels> | null = null;
	/** Counts the frame loops, so a rested one never goes on beside its successor. */
	let loop = 0;

	function rest(): void {
		loop++;
		deps.scheduler.clearTimeout(timer);
	}

	const show = (change: Partial<ScanView<Stream>>) => onView((view = { ...view, ...change }));
	const letGo = (stream: Stream | null) => stream?.getTracks().forEach((track) => track.stop());

	function halt(camera: CameraState): void {
		run++;
		running = false;
		decoder = null;
		rest();
		letGo(view.stream);
		show({ camera, stream: null });
	}

	function stop(): void {
		if (closed) return;
		closed = true;
		halt(view.camera);
	}

	function hold(): void {
		held = true;
		pick++;
		rest();
		if (view.picture !== 'idle') show({ picture: 'idle' });
	}

	function take(code: string): void {
		if (series) hold();
		else stop();
		onCode(code);
	}

	function fail(error: unknown): void {
		deps.report(error);
		halt('failed');
	}

	async function openCamera(): Promise<Stream> {
		try {
			return await deps.openCamera({ video: { facingMode: 'environment' } });
		} catch (error) {
			if (nameOf(error) !== NO_REAR_CAMERA) throw error;
			return deps.openCamera({ video: true });
		}
	}

	async function look(decode: Decode<Pixels>, mine: number): Promise<void> {
		const frame = deps.frame();
		const texts = frame === null ? [] : await decode(frame);
		if (mine !== loop) return;
		const step = nextScan(gate, firstCode(texts), deps.now());
		gate = step.gate;
		if (step.taken !== null) return take(step.taken);
		timer = deps.scheduler.setTimeout(() => void lookOn(decode, mine), FRAME_MS);
	}

	async function lookOn(decode: Decode<Pixels>, mine: number): Promise<void> {
		try {
			await look(decode, mine);
		} catch (error) {
			if (mine === loop) fail(error);
		}
	}

	async function open(mine: number): Promise<void> {
		let stream: Stream;
		try {
			stream = await openCamera();
		} catch (error) {
			if (mine !== run) return;
			const refusal = REFUSALS[nameOf(error)];
			if (!refusal) deps.report(error);
			return halt(refusal ?? 'busy');
		}
		if (mine !== run) return letGo(stream);
		show({ camera: 'looking', stream });
		// Reads in a row do not outlast the camera; the code held does.
		gate = { ...gate, candidate: null, reads: 0 };
		let decode: Decode<Pixels>;
		try {
			decode = await deps.loadDecoder();
		} catch (error) {
			if (mine === run) fail(error);
			return;
		}
		if (mine !== run) return;
		decoder = decode;
		if (!held) await lookOn(decode, loop);
	}

	function start(): void {
		if (closed || running) return;
		running = true;
		show({ camera: 'starting' });
		void open(++run);
	}

	return {
		start,
		stop,
		/** A card opens for a code that was not read here. */
		hold,
		/** The card for `code` closed: reading goes on, `code` held off for a while. */
		next(code: string): void {
			held = false;
			gate = heldFrom(code, deps.now());
			rest();
			if (decoder) void lookOn(decoder, loop);
		},
		/** The page is hidden: the camera goes until `resume()`. */
		pause(): void {
			if (!running) return;
			paused = true;
			halt('starting');
		},
		resume(): void {
			if (!paused) return;
			paused = false;
			start();
		},
		async readPicture(picture: Picture): Promise<void> {
			if (held) return;
			const mine = ++pick;
			show({ picture: 'reading' });
			const counts = () => !closed && mine === pick;
			let decode: Decode<Pixels>;
			try {
				decode = await deps.loadDecoder();
			} catch (error) {
				if (!counts()) return;
				fail(error);
				return show({ picture: 'idle' });
			}
			let code: string | null = null;
			try {
				code = firstCode(await decode(await deps.pixelsOf(picture)));
			} catch (error) {
				deps.report(error);
			}
			if (!counts()) return;
			if (code !== null) return take(code);
			show({ picture: 'noCode' });
		}
	};
}
