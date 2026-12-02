/** The German genitive of a name: „Ninas“, but „Klaus’“, „Max’“, „Franz’“ after s, ß, x or z. */
export function genitive(name: string): string {
	return /[sßxz]$/i.test(name) ? `${name}’` : `${name}s`;
}
