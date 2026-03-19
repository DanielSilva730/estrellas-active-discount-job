const mongoose = require("mongoose");

/**
 * Minimal Discount schema for ETL job (read-only).
 * Matches the backend schema structure for discount resolution.
 */
const DiscountSchema = new mongoose.Schema(
  {
    name: { type: String },
    description: { type: String, default: "" },
    kind: { type: String },
    status: { type: String, index: true },
    beneficiary: { type: String },
    mechanic: { type: String },
    format: { type: String },
    priority: { type: Number },
    applyTo: {
      scopeType: { type: String },
      targets: [
        {
          id: { type: mongoose.Types.ObjectId },
          variationExternalId: { type: String, default: null },
          _id: false,
        },
      ],
    },
    discountDetails: {
      percentOff: { type: Number, default: null },
      amountOffCop: { type: Number, default: null },
    },
    exclusions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    sponsors: { type: mongoose.Schema.Types.Mixed, default: null },
    sponsorOverrides: { type: [mongoose.Schema.Types.Mixed], default: [] },
    gamification: {
      enabled: { type: Boolean, default: false },
    },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.Discount || mongoose.model("Discount", DiscountSchema);
