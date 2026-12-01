/*
 * The English message catalogue: every area merged into one flat, dotted key space.
 * Adding an area means adding its module here and in the other language's barrel.
 */

import { archive } from './archive';
import { assistant } from './assistant';
import { auth } from './auth';
import { brief } from './brief';
import { circles } from './circles';
import { common } from './common';
import { components } from './components';
import { contact } from './contact';
import { contacts } from './contacts';
import { dates } from './dates';
import { errors } from './errors';
import { gifts } from './gifts';
import { home } from './home';
import { immich } from './immich';
import { importer } from './import';
import { importReview } from './import-review';
import { interactions } from './interactions';
import { journal } from './journal';
import { kinship } from './kinship';
import { memories } from './memories';
import { nav } from './nav';
import { nextcloud } from './nextcloud';
import { privacy } from './privacy';
import { pwa } from './pwa';
import { relationships } from './relationships';
import { search } from './search';
import { settings } from './settings';
import { share } from './share';
import { story } from './story';
import { surnames } from './surnames';
import { todos } from './todos';
import { plans } from './plans';
import { when } from './when';

/** Every message Stella can say in English — the source of truth for the key set. */
export const en = {
	...archive,
	...assistant,
	...auth,
	...brief,
	...circles,
	...common,
	...components,
	...contact,
	...contacts,
	...dates,
	...errors,
	...gifts,
	...home,
	...immich,
	...importer,
	...importReview,
	...interactions,
	...journal,
	...kinship,
	...memories,
	...nav,
	...nextcloud,
	...privacy,
	...pwa,
	...relationships,
	...search,
	...settings,
	...share,
	...story,
	...surnames,
	...todos,
	...plans,
	...when
};
