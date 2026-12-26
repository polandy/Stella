import { describe, expect, it } from 'bun:test';
import { CommandFailedError } from '../domain/commands/dispatch';
import {
	unexpectedErrorFields,
	isUnexpected,
	isUnplanned,
	requestIdFrom
} from './unexpected-error';

// Logged once at the edge with the request's id, which the member sees instead of the error (docs/dev/04 §4.4, docs/dev/08 §8.2 item 11).

describe('requestIdFrom', () => {
	const generate = () => 'generated';

	it('makes one up when the request brings none', () => {
		expect(requestIdFrom(null, generate)).toBe('generated');
		expect(requestIdFrom('', generate)).toBe('generated');
	});

	it('keeps the id a reverse proxy already gave the request, so both logs agree', () => {
		expect(requestIdFrom('3f2a-77b1.c:9_x', generate)).toBe('3f2a-77b1.c:9_x');
	});

	it('does not let a header write into the log: anything but a plain token is replaced', () => {
		expect(requestIdFrom('abc\n[request forged] 500', generate)).toBe('generated');
		expect(requestIdFrom('a b', generate)).toBe('generated');
		expect(requestIdFrom('x'.repeat(129), generate)).toBe('generated');
	});
});

describe('isUnexpected', () => {
	it('is a server failure, not a page that was simply not there', () => {
		expect(isUnexpected(500)).toBe(true);
		expect(isUnexpected(503)).toBe(true);
		expect(isUnexpected(404)).toBe(false);
		expect(isUnexpected(400)).toBe(false);
	});
});

describe('isUnplanned', () => {
	it('logs what our code threw and what SvelteKit failed at itself', () => {
		expect(isUnplanned('unknown', 500)).toBe(true);
		expect(isUnplanned('framework', 500)).toBe(true);
	});

	it('leaves a planned error(…), a validation answer and a missing page unlogged', () => {
		expect(isUnplanned('app', 500)).toBe(false);
		expect(isUnplanned('validation', 500)).toBe(false);
		expect(isUnplanned('framework', 404)).toBe(false);
	});
});

describe('unexpectedErrorFields', () => {
	const request = { requestId: 'r1', status: 500, method: 'POST', path: '/contacts/c1' };

	it('names the request, its answer and where it went', () => {
		expect(unexpectedErrorFields({ ...request, error: new Error('boom') })).toEqual({
			requestId: 'r1',
			status: 500,
			method: 'POST',
			path: '/contacts/c1'
		});
	});

	it('masks the calendar feed token in the path', () => {
		expect(
			unexpectedErrorFields({ ...request, path: '/cal/stellacal_abc.ics', error: new Error('x') })
				.path
		).toBe('/cal/***.ics');
	});

	it('masks an invitation or Immich media token in the path', () => {
		const path = (p: string) =>
			unexpectedErrorFields({ ...request, path: p, error: new Error('x') }).path;
		expect(path('/invite/abc')).toBe('/invite/***');
		expect(path('/invite/abc/__data.json')).toBe('/invite/***/__data.json');
		expect(path('/media/immich/abc')).toBe('/media/immich/***');
	});

	it('names the command a failed dispatch was applying', () => {
		const error = new CommandFailedError({ id: 'cmd1', type: 'note.add' }, new Error('disk full'));
		expect(unexpectedErrorFields({ ...request, error })).toEqual({
			requestId: 'r1',
			status: 500,
			method: 'POST',
			path: '/contacts/c1',
			command: 'note.add',
			commandId: 'cmd1'
		});
	});
});
