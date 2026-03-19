/* eslint-disable no-console */

const logger = require("./logger");
const Config = require("../setup/config");
const { resolveBestDiscountForContext } = require("./discount-resolver");

const toStr = (v) =>
  typeof v === "undefined" || v === null ? "" : String(v);

const BENEFICIARIES = ["END_CUSTOMER", "STAR_SELLER", "COMMUNITY_LEADER"];

/**
 * Load the active discount dataset for a specific campaign.
 * Unlike the runtime engine which loads ALL active campaigns, the ETL
 * loads only the discounts belonging to the target campaign.
 */
const loadDatasetForCampaign = async ({ DiscountModel, DiscountCampaignModel, campaign }) => {
  const discountIds = (campaign.discounts || []).map((id) => toStr(id)).filter(Boolean);
  if (discountIds.length === 0) {
    return { discounts: [], campaignsByDiscountId: new Map() };
  }

  const discounts = await DiscountModel.find({
    _id: { $in: discountIds },
    deletedAt: null,
    status: "ACTIVE",
  }).lean();

  const campaignsByDiscountId = new Map();
  for (const dId of discountIds) {
    campaignsByDiscountId.set(dId, [campaign]);
  }

  return { discounts, campaignsByDiscountId };
};

/**
 * Expand product scope for a discount's applyTo configuration.
 * Returns a cursor/array of product documents matching the scope.
 */
const expandProductScope = async ({ ProductModel, discount }) => {
  const scopeType = discount?.applyTo?.scopeType;
  const targets = Array.isArray(discount?.applyTo?.targets)
    ? discount.applyTo.targets
    : [];

  const baseFilter = { active: true, deletedAt: null };

  if (scopeType === "all") {
    return ProductModel.find(baseFilter)
      .select("_id type provider storeId brand brandId category suggestedPrice defaultVariantId earningsCash marginDistribution variations")
      .lean()
      .cursor();
  }

  if (scopeType === "brand") {
    const ids = targets.map((t) => t.id).filter(Boolean);
    if (ids.length === 0) return [];
    return ProductModel.find({ ...baseFilter, $or: [{ brand: { $in: ids } }, { brandId: { $in: ids } }] })
      .select("_id type provider storeId brand brandId category suggestedPrice defaultVariantId earningsCash marginDistribution variations")
      .lean()
      .cursor();
  }

  if (scopeType === "provider") {
    const ids = targets.map((t) => t.id).filter(Boolean);
    if (ids.length === 0) return [];
    return ProductModel.find({ ...baseFilter, provider: { $in: ids } })
      .select("_id type provider storeId brand brandId category suggestedPrice defaultVariantId earningsCash marginDistribution variations")
      .lean()
      .cursor();
  }

  if (scopeType === "store") {
    const ids = targets.map((t) => t.id).filter(Boolean);
    if (ids.length === 0) return [];
    return ProductModel.find({ ...baseFilter, storeId: { $in: ids } })
      .select("_id type provider storeId brand brandId category suggestedPrice defaultVariantId earningsCash marginDistribution variations")
      .lean()
      .cursor();
  }

  if (scopeType === "category") {
    const ids = targets.map((t) => t.id).filter(Boolean);
    if (ids.length === 0) return [];
    return ProductModel.find({ ...baseFilter, category: { $in: ids } })
      .select("_id type provider storeId brand brandId category suggestedPrice defaultVariantId earningsCash marginDistribution variations")
      .lean()
      .cursor();
  }

  if (scopeType === "product") {
    const ids = targets.map((t) => t.id).filter(Boolean);
    if (ids.length === 0) return [];
    return ProductModel.find({ ...baseFilter, _id: { $in: ids } })
      .select("_id type provider storeId brand brandId category suggestedPrice defaultVariantId earningsCash marginDistribution variations")
      .lean()
      .cursor();
  }

  if (scopeType === "productVariation") {
    const productIds = targets.map((t) => t.id).filter(Boolean);
    if (productIds.length === 0) return [];
    return ProductModel.find({ ...baseFilter, _id: { $in: productIds } })
      .select("_id type provider storeId brand brandId category suggestedPrice defaultVariantId earningsCash marginDistribution variations")
      .lean()
      .cursor();
  }

  return [];
};

