export interface AppConfig {
  port: number;
  host: string;
  databaseUrl: string;
  corsOrigins: string[];
  sessionSecret: string;
  nodeEnv: string;
  isProduction: boolean;
  defaultTimezone: string;
  defaultCurrency: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  const sessionSecret = env.SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 16) {
    throw new Error("SESSION_SECRET is required (16+ chars)");
  }
  const corsOrigins = (env.CORS_ORIGIN ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    port: Number(env.PORT ?? 3001),
    host: env.HOST ?? "0.0.0.0",
    databaseUrl,
    corsOrigins,
    sessionSecret,
    nodeEnv: env.NODE_ENV ?? "development",
    isProduction: env.NODE_ENV === "production",
    defaultTimezone: env.CAFE_TIMEZONE ?? "Africa/Khartoum",
    defaultCurrency: env.CAFE_CURRENCY ?? "SDG",
  };
}
