/* eslint-disable no-console */

/**
 * Port of resolveBestDiscountForContext() from discount-engine.service.ts.
 * Resolves the best applicable discount for a given product/variation/beneficiary context.
 */

const Config = require("../setup/config");

const SUPPORTED_PRICING_MECHANICS = new Set(["PERCENT", "FIXED_COP"]);

const HIERARCHY_RANK = {
  productVariation: 6,
  product: 5,
  brand: 4,
  store: 3,
  provider: 2,
  category: 1,
  all: 0,
};

const BENEFICIARY_RANK = {
  END_CUSTOMER: 0,
  STAR_SELLER: 1,
  COMMUNITY_LEADER: 2,
};

const VAT_FACTOR = 1.19;

const toStr = (v) =>
  typeof v === "undefined" || v === null ? "" : String(v);

const toBeneficiaryOrNull = (v) => {
  if (v === "END_CUSTOMER" || v === "STAR_SELLER" || v === "COMMUNITY_LEADER")
    return v;
  return null;
};

const isDiscountBeneficiaryAllowed = (discountBeneficiary, viewerBeneficiary) => {
  const d = toBeneficiaryOrNull(discountBeneficiary);
  const v = toBeneficiaryOrNull(viewerBeneficiary) || "END_CUSTOMER";
  if (!d) return false;
  return BENEFICIARY_RANK[d] <= BENEFICIARY_RANK[v];
};

const matchesApplyTo = (discount, ctx) => {
  const scopeType = discount?.applyTo?.scopeType;
  const targets = Array.isArray(discount?.applyTo?.targets)
    ? discount.applyTo.targets
    : [];
  if (scopeType === "all") return true;

  const ctxIdByType = {
    productVariation: toStr(ctx.productId),
    product: toStr(ctx.productId),
    brand: toStr(ctx.brandId),
    store: toStr(ctx.storeId),
    provider: toStr(ctx.providerId),
    category: toStr(ctx.categoryId),
  };
  const ctxId = ctxIdByType[scopeType];
  if (!ctxId) return false;

  if (scopeType === "productVariation") {
    const vExt = toStr(ctx.variationExternalId);
    if (!vExt) return false;
    return targets.some(
      (t) => toStr(t?.id) === ctxId && toStr(t?.variationExternalId) === vExt
    );
  }

  return targets.some((t) => toStr(t?.id) === ctxId);
};

const isExcluded = (discount, ctx) => {
  const rules = Array.isArray(discount?.exclusions)
    ? discount.exclusions
    : [];
  if (!rules.length) return false;

  const suggested = Number(ctx.suggestedPrice || 0);
  for (const r of rules) {
    const t = r.exclusionType;
    if (t === "priceRange") {
      const min = Number(r.minSuggestedPrice);
      const max = Number(r.maxSuggestedPrice);
      if (Number.isFinite(min) && Number.isFinite(max)) {
        if (suggested >= min && suggested <= max) return true;
      }
      continue;
    }
    if (t === "all") return true;
    const targets = Array.isArray(r.targets) ? r.targets : [];
    if (!targets.length) continue;
    const ctxIdByType = {
      productVariation: toStr(ctx.productId),
      product: toStr(ctx.productId),
      brand: toStr(ctx.brandId),
      store: toStr(ctx.storeId),
      provider: toStr(ctx.providerId),
      category: toStr(ctx.categoryId),
    };
    const ctxId = ctxIdByType[t];
    if (!ctxId) continue;
    if (t === "productVariation") {
      const vExt = toStr(ctx.variationExternalId);
      if (!vExt) continue;
      if (targets.some((tt) => toStr(tt?.id) === ctxId && toStr(tt?.variationExternalId) === vExt)) {
        return true;
      }
      continue;
    }
    if (targets.some((tt) => toStr(tt?.id) === ctxId)) return true;
  }
  return false;
};

const resolveSponsorsForContext = (discount, ctx) => {
  const baseSponsors = discount?.sponsors || null;
  const overrides = Array.isArray(discount?.sponsorOverrides)
    ? discount.sponsorOverrides
    : [];

  const scopeType = discount?.applyTo?.scopeType;
  const isMass =
    scopeType === "category" || scopeType === "brand" || scopeType === "all";
  if (!isMass || overrides.length === 0) return baseSponsors;

  const providerId = toStr(ctx.providerId);
  const storeId = toStr(ctx.storeId);
  const foundStore = overrides.find(
    (o) => o?.targetType === "store" && toStr(o.targetId) === storeId
  );
  if (foundStore?.sponsors) return foundStore.sponsors;

  const foundProvider = overrides.find(
    (o) => o?.targetType === "provider" && toStr(o.targetId) === providerId
  );
  if (foundProvider?.sponsors) return foundProvider.sponsors;

  return baseSponsors;
};

