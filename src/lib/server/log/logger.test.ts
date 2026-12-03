import { describe, expect, it } from 'bun:test';
import { createLogger, type LogLevel } from './logger';

function capture(config: Parameters<typeof createLogger>[0]) {
	const lines: { level: LogLevel; line: string; cause?: unknown }[] = [];
	const logger = createLogger(config, {
		write: (level, line, cause) => lines.push({ level, line, cause })
	});
	return { logger, lines };
}

describe('createLogger', () => {
	it('writes JSON with level, message and request id, dropping undefined fields', () => {
		const { logger, lines } = capture({ format: 'json', level: 'info' });
		logger.info('request', { requestId: 'r-1', status: 200, note: undefined });
		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0].line)).toEqual({
			level: 'info',
			msg: 'request',
			requestId: 'r-1',
			status: 200
		});
	});

	it('writes text as [level] message key=value, quoting a value that holds a space', () => {
		const { logger, lines } = capture({ format: 'text', level: 'info' });
		logger.warn('slow', { requestId: 'r-2', path: '/a b', durationMs: 3.5 });
		expect(lines[0].line).toBe('[warn] slow requestId=r-2 path="/a b" durationMs=3.5');
	});

	it('keeps a value with a newline on one line', () => {
		const { logger, lines } = capture({ format: 'text', level: 'info' });
		logger.info('x', { path: 'a\nb' });
		expect(lines[0].line).toBe('[info] x path="a\\nb"');
	});

	it('drops what is below the configured level', () => {
		const { logger, lines } = capture({ format: 'text', level: 'warn' });
		logger.info('quiet');
		logger.warn('loud');
		logger.error('louder');
		expect(lines.map((l) => l.level)).toEqual(['warn', 'error']);
	});

	it('hands the cause of an error on beside the line', () => {
		const { logger, lines } = capture({ format: 'json', level: 'error' });
		const cause = new Error('boom');
		logger.error('failed', { requestId: 'r-3' }, cause);
		expect(lines[0].cause).toBe(cause);
	});
});
