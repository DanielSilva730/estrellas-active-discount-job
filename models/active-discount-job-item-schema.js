const mongoose = require("mongoose");

/**
 * ActiveDiscountJobItem — queue items for the ETL worker.
 * Expected MongoDB collection: `activediscountjobitems`
 */
const ActiveDiscountJobItemSchema = new mongoose.Schema(
  {
    groupId: { type: String, required: true, index: true },
    seq: { type: Number, required: true, index: true },
    status: {
      type: String,
      enum: ["pending", "processed", "failed"],
      default: "pending",
      index: true,
    },
    campaignId: { type: mongoose.Types.ObjectId, ref: "DiscountCampaign", required: true, index: true },
    actionType: {
      type: String,
      required: true,
      index: true,
      enum: [
        "CAMPAIGN_CREATE",
        "CAMPAIGN_UPDATE",
        "CAMPAIGN_ACTIVATE",
        "CAMPAIGN_DEACTIVATE",
        "CAMPAIGN_DELETE",
      ],
    },
    payload: { type: mongoose.Schema.Types.Mixed, default: null },
    result: { type: mongoose.Schema.Types.Mixed, default: null },
    details: { type: String, default: null },
  },
  { timestamps: true }
);

ActiveDiscountJobItemSchema.index({ groupId: 1, seq: 1 }, { unique: true });
ActiveDiscountJobItemSchema.index({ groupId: 1, status: 1, seq: 1 });
ActiveDiscountJobItemSchema.index({ campaignId: 1, groupId: 1 });

module.exports =
  mongoose.models.ActiveDiscountJobItem ||
  mongoose.model("ActiveDiscountJobItem", ActiveDiscountJobItemSchema, "activediscountjobitems");
