// Minimal config for the standalone Cloud Run Job repo (DEV/PROD-aware).
// Backend convention: environment === "staging" => DEV, otherwise PROD.

const ENVIRONMENT = String(
  process.env.environment || process.env.ENVIRONMENT || process.env.NODE_ENV || "prod"
).trim();

const IS_DEV = ENVIRONMENT === "staging";

const pick = (devVal, prodVal) => (IS_DEV ? devVal : prodVal);

module.exports = {
  ENVIRONMENT,
  IS_DEV,

  // Mongo
  DATABASE_URL: pick(process.env.DATABASE_URL_DEV, process.env.DATABASE_URL_PROD),

  // Discord
  DISCORD_WEBHOOK_URL: pick(
    process.env.DISCOUNT_ETL_DISCORD_WEBHOOK_URL_DEV,
    process.env.DISCOUNT_ETL_DISCORD_WEBHOOK_URL_PROD
  ),

  // Points-to-cash conversion rate (used to compute self-purchase points).
  POINTS_CONVERSION_RATE: Number(process.env.POINTS_CONVERSION_RATE || 1),

  // Batch processing config
  BATCH_SIZE: Math.max(1, Math.floor(Number(process.env.BATCH_SIZE || 50))),

  // Lock TTL (ms)
  LOCK_TTL_MS: Math.max(60_000, Math.floor(Number(process.env.LOCK_TTL_MS || 86_400_000))),
};
