import { version } from '../../package.json';

// release-please writes it at a release: the released version in a deployment, the last released one in a dev checkout.
export const APP_VERSION: string = version;
