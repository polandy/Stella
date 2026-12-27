import { expect, test, type Page } from './test';
import { signIn } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';

// API tokens, the import API and the MCP endpoint (docs/dev/02 §2.16.1, §2.28.10); every refusal is paired with the same thing succeeding first, and each case names its token after itself.

const UNAUTHORIZED = 401;
const OK = 200;
const UNPROCESSABLE = 422;
const FORBIDDEN = 403;

type Access = 'Only read' | 'Read and write';

/** Makes a token on the settings page with that access and returns the secret it shows. */
async function createToken(
	page: Page,
	name: string,
	access: Access = 'Read and write'
): Promise<string> {
	await page.goto('/settings');
	await page.getByRole('link', { name: /API tokens/ }).click();
	await page.getByLabel('What is it for?').fill(name);
	await page.getByRole('radio', { name: new RegExp(`^${access}`) }).check();
	await page.getByRole('button', { name: 'Create token' }).click();
	const token = (await page.getByTestId('new-token').locator('code').first().textContent()) ?? '';
	expect(token).toMatch(/^stella_[0-9a-f]{48}$/);
	return token;
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

test('a token is shown once, signs the API in, and stops the moment it is revoked', async ({
	page
}) => {
	await signIn(page);
	const name = 'Okafor revoke check';
	const token = await createToken(page, name);
	const row = page.getByTestId('api-tokens').getByRole('listitem').filter({ hasText: name });
	await expect(row).toContainText('never used');

	expect((await page.request.get('/api/v1/circles', { headers: bearer(token) })).status()).toBe(OK);
	// The page is signed in by its cookie; the API still refuses a request carrying only that.
	expect((await page.request.get('/api/v1/circles')).status()).toBe(UNAUTHORIZED);

	await page.reload();
	await expect(row).toContainText('last used');
	await expect(page.getByTestId('new-token')).toHaveCount(0);

	await page.getByRole('button', { name: `Revoke “${name}”` }).click();
	await expect(page.getByText('Token revoked.')).toBeVisible();
	await expect(row).toHaveCount(0);
	expect((await page.request.get('/api/v1/circles', { headers: bearer(token) })).status()).toBe(
		UNAUTHORIZED
	);
});

test('people sent through the import API get a page and a circle', async ({ page }) => {
	await signIn(page);
	const token = await createToken(page, 'Okafor import check');
	const document = {
		source: 'e2e-okafor',
		people: [
			{ ref: 'zuri', firstName: 'Zuri', lastName: 'Okafor', birthDate: '2019-04-02' },
			{
				ref: 'ada',
				firstName: 'Ada',
				lastName: 'Okafor',
				fields: [{ kind: 'phone', value: '+41 79 555 01 02' }]
			}
		],
		relationships: [{ from: 'ada', to: 'zuri', type: 'parent_child' }],
		circles: [
			{
				ref: 'kg',
				name: 'Okafor Kindergarten',
				kind: 'class',
				members: [
					{ person: 'zuri', role: 'Child' },
					{ person: 'ada', role: 'Parent' }
				]
			}
		]
	};

	const dryRun = await page.request.post('/api/v1/import?dryRun=true', {
		headers: bearer(token),
		data: document
	});
	expect(await dryRun.json()).toMatchObject({ dryRun: true, added: { people: 2, circles: 1 } });

	const imported = await page.request.post('/api/v1/import', {
		headers: bearer(token),
		data: document
	});
	const answer = await imported.json();
	expect(answer).toMatchObject({
		dryRun: false,
		added: { people: 2, relationships: 1, memberships: 2 }
	});
	const zuri = answer.people.find((p: { ref: string }) => p.ref === 'zuri');

	await page.goto(`/contacts/${zuri.id}`);
	await expect(page.getByRole('heading', { name: 'Zuri Okafor' })).toBeVisible();
	await expect(page.getByText('Okafor Kindergarten').first()).toBeVisible();
	// The link, as the person page's own list of entered relationships reads it.
	await expect(
		page.getByTestId('relationship-list').locator('li').filter({ hasText: 'Ada Okafor' })
	).toContainText(/Parent|Mother|Father/);

	const again = await page.request.post('/api/v1/import', {
		headers: bearer(token),
		data: document
	});
	expect(await again.json()).toMatchObject({
		added: { people: 0, relationships: 0, circles: 0, memberships: 0 }
	});
});

test('the import API adds what a person already in Stella lacks, and only once', async ({
	page
}) => {
	await signIn(page);
	const token = await createToken(page, 'Okafor completion check');
	// Kemi enters the household first, from an earlier list, with only a phone number.
	const earlier = await page.request.post('/api/v1/import', {
		headers: bearer(token),
		data: {
			source: 'e2e-okafor-earlier',
			people: [
				{
					ref: 'kemi',
					firstName: 'Kemi',
					lastName: 'Okafor',
					fields: [{ kind: 'phone', value: '+41 79 555 03 04' }]
				}
			]
		}
	});
	const kemiId: string = (await earlier.json()).people[0].id;

	// A later list knows her too: the same phone, spelled differently, and an address.
	const address = 'Okaforweg 7, 3007 Bern';
	const document = {
		source: 'e2e-okafor-class-list',
		people: [
			{
				ref: 'kemi',
				existingId: kemiId,
				fields: [
					{ kind: 'phone', value: '+41  79 555 03 04 ' },
					{ kind: 'address', value: address }
				]
			}
		]
	};
	const kemiIn = (answer: { people: { ref: string }[] }) =>
		answer.people.find((p) => p.ref === 'kemi');

	const dryRun = await (
		await page.request.post('/api/v1/import?dryRun=true', {
			headers: bearer(token),
			data: document
		})
	).json();
	expect(dryRun).toMatchObject({ dryRun: true, added: { people: 0, fields: 1 } });
	expect(kemiIn(dryRun)).toMatchObject({ id: kemiId, status: 'existing', fieldsAdded: 1 });

	// The dry run wrote nothing: her page has no address yet.
	await page.goto(`/contacts/${kemiId}`);
	await expect(page.getByRole('heading', { name: 'Kemi Okafor' })).toBeVisible();
	await expect(page.getByText(address)).toHaveCount(0);

	const imported = await (
		await page.request.post('/api/v1/import', { headers: bearer(token), data: document })
	).json();
	expect(imported).toMatchObject({ dryRun: false, added: { people: 0, fields: 1 } });
	expect(kemiIn(imported)).toMatchObject({ fieldsAdded: 1 });

	await page.reload();
	await expect(page.getByText(address)).toBeVisible();
	await expect(page.getByText('+41 79 555 03 04')).toHaveCount(1);

	const again = await (
		await page.request.post('/api/v1/import', { headers: bearer(token), data: document })
	).json();
	expect(again).toMatchObject({ added: { fields: 0 }, alreadyThere: { fields: 2 } });
	expect(kemiIn(again)).toMatchObject({ fieldsAdded: 0 });
});

test('the import API renames circles already in Stella and nests them, never in a loop', async ({
	page
}) => {
	await signIn(page);
	const token = await createToken(page, 'Okafor circles check');
	const send = async (data: object, dryRun = false) =>
		page.request.post(`/api/v1/import${dryRun ? '?dryRun=true' : ''}`, {
			headers: bearer(token),
			data
		});
	// No name here contains `kl`: circles-browse.spec.ts counts what that query leaves.
	const earlier = await (
		await send({
			source: 'e2e-okafor-years',
			circles: [
				{ ref: 'class', name: 'Okafor Year One', kind: 'school' },
				{ ref: 'kg', name: 'Okafor Kindergarten 2023', kind: 'class' }
			]
		})
	).json();
	const idOf = (ref: string): string =>
		earlier.circles.find((c: { ref: string }) => c.ref === ref).id;
	const classId = idOf('class');

	// Later, one script puts the career in order: a school circle, both years inside it.
	const career = {
		source: 'e2e-okafor-career',
		circles: [
			{ ref: 'school', name: 'Okafor Schule', kind: 'school' },
			{
				ref: 'class',
				existingId: classId,
				name: 'Okafor Class 1-2D 26/27',
				kind: 'class',
				startDate: '2026-08-01',
				parent: 'school'
			},
			{ ref: 'kg', existingId: idOf('kg'), name: 'Okafor Kindergarten 23/24', parent: 'school' }
		]
	};
	const classIn = (answer: { circles: { ref: string }[] }) =>
		answer.circles.find((c) => c.ref === 'class');

	const dryRun = await (await send(career, true)).json();
	expect(dryRun).toMatchObject({ dryRun: true, added: { circles: 1 }, changed: { circles: 2 } });
	expect(classIn(dryRun)).toMatchObject({
		status: 'existing',
		name: 'Okafor Class 1-2D 26/27',
		changes: {
			name: { from: 'Okafor Year One', to: 'Okafor Class 1-2D 26/27' },
			kind: { from: 'school', to: 'class' },
			startDate: { from: null, to: '2026-08-01' },
			parent: { from: null, to: { name: 'Okafor Schule' } }
		}
	});

	// The dry run wrote nothing: the class keeps its old name.
	await page.goto(`/circles/${classId}`);
	await expect(page.getByRole('heading', { name: 'Okafor Year One', level: 1 })).toBeVisible();

	const imported = await (await send(career)).json();
	expect(imported).toMatchObject({ dryRun: false, added: { circles: 1 }, changed: { circles: 2 } });

	await page.reload();
	await expect(
		page.getByRole('heading', { name: 'Okafor Class 1-2D 26/27', level: 1 })
	).toBeVisible();

	expect(await (await send(career)).json()).toMatchObject({
		added: { circles: 0 },
		changed: { circles: 0 }
	});

	// The school cannot go inside the class that now sits inside it.
	const loop = await send({
		source: 'e2e-okafor-loop',
		circles: [
			{ ref: 'class', existingId: classId },
			{ ref: 'school', existingId: imported.circles[0].id, parent: 'class' }
		]
	});
	expect(loop.status()).toBe(UNPROCESSABLE);
	expect(await loop.json()).toEqual({
		problems: [{ code: 'circleCycle', path: 'circles[1].parent', ref: 'class' }]
	});
});

/** One MCP JSON-RPC request with this token; the parsed answer. */
async function mcp(page: Page, token: string, method: string, params: object = {}) {
	const response = await page.request.post('/api/v1/mcp', {
		headers: bearer(token),
		data: { jsonrpc: '2.0', id: 1, method, params }
	});
	expect(response.status()).toBe(OK);
	return response.json();
}

const toolNames = async (page: Page, token: string): Promise<string[]> =>
	(await mcp(page, token, 'tools/list')).result.tools.map((tool: { name: string }) => tool.name);

/** The JSON a tools/call answered in its one text block. */
const called = (answer: { result: { content: { text: string }[] } }) =>
	JSON.parse(answer.result.content[0].text);

test('a read token is refused the import, and the form says what a cloud client means', async ({
	page
}) => {
	await signIn(page);
	const name = 'Varga read check';
	const token = await createToken(page, name, 'Only read');
	await expect(page.getByTestId('mcp-address')).toHaveText(/\/api\/v1\/mcp$/);
	await expect(page.getByTestId('cloud-note')).toContainText('out of the house');
	await expect(
		page.getByTestId('api-tokens').getByRole('listitem').filter({ hasText: name })
	).toContainText('Only read');

	expect((await page.request.get('/api/v1/circles', { headers: bearer(token) })).status()).toBe(OK);
	const refused = await page.request.post('/api/v1/import?dryRun=true', {
		headers: bearer(token),
		data: { source: 'e2e-varga', people: [] }
	});
	expect(refused.status()).toBe(FORBIDDEN);
	expect(await refused.json()).toEqual({ error: { code: 'readOnlyToken' } });
});

/** Proposes `changes` with this token and confirms every key; both answers. */
async function proposeAndConfirm(page: Page, token: string, changes: { key: string }[]) {
	const proposed = called(
		await mcp(page, token, 'tools/call', { name: 'propose_changes', arguments: { changes } })
	);
	expect(proposed.error).toBeUndefined();
	const confirmed = called(
		await mcp(page, token, 'tools/call', {
			name: 'confirm_changes',
			arguments: { proposalId: proposed.proposalId, keep: changes.map((one) => one.key) }
		})
	);
	expect(confirmed.error).toBeUndefined();
	return { proposed, confirmed };
}

test('an MCP client reads with a read token, and a full one proposes a note that stands only once confirmed', async ({
	page
}) => {
	await signIn(page);
	const full = await createToken(page, 'Varga MCP write');
	const read = await createToken(page, 'Varga MCP read', 'Only read');
	const imported = await page.request.post('/api/v1/import', {
		headers: bearer(full),
		data: {
			source: 'e2e-varga-mcp',
			people: [{ ref: 'ilka', firstName: 'Ilka', lastName: 'Varga' }]
		}
	});
	const ilkaId: string = (await imported.json()).people[0].id;

	const init = await mcp(page, read, 'initialize', {
		protocolVersion: '2025-06-18',
		capabilities: {},
		clientInfo: { name: 'e2e', version: '1' }
	});
	expect(init.result).toMatchObject({
		protocolVersion: '2025-06-18',
		serverInfo: { name: 'stella' },
		capabilities: { tools: {} }
	});
	expect(init.result.instructions).toContain('show that proposal to your user');
	const reads = ['person', 'upcoming', 'search', 'circles', 'list_stock', 'suggest_stock'];
	expect(await toolNames(page, read)).toEqual(reads);
	expect(await toolNames(page, full)).toEqual([
		...reads,
		'propose_changes',
		'confirm_changes',
		'undo_changes'
	]);

	const person = called(
		await mcp(page, read, 'tools/call', { name: 'person', arguments: { name: 'Ilka Varga' } })
	);
	expect(person.people[0]).toMatchObject({ personId: ilkaId, relationships: [], circles: [] });
	const circles = called(await mcp(page, read, 'tools/call', { name: 'circles', arguments: {} }));
	expect(Array.isArray(circles.circles)).toBe(true);

	const text = 'Ilka keeps bees on the roof.';
	const changes = [{ key: 'bees', action: 'note_add', personId: ilkaId, text }];
	const refused = await mcp(page, read, 'tools/call', {
		name: 'propose_changes',
		arguments: { changes }
	});
	expect(refused.result.isError).toBe(true);
	expect(refused.result.content[0].text).toContain('This token may only read');

	const proposed = called(
		await mcp(page, full, 'tools/call', { name: 'propose_changes', arguments: { changes } })
	);
	expect(proposed.changes).toEqual([
		{
			key: 'bees',
			action: 'note_add',
			person: { id: ilkaId, name: 'Ilka Varga' },
			fields: [{ name: 'text', before: null, after: text }],
			effects: [],
			risk: 'adds'
		}
	]);
	// Proposed is not written.
	await page.goto(`/contacts/${ilkaId}`);
	await expect(page.getByRole('heading', { name: 'Ilka Varga' })).toBeVisible();
	await expect(page.getByText(text)).toHaveCount(0);

	const confirmed = called(
		await mcp(page, full, 'tools/call', {
			name: 'confirm_changes',
			arguments: { proposalId: proposed.proposalId, keep: ['bees'] }
		})
	);
	expect(confirmed).toEqual({
		changeSetId: proposed.proposalId,
		done: [{ key: 'bees', action: 'note_add', personId: ilkaId }],
		unchanged: []
	});
	await page.reload();
	await expect(page.getByText(text)).toHaveCount(1);
});

test('an MCP client proposes a yearly date, an outing and a gift with its givers, then buys it', async ({
	page
}) => {
	await signIn(page);
	const full = await createToken(page, 'Ferreira MCP writes');
	const imported = await page.request.post('/api/v1/import', {
		headers: bearer(full),
		data: {
			source: 'e2e-ferreira-mcp',
			people: [
				{ ref: 'lia', firstName: 'Lia', lastName: 'Ferreira' },
				{ ref: 'tiago', firstName: 'Tiago', lastName: 'Ferreira' },
				{ ref: 'rosa', firstName: 'Rosa', lastName: 'Ferreira' }
			]
		}
	});
	const answer = await imported.json();
	const idOf = (ref: string): string =>
		answer.people.find((p: { ref: string }) => p.ref === ref).id;
	const [liaId, tiagoId, rosaId] = [idOf('lia'), idOf('tiago'), idOf('rosa')];

	const label = 'Ferreira swim badge';
	const outing = 'Ferreira climbing hall';
	const present = 'Ferreira telescope';
	const onLia = { personId: liaId };
	await proposeAndConfirm(page, full, [
		{
			key: 'date',
			action: 'yearly_date_add',
			...onLia,
			dateKind: 'custom',
			text: label,
			day: '--09-12'
		},
		{ key: 'outing', action: 'outing_add', ...onLia, text: outing, month: '2050-09' },
		{
			key: 'gift',
			action: 'gift_wish',
			...onLia,
			text: present,
			otherId: tiagoId,
			coGiverIds: [rosaId]
		}
	]);
	const gifts = called(
		await mcp(page, full, 'tools/call', { name: 'person', arguments: { name: 'Lia Ferreira' } })
	).records.filter((one: { kind: string }) => one.kind === 'gift');
	const giftId: string = gifts[0].id;
	const { proposed } = await proposeAndConfirm(page, full, [
		{
			key: 'bought',
			action: 'gift_bought',
			...onLia,
			recordId: giftId,
			place: 'Ferreira attic',
			value: 120
		}
	]);
	expect(proposed.changes[0]).toMatchObject({
		risk: 'changes',
		fields: [
			{ name: 'record', before: present, after: present },
			{ name: 'place', after: 'Ferreira attic' },
			{ name: 'value', after: '120' }
		]
	});

	await page.goto(`/contacts/${liaId}`);
	await expect(page.getByRole('heading', { name: 'Lia Ferreira' })).toBeVisible();
	// The identity card names the date by its label, on its day.
	await expect(page.getByRole('term').filter({ hasText: label })).toHaveCount(1);
	await expect(page.getByRole('button', { name: /^Edit dates:.*12 September/ })).toBeVisible();
	await expect(page.locator('#section-plans')).toContainText(outing);
	const gift = page.locator('#section-gifts li', { hasText: present });
	// Bought: with others giving it, its way back reads *Not done yet* (§2.25.9).
	await expect(gift.getByTestId('gift-not-bought')).toHaveText('Not done yet');
	await expect(gift.getByTestId('gift-stored-at')).toContainText('Ferreira attic');
	await expect(gift.getByTestId('gift-value')).toContainText('120');
	await expect(gift.getByTestId('gift-giver-line')).toContainText('Tiago Ferreira');
	await expect(gift.getByTestId('gift-giver-line')).toContainText('Rosa Ferreira');
});

test('the token page says Stella cannot check that a client shows its proposal, and fits each width', async ({
	page
}) => {
	await signIn(page);
	await page.goto('/settings/api-tokens');
	const hint = page.getByText('Stella cannot check that the client showed you the proposal');
	await expect(hint).toBeVisible();
	for (const size of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(size);
		await expect(hint).toBeVisible();
		await expectFitsWidth(page);
	}
	await atPhoneLooks(page, () => expectFitsWidth(page));
});
