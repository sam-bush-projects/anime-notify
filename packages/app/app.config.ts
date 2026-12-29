import type { ConfigContext, ExpoConfig } from "expo/config";

/** Adds the Firebase file to app.json. On EAS, a file variable holds its path (docs/setup.md). */
export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  // Without it the app builds, but can never get a push token.
  if (process.env.EAS_BUILD && !googleServicesFile) throw new Error("GOOGLE_SERVICES_JSON not set");
  return {
    ...(config as ExpoConfig),
    android: { ...config.android, ...(googleServicesFile && { googleServicesFile }) },
  };
}
