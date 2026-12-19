import fs from 'node:fs';
import path from 'node:path';

export async function sendDiscordAlert(user, job, evaluation, docs = null) {
  const webhookUrl =
    user.discordWebhookUrl ||
    (user.discordWebhookSecret ? process.env[user.discordWebhookSecret] : null);

  if (!webhookUrl) {
    console.warn(`[${user.userId}] Missing Discord webhook URL/secret`);
    return;
  }

  const payload = {
    username: 'Job Match Scanner',
    embeds: [
      {
        title: `${job.title} — ${job.company.toUpperCase()}`,
        url: job.url,
        color: evaluation.score >= 90 ? 0x2ecc71 : 0x3498db,
        fields: [
          { name: 'Fit Score', value: `**${evaluation.score}%**`, inline: true },
          { name: 'Source', value: (job.ats || 'unknown').toUpperCase(), inline: true },
          { name: 'Why it fits', value: evaluation.reason || 'Strong profile match.' }
        ],
        timestamp: new Date().toISOString()
      }
    ]
  };

  try {
    const form = new FormData();
    form.append('payload_json', JSON.stringify(payload));

    const attachments = [docs?.resumePdf, docs?.coverPdf].filter(
      (filePath) => filePath && fs.existsSync(filePath)
    );

    attachments.forEach((filePath, index) => {
      const fileBuffer = fs.readFileSync(filePath);
      const blob = new Blob([fileBuffer], { type: 'application/pdf' });
      form.append(`files[${index}]`, blob, path.basename(filePath));
    });

    const res = await fetch(webhookUrl, {
      method: 'POST',
      body: form
    });

    if (!res.ok) {
      console.error(`[${user.userId}] Discord webhook failed (${res.status})`);
    }
  } catch (err) {
    console.error(`[${user.userId}] Discord error:`, err.message);
  }
}
