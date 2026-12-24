import { json } from '@sveltejs/kit';
import { INTL_LOCALES } from '#lib/i18n/locales.js';
import { dayLabel } from '#lib/dates/labels.js';
import { stateLabel } from '#lib/gifts/labels.js';
import { contactSectionPath, journalEntryHref } from '#lib/people/sections.js';
import { cutForRow } from '#lib/search/quick-text.js';
import {
	noQuickHits,
	QUICK_MIN_LENGTH,
	type QuickHit,
	type QuickMoment
} from '#lib/search/quick-hits.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import { NOTHING_FOUND, search } from '#lib/server/domain/search/search.js';
import type { RequestHandler } from './$types';
import { searchForView } from '../search-view';

// The finder's hits under the people: the search page's use-case, three of a kind, visibility unchanged (docs/dev/02 §2.9).

const PER_KIND = 3;
const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

export const GET: RequestHandler = async ({ locals, url }) => {
	const viewer = requireViewer(locals);
	const headers = { 'cache-control': 'no-store' };
	const q = url.searchParams.get('q')?.trim() ?? '';
	if ([...q].length < QUICK_MIN_LENGTH) return json(noQuickHits(), { headers });

	const found = await search(locals.services.household.searchDeps, viewer, q);
	const view = await searchForView(
		locals.services.people.contactNameDeps,
		viewer,
		{
			...NOTHING_FOUND,
			gifts: found.gifts,
			todos: found.todos,
			moments: found.moments,
			tag: found.tag
		},
		q
	);

	const t = translator(locals);
	const lang = { t, intlLocale: INTL_LOCALES[locals.locale] };
	const gifts: QuickHit[] = view.gifts.slice(0, PER_KIND).map((g) => ({
		id: g.giftId,
		href: contactSectionPath(g.contactId, 'gifts'),
		title: g.title,
		line: say(locals, 'search.quick.giftLine', {
			name: firstName(g.contactName),
			state: stateLabel(lang, g)
		})
	}));
	const todos: QuickHit[] = view.todos.slice(0, PER_KIND).map((todo) => ({
		id: todo.todoId,
		href: contactSectionPath(todo.contactId, 'todos'),
		title: todo.title,
		line: say(locals, 'search.quick.todoLine', { name: firstName(todo.contactName) })
	}));
	const moments: QuickMoment[] = view.moments.slice(0, PER_KIND).map((m) => ({
		id: m.entryId,
		href: journalEntryHref(m.contactId, m.entryId, view.tag ?? undefined),
		title: cutForRow(m.snippet),
		line: dayLabel(lang, m.entryDate),
		visibility: m.visibility
	}));
	return json({ gifts, todos, moments }, { headers });
};