/**
 * Build discount contexts for a product and all its variations.
 * Returns an array of { ctx, variationId, variationExternalId } objects.
 */
const buildContextsForProduct = (product) => {
  const contexts = [];
  const productId = toStr(product._id);
  const brandId = toStr(product.brand || product.brandId);
  const providerId = toStr(product.provider);
  const storeId = toStr(product.storeId);
  const categoryId = toStr(product.category);

  const marginDist = product.marginDistribution || {};
  const productPointsProvisionPct = Number(marginDist.pointsProvisionPct || 0);

  const variations = Array.isArray(product.variations) ? product.variations : [];

  if (variations.length === 0) {
    // Simple product (no variations)
    contexts.push({
      ctx: {
        productId,
        variationId: null,
        variationExternalId: null,
        providerId,
        storeId,
        brandId,
        categoryId,
        suggestedPrice: Number(product.suggestedPrice || 0),
        quantity: 1,
        originalEarningsCash: Number(product.earningsCash || 0) || null,
        pointsProvisionPct: productPointsProvisionPct || null,
      },
      variationId: null,
      variationExternalId: null,
    });
    return contexts;
  }

  for (const v of variations) {
    const varMargin = v.margin || {};
    const pointsPct = Number(varMargin.pointsProvisionPct || 0) || productPointsProvisionPct;

    contexts.push({
      ctx: {
        productId,
        variationId: toStr(v._id),
        variationExternalId: toStr(v.externalID),
        providerId,
        storeId,
        brandId,
        categoryId,
        suggestedPrice: Number(v.suggested_price || product.suggestedPrice || 0),
        quantity: 1,
        originalEarningsCash: Number(v.earningsCash || product.earningsCash || 0) || null,
        pointsProvisionPct: pointsPct || null,
      },
      variationId: toStr(v._id),
      variationExternalId: toStr(v.externalID),
    });
  }

  return contexts;
};

/**
 * Process a campaign create/update/activate action.
 * Deletes existing activeDiscounts for the campaign and rebuilds from scratch.
 */
const processCampaignUpsert = async ({
  ActiveDiscountModel,
  DiscountModel,
  DiscountCampaignModel,
  ProductModel,
  campaignId,
  jobGroupId,
}) => {
  const campaign = await DiscountCampaignModel.findById(campaignId).lean();
  if (!campaign) {
    logger.warn(`Campaign ${campaignId} not found, skipping`);
    return { processed: 0, errors: 0 };
  }

  // Clean slate for this campaign
  const deleteResult = await ActiveDiscountModel.deleteMany({ campaignId: campaign._id });
  logger.info(`Cleaned ${deleteResult.deletedCount} existing activeDiscounts for campaign ${campaignId}`);

  // Only process active campaigns within date range
  const now = new Date();
  const isActive = Boolean(campaign.isActive);
  const inDateRange =
    campaign.startDate && campaign.endDate &&
    new Date(campaign.startDate) <= now &&
    new Date(campaign.endDate) >= now;

  if (!isActive || !inDateRange) {
    logger.info(`Campaign ${campaignId} is not active or outside date range, skipping population`);
    return { processed: 0, errors: 0 };
  }

  const dataset = await loadDatasetForCampaign({ DiscountModel, DiscountCampaignModel, campaign });
  if (dataset.discounts.length === 0) {
    logger.info(`No active discounts for campaign ${campaignId}`);
    return { processed: 0, errors: 0 };
  }

  let processed = 0;
  let errors = 0;
  const batchSize = Config.BATCH_SIZE;

  for (const discount of dataset.discounts) {
    const productSource = await expandProductScope({ ProductModel, discount });

    // Handle both arrays and cursors
    const isArray = Array.isArray(productSource);
    let batch = [];

    const flushBatch = async () => {
      if (batch.length === 0) return;
      const ops = [];

      for (const item of batch) {
        for (const beneficiary of BENEFICIARIES) {
          const result = resolveBestDiscountForContext({
            dataset,
            ctx: item.ctx,
            beneficiary,
          });

          if (!result || !result.discountSnapshot) continue;

          ops.push({
            updateOne: {
              filter: {
                productId: item.ctx.productId,
                variationId: item.variationId || null,
                beneficiary,
              },
              update: {
                $set: {
                  variationExternalId: item.variationExternalId || null,
                  campaignId: result.campaignId,
                  discountId: result.discountId,
                  brandId: item.ctx.brandId || null,
                  providerId: item.ctx.providerId || null,
                  storeId: item.ctx.storeId || null,
                  categoryId: item.ctx.categoryId || null,
                  beneficiary,
                  suggestedPrice: item.ctx.suggestedPrice,
                  finalSuggestedPrice: result.discountSnapshot.finalSuggestedPrice,
                  priority: result.discountSnapshot.priority || 0,
                  discountSnapshot: result.discountSnapshot,
                  campaignStartDate: campaign.startDate,
                  campaignEndDate: campaign.endDate,
                  jobGroupId,
                },
              },
              upsert: true,
            },
          });
        }
      }

      if (ops.length > 0) {
        try {
          const bulkResult = await ActiveDiscountModel.bulkWrite(ops, { ordered: false });
          processed += bulkResult.upsertedCount + bulkResult.modifiedCount;
        } catch (e) {
          logger.err(`Bulk write error: ${e?.message || e}`);
          errors += batch.length;
        }
      }

      batch = [];
    };

    if (isArray) {
      // productSource is an array (empty scope)
      if (productSource.length === 0) continue;
      for (const product of productSource) {
        const contexts = buildContextsForProduct(product);
        batch.push(...contexts);
        if (batch.length >= batchSize) await flushBatch();
      }
      await flushBatch();
    } else {
      // productSource is a Mongoose cursor
      for await (const product of productSource) {
        const contexts = buildContextsForProduct(product);
        batch.push(...contexts);
        if (batch.length >= batchSize) await flushBatch();
      }
      await flushBatch();
    }
  }

  logger.ok(`Campaign ${campaignId}: processed=${processed} errors=${errors}`);
  return { processed, errors };
};

