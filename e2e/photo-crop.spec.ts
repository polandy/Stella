import { expect, test, type Locator, type Page } from './test';
import { addPerson, signIn } from './app';

// Cropping a new profile photo (docs/dev/02 §2.14) on a person of its own; a red/green/blue test card shows which part was kept.

type Rgb = [number, number, number];
const RED: Rgb = [238, 0, 0];
const GREEN: Rgb = [0, 170, 0];
const BLUE: Rgb = [0, 0, 238];

async function testCard(page: Page): Promise<Buffer> {
	const bytes = await page.evaluate(async () => {
		const canvas = document.createElement('canvas');
		canvas.width = 1200;
		canvas.height = 800;
		const ctx = canvas.getContext('2d')!;
		['#ee0000', '#00aa00', '#0000ee'].forEach((colour, third) => {
			ctx.fillStyle = colour;
			ctx.fillRect(third * 400, 0, 400, 800);
		});
		const blob = await new Promise<Blob>((resolve) =>
			canvas.toBlob((b) => resolve(b!), 'image/png')
		);
		return Array.from(new Uint8Array(await blob.arrayBuffer()));
	});
	return Buffer.from(bytes);
}

/** The colour of the worn avatar at a point given as fractions of its width and height. */
async function colourAt(avatar: Locator, x: number, y: number): Promise<Rgb> {
	return avatar.evaluate(
		async (img: HTMLImageElement, at) => {
			await img.decode();
			const canvas = document.createElement('canvas');
			canvas.width = img.naturalWidth;
			canvas.height = img.naturalHeight;
			const ctx = canvas.getContext('2d')!;
			ctx.drawImage(img, 0, 0);
			const [r, g, b] = ctx.getImageData(
				Math.floor(at.x * img.naturalWidth),
				Math.floor(at.y * img.naturalHeight),
				1,
				1
			).data;
			return [r, g, b] as [number, number, number];
		},
		{ x, y }
	);
}

