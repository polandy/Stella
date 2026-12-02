import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { CSP_DIRECTIVES } from './src/lib/server/http/csp.ts';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// The built server runs under Bun (`bun ./build/index.js`) for bun:sqlite.
			adapter: adapter(),
			// Nonces, not hashes: every page is rendered per request (docs/dev/04 §4.7).
			csp: { mode: 'nonce', directives: CSP_DIRECTIVES }
		})
	]
});
