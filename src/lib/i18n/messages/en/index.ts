// Adding an area means adding its module here and in the German barrel.

import { archive } from './archive';
import { assistant } from './assistant';
import { assistantForm } from './assistant-form';
import { assistantOwn } from './assistant-own';
import { auth } from './auth';
import { brief } from './brief';
import { circles } from './circles';
import { coming } from './coming';
import { common } from './common';
import { components } from './components';
import { contact } from './contact';
import { contacts } from './contacts';
import { dates } from './dates';
import { errors } from './errors';
import { gifts } from './gifts';
import { giftsChristmas } from './gifts-christmas';
import { giftsStockCode } from './gifts-stock-code';
import { giftsStockForm } from './gifts-stock-form';
import { giftsStockPick } from './gifts-stock-pick';
import { giftsStockSuggest } from './gifts-stock-suggest';
import { giftsStockScan } from './gifts-stock-scan';
import { giftsStockUniform } from './gifts-stock-uniform';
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
import { whatsNew } from './whats-new';
import { when } from './when';

/** Every message Stella can say in English — the source of truth for the key set. */
export const en = {
	...archive,
	...assistant,
	...assistantForm,
	...assistantOwn,
	...auth,
	...brief,
	...circles,
	...coming,
	...common,
	...components,
	...contact,
	...contacts,
	...dates,
	...errors,
	...gifts,
	...giftsChristmas,
	...giftsStockCode,
	...giftsStockForm,
	...giftsStockPick,
	...giftsStockSuggest,
	...giftsStockScan,
	...giftsStockUniform,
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
	...whatsNew,
	...when
};
