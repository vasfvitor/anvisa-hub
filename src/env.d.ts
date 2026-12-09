interface ImportMetaEnv {
  /** manifest of a local data build (README, "Development"); empty uses production */
  readonly PUBLIC_MANIFEST_URL?: string;
  /** meta.json of a local feeds build; empty uses production */
  readonly PUBLIC_FEEDS_META_URL?: string;
  /** the status page's other sources, for an offline build; empty uses production */
  readonly PUBLIC_ANS_META_URL?: string;
  readonly PUBLIC_PORTAL_BUILD_URL?: string;
  readonly PUBLIC_CONTEM_BUILD_URL?: string;
  readonly PUBLIC_GITHUB_API_URL?: string;
}
