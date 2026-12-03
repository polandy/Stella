// The logger port (docs/dev/07 §7.4): one line per event in the configured format, filtered by level, the request id a field of its own.

export const LOG_LEVELS = ['error', 'warn', 'info'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export type LogFormat = 'text' | 'json';

export type LogFields = { requestId?: string } & Record<string, string | number | undefined>;

export interface Logger {
	error(msg: string, fields?: LogFields, cause?: unknown): void;
	warn(msg: string, fields?: LogFields): void;
	info(msg: string, fields?: LogFields): void;
}

export interface LoggerOutput {
	/** Receives the finished line; the cause, if any, comes after it for the console to print with its stack. */
	write(level: LogLevel, line: string, cause?: unknown): void;
}

export interface LoggerConfig {
	format: LogFormat;
	level: LogLevel;
}

const rank = (level: LogLevel) => LOG_LEVELS.indexOf(level);

function present(fields: LogFields): [string, string | number][] {
	return Object.entries(fields).filter(
		(entry): entry is [string, string | number] => entry[1] !== undefined
	);
}

/** `[info] request requestId=… method=GET`; a value with a space or quote is JSON-quoted so one event stays one line. */
function textLine(level: LogLevel, msg: string, fields: LogFields): string {
	const rest = present(fields).map(([key, value]) =>
		typeof value === 'string' && /[\s"=]/.test(value)
			? `${key}=${JSON.stringify(value)}`
			: `${key}=${value}`
	);
	return [`[${level}]`, msg, ...rest].join(' ');
}

export function formatLogLine(
	format: LogFormat,
	level: LogLevel,
	msg: string,
	fields: LogFields = {}
): string {
	return format === 'json'
		? JSON.stringify({ level, msg, ...Object.fromEntries(present(fields)) })
		: textLine(level, msg, fields);
}

export function createLogger(config: LoggerConfig, output: LoggerOutput): Logger {
	const emit = (level: LogLevel, msg: string, fields?: LogFields, cause?: unknown) => {
		if (rank(level) > rank(config.level)) return;
		output.write(level, formatLogLine(config.format, level, msg, fields), cause);
	};
	return {
		error: (msg, fields, cause) => emit('error', msg, fields, cause),
		warn: (msg, fields) => emit('warn', msg, fields),
		info: (msg, fields) => emit('info', msg, fields)
	};
}

/** stdout for info, stderr for the rest, as the console does. */
export const consoleOutput: LoggerOutput = {
	write(level, line, cause) {
		if (level === 'info') console.log(line);
		else if (cause === undefined) console[level](line);
		else console[level](line, cause);
	}
};
