import { describe, expect, it } from 'bun:test';
import { closeNews, openAllNews, unseenNews, type WhatsNewDeps } from './whats-new';

// When a member's news counts as seen (docs/dev/09 §9.4); `running` is set, so an update is an assignment.

const section = (version: string) =>
	`## ${version}\n### en\n- **T ${version}.** S. \`everywhere\`\n### de\n- **T ${version}.** S. \`überall\`\n`;
const TEXT = `# What's new\nlanguages: en, de\nsince: 0.1.8\n\n${[
	section('0.1.12'),
	'## 0.1.11\nnothing visible: upkeep\n',
	section('0.1.10'),
	section('0.1.9')
].join('\n')}`;

function member(seen: string | null, running: string, whatsNew = TEXT) {
	const state = { seen, running, writes: 0 };
	const deps: WhatsNewDeps = {
		seen: {
			read: async (userId) => (userId === 'u1' ? state.seen : null),
			store: async (userId, version) => {
				expect(userId).toBe('u1');
				state.seen = version;
				state.writes++;
			}
		},
		build: () => ({ version: state.running, whatsNew })
	};
	const shown = async () => (await unseenNews(deps, 'u1')).map((r) => r.version);
	return { state, deps, shown };
}

describe('unseenNews', () => {
	it('shows nothing on first use and stores the running version', async () => {
		const { state, shown } = member(null, '0.1.10');
		expect(await shown()).toEqual([]);
		expect(state.seen).toBe('0.1.10');
	});

	it('shows an update again and again until it is closed', async () => {
		const { state, shown } = member('0.1.9', '0.1.10');
		expect(await shown()).toEqual(['0.1.10']);
		expect(await shown()).toEqual(['0.1.10']);
		expect(state).toMatchObject({ seen: '0.1.9', writes: 0 });
	});

	it('stores a release without points at once', async () => {
		const { state, shown } = member('0.1.10', '0.1.11');
		expect(await shown()).toEqual([]);
		expect(state.seen).toBe('0.1.11');
	});

	it('writes nothing when nothing is new', async () => {
		const { state, shown } = member('0.1.10', '0.1.10');
		expect(await shown()).toEqual([]);
		expect(state.writes).toBe(0);
	});

	it('shows nothing after a rollback, and nothing twice after the update back', async () => {
		const { state, shown } = member('0.1.10', '0.1.9');
		expect(await shown()).toEqual([]);
		state.running = '0.1.10';
		expect(await shown()).toEqual([]);
		expect(state).toMatchObject({ seen: '0.1.10', writes: 0 });
		state.running = '0.1.12';
		expect(await shown()).toEqual(['0.1.12']);
	});

	it('shows nothing from a file it cannot read', async () => {
		const { state, shown } = member('0.1.9', '0.1.10', 'broken');
		expect(await shown()).toEqual([]);
		expect(state.seen).toBe('0.1.10');
	});
});

describe('closeNews', () => {
	it('stores what the notice showed, which then does not come back', async () => {
		const { state, deps, shown } = member('0.1.9', '0.1.10');
		await closeNews(deps, 'u1', '0.1.10');
		expect(state.seen).toBe('0.1.10');
		expect(await shown()).toEqual([]);
	});

	it('keeps the news of an update that arrived while the notice stood', async () => {
		const { deps, state, shown } = member('0.1.9', '0.1.10');
		state.running = '0.1.12';
		await closeNews(deps, 'u1', '0.1.10');
		expect(await shown()).toEqual(['0.1.12']);
	});

	it('never stores a version above the running one, nor goes back', async () => {
		const ahead = member('0.1.9', '0.1.10');
		await closeNews(ahead.deps, 'u1', '9.9.9');
		expect(ahead.state.seen).toBe('0.1.10');

		const behind = member('0.1.12', '0.1.12');
		await closeNews(behind.deps, 'u1', '0.1.9');
		expect(behind.state).toMatchObject({ seen: '0.1.12', writes: 0 });
	});
});

describe('openAllNews', () => {
	it('lists every release up to the running one and counts as seen', async () => {
		const { state, deps } = member('0.1.9', '0.1.11');
		const { running, releases } = await openAllNews(deps, 'u1');
		expect(running).toBe('0.1.11');
		expect(releases.map((r) => r.version)).toEqual(['0.1.10', '0.1.9']);
		expect(state.seen).toBe('0.1.11');
	});

	it('is empty for a file it cannot read, and stays put after a rollback', async () => {
		const { state, deps } = member('0.1.12', '0.1.10', 'broken');
		expect(await openAllNews(deps, 'u1')).toEqual({ running: '0.1.10', releases: [] });
		expect(state.seen).toBe('0.1.12');
	});
});
