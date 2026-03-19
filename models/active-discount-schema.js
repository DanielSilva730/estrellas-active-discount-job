const mongoose = require("mongoose");

/**
 * ActiveDiscount — pre-computed discount for product/variation/beneficiary.
 * Expected MongoDB collection: `activediscounts`
 */
const ActiveDiscountSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Types.ObjectId, ref: "Product", required: true },
    variationId: { type: mongoose.Types.ObjectId, ref: "ProductVariation", default: null },
    variationExternalId: { type: String, default: null },
    campaignId: { type: mongoose.Types.ObjectId, ref: "DiscountCampaign", required: true },
    discountId: { type: mongoose.Types.ObjectId, ref: "Discount", required: true },
    brandId: { type: mongoose.Types.ObjectId, ref: "Brand", default: null },
    providerId: { type: mongoose.Types.ObjectId, ref: "Provider", default: null },
    storeId: { type: mongoose.Types.ObjectId, ref: "Store", default: null },
    categoryId: { type: mongoose.Types.ObjectId, ref: "Category", default: null },
    beneficiary: {
      type: String,
      enum: ["END_CUSTOMER", "STAR_SELLER", "COMMUNITY_LEADER"],
      required: true,
    },
    suggestedPrice: { type: Number },
    finalSuggestedPrice: { type: Number, required: true },
    priority: { type: Number, required: true },
    discountSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    campaignStartDate: { type: Date, required: true },
    campaignEndDate: { type: Date, required: true },
    jobGroupId: { type: String, default: null },
  },
  { timestamps: true }
);

ActiveDiscountSchema.index({ productId: 1, variationId: 1, beneficiary: 1 });
ActiveDiscountSchema.index({ campaignId: 1 });
ActiveDiscountSchema.index({ discountId: 1 });
ActiveDiscountSchema.index({ brandId: 1 });
ActiveDiscountSchema.index({ providerId: 1 });
ActiveDiscountSchema.index({ storeId: 1 });
ActiveDiscountSchema.index({ campaignEndDate: 1 }, { expireAfterSeconds: 0 });
ActiveDiscountSchema.index({ productId: 1, beneficiary: 1, finalSuggestedPrice: 1 });

module.exports =
  mongoose.models.ActiveDiscount ||
  mongoose.model("ActiveDiscount", ActiveDiscountSchema, "activediscounts");
