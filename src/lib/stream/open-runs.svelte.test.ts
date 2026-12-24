import { describe, expect, test } from 'bun:test';
import { OpenRuns } from './open-runs.svelte';

const runOf = (...ids: string[]) => ({ id: `run:${ids[0]}`, items: ids.map((id) => ({ id })) });

describe('runs restored after Back', () => {
	test('hiding one also forgets the row that is gone just then', () => {
		const left = new OpenRuns();
		left.toggle(runOf('c', 'b', 'a'));
		const back = new OpenRuns();
		back.restore(left.capture());
		expect(back.has(runOf('c', 'b', 'a'))).toBe(true);

		back.toggle(runOf('b', 'a', 'z'));

		expect(back.has(runOf('c', 'b', 'a', 'z'))).toBe(false);
	});
});
