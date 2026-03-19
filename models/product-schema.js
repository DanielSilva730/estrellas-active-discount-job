const mongoose = require("mongoose");

/**
 * Minimal Product schema for ETL job (read-only).
 * Only includes fields needed for discount context building.
 */
const ProductSchema = new mongoose.Schema(
  {
    name: { type: String },
    type: { type: String },
    active: { type: Boolean, default: true },
    provider: { type: mongoose.Types.ObjectId, ref: "Provider" },
    storeId: { type: mongoose.Types.ObjectId, ref: "Store" },
    brand: { type: mongoose.Types.ObjectId, ref: "Brand" },
    brandId: { type: mongoose.Types.ObjectId, ref: "Brand" },
    category: { type: mongoose.Types.ObjectId, ref: "Category" },
    suggestedPrice: { type: Number },
    defaultVariantId: { type: mongoose.Schema.Types.Mixed },
    earningsCash: { type: Number, default: null },
    selfPurchasePct: { type: Number, default: null },
    pricingInputType: { type: String },
    marginDistribution: {
      negotiatedMarginPct: { type: Number, default: null },
      pointsProvisionPct: { type: Number, default: null },
      starCommissionPct: { type: Number, default: null },
      selfPurchasePct: { type: Number, default: null },
    },
    variations: [
      {
        externalID: { type: mongoose.Schema.Types.Mixed },
        suggested_price: { type: Number },
        earningsCash: { type: Number, default: null },
        margin: {
          negotiatedMarginPct: { type: Number, default: null },
          pointsProvisionPct: { type: Number, default: null },
          starCommissionPct: { type: Number, default: null },
          selfPurchasePct: { type: Number, default: null },
        },
      },
    ],
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.Product || mongoose.model("Product", ProductSchema);
