/* eslint-disable no-console */
const mongoose = require("mongoose");
const Config = require("../setup/config");

async function dbConnection() {
  const uri = String(Config.DATABASE_URL || "").trim();
  if (!uri) {
    throw new Error(
      Config.IS_DEV
        ? "Missing DATABASE_URL_DEV. This job is running in DEV (environment=staging). Set DATABASE_URL_DEV in the job environment."
        : "Missing DATABASE_URL_PROD. This job is running in PROD. Set DATABASE_URL_PROD in the job environment."
    );
  }

  mongoose.set("strictQuery", false);
  await mongoose.connect(uri);
  console.log("[db] connected");
  return true;
}

module.exports = { dbConnection };
