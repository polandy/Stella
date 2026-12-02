// Rasterises `generate.sh`'s SVGs into the manifest's PNGs inside the pinned Playwright image: plain Node, no Bun, no project imports.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const [, , planPath] = process.argv;
const plan = JSON.parse(await readFile(planPath, 'utf8'));

const browser = await chromium.launch();
try {
	for (const { svg, png, edge } of plan) {
		const page = await browser.newPage({
			viewport: { width: edge, height: edge },
			deviceScaleFactor: 1
		});
		// A file:// URL rather than setContent, so the SVG renders at its own size without body margins.
		await page.goto(`file://${svg}`);
		await writeFile(png, await page.screenshot({ omitBackground: false }));
		await page.close();
		console.log(`  ${png}`);
	}
} finally {
	await browser.close();
}
