import type * as v from 'valibot';

// So a form action parses its command with the outbox's schema; not a parse, the result is still untrusted (docs/dev/04 §4.11.2).

/** A schema that is a wrapper (`optional`, `nullable`, …) around another one. */
interface Wrapper {
	readonly wrapped: v.GenericSchema;
}

/** What a value is at heart: the schema inside every `optional` / `nullable` around it. */
function innerType(schema: v.GenericSchema): string {
	let inner: v.GenericSchema = schema;
	while ('wrapped' in inner) inner = (inner as Wrapper).wrapped;
	return inner.type;
}

/** The text a field posted, or undefined when it is missing, empty or a file. */
function textOf(value: FormDataEntryValue | null): string | undefined {
	return typeof value === 'string' && value !== '' ? value : undefined;
}

/** Each read as the schema expects; left-out or empty fields are omitted so the schema's default applies. */
export function fromFormData(
	schema: { readonly entries: v.ObjectEntries },
	form: FormData
): Record<string, unknown> {
	const read: Record<string, unknown> = {};
	for (const [key, entry] of Object.entries(schema.entries)) {
		const type = innerType(entry);
		if (type === 'array') {
			read[key] = form.getAll(key).filter((value) => typeof value === 'string');
		} else if (type === 'boolean') {
			read[key] = form.has(key);
		} else {
			const text = textOf(form.get(key));
			if (text === undefined) continue;
			read[key] = type === 'number' ? Number(text) : text;
		}
	}
	return read;
}
