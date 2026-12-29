import { createArchiveServices, type ArchiveServices, type ArchiveWiring } from './archive';
import { createAssistantServices, type AssistantServices, type AssistantWiring } from './assistant';
import { createAuthServices, type AuthServices, type AuthWiring } from './auth';
import { createChangeSetServices, type ChangeSetServices } from './change-sets';
import { createCircleServices, type CircleServices, type CircleWiring } from './circles';
import {
	createGiftServices,
	type GiftServices,
	type GiftWiring,
	type GiftWiringConfig
} from './gifts';
import { createHealthServices, type HealthServices, type HealthWiring } from './health';
import { createHouseholdServices, type HouseholdServices, type HouseholdWiring } from './household';
import { createImmichServices, type ImmichServices, type ImmichWiring } from './immich';
import { createMediaServices, type MediaServices, type MediaWiring } from './media';
import { createNextcloudServices, type NextcloudServices, type NextcloudWiring } from './nextcloud';
import { createSqliteUnitOfWork } from '../db/unit-of-work';
import { consoleOutput, createLogger, type Logger } from '../log/logger';
import { createNoteServices, type NoteServices, type NoteWiring } from './notes';
import { createMcpServices, type McpServices } from './mcp';
import { recordingHandlers } from '../domain/change-sets/by-hand';
import { replacingHandlers } from '../domain/change-sets/replace-earlier';
import { createOfflineServices, type OfflineServices, type OfflineWiring } from './offline';
import { createPeopleServices, type PeopleServices, type PeopleWiring } from './people';
import { createRecordServices, type RecordServices, type RecordWiring } from './records';
import { createReleaseServices, type ReleaseServices, type ReleaseWiring } from './release';
import {
	createRelationshipServices,
	type RelationshipServices,
	type RelationshipWiring
} from './relationships';
import { createStoryServices, type StoryServices, type StoryWiring } from './story';
import { createTodoServices, type TodoServices, type TodoWiring } from './todos';
import { createWhatsNewServices, type WhatsNewServices } from './whats-new';
import { createPlanServices, type PlanServices, type PlanWiring } from './plans';

// The application's object graph by bounded context (docs/dev/04 §4.3, docs/dev/08 §8.3), handed to every request as `locals.services` by `hooks.server.ts`; in each group a repository an edge or another context reads sits under its own name (`contacts`, `directory`, `kinship`), the rest are use-case `deps` named after their type.
export interface AppServices {
	auth: AuthServices;
	people: PeopleServices;
	relationships: RelationshipServices;
	circles: CircleServices;
	media: MediaServices;
	story: StoryServices;
	notes: NoteServices;
	records: RecordServices;
	household: HouseholdServices;
	archive: ArchiveServices;
	/** Null when this instance has no Immich: the feature then appears nowhere. */
	immich: ImmichServices | null;
	/** Null when this instance has no Nextcloud address book: the link then appears nowhere. */
	nextcloud: NextcloudServices | null;
	/** Null when this instance has no assistant: *Sort it out* then appears nowhere. */
	assistant: AssistantServices | null;
	release: ReleaseServices;
	health: HealthServices;
	offline: OfflineServices;
	/** Several commands applied together or not at all (docs/dev/02 §2.28.5). */
	changeSets: ChangeSetServices;
	/** The shared tools an MCP client calls (docs/dev/02 §2.28.10). */
	mcp: McpServices;
	gifts: GiftServices;
	todos: TodoServices;
	plans: PlanServices;
	/** What a member is shown after an update (docs/dev/09 §9.4). */
	whatsNew: WhatsNewServices;
}

