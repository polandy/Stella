import { describe, expect, it } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

// Guardrail: the composition root reaches the edge as `locals.services`, never imported by value (also an eslint rule); a type-only import stays allowed.

const SOURCE = new Glob('src/**/*.{ts,svelte}');
const files = [...SOURCE.scanSync('.')].filter((path) => !path.endsWith('.test.ts')).sort();
const source = (path: string) => readFileSync(path, 'utf8');

const INSIDE_SERVICES = 'src/lib/server/services/';

/** Every module specifier a file imports by value: `import type` and `export type` don't count. */
const STATIC_IMPORT = /\b(?:import|export)\s+(type\s+)?(?:[^;'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*['"]([^'"]+)['"]/g;

function valueImports(code: string): string[] {
	const specifiers = [...code.matchAll(STATIC_IMPORT)]
		.filter(([, typeOnly]) => !typeOnly)
		.map(([, , specifier]) => specifier!);
	return [...specifiers, ...[...code.matchAll(DYNAMIC_IMPORT)].map(([, specifier]) => specifier!)];
}

/** Where a specifier lands, from the repo root, so a relative `../services/app-services` is caught too. */
function target(importer: string, specifier: string): string | null {
	if (specifier.startsWith('#lib/')) return `src/lib/${specifier.slice('#lib/'.length)}`;
	if (!specifier.startsWith('.')) return null;
	return posix.join(posix.dirname(importer), specifier);
}

/** Whether `code`, living at `importer`, takes anything of the composition root by value. */
const importsServices = (importer: string, code: string) =>
	valueImports(code).some((specifier) => {
		const path = target(importer, specifier)?.replace(/\.[jt]s$/, '');
		return path === INSIDE_SERVICES.slice(0, -1) || !!path?.startsWith(INSIDE_SERVICES);
	});

const isEdge = (path: string) => path.startsWith('src/routes/') || path === 'src/hooks.server.ts';

describe('the composition root', () => {
	it('is imported by value only by the edge — routes and hooks.server.ts', () => {
		const importers = files.filter(
			(path) => !path.startsWith(INSIDE_SERVICES) && importsServices(path, source(path))
		);
		expect(importers.filter((path) => !isEdge(path))).toEqual([]);
	});

	it('catches the root however it is spelled, and lets a type-only import through', () => {
		const at = 'src/lib/server/commands/handlers.ts';
		const flagged = [
			"import { getServices } from '#lib/server/services/index.js';",
			"import { getServices } from '#lib/server/services/index.ts';",
			"import { createServices } from '#lib/server/services/app-services.js';",
			"import { createServices } from '../services/app-services';",
			"import { createServices } from '../services';",
			"import {\n\tcreateServices\n} from '../services/app-services';",
			"const { getServices } = await import('../services/index');"
		];
		const allowed = [
			"import type { AppServices } from '../services/app-services';",
			"import type {\n\tPeopleServices\n} from '#lib/server/services/people.js';",
			"import { services } from './services';",
			"import { getContact } from '../domain/contacts/contacts';"
		];
		expect(flagged.filter((code) => !importsServices(at, code))).toEqual([]);
		expect(allowed.filter((code) => importsServices(at, code))).toEqual([]);
	});

	it('is built only by hooks.server.ts, which hands it on as locals.services', () => {
		const builders = files.filter(
			(path) => !path.startsWith(INSIDE_SERVICES) && /\bgetServices\b/.test(source(path))
		);
		expect(builders).toEqual(['src/hooks.server.ts']);
	});

	it('has no factory left for a context already in AppServices', () => {
		const factories = [
			// Read `locals.services.auth` instead.
			'Accounts',
			'Sessions',
			'SessionDeps',
			'AccountDeps',
			'ApiTokenDeps',
			'ApiImportDeps',
			'OidcProvider',
			'Identities',
			'OidcPolicy',
			'AuthorizationRequestDeps',
			'RpLogoutDeps',
			'CompleteLoginDeps',
			// Read `locals.services.people` instead.
			'Contacts',
			'ContactDeps',
			'DeleteContactDeps',
			'NameDeps',
			'LastNameDeps',
			'SurnameReviewDeps',
			'SurnameDismissalDeps',
			'PersonContextDeps',
			'NamesakeContextDeps',
			'PeopleStampDeps',
			'SelfContactDeps',
			'SuggestionDeps',
			// Read `locals.services.relationships` instead.
			'Relationships',
			'RelationshipTypes',
			'RelationshipRepository',
			'RelationshipDeps',
			'RelationshipTypeDeps',
			'SuggestionDismissals',
			'SuggestionReviewDeps',
			'FamilyReadDeps',
			'GraphRepository',
			// Read `locals.services.circles` instead.
			'CircleDeps',
			'CirclePhotoDeps',
			'CutDeps',
			// Read `locals.services.media` instead.
			'Photos',
			'MediaStore',
			'AvatarDeps',
			'ImportedPhotoDeps',
			'GalleryDeps',
			'FramingDeps',
			'GalleryUploadDeps',
			'JournalPhotoDeps',
			'StreamDeps',
			// Read `locals.services.story` instead.
			'Journal',
			'Interactions',
			'JournalDeps',
			'InteractionDeps',
			'StoryDeps',
			'CaptureMomentDeps',
			// Read `locals.services.notes` instead.
			'Notes',
			'NoteDeps',
			'MentionedIn',
			'MentionedInDeps',
			// Read `locals.services.records` instead.
			'ContactFields',
			'ContactFieldDeps',
			'ImportantDates',
			'ImportantDateDeps',
			'Tags',
			'TagDeps',
			// Read `locals.services.household` instead.
			'Members',
			'MemberDeps',
			'Search',
			'SearchDeps',
			'Attention',
			// Read `locals.services.archive` instead.
			'ArchiveDeps',
			'ImportArchiveDeps',
			'ImportDeps',
			// Read `locals.services.immich` instead.
			'Immich',
			'ImmichLinks',
			'ImmichIgnores',
			'ImmichNameIgnores',
			'ImmichGlimpseDeps',
			'ImmichMediaDeps',
			'ImmichMatchingDeps',
			'ImmichNameIgnoreDeps',
			'AddFromImmichDeps',
			'ImmichIgnoreDeps',
			'UseImmichPhotoDeps',
			'ImmichLinkDeps',
			// Read `locals.services.release` instead.
			'UpdateCheck',
			// Read `locals.services.offline` instead.
			'CommandDeps'
		];
		const retired = new RegExp(`\\bget(?:${factories.join('|')})\\b`);
		expect(files.filter((path) => retired.test(source(path)))).toEqual([]);
	});
});