const computeDiscountPricing = (discount, ctx) => {
  const original = Number(ctx.suggestedPrice || 0);
  if (!Number.isFinite(original) || original <= 0) {
    return {
      originalSuggestedPrice: original,
      finalSuggestedPrice: original,
      discountAmount: 0,
      discountPercent: 0,
    };
  }

  if (discount.mechanic === "PERCENT") {
    const pct = Number(discount?.discountDetails?.percentOff || 0);
    const amount = Math.max(0, Math.floor((original * pct) / 100));
    const final = Math.max(0, original - amount);
    const effPct = original > 0 ? Math.round((amount / original) * 100) : 0;
    return { originalSuggestedPrice: original, finalSuggestedPrice: final, discountAmount: amount, discountPercent: effPct };
  }

  if (discount.mechanic === "FIXED_COP") {
    const raw = Number(discount?.discountDetails?.amountOffCop || 0);
    const amount = Math.max(0, Math.min(original, Math.floor(raw)));
    const final = Math.max(0, original - amount);
    const effPct = original > 0 ? Math.round((amount / original) * 100) : 0;
    return { originalSuggestedPrice: original, finalSuggestedPrice: final, discountAmount: amount, discountPercent: effPct };
  }

  return { originalSuggestedPrice: original, finalSuggestedPrice: original, discountAmount: 0, discountPercent: 0 };
};

const allocateSponsorCostCop = ({ sponsors, discount, pricing, quantity }) => {
  const q = Math.max(1, Number(quantity || 1));
  const costTotal = Math.max(0, Math.floor(Number(pricing?.discountAmount || 0) * q));

  if (!sponsors || !Array.isArray(sponsors.shares) || sponsors.shares.length === 0) {
    return { distributionMode: null, shares: [], allocations: [] };
  }

  const mode = sponsors.distributionMode || "PERCENT";
  // Temporary business rule: STAR_SELLER sponsorship is blocked.
  const shares = sponsors.shares
    .map((s) => ({ sponsorKind: s.sponsorKind, value: Number(s.value || 0) }))
    .filter((s) => s.sponsorKind !== "STAR_SELLER");

  if (shares.length === 0) {
    return { distributionMode: null, shares: [], allocations: [] };
  }

  if (costTotal <= 0) {
    return {
      distributionMode: mode,
      shares,
      allocations: shares.map((s) => ({ sponsorKind: s.sponsorKind, amountCop: 0 })),
    };
  }

  const allocations = [];
  if (mode === "PERCENT") {
    let remaining = costTotal;
    for (let i = 0; i < shares.length; i++) {
      const s = shares[i];
      const isLast = i === shares.length - 1;
      const amt = isLast ? remaining : Math.floor((costTotal * s.value) / 100);
      remaining -= amt;
      allocations.push({ sponsorKind: s.sponsorKind, amountCop: Math.max(0, amt) });
    }
    return { distributionMode: mode, shares, allocations };
  }

  if (mode === "CASH") {
    const denom = Number(discount?.discountDetails?.amountOffCop || 0) * q;
    const ratio = denom > 0 ? costTotal / denom : 0;
    let remaining = costTotal;
    for (let i = 0; i < shares.length; i++) {
      const s = shares[i];
      const isLast = i === shares.length - 1;
      const scaled = Math.floor(Number(s.value || 0) * q * ratio);
      const amt = isLast ? remaining : scaled;
      remaining -= amt;
      allocations.push({ sponsorKind: s.sponsorKind, amountCop: Math.max(0, amt) });
    }
    return { distributionMode: mode, shares, allocations };
  }

  return { distributionMode: mode, shares, allocations: [] };
};

const computeProvisionedPoints = ({ suggestedPrice, pointsProvisionPct }) => {
  const price = Number(suggestedPrice || 0);
  const pct = Number(pointsProvisionPct || 0);
  if (!(price > 0) || !(pct > 0)) return 0;
  const net = price / VAT_FACTOR;
  return Math.floor((net * pct) / 100);
};

/**
 * Resolve the best discount for a product/variation/beneficiary context.
 * Port of resolveBestDiscountForContext from discount-engine.service.ts.
 *
 * @param {object} params
 * @param {object} params.dataset - { discounts, campaignsByDiscountId }
 * @param {object} params.ctx - DiscountContext
 * @param {string} params.beneficiary
 * @returns {object|null} - discount resolution result or null
 */
