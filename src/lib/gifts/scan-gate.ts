// When a camera's read of a barcode counts; pure, the time is handed in.

/** Reads in a row before a code counts, so one misread frame does not. */
export const CONFIRM_READS = 2;

/** How long a taken code is ignored, so one box is not taken twice. */
export const HOLD_MS = 3000;

/** What the reads so far amount to. */
export interface ScanGate {
	candidate: string | null;
	reads: number;
	taken: string | null;
	takenAt: number;
}

/** A gate that has seen nothing. */
export const OPEN_GATE: ScanGate = { candidate: null, reads: 0, taken: null, takenAt: 0 };

/** The gate after one frame, and the code that frame made count, if any. */
export function nextScan(
	gate: ScanGate,
	read: string | null,
	now: number
): { gate: ScanGate; taken: string | null } {
	if (read === null || (read === gate.taken && now - gate.takenAt < HOLD_MS)) {
		return { gate: { ...gate, candidate: null, reads: 0 }, taken: null };
	}
	const reads = gate.candidate === read ? gate.reads + 1 : 1;
	if (reads >= CONFIRM_READS) return { gate: heldFrom(read, now), taken: read };
	return { gate: { ...gate, candidate: read, reads }, taken: null };
}

/** The gate to start with once a code's card was closed. */
export function heldFrom(code: string, now: number): ScanGate {
	return { candidate: null, reads: 0, taken: code, takenAt: now };
}
