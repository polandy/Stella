// Beside the test database, so `bun run e2e:server` wipes both for a fresh run.
export const AUTH_STATE_PATH = 'data/e2e/auth-state.json';

// The same for the Christmas server, which `bun run e2e:server:christmas` wipes with its database.
export const CHRISTMAS_AUTH_STATE_PATH = 'data/e2e-christmas/auth-state.json';
