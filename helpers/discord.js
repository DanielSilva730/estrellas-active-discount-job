const axios = require("axios");

const sendDiscordWebhook = async ({ webhookUrl, title, description, fields, url }) => {
  const urlStr = String(webhookUrl || "").trim();
  if (!urlStr) {
    // Best-effort: when webhook is not configured, skip without failing the job.
    return false;
  }

  try {
    const payload = {
      embeds: [
        {
          title: title || "Notification",
          description: description || "",
          color: 15158332,
          fields: Array.isArray(fields) ? fields : [],
          ...(url ? { url } : {}),
          timestamp: new Date().toISOString(),
        },
      ],
    };
    await axios.post(urlStr, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 15000,
    });
    return true;
  } catch (e) {
    // Never fail the job due to Discord delivery issues.
    // eslint-disable-next-line no-console
    console.error("[discord] webhook send failed:", e?.message || e);
    return false;
  }
};

module.exports = { sendDiscordWebhook };