/** What the graph is built from; a context reading another's repository (people: auth's accounts, kinship, media's store; circles, story: contacts, store; gifts, todos, plans, records: contacts; story, records: gifts', todos', plans'; archive: media's store, gifts' conversion; immich: contacts, media's avatar deps; nextcloud: media's store and avatar deps; assistant: the directory, *Ask*'s reads and gifts' own people; mcp: the same reads and offline's command deps; changeSets: offline's handlers and the records' reads; offline: the contexts its handlers call) gets it from here, so each repository exists once. */
export type ServicesWiring = AuthWiring &
	RelationshipWiring &
	Omit<MediaWiring, 'log'> &
	Omit<PeopleWiring, 'accounts' | 'kinship' | 'media' | 'log'> &
	Omit<CircleWiring, 'contacts' | 'media' | 'log'> &
	Omit<
		StoryWiring,
		'contacts' | 'directory' | 'kinship' | 'media' | 'gifts' | 'todos' | 'plans' | 'uow' | 'log'
	> &
	Omit<NoteWiring, 'uow'> &
	Omit<RecordWiring, 'contacts' | 'todos' | 'gifts' | 'plans'> &
	HouseholdWiring &
	Omit<ArchiveWiring, 'media' | 'convertHeldGifts'> &
	Omit<
		ImmichWiring,
		| 'contacts'
		| 'directory'
		| 'contactDeps'
		| 'contextReads'
		| 'avatarDeps'
		| 'ownEntryImmichPhotos'
	> &
	Omit<NextcloudWiring, 'media' | 'avatarDeps'> &
	Omit<AssistantWiring, 'directory' | 'contextReads' | 'ownPeople' | 'reads'> &
	ReleaseWiring &
	HealthWiring &
	Omit<OfflineWiring, 'contexts' | 'log'> &
	/** Absent, errors still go to the console. */
	{ log?: Logger } & Omit<
		GiftWiring,
		'contacts' | 'media' | 'currency' | 'productLookup' | 'demo' | 'log'
	> & {
		config: GiftWiringConfig;
	} & Omit<TodoWiring, 'contacts'> &
	Omit<PlanWiring, 'contacts'>;

