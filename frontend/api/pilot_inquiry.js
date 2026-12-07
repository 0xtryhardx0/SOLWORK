// SolWork Protocol v2 — B2B Pilot Inquiry & Transparent Quote Endpoint
// Endpoint: POST /api/pilot_inquiry
//
// Security controls:
// - Strict CORS origin allow-list (no wildcard '*')
// - Per-IP in-memory rate limiter (TODO(security): replace with Redis/Upstash in multi-instance prod)
// - Input allow-lists and length limits
// - Optional webhook forward via process.env.PILOT_WEBHOOK_URL (never hardcoded)

const crypto = require('crypto');

const ALLOWED_ORIGINS = new Set([
  'https://solwork-eight.vercel.app',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]);

const MODALITY_PRICING = {
  code_rlhf: { label: 'Python / Code RLHF & Hidden Unit Tests', unitRateUsd: 2.5, tasksPerHour: 25 },
  office_excel_docx: { label: 'Excel Models & Word Document QA', unitRateUsd: 2.0, tasksPerHour: 30 },
  african_audio_dialect: { label: 'African Speech & Dialect Audio', unitRateUsd: 0.6, tasksPerHour: 60 },
  vision_qa: { label: 'Computer Vision Bounding Box & QA', unitRateUsd: 0.45, tasksPerHour: 80 },
  adversarial_redteam: { label: 'Adversarial Red-Teaming & Safety', unitRateUsd: 1.8, tasksPerHour: 25 }
};

const MODALITY_ALIASES = {
  code: 'code_rlhf',
  rlhf: 'code_rlhf',
  office: 'office_excel_docx',
  audio: 'african_audio_dialect',
  vision: 'vision_qa',
  adversarial: 'adversarial_redteam'
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TELEGRAM_RE = /^@[a-zA-Z0-9_]{3,32}$/;

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
const rateBuckets = new Map();

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip) {
  const now = Date.now();
  const prev = rateBuckets.get(ip) || [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  return true;
}

function applySecurityHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
}

module.exports = async function handler(req, res) {
  applySecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!checkRateLimit(getClientIp(req))) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please try again shortly.' });
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const companyName = String(body.companyName || '').trim();
    const workEmail = String(body.workEmail || '').trim();
    const rawModality = String(body.modality || '').trim().toLowerCase();
    const modality = MODALITY_PRICING[rawModality] ? rawModality : (MODALITY_ALIASES[rawModality] || '');
    const taskCount = Number.parseInt(String(body.taskCount ?? ''), 10);
    const notes = String(body.notes || '').trim().slice(0, 1500);

    if (companyName.length < 2 || companyName.length > 120) {
      return res.status(400).json({ error: 'companyName must be between 2 and 120 characters' });
    }
    if (!EMAIL_RE.test(workEmail) && !TELEGRAM_RE.test(workEmail)) {
      return res.status(400).json({ error: 'Provide a valid work email or @telegram handle' });
    }
    if (!modality || !MODALITY_PRICING[modality]) {
      return res.status(400).json({
        error: 'Invalid modality. Allowed: code_rlhf, office_excel_docx, african_audio_dialect, vision_qa, adversarial_redteam'
      });
    }
    if (!Number.isInteger(taskCount) || taskCount < 50 || taskCount > 50000) {
      return res.status(400).json({ error: 'taskCount must be an integer between 50 and 50,000' });
    }

    const spec = MODALITY_PRICING[modality];
    const subtotalUsd = Number((taskCount * spec.unitRateUsd).toFixed(2));
    const solworkFeeUsd = Number((subtotalUsd * 0.05).toFixed(2));
    const totalSolworkUsd = Number((subtotalUsd + solworkFeeUsd).toFixed(2));
    const legacyFeeUsd = Number((subtotalUsd * 0.20).toFixed(2));
    const estimatedSavingsUsd = Number((legacyFeeUsd - solworkFeeUsd).toFixed(2));
    const turnaroundHours = Math.max(12, Math.min(168, Math.ceil(taskCount / spec.tasksPerHour) + 8));

    const referenceId = `SWP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const estimate = {
      modality,
      modalityLabel: spec.label,
      taskCount,
      unitRateUsd: spec.unitRateUsd,
      workerPoolSubtotalUsd: subtotalUsd,
      solworkFeePercent: 5,
      solworkFeeUsd,
      totalSolworkUsd,
      legacyPlatformFeePercent: 20,
      legacyFeeUsd,
      estimatedSavingsUsd,
      turnaroundHours
    };

    const briefLines = [
      `SolWork Pilot Brief (${referenceId})`,
      `Company: ${companyName}`,
      `Contact: ${workEmail}`,
      `Modality: ${spec.label}`,
      `Batch Size: ${taskCount} verified tasks`,
      `Worker Escrow Subtotal: $${subtotalUsd.toFixed(2)} USDC`,
      `SolWork Fee (5%): $${solworkFeeUsd.toFixed(2)} USDC (Total: $${totalSolworkUsd.toFixed(2)} USDC)`,
      `Savings vs 20% Legacy Vendor: $${estimatedSavingsUsd.toFixed(2)}`,
      `Estimated Turnaround: ~${turnaroundHours} hours`,
      notes ? `Specs: ${notes}` : ''
    ].filter(Boolean);

    const briefText = briefLines.join('\n');
    const mailtoBrief = `mailto:xxii.services@gmail.com?subject=${encodeURIComponent(
      `SolWork Pilot [${referenceId}] — ${companyName} (${taskCount} tasks)`
    )}&body=${encodeURIComponent(briefText)}`;

    // Optional forward to configured webhook (never fails user response if absent or offline)
    let webhookForwarded = false;
    const webhookUrl = process.env.PILOT_WEBHOOK_URL;
    if (webhookUrl && /^https:\/\//i.test(webhookUrl)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const resp = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ referenceId, companyName, workEmail, estimate, notes })
        });
        webhookForwarded = resp.ok;
      } catch (err) {
        console.warn('[Pilot Inquiry] Webhook forward failed:', err?.name || 'error');
      } finally {
        clearTimeout(timer);
      }
    }

    return res.status(200).json({
      ok: true,
      referenceId,
      webhookForwarded,
      estimate,
      briefText,
      mailtoBrief
    });
  } catch (err) {
    console.error('[Pilot Inquiry] Internal failure:', err?.message || err);
    return res.status(500).json({ error: 'Unable to process pilot inquiry' });
  }
};

