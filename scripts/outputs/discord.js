export async function sendDiscordAlert(user, job, evaluation) {
  const secretName = user.discordWebhookSecret;
  if (!secretName) return;

  const webhookUrl = process.env[secretName];
  if (!webhookUrl) {
    console.warn(`[${user.userId}] Missing env secret: ${secretName}`);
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
          { name: 'Source', value: job.ats.toUpperCase(), inline: true },
          { name: 'Why it fits', value: evaluation.reason || 'Strong profile match.' }
        ],
        timestamp: new Date().toISOString()
      }
    ]
  };

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      console.error(`[${user.userId}] Discord webhook failed (${res.status})`);
    }
  } catch (err) {
    console.error(`[${user.userId}] Discord error:`, err.message);
  }
}
