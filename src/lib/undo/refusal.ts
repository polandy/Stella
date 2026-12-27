/** The words of a refused action's failure data: a `...Error` key holding a text or `{ message }`. */
export function refusalMessage(data: unknown): string | null {
	if (typeof data !== 'object' || data === null) return null;
	for (const [key, value] of Object.entries(data)) {
		if (!key.endsWith('Error')) continue;
		if (typeof value === 'string') return value;
		if (typeof value === 'object' && value !== null && 'message' in value) {
			const { message } = value;
			if (typeof message === 'string') return message;
		}
	}
	return null;
}
