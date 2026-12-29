import { expect, test, type Page } from './test';
import { appReady, signIn } from './app';
import { barsOf, photoOf } from './barcode';
import { LOOKUP_DELAY_MS } from '../src/lib/gifts/code-lookup';

// Scanning a code into *Add to stock* (docs/dev/02 §2.25.17): the shipped decoder under Stella's own
// policy reads a camera whose picture is drawn by the test, then a picked picture. A real camera is
// the owner's hand test.

const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1280, height: 800 } as const;
const DUSTED = { code: '4002051741938', title: 'Abgestaubt! (Kosmos)' };
/** Known to no other spec, so none counts on the box that gets it. */
const OTHER_CODE = '0012345678905';
const WRONG_DIGIT = '4002051741939';

type FakeCamera = { bars: string } | { refusal: string };
declare global {
	interface Window {
		cameraTracks: MediaStreamTrack[];
	}
}

/** Stands in for the device's camera: a drawn 640 × 480 picture, or a refusal. */
async function putCamera(page: Page, camera: FakeCamera): Promise<void> {
	await page.addInitScript((fake) => {
		window.cameraTracks = [];
		navigator.mediaDevices.getUserMedia = async () => {
			if ('refusal' in fake) throw new DOMException('refused by the test', fake.refusal);
			const canvas = document.createElement('canvas');
			canvas.width = 640;
			canvas.height = 480;
			const context = canvas.getContext('2d')!;
			const draw = () => {
				context.fillStyle = 'white';
				context.fillRect(0, 0, 640, 480);
				context.fillStyle = 'black';
				[...fake.bars].forEach((bar, at) => {
					if (bar === '1') context.fillRect(130 + at * 4, 180, 4, 120);
				});
				requestAnimationFrame(draw);
			};
			const stream = canvas.captureStream();
			draw();
			window.cameraTracks.push(...stream.getTracks());
			return stream;
		};
	}, camera);
}

const formOf = (page: Page) => page.getByTestId('stock-sheet');
const sheetOf = (page: Page) => page.getByTestId('scan-sheet');
const heightOf = async (page: Page, testId: string) =>
	(await page.getByTestId(testId).boundingBox())!.height;
const liveTracks = (page: Page) =>
	page.evaluate(() => window.cameraTracks.map((track) => track.readyState));