/** Wires every grouped context. Pure assembly: no I/O beyond what the adapters do when used. */
export function createServices(wiring: ServicesWiring): AppServices {
	const build = wiring.build ?? (() => ({ version: wiring.version, whatsNew: '' }));
	const auth = createAuthServices({ ...wiring, build });
	const relationships = createRelationshipServices(wiring);
	const log = wiring.log ?? createLogger({ format: 'text', level: 'error' }, consoleOutput);
	const media = createMediaServices({ ...wiring, log });
	const people = createPeopleServices({
		...wiring,
		log,
		accounts: auth.accounts,
		kinship: relationships.kinship,
		media: media.store
	});
	const circles = createCircleServices({
		...wiring,
		log,
		contacts: people.contacts,
		media: media.store
	});
	const gifts = createGiftServices({
		...wiring,
		log,
		contacts: people.contacts,
		media: media.store,
		currency: wiring.config.giftCurrency,
		productLookup: wiring.config.productLookup,
		demo: wiring.config.seedDemo
	});
	const todos = createTodoServices({ ...wiring, contacts: people.contacts });
	const plans = createPlanServices({ ...wiring, contacts: people.contacts });
	const uow = createSqliteUnitOfWork(wiring.db, wiring.sqlite);
	const story = createStoryServices({
		...wiring,
		log,
		uow,
		contacts: people.contacts,
		directory: people.directory,
		kinship: relationships.kinship,
		media: media.store,
		gifts: gifts.gifts,
		todos: todos.todoDeps.todos,
		plans: plans.planDeps.plans
	});
	const notes = createNoteServices({ ...wiring, uow });
	const records = createRecordServices({
		...wiring,
		contacts: people.contacts,
		todos: todos.todoDeps.todos,
		gifts: gifts.gifts,
		plans: plans.planDeps.plans
	});
	const household = createHouseholdServices(wiring);
	const archive = createArchiveServices({
		...wiring,
		media: media.store,
		convertHeldGifts: gifts.convertHeldGifts
	});
	const immich = createImmichServices({
		...wiring,
		contacts: people.contacts,
		directory: people.directory,
		contactDeps: people.contactDeps,
		contextReads: people.personContextDeps.contextReads,
		avatarDeps: media.avatarDeps,
		ownEntryImmichPhotos: media.ownEntryImmichPhotos
	});
	const nextcloud = createNextcloudServices({
		...wiring,
		media: media.store,
		avatarDeps: media.avatarDeps
	});
	const related = {
		kinship: relationships.kinship,
		ties: relationships.relationshipDeps.ties,
		types: relationships.relationshipTypes,
		circles: circles.circleDirectoryDeps.directory,
		memberships: circles.circleMembershipDeps.memberships,
		tags: records.tagListDeps.tagLists
	};
	const assistantReads = {
		contacts: people.contactDeps,
		notes: notes.noteDeps,
		gifts: gifts.giftDeps,
		todos: todos.todoDeps,
		plans: plans.planDeps,
		story: story.storyDeps,
		dates: records.importantDates,
		fields: records.contactFieldDeps.fields,
		homeReads: records.homeListDeps.homeReads,
		ties: relationships.relationshipDeps.ties,
		search: household.searchDeps,
		standings: people.standings,
		stock: gifts.stockDeps.stock,
		moments: {
			journal: story.journal,
			photos: media.journalPhotos,
			immichPhotos: media.entryImmichPhotos
		},
		members: household.memberDeps.members
	};
	const assistant = createAssistantServices({
		...wiring,
		directory: people.directory,
		contextReads: people.personContextDeps.contextReads,
		ownPeople: gifts.giftDeps.ownPeople,
		reads: { ...assistantReads, related }
	});
	const release = createReleaseServices(wiring);
	const health = createHealthServices(wiring);
	const offline = createOfflineServices({
		...wiring,
		log,
		contexts: {
			auth,
			people,
			relationships,
			circles,
			media,
			story,
			notes,
			records,
			gifts,
			todos,
			plans,
			immich
		}
	});
	const changeSets = createChangeSetServices({
		...wiring,
		log,
		uow,
		handlers: offline.commandDeps.handlers,
		journal: story.journalDeps,
		reads: {
			contacts: people.contactDeps,
			directory: people.directory,
			notes: notes.notes,
			gifts: gifts.gifts,
			todos: todos.todoDeps.todos,
			plans: plans.planDeps.plans,
			dates: records.importantDates,
			fields: records.contactFieldDeps.fields,
			homeReads: records.homeListDeps.homeReads,
			homes: records.homeDeps.homes,
			related,
			circleWrites: circles.circles,
			profiles: people.contactDeps.contacts,
			relationships: relationships.relationshipDeps,
			ties: relationships.relationshipDeps.ties,
			guardTakeBack: relationships.guardTakeBack,
			stock: gifts.stockDeps.stock,
			interactions: story.interactions,
			ownPeople: gifts.giftDeps.ownPeople
		}
	});
	const { receipts, commandDeps } = offline;
	const recordDeps = { ...changeSets.changeSetDeps, receipts };
	const recording = replacingHandlers(
		{ ...recordDeps, notes: notes.noteDeps, interactions: story.interactionDeps },
		(media) => recordingHandlers({ ...recordDeps, media }, commandDeps.handlers)
	);
	const mcp = createMcpServices({
		...wiring,
		directory: people.directory,
		reads: { ...assistantReads, related },
		ownPeople: gifts.giftDeps.ownPeople,
		changeSets
	});
	return {
		auth,
		people,
		relationships,
		circles,
		media,
		story,
		notes,
		records,
		household,
		archive,
		immich,
		nextcloud,
		assistant,
		release,
		health,
		offline: { ...offline, commandDeps: { ...commandDeps, handlers: recording } },
		changeSets,
		mcp,
		gifts,
		todos,
		plans,
		whatsNew: createWhatsNewServices({ db: wiring.db, build })
	};
}
