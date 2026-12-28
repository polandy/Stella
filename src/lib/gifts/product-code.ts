// The product code a person typed or a scanner read, checked; pure.

/** A checked EAN-13 or EAN-8 (a UPC-A as EAN-13), or why there is none. */
export type ProductCodeReading =
	{ ok: true; code: string } | { ok: false; reason: 'empty' | 'shape' | 'checkDigit' };

/** The GS1 check digit of the digits before it. */
function checkDigit(body: string): number {
	const sum = [...body]
		.reverse()
		.reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
	return (10 - (sum % 10)) % 10;
}

/** Reads an EAN-13, EAN-8 or UPC-A, ignoring spaces and hyphens. */
export function readProductCode(raw: string | null | undefined): ProductCodeReading {
	const typed = (raw ?? '').replace(/[ -]/g, '');
	if (typed === '') return { ok: false, reason: 'empty' };
	if (!/^(\d{8}|\d{12}|\d{13})$/.test(typed)) return { ok: false, reason: 'shape' };
	if (checkDigit(typed.slice(0, -1)) !== Number(typed.slice(-1))) {
		return { ok: false, reason: 'checkDigit' };
	}
	return { ok: true, code: typed.length === 12 ? `0${typed}` : typed };
}