/** JPEG re-encoding shifts a colour a little; the thirds are far enough apart to tell. */
function expectNear(actual: Rgb, expected: Rgb): void {
	actual.forEach((channel, i) => expect(Math.abs(channel - expected[i])).toBeLessThan(40));
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('keeps exactly the square chosen in the cropper', async ({ page }) => {
	await addPerson(page, 'Nina', 'Rahmen');
	const uploader = page.getByTestId('avatar-uploader');
	const cropper = page.getByTestId('photo-cropper');

	await uploader.locator('input[type=file]').setInputFiles({
		name: 'card.png',
		mimeType: 'image/png',
		buffer: await testCard(page)
	});
	const frame = cropper.getByRole('application', { name: 'Photo to frame' });
	await expect(cropper.getByRole('button', { name: 'Use photo' })).toBeEnabled();

	// At 1.5× (a 533px square) dragged fully right: 400px of red and 133px of green.
	await cropper.getByRole('slider', { name: 'Zoom' }).fill('1.5');
	// Hovering waits for the page's cross-fade to clear before the press.
	await frame.hover();
	const box = (await frame.boundingBox())!;
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 2, box.y + box.height / 2, { steps: 4 });
	await page.mouse.up();

	await cropper.getByRole('button', { name: 'Use photo' }).click();
	await expect(cropper).toBeHidden();

	const avatar = uploader.locator('img');
	await expect(avatar).toHaveAttribute('src', /\/media\//);
	expectNear(await colourAt(avatar, 0.05, 0.5), RED);
	expectNear(await colourAt(avatar, 0.7, 0.5), RED);
	expectNear(await colourAt(avatar, 0.8, 0.5), GREEN);
	expectNear(await colourAt(avatar, 0.95, 0.5), GREEN);
});

for (const { turn, top, bottom } of [
	{ turn: 'Rotate right', top: RED, bottom: BLUE },
	{ turn: 'Rotate left', top: BLUE, bottom: RED }
]) {
	test(`keeps the picture turned by ${turn.toLowerCase()}`, async ({ page }) => {
		await addPerson(page, 'Nils', turn === 'Rotate right' ? 'Rechts' : 'Links');
		const uploader = page.getByTestId('avatar-uploader');
		const cropper = page.getByTestId('photo-cropper');

		await uploader.locator('input[type=file]').setInputFiles({
			name: 'card.png',
			mimeType: 'image/png',
			buffer: await testCard(page)
		});
		await expect(cropper.getByRole('button', { name: 'Use photo' })).toBeEnabled();
		// A quarter turn stands the landscape card upright: its thirds now run top to bottom.
		await cropper.getByRole('button', { name: turn }).click();
		await cropper.getByRole('button', { name: 'Use photo' }).click();
		await expect(cropper).toBeHidden();

		const avatar = uploader.locator('img');
		await expect(avatar).toHaveAttribute('src', /\/media\//);
		expectNear(await colourAt(avatar, 0.5, 0.1), top);
		expectNear(await colourAt(avatar, 0.5, 0.5), GREEN);
		expectNear(await colourAt(avatar, 0.5, 0.9), bottom);
		// Reloaded, the stored picture keeps the turn — it is not a style on the page.
		await page.reload();
		expectNear(await colourAt(avatar, 0.5, 0.1), top);
		expectNear(await colourAt(avatar, 0.5, 0.9), bottom);
	});
}

test('uploads nothing when the cropper is cancelled', async ({ page }) => {
	await addPerson(page, 'Nico', 'Rahmen');
	const uploader = page.getByTestId('avatar-uploader');
	const cropper = page.getByTestId('photo-cropper');
	const avatar = uploader.locator('img');
	const card = { name: 'card.png', mimeType: 'image/png', buffer: await testCard(page) };

	await uploader.locator('input[type=file]').setInputFiles(card);
	await expect(cropper.getByRole('button', { name: 'Use photo' })).toBeEnabled();
	await page.keyboard.press('Escape');
	await expect(cropper).toBeHidden();
	await expect(avatar).toHaveCount(0);

	// The same picture reaches the upload again, so the check above could find an avatar and a cancel does not block.
	await uploader.locator('input[type=file]').setInputFiles(card);
	await cropper.getByRole('button', { name: 'Use photo' }).click();
	await expect(avatar).toHaveAttribute('src', /\/media\//);
});

test('frames a gallery photo, keeps it one photo, and starts from the remembered square', async ({
	page
}) => {
	await addPerson(page, 'Nora', 'Rahmen');
	await page.getByRole('button', { name: 'Add photos' }).click();
	const form = page.locator('#section-photos form');
	await form.locator('input[name=files]').setInputFiles({
		name: 'card.png',
		mimeType: 'image/png',
		buffer: await testCard(page)
	});
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	const photos = page.locator('#section-photos > header');
	await expect(photos).toContainText('1');

	await page.getByTestId('photo-grid').getByRole('button').first().click();
	const lightbox = page.getByTestId('photo-lightbox');
	await lightbox.getByRole('button', { name: 'Use as photo' }).click();
	const cropper = lightbox.getByTestId('photo-cropper');
	await expect(cropper.getByRole('button', { name: 'Use photo' })).toBeEnabled();
	// A framing is a square on the stored original, which a turn would not match.
	await expect(cropper.getByRole('button', { name: /^Rotate (left|right)$/ })).toHaveCount(0);

	// The same square as for a new photo: 1.5× and dragged to the picture's left edge.
	await cropper.getByRole('slider', { name: 'Zoom' }).fill('1.5');
	const frame = cropper.getByRole('application', { name: 'Photo to frame' });
	await frame.hover();
	const box = (await frame.boundingBox())!;
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 2, box.y + box.height / 2, { steps: 4 });
	await page.mouse.up();
	await cropper.getByRole('button', { name: 'Use photo' }).click();
	await expect(cropper).toBeHidden();

	const avatar = page.getByTestId('avatar-uploader').locator('img');
	await expect(avatar).toHaveAttribute('src', /\/media\//);
	expectNear(await colourAt(avatar, 0.05, 0.5), RED);
	expectNear(await colourAt(avatar, 0.7, 0.5), RED);
	expectNear(await colourAt(avatar, 0.8, 0.5), GREEN);
	expectNear(await colourAt(avatar, 0.95, 0.5), GREEN);

	// Still one photo in the gallery: the square is remembered on it, not added beside it.
	await expect(photos).toContainText('1');

	// Choosing again starts on the square chosen last time, not the centre.
	await lightbox.getByRole('button', { name: 'Change framing' }).click();
	await expect(cropper.getByRole('button', { name: 'Use photo' })).toBeEnabled();
	await expect(cropper.getByRole('slider', { name: 'Zoom' })).toHaveValue('1.5');

	// Escape leaves the cropper and only the cropper; the next one closes the photo.
	await page.keyboard.press('Escape');
	await expect(cropper).toBeHidden();
	await expect(lightbox).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(lightbox).toBeHidden();
});

/** The action answers `fail()` with HTTP 200, as SvelteKit does: only the answer says it failed. */
async function refuseAction(page: Page, action: string): Promise<void> {
	await page.route(
		(url) => url.search === `?/${action}`,
		(route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ type: 'failure', status: 401 })
			})
	);
}

test('says a new photo failed when the action refuses it with a plain 200', async ({ page }) => {
	await addPerson(page, 'Nadia', 'Rahmen');
	const uploader = page.getByTestId('avatar-uploader');
	const cropper = page.getByTestId('photo-cropper');
	await refuseAction(page, 'setAvatar');

	await uploader.locator('input[type=file]').setInputFiles({
		name: 'card.png',
		mimeType: 'image/png',
		buffer: await testCard(page)
	});
	await cropper.getByRole('button', { name: 'Use photo' }).click();

	await expect(uploader).toContainText('Could not upload the photo. Try a JPEG or PNG image.');
	await expect(uploader.locator('img')).toHaveCount(0);
});

test('says a framing failed when the action refuses it with a plain 200', async ({ page }) => {
	await addPerson(page, 'Noemi', 'Rahmen');
	await page.getByRole('button', { name: 'Add photos' }).click();
	const form = page.locator('#section-photos form');
	await form.locator('input[name=files]').setInputFiles({
		name: 'card.png',
		mimeType: 'image/png',
		buffer: await testCard(page)
	});
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.locator('#section-photos > header')).toContainText('1');
	await refuseAction(page, 'framePhotoAsAvatar');

	await page.getByTestId('photo-grid').getByRole('button').first().click();
	const lightbox = page.getByTestId('photo-lightbox');
	await lightbox.getByRole('button', { name: 'Use as photo' }).click();
	const cropper = lightbox.getByTestId('photo-cropper');
	await cropper.getByRole('button', { name: 'Use photo' }).click();

	await expect(lightbox).toContainText('Could not upload the photo. Try a JPEG or PNG image.');
	await expect(page.getByTestId('avatar-uploader').locator('img')).toHaveCount(0);
});
