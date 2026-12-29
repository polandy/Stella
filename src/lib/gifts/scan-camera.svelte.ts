// untested: browser wiring of scan-camera.ts; e2e/gift-stock-scan.spec.ts drives it
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import type { PrepareZXingModuleOptions, ReaderOptions } from 'zxing-wasm/reader';
import { fit } from '../media/renditions';
import { createScanCamera, type Decode, type ScanView } from './scan-camera';

// From Stella's own build; the package would ask a CDN. One object, so a loaded decoder is kept.
const MODULE: PrepareZXingModuleOptions = { overrides: { locateFile: () => wasmUrl } };
const READER: ReaderOptions = { formats: ['EAN13', 'EAN8', 'UPCA'] };
/** Under the canvas size iOS allows, and enough for a small code on a large photo. */
const PICTURE_EDGE = 4096;

async function loadDecoder(): Promise<Decode<ImageData>> {
	const zxing = await import('zxing-wasm/reader');
	try {
		await zxing.prepareZXingModule({ ...MODULE, fireImmediately: true });
	} catch (error) {
		// It would keep the failure and hand it out again.
		zxing.purgeZXingModule();
		throw error;
	}
	return async (pixels) => (await zxing.readBarcodes(pixels, READER)).map(({ text }) => text);
}

/** Draws on one canvas, as the camera asks several times a second. */
function pixelReader() {
	const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('Canvas is not available.');
	return (source: CanvasImageSource, width: number, height: number): ImageData => {
		context.canvas.width = width;
		context.canvas.height = height;
		context.drawImage(source, 0, 0, width, height);
		return context.getImageData(0, 0, width, height);
	};
}

/** One opening of the scan sheet. */
export class ScanCamera {
	view = $state.raw<ScanView<MediaStream>>({ camera: 'starting', picture: 'idle', stream: null });
	/** Where the stream is shown and its frames are read. */
	video: HTMLVideoElement | null = null;
	#scanner: ReturnType<typeof createScanCamera<MediaStream, ImageData, Blob>>;

	constructor(onCode: (code: string) => void, series: boolean) {
		const pixels = pixelReader();
		this.#scanner = createScanCamera<MediaStream, ImageData, Blob>(
			{
				scheduler: globalThis,
				now: () => performance.now(),
				openCamera: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
				loadDecoder,
				frame: () =>
					this.video && this.video.videoWidth > 0
						? pixels(this.video, this.video.videoWidth, this.video.videoHeight)
						: null,
				pixelsOf: async (picture) => {
					const bitmap = await createImageBitmap(picture);
					try {
						const { width, height } = fit(bitmap, PICTURE_EDGE);
						return pixels(bitmap, width, height);
					} finally {
						bitmap.close();
					}
				},
				report: (error) => console.error('Could not scan a code:', error)
			},
			(view) => (this.view = view),
			onCode,
			series
		);
	}

	start = () => this.#scanner.start();
	stop = () => this.#scanner.stop();
	hold = () => this.#scanner.hold();
	next = (code: string) => this.#scanner.next(code);
	readPicture = (picture: Blob) => this.#scanner.readPicture(picture);
	pageTurned = () => (document.hidden ? this.#scanner.pause() : this.#scanner.resume());
}