/**
 * Process a campaign deactivate/delete action.
 * Simply removes all activeDiscounts for the campaign.
 */
const processCampaignRemoval = async ({ ActiveDiscountModel, campaignId }) => {
  const result = await ActiveDiscountModel.deleteMany({ campaignId });
  logger.ok(`Removed ${result.deletedCount} activeDiscounts for campaign ${campaignId}`);
  return { deleted: result.deletedCount };
};

/**
 * Main ETL processor: processes all pending job items for a groupId.
 */
const processGroup = async ({
  ActiveDiscountModel,
  ActiveDiscountJobItemModel,
  DiscountModel,
  DiscountCampaignModel,
  ProductModel,
  groupId,
}) => {
  const items = await ActiveDiscountJobItemModel.find({
    groupId,
    status: "pending",
  })
    .sort({ seq: 1 })
    .lean();

  if (!items || items.length === 0) {
    logger.warn(`No pending items for groupId=${groupId}`);
    return { processed: 0, failed: 0 };
  }

  logger.info(`Found ${items.length} pending items for groupId=${groupId}`);

  let processed = 0;
  let failed = 0;

  for (const item of items) {
    const { actionType, campaignId } = item;
    const campaignIdStr = toStr(campaignId);

    try {
      if (actionType === "CAMPAIGN_DEACTIVATE" || actionType === "CAMPAIGN_DELETE") {
        await processCampaignRemoval({ ActiveDiscountModel, campaignId: campaignIdStr });
      } else if (
        actionType === "CAMPAIGN_CREATE" ||
        actionType === "CAMPAIGN_UPDATE" ||
        actionType === "CAMPAIGN_ACTIVATE"
      ) {
        await processCampaignUpsert({
          ActiveDiscountModel,
          DiscountModel,
          DiscountCampaignModel,
          ProductModel,
          campaignId: campaignIdStr,
          jobGroupId: groupId,
        });
      } else {
        logger.warn(`Unknown actionType=${actionType} for item ${item._id}`);
      }

      await ActiveDiscountJobItemModel.updateOne(
        { _id: item._id },
        { $set: { status: "processed", result: { completedAt: new Date() } } }
      );
      processed++;
    } catch (e) {
      logger.err(`Failed to process item ${item._id}: ${e?.message || e}`);
      await ActiveDiscountJobItemModel.updateOne(
        { _id: item._id },
        { $set: { status: "failed", details: String(e?.message || e) } }
      );
      failed++;
    }
  }

  return { processed, failed };
};

module.exports = { processGroup };
