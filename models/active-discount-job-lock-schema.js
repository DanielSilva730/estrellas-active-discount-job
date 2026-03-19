/**
 * Job-only collection used as a distributed lock to enforce single execution.
 * Expected MongoDB collection: `activediscountjoblocks`
 */
const mongoose = require("mongoose");

const ActiveDiscountJobLockSchema = new mongoose.Schema(
  {
    lockKey: { type: String, required: true, unique: true, index: true },
    owner: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

// TTL index: automatically removes expired locks
ActiveDiscountJobLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports =
  mongoose.models.ActiveDiscountJobLock ||
  mongoose.model("ActiveDiscountJobLock", ActiveDiscountJobLockSchema, "activediscountjoblocks");