const resolveBestDiscountForContext = ({ dataset, ctx, beneficiary }) => {
  const candidates = [];
  for (const d of dataset.discounts || []) {
    if (d.deletedAt) continue;
    if (!isDiscountBeneficiaryAllowed(d.beneficiary, beneficiary)) continue;
    if (d.format !== "DIRECT") continue;
    if (d.gamification?.enabled) continue;
    if (!SUPPORTED_PRICING_MECHANICS.has(d.mechanic)) continue;
    if (!matchesApplyTo(d, ctx)) continue;
    if (isExcluded(d, ctx)) continue;

    const pricing = computeDiscountPricing(d, ctx);
    const benefit = Number(pricing.discountAmount || 0);
    const hierarchy = HIERARCHY_RANK[d?.applyTo?.scopeType] ?? -1;
    candidates.push({ discount: d, pricing, benefit, hierarchy });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (b.benefit !== a.benefit) return b.benefit - a.benefit;
    if (b.hierarchy !== a.hierarchy) return b.hierarchy - a.hierarchy;
    const pa = Number(a.discount.priority || 0);
    const pb = Number(b.discount.priority || 0);
    if (pb !== pa) return pb - pa;
    const ca = a.discount.createdAt ? new Date(a.discount.createdAt).getTime() : 0;
    const cb = b.discount.createdAt ? new Date(b.discount.createdAt).getTime() : 0;
    return cb - ca;
  });

  const best = candidates[0];
  const d = best.discount;
  const campaignRefs = dataset.campaignsByDiscountId.get(toStr(d._id)) || [];
  const bestCampaign =
    [...campaignRefs].sort((a, b) => {
      const ea = a?.endDate ? new Date(a.endDate).getTime() : 0;
      const eb = b?.endDate ? new Date(b.endDate).getTime() : 0;
      if (eb !== ea) return eb - ea;
      const ca = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
      const cb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
      return cb - ca;
    })[0] || null;

  const campaignId = bestCampaign?._id || null;
  const campaignEndsAt = bestCampaign?.endDate || null;

  const sponsorsResolved = resolveSponsorsForContext(d, ctx);
  const sponsorSnapshot = allocateSponsorCostCop({
    sponsors: sponsorsResolved,
    discount: d,
    pricing: best.pricing,
    quantity: ctx.quantity || 1,
  });

  // Earnings snapshot
  const originalEarningsCash =
    typeof ctx?.originalEarningsCash === "number" && Number.isFinite(ctx.originalEarningsCash)
      ? Number(ctx.originalEarningsCash)
      : null;

  const starSellerSponsoredGross = Array.isArray(sponsorSnapshot?.allocations)
    ? sponsorSnapshot.allocations
        .filter((a) => a?.sponsorKind === "STAR_SELLER")
        .reduce((acc, a) => acc + Number(a?.amountCop || 0), 0)
    : 0;
  const starSellerSponsoredNet = Math.floor(Number(starSellerSponsoredGross || 0) / VAT_FACTOR);

  const finalEarningsCash =
    originalEarningsCash !== null
      ? Math.max(0, Math.floor(originalEarningsCash - Math.max(0, starSellerSponsoredNet)))
      : null;

  // Self-purchase points
  let originalSelfPurchasePointsEarned = null;
  let finalSelfPurchasePointsEarned = null;
  const pointsProvisionPct =
    typeof ctx?.pointsProvisionPct === "number" && Number.isFinite(ctx.pointsProvisionPct)
      ? Number(ctx.pointsProvisionPct)
      : null;

  if (pointsProvisionPct !== null && pointsProvisionPct > 0) {
    const pointsRate = Number(Config.POINTS_CONVERSION_RATE || 1);
    const q = Math.max(1, Number(ctx.quantity || 1));
    const starSellerSponsoredNetPerUnit = starSellerSponsoredNet / q;
    const origPrice = Number(best.pricing.originalSuggestedPrice ?? ctx.suggestedPrice ?? 0);
    const pointsOnOriginal = computeProvisionedPoints({ suggestedPrice: origPrice, pointsProvisionPct });
    originalSelfPurchasePointsEarned = pointsOnOriginal;
    const sponsorPointsPerUnit = Math.floor(starSellerSponsoredNetPerUnit / pointsRate);
    finalSelfPurchasePointsEarned = Math.max(0, pointsOnOriginal - sponsorPointsPerUnit);
  }

  const originalSellerPrice =
    originalEarningsCash !== null
      ? Math.max(0, best.pricing.originalSuggestedPrice - originalEarningsCash)
      : null;
  const finalSellerPrice =
    finalEarningsCash !== null
      ? Math.max(0, best.pricing.finalSuggestedPrice - finalEarningsCash)
      : null;

  return {
    discountId: d._id,
    campaignId,
    discountSnapshot: {
      mechanic: d.mechanic,
      format: d.format,
      priority: d.priority,
      originalSuggestedPrice: best.pricing.originalSuggestedPrice,
      finalSuggestedPrice: best.pricing.finalSuggestedPrice,
      discountAmount: best.pricing.discountAmount,
      discountPercent: best.pricing.discountPercent,
      sponsors: sponsorSnapshot,
      ...(originalEarningsCash !== null ? { originalEarningsCash } : {}),
      ...(finalEarningsCash !== null ? { finalEarningsCash } : {}),
      ...(originalSellerPrice !== null ? { originalSellerPrice } : {}),
      ...(finalSellerPrice !== null ? { finalSellerPrice } : {}),
      ...(originalSelfPurchasePointsEarned !== null ? { originalSelfPurchasePointsEarned } : {}),
      ...(finalSelfPurchasePointsEarned !== null ? { finalSelfPurchasePointsEarned } : {}),
      campaignEndsAt,
    },
  };
};

module.exports = { resolveBestDiscountForContext };
