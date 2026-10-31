// The product's identity on the client, in one place. Rename the app here (and in
// server/src/constants.ts and index.html's <title>) when starting a new project from this seed.

export const APP_NAME = 'Seed App';

// Every localStorage key the app owns is namespaced with this prefix. index.html's inline theme
// bootstrap script reads two of them too — keep it in sync if you change the prefix.
export const STORAGE_PREFIX = 'app_';

export const storageKey = (name: string) => `${STORAGE_PREFIX}${name}`;
