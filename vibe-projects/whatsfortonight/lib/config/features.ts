import {
  getEdamamCredentials,
  getGroqApiKey,
  getSpoonacularApiKey,
} from './env';

export function hasSpoonacular(): boolean {
  return Boolean(getSpoonacularApiKey());
}

export function hasEdamam(): boolean {
  const { appId, appKey } = getEdamamCredentials();
  return Boolean(appId && appKey);
}

export function hasGroq(): boolean {
  const k = getGroqApiKey();
  return Boolean(k && k.length > 0);
}
