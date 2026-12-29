// Scanning a product code into the stock form (docs/dev/02 §2.25.17).

export const giftsStockScan = {
	'gifts.stock.scan.title': 'Scan a code',
	'gifts.stock.scan.hold': 'Hold the barcode inside the frame',
	'gifts.stock.scan.looking': 'Looking for a barcode …',
	'gifts.stock.scan.keptHere': 'No picture is saved or sent.',
	'gifts.stock.scan.typeIt': 'Type the code',
	'gifts.stock.scan.fromPicture': 'Read from a picture',
	'gifts.stock.scan.noCode': 'No barcode found in this picture.',
	'gifts.stock.scan.code': 'Code (EAN)',
	'gifts.stock.scan.lookUp': 'Look up',
	'gifts.stock.scan.denied': 'Stella may not use the camera.',
	'gifts.stock.scan.denied.hint': 'Allow it in the browser settings, or type the code.',
	'gifts.stock.scan.missing': 'This device has no camera.',
	'gifts.stock.scan.missing.hint': 'Type the code.',
	'gifts.stock.scan.busy': 'Another app is using the camera.',
	'gifts.stock.scan.busy.hint': 'Close it, or type the code.',
	'gifts.stock.scan.failed': 'The scanner could not be loaded.',
	'gifts.stock.scan.failed.hint': 'Type the code.',
	'gifts.stock.scan.addNext': 'Add to stock · keep scanning',
	'gifts.stock.scan.countNext': 'Count one more · keep scanning',
	'gifts.stock.scan.keepNext': 'Keep · keep scanning',
	'gifts.stock.scan.has': (p: { count: number; free: number; storedAt: string | null }) =>
		[`${p.count} bought`, `${p.free} free`, p.storedAt].filter(Boolean).join(' · '),
	'gifts.stock.scan.makes': (p: { count: number }) => `That makes ${p.count}.`,
	'gifts.stock.scan.unknown': 'Nothing is known about this code.',
	'gifts.stock.scan.name': 'What is it?',
	'gifts.stock.scan.nameLater': 'name to follow',
	'gifts.stock.scan.offline': 'No connection: Stella keeps the codes; look the names up later.',
	'gifts.stock.scan.recent': (p: { count: number; title: string }) =>
		`Just added · ${p.count} · last: ${p.title}`,
	'gifts.stock.scan.done': 'Done'
};

export type GiftsStockScanMessages = typeof giftsStockScan;
