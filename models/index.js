// Full schemas copied from backend (job-local) to keep models identical to backend behavior.
const ActiveDiscountModel = require("./active-discount-schema");
const ActiveDiscountJobItemModel = require("./active-discount-job-item-schema");
const ActiveDiscountJobLockModel = require("./active-discount-job-lock-schema");
const DiscountModel = require("./discount-schema");
const DiscountCampaignModel = require("./discount-campaign-schema");
const ProductModel = require("./product-schema");

module.exports = {
  ActiveDiscountModel,
  ActiveDiscountJobItemModel,
  ActiveDiscountJobLockModel,
  DiscountModel,
  DiscountCampaignModel,
  ProductModel,
};
