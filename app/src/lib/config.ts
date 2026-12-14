import Constants from 'expo-constants';

interface Extra {
  defaultUrl?: string;
  lockToUrl?: string;
  eas?: { projectId?: string };
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

/** Values baked in at build time from app.config.ts. */
export const appConfig = {
  name: Constants.expoConfig?.name ?? 'Outpost',
  scheme: (Array.isArray(Constants.expoConfig?.scheme) ? Constants.expoConfig?.scheme[0] : Constants.expoConfig?.scheme) ?? 'outpost',
  defaultUrl: extra.defaultUrl ?? '',
  /** When set, the app only ever talks to this deployment. */
  lockToUrl: extra.lockToUrl ?? '',
  easProjectId: extra.eas?.projectId,
};
