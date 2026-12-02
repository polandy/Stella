import { defineEnvVars, type EnvVarConfig } from '@sveltejs/kit/env';
import { configKeys } from '#lib/server/config-schema.js';

// SvelteKit hands only declared variables to `$app/env/private`; `src/lib/server/config.ts` validates them together.
const passThrough: EnvVarConfig<string> = { schema: (value) => value };

export const variables = defineEnvVars(
	Object.fromEntries(configKeys.map((key) => [key, passThrough]))
);
