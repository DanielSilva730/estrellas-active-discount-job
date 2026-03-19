function now() {
  return new Date();
}

async function acquireLock({ LockModel, lockKey, owner, ttlMs }) {
  const expiresAt = new Date(Date.now() + Math.max(60_000, Number(ttlMs) || 0));
  await LockModel.deleteMany({ lockKey, expiresAt: { $lte: now() } });
  try {
    await LockModel.create({ lockKey, owner, expiresAt });
    return { acquired: true, expiresAt };
  } catch (e) {
    if (e?.code === 11000) return { acquired: false, expiresAt };
    throw e;
  }
}

async function releaseLock({ LockModel, lockKey, owner }) {
  await LockModel.deleteOne({ lockKey, owner });
}

module.exports = { acquireLock, releaseLock };