async function openScanner(page: Page): Promise<void> {
	await page.goto('/gifts/stock?add');
	await appReady(page);
	await formOf(page).getByTestId('stock-scan').click();
	await expect(sheetOf(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize(PHONE);
	await signIn(page);
});

test('the camera reads a barcode, closes and fills the form; no picture leaves the page', async ({
	page
}) => {
	await putCamera(page, { bars: barsOf(DUSTED.code) });
	await page.goto('/gifts/stock?add');
	await appReady(page);
	const origin = new URL(page.url()).origin;
	const elsewhere: string[] = [];
	page.on('request', (request) => {
		const isLocal = /^(blob|data):/.test(request.url());
		if (!isLocal && (request.method() !== 'GET' || new URL(request.url()).origin !== origin))
			elsewhere.push(`${request.method()} ${request.url()}`);
	});
	const decoder = page.waitForResponse((response) => response.url().endsWith('.wasm'));

	await formOf(page).getByTestId('stock-scan').click();
	expect((await decoder).ok()).toBe(true);
	await expect(sheetOf(page)).toHaveCount(0);
	const code = formOf(page).getByTestId('stock-code');
	await expect(code).toHaveValue(DUSTED.code);
	await expect(formOf(page).getByTestId('stock-title')).toHaveValue(DUSTED.title);
	await expect(formOf(page).getByTestId('stock-scan')).toBeFocused();
	expect(await liveTracks(page)).toEqual(['ended']);
	expect(elsewhere).toEqual([]);
});

test('without the camera the code is typed in the sheet, which keeps its size', async ({
	page
}) => {
	await putCamera(page, { refusal: 'NotAllowedError' });
	await openScanner(page);
	const sheet = sheetOf(page);
	await expect(sheet.getByTestId('scan-problem')).toContainText('Stella may not use the camera.');
	expect(await heightOf(page, 'scan-sheet')).toBe(720);
	expect(await heightOf(page, 'scan-problem')).toBe(200);
	expect(await heightOf(page, 'scan-result')).toBe(252);

	const typed = sheet.getByTestId('scan-code');
	await sheet.getByTestId('scan-look-up').click();
	await expect(sheet.getByTestId('scan-refused')).toHaveText(/^A product code has 8, 12 or 13/);
	await typed.fill(WRONG_DIGIT);
	await expect(sheet.getByTestId('scan-refused')).toHaveText('');
	await typed.press('Enter');
	await expect(sheet.getByTestId('scan-refused')).toHaveText(/^The last digit does not fit/);
	expect(await heightOf(page, 'scan-result')).toBe(252);

	await typed.fill(DUSTED.code);
	await sheet.getByTestId('scan-look-up').click();
	await expect(sheet).toHaveCount(0);
	await expect(formOf(page).getByTestId('stock-code')).toHaveValue(DUSTED.code);
	await expect(formOf(page).getByTestId('stock-title')).toHaveValue(DUSTED.title);
});

test('a picked picture is read on the device; one without a barcode says so', async ({ page }) => {
	await putCamera(page, { bars: '' });
	await openScanner(page);
	const sheet = sheetOf(page);
	await expect(sheet.getByTestId('scan-camera').locator('video')).toHaveJSProperty(
		'videoWidth',
		640
	);
	expect(await heightOf(page, 'scan-camera')).toBe(200);
	expect(await heightOf(page, 'scan-result')).toBe(252);

	await sheet.getByTestId('scan-picture').setInputFiles(await photoOf(page, ''));
	await expect(sheet.getByTestId('scan-picture-line')).toHaveText(
		'No barcode found in this picture.'
	);
	expect(await heightOf(page, 'scan-result')).toBe(252);
	expect(await liveTracks(page)).toEqual(['live']);

	await sheet.getByTestId('scan-picture').setInputFiles(await photoOf(page, barsOf(DUSTED.code)));
	await expect(sheet).toHaveCount(0);
	await expect(formOf(page).getByTestId('stock-code')).toHaveValue(DUSTED.code);
	expect(await liveTracks(page)).toEqual(['ended']);
});

test('typing instead leads to the form’s code field, and closing lets the camera go', async ({
	page
}) => {
	await page.setViewportSize(DESKTOP);
	await putCamera(page, { bars: '' });
	await openScanner(page);
	await expect.poll(() => liveTracks(page)).toEqual(['live']);
	expect(await heightOf(page, 'scan-sheet')).toBe(700);
	await sheetOf(page).getByTestId('scan-type').click();
	await expect(sheetOf(page)).toHaveCount(0);
	await expect(formOf(page).getByTestId('stock-code')).toBeFocused();
	expect(await liveTracks(page)).toEqual(['ended']);

	await formOf(page).getByTestId('stock-scan').click();
	await expect.poll(() => liveTracks(page)).toEqual(['ended', 'live']);
	await page.keyboard.press('Escape');
	await expect(sheetOf(page)).toHaveCount(0);
	await expect(formOf(page)).toBeVisible();
	await expect(formOf(page).getByTestId('stock-code')).toHaveValue('');
	expect(await liveTracks(page)).toEqual(['ended', 'ended']);
});

test('in the background the camera is let go, and it opens again with the page', async ({
	page
}) => {
	await putCamera(page, { bars: '' });
	await openScanner(page);
	await expect.poll(() => liveTracks(page)).toEqual(['live']);
	const turn = (hidden: boolean) =>
		page.evaluate((value) => {
			Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
			document.dispatchEvent(new Event('visibilitychange'));
		}, hidden);
	await turn(true);
	expect(await liveTracks(page)).toEqual(['ended']);
	await turn(false);
	await expect.poll(() => liveTracks(page)).toEqual(['ended', 'live']);
	await expect(sheetOf(page).getByTestId('scan-camera')).toBeVisible();
});

test('the changing form takes a scanned code and looks nothing up', async ({ page }) => {
	const title = `Scan box ${crypto.randomUUID()}`;
	await page.clock.install();
	await putCamera(page, { bars: barsOf(OTHER_CODE) });
	await page.goto('/gifts/stock?add');
	await appReady(page);
	await formOf(page).getByTestId('stock-title').fill(title);
	await formOf(page).getByTestId('stock-save').click();
	await expect(formOf(page)).toBeHidden();

	const lookups: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('/api/stock/lookup')) lookups.push(request.url());
	});
	const card = page.getByTestId('stock-item').filter({ hasText: title });
	await card.getByTestId('stock-item-edit').click();
	await formOf(page).getByTestId('stock-scan').click();
	await expect(formOf(page).getByTestId('stock-code')).toHaveValue(OTHER_CODE);
	await expect(formOf(page).getByTestId('stock-code-line')).toHaveText(
		'This item’s code. Changing it looks nothing up.'
	);
	await expect(formOf(page).getByTestId('stock-title')).toHaveValue(title);
	// Past the moment a new item would be looked up; the save then answers after any such request.
	await page.clock.runFor(LOOKUP_DELAY_MS);
	await formOf(page).getByTestId('stock-save').click();
	await expect(formOf(page)).toBeHidden();
	expect(lookups).toEqual([]);
	await card.getByTestId('stock-item-edit').click();
	await expect(formOf(page).getByTestId('stock-code')).toHaveValue(OTHER_CODE);
});

test('a decoder that does not load is said, and the next picture tries it again', async ({
	page
}) => {
	await putCamera(page, { bars: barsOf(DUSTED.code) });
	await page.route('**/*.wasm', (route) => route.abort());
	await openScanner(page);
	const sheet = sheetOf(page);
	await expect(sheet.getByTestId('scan-problem')).toContainText('The scanner could not be loaded.');
	expect(await liveTracks(page)).toEqual(['ended']);
	await expect(sheet.getByTestId('scan-code')).toBeVisible();

	await page.unroute('**/*.wasm');
	await sheet.getByTestId('scan-picture').setInputFiles(await photoOf(page, barsOf(DUSTED.code)));
	await expect(sheet).toHaveCount(0);
	await expect(formOf(page).getByTestId('stock-code')).toHaveValue(DUSTED.code);
});
