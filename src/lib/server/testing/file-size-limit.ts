/** Runs `script` in a child whose files end at a few dozen KB: a real cut-off write, as on a full disk. */
export function runWithFileSizeLimit(script: string): { exitCode: number; output: string } {
	const child = Bun.spawnSync(
		['sh', '-c', 'ulimit -f 64 && exec "$@"', 'sh', process.execPath, '-e', script],
		// Bun's own cache files must not meet the limit.
		{ env: { ...process.env, BUN_RUNTIME_TRANSPILER_CACHE_PATH: '0' } }
	);
	return { exitCode: child.exitCode, output: `${child.stdout}${child.stderr}`.trim() };
}
