/** Why the field holds what it holds after a rewrite. */
export type UniformNote = 'restored' | 'same' | 'changed' | 'unusable' | 'unreachable' | 'slow';
/** Where the description field is in the rewrite. */
export interface UniformState {
	phase: 'idle' | 'working' | 'done';
	sent: string | null;
	result: string | null;
	note: UniformNote | null;
}
/** The state before any rewrite, and after one that changed nothing. */
export const UNIFORM_IDLE: UniformState = { phase: 'idle', sent: null, result: null, note: null };
/** What the call came back with: the rewritten text, or why none came. */
export type UniformAnswer =
	{ status: 'ok'; text: string } | { status: 'unusable' | 'unreachable' | 'slow' };
/** The button under the field, the note beside it, and whose text the field holds. */
export interface UniformRow {
	button: 'uniform' | 'cancel' | 'original';
	disabled: boolean;
	note: UniformNote | 'working' | 'done' | 'offline' | null;
	fromAssistant: boolean;
}

/** The member taps "Use our form": the answer of before is used again, or a call starts. */
export function startUniform(
	state: UniformState,
	text: string
): { state: UniformState; text: string; call: boolean } {
	if (state.result !== null && state.sent === text) {
		const result = state.result;
		return { state: { phase: 'done', sent: text, result, note: null }, text: result, call: false };
	}
	return { state: { phase: 'working', sent: text, result: null, note: null }, text, call: true };
}

/** The call came back: the answer replaces the text, or the text stays as it is. */
export function answerUniform(
	state: UniformState,
	text: string,
	answer: UniformAnswer
): { state: UniformState; text: string } {
	if (state.phase !== 'working') return { state, text };
	if (text !== state.sent) return { state: { ...UNIFORM_IDLE, note: 'changed' }, text };
	if (answer.status !== 'ok') return { state: { ...UNIFORM_IDLE, note: answer.status }, text };
	if (answer.text === text) return { state: { ...UNIFORM_IDLE, note: 'same' }, text };
	const done: UniformState = { phase: 'done', sent: text, result: answer.text, note: null };
	return { state: done, text: answer.text };
}

/** The member cancels while the call runs; any other state is returned as it is. */
export function cancelUniform(state: UniformState): UniformState {
	return state.phase === 'working' ? UNIFORM_IDLE : state;
}

/** The member taps "Back to original": the sent text returns, noted as restored. */
export function backToOriginal(
	state: UniformState,
	text: string
): { state: UniformState; text: string } {
	if (state.phase === 'done' && state.sent !== null) {
		const sent = state.sent;
		return { state: { phase: 'idle', sent, result: state.result, note: 'restored' }, text: sent };
	}
	return { state, text };
}

/** The row the field shows now: button, disabled, note, and whose text it is. */
export function uniformRow(
	state: UniformState,
	field: { text: string; online: boolean; locked: boolean }
): UniformRow {
	if (state.phase === 'working') {
		return { button: 'cancel', disabled: false, note: 'working', fromAssistant: false };
	}
	if (state.phase === 'done') {
		const fromAssistant = field.text === state.result;
		return { button: 'original', disabled: false, note: 'done', fromAssistant };
	}
	return {
		button: 'uniform',
		disabled: field.locked || !field.online || field.text.trim() === '',
		note: field.online ? state.note : 'offline',
		fromAssistant: false
	};
}

/** The host the stock page names for the demo stand-in. */
export const UNIFORM_DEMO_HOST = 'demo';

/** What the row's note says; `goesTo` names the host the text is sent to. */
export type UniformLine =
	{ note: NonNullable<UniformRow['note']> | 'staysHere' } | { note: 'goesTo'; host: string };

/** The note beside the button; null without an assistant, where there is no row. */
export function uniformLine(note: UniformRow['note'], host: string | null): UniformLine | null {
	if (host === null) return null;
	if (note !== null) return { note };
	return host === UNIFORM_DEMO_HOST ? { note: 'staysHere' } : { note: 'goesTo', host };
}
