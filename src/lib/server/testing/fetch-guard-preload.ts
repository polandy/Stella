import { afterEach } from 'bun:test';
import { createFetchGuard } from './fetch-guard';

// Preloaded by bunfig.toml, so it runs after every test's own clean-up (docs/dev/08 §8.4.2).
afterEach(createFetchGuard(globalThis));
