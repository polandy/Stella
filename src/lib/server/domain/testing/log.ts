import type { Logger } from '../../log/logger';

/** A test that expects no error log: one fails it instead of passing unseen. */
export const unexpectedLog: Pick<Logger, 'error'> = {
	error: (msg, fields, cause) => {
		throw new Error(`unexpected error log: ${msg} ${JSON.stringify(fields)}`, { cause });
	}
};
