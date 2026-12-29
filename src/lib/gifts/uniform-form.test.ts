import { describe, expect, it } from 'bun:test';
import {
	UNIFORM_IDLE,
	answerUniform,
	backToOriginal,
	cancelUniform,
	startUniform,
	uniformRow,
	type UniformRow,
	type UniformState,
	uniformLine
} from './uniform-form';

const O = 'Lustiges Spiel für 2 bis 4 ab 6!';
const U = 'Würfelspiel · 2 bis 4 Spieler · ab 6 Jahren.';
const working: UniformState = { phase: 'working', sent: O, result: null, note: null };
const done: UniformState = { phase: 'done', sent: O, result: U, note: null };
const back: UniformState = { phase: 'idle', sent: O, result: U, note: 'restored' };
const on = { online: true, locked: false };
const row = (
	button: UniformRow['button'],
	disabled: boolean,
	note: UniformRow['note'],
	fromAssistant: boolean
): UniformRow => ({ button, disabled, note, fromAssistant });

describe('startUniform', () => {
	it('starts a call', () => {
		expect(startUniform(UNIFORM_IDLE, O)).toEqual({ state: working, text: O, call: true });
	});
	it('reuses the answer', () => {
		expect(startUniform(back, O)).toEqual({ state: done, text: U, call: false });
	});
	it('calls again for another text', () => {
		expect(startUniform(back, O + ' Neu.')).toEqual({
			state: { phase: 'working', sent: O + ' Neu.', result: null, note: null },
			text: O + ' Neu.',
			call: true
		});
	});
	it('returns new objects', () => {
		const before = { ...UNIFORM_IDLE };
		startUniform(UNIFORM_IDLE, O);
		expect(UNIFORM_IDLE).toEqual(before);
	});
});
describe('answerUniform', () => {
	it('takes the answer', () => {
		expect(answerUniform(working, O, { status: 'ok', text: U })).toEqual({ state: done, text: U });
	});
	it('never replaces a changed text', () => {
		expect(answerUniform(working, O + ' x', { status: 'ok', text: U })).toEqual({
			state: { ...UNIFORM_IDLE, note: 'changed' },
			text: O + ' x'
		});
	});
	it('keeps the text on a failure', () => {
		for (const status of ['unusable', 'unreachable', 'slow'] as const) {
			expect(answerUniform(working, O, { status })).toEqual({
				state: { ...UNIFORM_IDLE, note: status },
				text: O
			});
		}
	});
	it('says the text changed even when the call failed', () => {
		expect(answerUniform(working, O + ' x', { status: 'unreachable' })).toEqual({
			state: { ...UNIFORM_IDLE, note: 'changed' },
			text: O + ' x'
		});
	});
	it('says when nothing changed', () => {
		expect(answerUniform(working, O, { status: 'ok', text: O })).toEqual({
			state: { ...UNIFORM_IDLE, note: 'same' },
			text: O
		});
	});
	it('drops a late answer', () => {
		expect(cancelUniform(working)).toEqual(UNIFORM_IDLE);
		expect(answerUniform(UNIFORM_IDLE, O, { status: 'ok', text: U })).toEqual({
			state: UNIFORM_IDLE,
			text: O
		});
		expect(cancelUniform(done)).toEqual(done);
	});
});
describe('backToOriginal', () => {
	it('goes back to the original', () => {
		expect(backToOriginal(done, U)).toEqual({ state: back, text: O });
	});
	it('goes back after an edit too', () => {
		expect(backToOriginal(done, U + ' Schön.')).toEqual({ state: back, text: O });
	});
	it('does nothing while a call runs', () => {
		expect(backToOriginal(working, O)).toEqual({ state: working, text: O });
	});
	it('back without a result', () => {
		expect(backToOriginal(UNIFORM_IDLE, O)).toEqual({ state: UNIFORM_IDLE, text: O });
	});
});
describe('uniformRow', () => {
	it('shows the row', () => {
		expect(uniformRow(UNIFORM_IDLE, { text: O, ...on })).toEqual(
			row('uniform', false, null, false)
		);
		expect(uniformRow(UNIFORM_IDLE, { text: '  ', ...on })).toEqual(
			row('uniform', true, null, false)
		);
		expect(uniformRow(UNIFORM_IDLE, { text: O, online: false, locked: false })).toEqual(
			row('uniform', true, 'offline', false)
		);
		expect(uniformRow(UNIFORM_IDLE, { text: O, online: true, locked: true })).toEqual(
			row('uniform', true, null, false)
		);
		expect(uniformRow(working, { text: O, ...on })).toEqual(row('cancel', false, 'working', false));
		expect(uniformRow(done, { text: U, ...on })).toEqual(row('original', false, 'done', true));
		expect(uniformRow(done, { text: U + ' Schön.', ...on })).toEqual(
			row('original', false, 'done', false)
		);
		expect(uniformRow(back, { text: O, ...on })).toEqual(row('uniform', false, 'restored', false));
		expect(uniformRow({ ...UNIFORM_IDLE, note: 'slow' }, { text: O, ...on })).toEqual(
			row('uniform', false, 'slow', false)
		);
		expect(
			uniformRow({ ...UNIFORM_IDLE, note: 'slow' }, { text: O, online: false, locked: false })
		).toEqual(row('uniform', true, 'offline', false));
	});
});

describe('uniformLine', () => {
	it('says where the text goes at rest, and that it stays for the stand-in', () => {
		expect(uniformLine(null, 'nas.home.arpa')).toEqual({ note: 'goesTo', host: 'nas.home.arpa' });
		expect(uniformLine(null, 'demo')).toEqual({ note: 'staysHere' });
	});

	it('says the row’s own note whatever the host', () => {
		expect(uniformLine('slow', 'nas.home.arpa')).toEqual({ note: 'slow' });
		expect(uniformLine('offline', 'demo')).toEqual({ note: 'offline' });
	});

	it('is no row without an assistant', () => {
		expect(uniformLine(null, null)).toBeNull();
		expect(uniformLine('done', null)).toBeNull();
	});
});
