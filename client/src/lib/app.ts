// The product's identity on the client, in one place. Rename the app here (and in
// server/src/constants.ts and index.html's <title>) if the product is renamed.

export const APP_NAME = 'InterieurPlanner';

/** The one address search engines should know the site by, whichever one the app runs on. */
export const SITE_URL = 'https://interieurplanner.com';

/** Who is responsible for the data people leave here, on the privacy page. An empty one is left out. */
export const PRIVACY_CONTACT = { name: 'InterieurPlanner, Jan', email: 'data@interieurplanner.com' };

// Every localStorage key the app owns is namespaced with this prefix. index.html's inline theme
// bootstrap script reads two of them too — keep it in sync if you change the prefix.
export const STORAGE_PREFIX = 'app_';

export const storageKey = (name: string) => `${STORAGE_PREFIX}${name}`;
