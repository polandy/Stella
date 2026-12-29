import { expect, test, type Page } from './test';
import { appReady, shutStella, signIn, signInAsNina } from './app';
import { personIdOf, seedHousehold } from './seed';

// A stock item's small picture (docs/dev/02 §2.25.17): picked, replaced, removed, seen on the card
// and on a present taken from the stock, kept while it cannot be sent, and served to nobody who may
// not see the item. Names are the run's own.

const PHONE = { width: 390, height: 844 } as const;
const PHOTOS = '**/api/commands/photo';

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const cardOf = (page: Page, title: string) =>
	page.getByTestId('stock-item').filter({ hasText: title });
const thumbnailOf = (page: Page, title: string) =>
	cardOf(page, title).getByTestId('stock-item-picture').locator('img');

async function openStock(page: Page): Promise<void> {
	await page.goto('/gifts/stock');
	await appReady(page);
}

/** A 640 × 480 picture in one colour, made in the browser. */
async function pictureFile(page: Page, colour: string) {
	const url = await page.evaluate((fill) => {
		const canvas = document.createElement('canvas');
		canvas.width = 640;
		canvas.height = 480;
		const context = canvas.getContext('2d')!;
		context.fillStyle = fill;
		context.fillRect(0, 0, 640, 480);
		return canvas.toDataURL('image/png');
	}, colour);
	return {
		name: 'box.png',
		mimeType: 'image/png',
		buffer: Buffer.from(url.split(',')[1]!, 'base64')
	};
}

async function openForm(page: Page, title: string) {
	await page.getByTestId('stock-add-fab').click();
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	return sheet;
}

async function pick(page: Page, colour: string): Promise<void> {
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-picture-file').setInputFiles(await pictureFile(page, colour));
	await expect(sheet.getByTestId('stock-picture-line')).toHaveText('Your own picture');
}

test.describe('on a touch phone', () => {
	test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

	test('a picture is picked, shown, replaced, seen on the gift and removed', async ({ page }) => {
		await signIn(page);
		const letters = runLetters();
		const person = `Mia Bild${letters}`;
		const title = `Kite ${letters}`;
		await seedHousehold(page, [person]);
		await openStock(page);

		const sheet = await openForm(page, title);
		await expect(sheet.getByTestId('stock-picture-camera')).toHaveAttribute(
			'capture',
			'environment'
		);
		await expect(sheet.getByText('Photo', { exact: true })).toBeVisible();
		// Filled buttons are a finger high on a touch screen (docs/dev/05 §5.9).
		for (const name of ['Photo', 'Choose a picture']) {
			const button = sheet.locator('label').filter({ hasText: name });
			expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
		}
		await expect(sheet.getByTestId('stock-picture-empty')).toBeVisible();
		const row = sheet.getByTestId('stock-picture-row');
		const emptyHeight = (await row.boundingBox())!.height;
		await pick(page, '#d94f3d');
		expect((await row.boundingBox())!.height).toBe(emptyHeight);
		await sheet.getByTestId('stock-save').click();
		await expect(sheet).toBeHidden();

		const thumbnail = thumbnailOf(page, title);
		await expect(thumbnail).toHaveAttribute('src', /^\/media\/.+\?thumb$/);
		await expect(thumbnail).toHaveAttribute('alt', `Picture of ${title}`);
		const first = await thumbnail.getAttribute('src');
		expect((await page.request.get(first!)).status()).toBe(200);

		await cardOf(page, title).getByTestId('stock-item-picture').click();
		const lightbox = page.getByTestId('stock-picture-lightbox');
		await expect(lightbox.locator('img')).toHaveJSProperty('naturalWidth', 320);
		await lightbox.getByRole('button', { name: 'Close' }).click();
		await expect(lightbox).toHaveCount(0);

		await cardOf(page, title).getByTestId('stock-item-edit').click();
		await pick(page, '#3d6fd9');
		await sheet.getByRole('button', { name: 'Save' }).click();
		await expect(thumbnail).not.toHaveAttribute('src', first!);

		await cardOf(page, title).getByTestId('stock-item-assign').click();
		const assign = page.getByTestId('stock-assign-sheet');
		await assign.getByRole('combobox').fill(person);
		await assign.getByTestId('person-search-listbox').getByRole('option', { name: person }).click();
		await assign.getByRole('heading').click();
		await assign.getByRole('button', { name: 'Now', exact: true }).click();
		await assign.getByTestId('stock-assign-save').click();
		await expect(assign).toBeHidden();
		await page.goto(`/contacts/${personIdOf(person)}`);
		await appReady(page);
		await expect(page.locator('#section-gifts').getByTestId('gift-stock-picture')).toHaveAttribute(
			'src',
			/^\/media\/.+\?thumb$/
		);

		await openStock(page);
		await cardOf(page, title).getByTestId('stock-item-edit').click();
		await sheet.getByRole('button', { name: 'Remove the picture' }).click();
		await expect(sheet.getByTestId('stock-picture-empty')).toBeVisible();
		await sheet.getByRole('button', { name: 'Save' }).click();
		await expect(sheet).toBeHidden();
		await expect(cardOf(page, title).getByTestId('stock-item-picture')).toHaveCount(0);
		await page.reload();
		await appReady(page);
		await expect(cardOf(page, title)).toHaveCount(1);
		await expect(cardOf(page, title).getByTestId('stock-item-picture')).toHaveCount(0);
	});
});

