export interface AppEnv {
  APP_BASE_URL?: string;
  DEV_AUTH?: string;
  SESSION_SECRET?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  CF_ZONE_ID?: string;
  CF_API_TOKEN?: string;
  CF_FALLBACK_ORIGIN?: string;
  CNAME_TARGET?: string;
  TRUST_PROXY?: string;
}
