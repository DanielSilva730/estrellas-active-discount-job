/* eslint-disable no-console */

async function main() {
  require("dotenv").config();
  const crypto = require("node:crypto");
  const mongoose = require("mongoose");
  const yargs = require("yargs/yargs");
  const { hideBin } = require("yargs/helpers");
  const logger = require("./helpers/logger");
  const Config = require("./setup/config");

  const { dbConnection } = require("./database/connection");
  const {
    ActiveDiscountModel,
    ActiveDiscountJobItemModel,
    ActiveDiscountJobLockModel,
    DiscountModel,
    DiscountCampaignModel,
    ProductModel,
  } = require("./models");
  const { acquireLock, releaseLock } = require("./helpers/lock");
  const { processGroup } = require("./helpers/etl-processor");
  const { sendDiscordWebhook } = require("./helpers/discord");

  const argv = yargs(hideBin(process.argv))
    .option("groupId", { type: "string", demandOption: true })
    .parse();

  const groupId = String(argv.groupId || "").trim();
  const lockTtlMs = Config.LOCK_TTL_MS;

  logger.info("🏷️  active-discount-etl-job boot");
  logger.info(`groupId=${groupId}`);
  logger.info(`batchSize=${Config.BATCH_SIZE} lockTtlMs=${lockTtlMs}`);

  await dbConnection();

  const lockKey = "active-discount-etl-job";
  const owner = `run-${crypto.randomBytes(16).toString("hex")}`;

  try {
    logger.info(`🔒 acquiring lock lockKey=${lockKey} owner=${owner}`);
    const lock = await acquireLock({
      LockModel: ActiveDiscountJobLockModel,
      lockKey,
      owner,
      ttlMs: lockTtlMs,
    });
    if (!lock.acquired) {
      logger.warn(`🔒 lock not acquired (${lockKey}). Another execution is running. Exiting.`);
      return;
    }

    logger.ok(`🔒 lock acquired (${lockKey})`);
    logger.ok(`🚀 start groupId=${groupId}`);

    const result = await processGroup({
      ActiveDiscountModel,
      ActiveDiscountJobItemModel,
      DiscountModel,
      DiscountCampaignModel,
      ProductModel,
      groupId,
    });

    logger.ok(`✅ done groupId=${groupId} processed=${result.processed} failed=${result.failed}`);

    // Discord notification
    const color = result.failed > 0 ? "⚠️" : "✅";
    await sendDiscordWebhook({
      webhookUrl: Config.DISCORD_WEBHOOK_URL,
      title: `${color} Active Discount ETL Job`,
      description: `Group \`${groupId}\` completed.`,
      fields: [
        { name: "Environment", value: Config.ENVIRONMENT, inline: true },
        { name: "Processed", value: String(result.processed), inline: true },
        { name: "Failed", value: String(result.failed), inline: true },
      ],
    });
  } catch (e) {
    logger.err(`Fatal: ${e?.message || e}`);
    logger.err(e?.stack || "");

    await sendDiscordWebhook({
      webhookUrl: Config.DISCORD_WEBHOOK_URL,
      title: "❌ Active Discount ETL Job FAILED",
      description: `Group \`${groupId}\` encountered a fatal error.`,
      fields: [
        { name: "Environment", value: Config.ENVIRONMENT, inline: true },
        { name: "Error", value: String(e?.message || e).slice(0, 1000), inline: false },
      ],
    });

    process.exitCode = 1;
  } finally {
    try {
      await releaseLock({
        LockModel: ActiveDiscountJobLockModel,
        lockKey,
        owner,
      });
      logger.info("🔒 lock released");
    } catch (_) {
      // best-effort
    }

    try {
      await mongoose.disconnect();
      logger.info("[db] disconnected");
    } catch (_) {
      // best-effort
    }
  }
}

main();