test.describe('without a touch screen', () => {
	test.use({ viewport: PHONE });

	test('a file that is no picture is refused in the row, and the item saves without one', async ({
		page
	}) => {
		await signIn(page);
		const title = `Puzzle ${runLetters()}`;
		await openStock(page);
		const sheet = await openForm(page, title);
		await expect(sheet.getByText('Choose a picture')).toBeVisible();
		await expect(sheet.getByText('Photo', { exact: true })).toBeHidden();
		await sheet.getByTestId('stock-picture-file').setInputFiles({
			name: 'broken.png',
			mimeType: 'image/png',
			buffer: Buffer.from('not a picture')
		});
		await expect(sheet.getByRole('alert')).toHaveText(
			'This picture cannot be used. Try another one.'
		);
		await expect(sheet.getByTestId('stock-picture-empty')).toBeVisible();
		await sheet.getByTestId('stock-save').click();
		await expect(cardOf(page, title)).toHaveCount(1);
		await expect(cardOf(page, title).getByTestId('stock-item-picture')).toHaveCount(0);

		// What was there stays when the next file cannot be read.
		await cardOf(page, title).getByTestId('stock-item-edit').click();
		await pick(page, '#3da35d');
		await sheet.getByTestId('stock-picture-file').setInputFiles({
			name: 'broken.png',
			mimeType: 'image/png',
			buffer: Buffer.from('not a picture')
		});
		await expect(sheet.getByRole('alert')).toBeVisible();
		await expect(sheet.getByTestId('stock-picture-remove')).toBeVisible();
	});

	test('a new item kept on the device takes its picture along', async ({ page }) => {
		await signIn(page);
		const title = `Ball ${runLetters()}`;
		await openStock(page);
		await shutStella(page);
		const sheet = await openForm(page, title);
		await pick(page, '#3da35d');
		await sheet.getByTestId('stock-save').click();
		await expect(page.getByTestId('kept-stock')).toContainText(title);

		await page.unroute('**/api/commands');
		await page.reload();
		await appReady(page);
		await expect(thumbnailOf(page, title)).toBeVisible();
		await expect(page.getByTestId('kept-stock')).toHaveCount(0);
	});

	test('a picture that cannot be sent waits, and the item is saved either way', async ({
		page
	}) => {
		await signIn(page);
		const title = `Drum ${runLetters()}`;
		await openStock(page);
		const sheet = await openForm(page, title);
		await sheet.getByTestId('stock-save').click();
		await expect(cardOf(page, title)).toHaveCount(1);

		await page.route(PHOTOS, (route) => route.abort());
		await cardOf(page, title).getByTestId('stock-item-edit').click();
		await pick(page, '#8a4fd9');
		await sheet.getByRole('button', { name: 'Save' }).click();
		await expect(sheet).toBeHidden();
		await expect(page.getByTestId('kept-stock')).toContainText(title);
		await expect(cardOf(page, title)).toHaveCount(1);

		// Home's panel lists the waiting picture too.
		await page.goto('/');
		await appReady(page);
		const waiting = page.getByTestId('outbox').locator('article').filter({ hasText: title });
		await expect(waiting).toContainText('into the gift stock');

		await page.unroute(PHOTOS);
		await openStock(page);
		await expect(thumbnailOf(page, title)).toBeVisible();
		await expect(page.getByTestId('kept-stock')).toHaveCount(0);
	});
});

test('another member is served a shared picture and not a private one', async ({
	page,
	browser
}) => {
	await page.setViewportSize(PHONE);
	await signIn(page);
	const letters = runLetters();
	const title = `Secret ${letters}`;
	const open = `Open ${letters}`;
	await openStock(page);
	let sheet = await openForm(page, open);
	await pick(page, '#dddddd');
	await sheet.getByTestId('stock-save').click();
	const shared = await thumbnailOf(page, open).getAttribute('src');

	sheet = await openForm(page, title);
	await sheet.getByTestId('stock-private').check();
	await pick(page, '#222222');
	await sheet.getByTestId('stock-save').click();
	const address = await thumbnailOf(page, title).getAttribute('src');
	expect((await page.request.get(address!)).status()).toBe(200);

	const nina = await signInAsNina(browser);
	try {
		expect((await nina.request.get(shared!)).status()).toBe(200);
		expect((await nina.request.get(address!)).status()).toBe(404);
	} finally {
		await nina.context().close();
	}
});
