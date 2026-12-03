import { getConfig } from '../config';
import { consoleOutput, createLogger, type Logger } from './logger';

// The process's one logger, in the configured format and level; lazy like the config it reads.
let logger: Logger | null = null;

export function getLogger(): Logger {
	if (!logger) {
		const { logFormat, logLevel } = getConfig();
		logger = createLogger({ format: logFormat, level: logLevel }, consoleOutput);
	}
	return logger;
}
