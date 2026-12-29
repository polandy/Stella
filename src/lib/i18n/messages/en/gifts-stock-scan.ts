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
	'gifts.stock.scan.failed.hint': 'Type the code.'
};

export type GiftsStockScanMessages = typeof giftsStockScan;
