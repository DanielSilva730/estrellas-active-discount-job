const mongoose = require("mongoose");

/**
 * Minimal DiscountCampaign schema for ETL job (read-only).
 */
const DiscountCampaignSchema = new mongoose.Schema(
  {
    name: { type: String },
    description: { type: String, default: "" },
    startDate: { type: Date, index: true },
    endDate: { type: Date, index: true },
    isActive: { type: Boolean, default: false, index: true },
    timeWindow: {
      startHHmm: { type: String, default: null },
      endHHmm: { type: String, default: null },
    },
    discounts: [{ type: mongoose.Types.ObjectId, ref: "Discount" }],
    multimedia: { type: [mongoose.Schema.Types.Mixed], default: [] },
    modifiedActiveAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.DiscountCampaign ||
  mongoose.model("DiscountCampaign", DiscountCampaignSchema);
