import { expect, test } from './test';
import { appReady, signIn } from './app';
import { barsOf, photoOf } from './barcode';

// Scanning without a connection (docs/dev/02 §2.25.17): the decoder was kept when the service worker was installed.

const CODE = '4002051741938';

test('a code is read without a connection, though the scanner was never opened before', async ({
	page,
	context
}) => {
	await signIn(page);
	await page.goto('/gifts/stock?add');
	await appReady(page);
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (navigator.serviceWorker.controller) return;
		await new Promise((resolve) =>
			navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })
		);
	});
	const photo = await photoOf(page, barsOf(CODE));
	await context.setOffline(true);

	const form = page.getByTestId('stock-sheet');
	await form.getByTestId('stock-scan').click();
	await page.getByTestId('scan-picture').setInputFiles(photo);
	await expect(page.getByTestId('scan-sheet')).toHaveCount(0);
	await expect(form.getByTestId('stock-code')).toHaveValue(CODE);
	await expect(form.getByTestId('stock-code-line')).toHaveText(/^No connection/);
});
