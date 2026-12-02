// Calls `onChange` on a theme change and returns the way to stop; a flip and back in one task is not reported.
export function watchTheme(onChange: () => void): () => void {
	const root = document.documentElement;
	const observer = new MutationObserver((records) => {
		if (records[0]?.oldValue !== root.getAttribute('data-theme')) onChange();
	});
	observer.observe(root, {
		attributes: true,
		attributeOldValue: true,
		attributeFilter: ['data-theme']
	});
	const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
	colorScheme.addEventListener('change', onChange);
	return () => {
		observer.disconnect();
		colorScheme.removeEventListener('change', onChange);
	};
}
