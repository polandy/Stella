/** The files just picked; the field is emptied, as a browser fires no change for the same pick again. */
export function takeFiles(field: { files: ArrayLike<File> | null; value: string }): File[] {
	const files = Array.from(field.files ?? []);
	field.value = '';
	return files;
}
