import { expect, test } from './test';
import { appReady, serviceWorkerControls, signIn } from './app';
import { barsOf, photoOf } from './barcode';

// Scanning without a connection (docs/dev/02 §2.25.17): the decoder was kept when the service worker was installed.

const CODE = '4002051741938';

test('a code is read without a connection, though the scanner was never opened before', async ({
	page,
	context
}) => {
	await signIn(page);
	await serviceWorkerControls(page);
	await page.goto('/gifts/stock?add');
	await appReady(page);
	const photo = await photoOf(page, barsOf(CODE));
	await context.setOffline(true);

	const form = page.getByTestId('stock-sheet');
	await form.getByTestId('stock-scan').click();
	await page.getByTestId('scan-picture').setInputFiles(photo);
	const card = page.getByTestId('scan-card');
	await expect(card).toContainText(CODE);
	await expect(card).toHaveAttribute('data-kind', 'later');
});
