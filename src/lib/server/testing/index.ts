// SvelteKit edge test support (docs/dev/08 §8.5), apart from `domain/testing/` because it speaks SvelteKit; test files only, guarded by `domain/testing/testing.test.ts`.

export {
	answerOf,
	formOf,
	MEMBER,
	routeEvent,
	type EdgeAnswer,
	type FakeServices,
	type RouteEventInit
} from './route-event';
export { testConfig } from './test-config';
export { testDb } from './test-db';
