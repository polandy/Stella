import { describe, expect, it } from 'bun:test';
import { accessLogFields } from './access-log';
import { formatLogLine } from '../log/logger';

const line = (r: Parameters<typeof accessLogFields>[0], format: 'json' | 'text' = 'json') =>
	formatLogLine(format, 'info', 'request', accessLogFields(r));

const request = {
	requestId: 'r-1',
	method: 'GET',
	url: 'https://stella.example/people/7?q=secret#frag',
	status: 200,
	durationMs: 12.3456
};

describe('accessLogFields', () => {
	it('is one JSON object with method, path, status, duration and request id', () => {
		const out = line(request);
		expect(out).not.toContain('\n');
		expect(JSON.parse(out)).toEqual({
			level: 'info',
			msg: 'request',
			requestId: 'r-1',
			method: 'GET',
			path: '/people/7',
			status: 200,
			durationMs: 12.3
		});
	});

	it('leaves the query string out of the log', () => {
		expect(line(request)).not.toContain('secret');
		expect(line(request, 'text')).not.toContain('secret');
	});

	it('keeps a path that would break a line as an escaped string', () => {
		const out = line({ ...request, url: 'https://stella.example/a%0Ab' });
		expect(out.split('\n')).toHaveLength(1);
		expect(JSON.parse(out).path).toBe('/a%0Ab');
	});

	it('masks the calendar feed token in the path', () => {
		const out = line({ ...request, url: 'https://stella.example/cal/cal_s3cr3t.ics' });
		expect(out).not.toContain('s3cr3t');
		expect(JSON.parse(out).path).toBe('/cal/***.ics');
	});

	it('leaves other paths under /cal and lookalikes alone', () => {
		const path = (url: string) => JSON.parse(line({ ...request, url })).path;
		expect(path('https://stella.example/cal/x/y.ics')).toBe('/cal/x/y.ics');
		expect(path('https://stella.example/calendar')).toBe('/calendar');
	});

	it('writes the text format as key=value pairs', () => {
		expect(line(request, 'text')).toBe(
			'[info] request requestId=r-1 method=GET path=/people/7 status=200 durationMs=12.3'
		);
	});
});
