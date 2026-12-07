// SolWork Protocol v2 — Autonomous AI Evaluation Oracle Serverless Function
// Endpoint: POST /api/evaluate
//
// Security controls:
// - Strict CORS origin allow-list (no wildcard '*')
// - Per-IP in-memory rate limiter (TODO(security): back with Redis/Upstash in multi-instance prod)
// - Real Ed25519 cryptographic signing via Node crypto (env PKCS8 PEM or ephemeral instance keypair)
// - Generic 500 error responses without leaking internal stack traces

const crypto = require('crypto');

const ALLOWED_ORIGINS = new Set([
  'https://solwork-eight.vercel.app',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]);

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 40;
const rateBuckets = new Map();

let cachedKeyBundle = null;

function getOracleKeyBundle() {
  if (cachedKeyBundle) {
    return cachedKeyBundle;
  }

  const rawPem = process.env.SOLWORK_ORACLE_PRIVATE_KEY_PEM;
  if (rawPem && rawPem.trim()) {
    const normalizedPem = rawPem.replace(/\\n/g, '\n').trim();
    const privateKey = crypto.createPrivateKey({
      key: normalizedPem,
      format: 'pem',
      type: 'pkcs8'
    });
    const publicKeyObj = crypto.createPublicKey(privateKey);
    const publicKeyPem = publicKeyObj.export({ type: 'spki', format: 'pem' }).toString();
    cachedKeyBundle = {
      privateKey,
      publicKeyPem,
      keyMode: 'configured_oracle'
    };
    return cachedKeyBundle;
  }

  console.warn(
    '[SECURITY WARNING] SOLWORK_ORACLE_PRIVATE_KEY_PEM is not set. Generating ephemeral Ed25519 oracle keypair (instance-isolated).'
  );
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  cachedKeyBundle = {
    privateKey,
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    keyMode: 'ephemeral_demo'
  };
  return cachedKeyBundle;
}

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

function evaluateDeterministically(answer, campaignType, hostRubric) {
  const type = String(campaignType || 'audio').toLowerCase();
  const customRules = Array.isArray(hostRubric?.rules) ? hostRubric.rules : null;
  const checklist = [];
  let compositeScore = 100.0;

  // Rule 1: Substantive submission length
  const words = answer.split(/\s+/).filter(Boolean);
  const lengthOk = answer.length >= 16 && words.length >= 3;
  checklist.push({
    rule: customRules?.[0] || 'Substantive submission length & completeness (>= 16 chars, >= 3 tokens)',
    passed: lengthOk,
    note: lengthOk ? `${answer.length} chars / ${words.length} tokens verified` : 'Submission too short or empty'
  });
  if (!lengthOk) {
    compositeScore -= 35;
  }

  // Rule 2: Negative constraints (AI slop / unedited LLM phrasing / unfinished stubs)
  const forbiddenPatterns = [
    /\bas an ai(?: language)? model\b/i,
    /\bin conclusion,?\b/i,
    /\bdelve(?:s|d)? into\b/i,
    /\bit is important to remember\b/i,
    /\btestament to\b/i,
    /\b(?:certainly|sure)!?\s+here(?:'s| is)\b/i,
    /```/,
    /\bNotImplementedError\b/
  ];
  const slopHits = forbiddenPatterns.filter((rx) => rx.test(answer));
  const noSlop = slopHits.length === 0;
  checklist.push({
    rule: customRules?.[1] || 'Negative constraint: zero synthetic AI slop or stub markers',
    passed: noSlop,
    note: noSlop ? 'No synthetic LLM boilerplate detected' : `Detected ${slopHits.length} forbidden slop pattern(s)`
  });
  if (!noSlop) {
    compositeScore -= 55;
  }

  // Rule 3 & 4: Modality-specific structural checks
  if (type.includes('audio') || type.includes('speech') || type.includes('transcri')) {
    const hasTimestamp = /\[\d{1,2}:\d{2}\]/.test(answer);
    const hasNativeOrColloquial = /\b(dey|abi|wahala|na|shey|omo|wetin|abeg|make|oga|e don|well|uh|um)\b/i.test(answer) || words.length >= 6;
    checklist.push({
      rule: customRules?.[2] || 'Dialect fidelity & verbatim speech capture',
      passed: hasNativeOrColloquial,
      note: hasNativeOrColloquial ? 'Natural speech phrasing retained' : 'Insufficient verbatim speech detail'
    });
    if (!hasNativeOrColloquial) {
      compositeScore -= 20;
    }

    checklist.push({
      rule: customRules?.[3] || 'Timestamp bracket syntax [MM:SS] present',
      passed: hasTimestamp,
      note: hasTimestamp ? 'Timestamp bracket syntax verified' : 'Missing [MM:SS] timestamp marker (e.g. [00:14])'
    });
    if (!hasTimestamp) {
      compositeScore -= 18;
    }
  } else if (type.includes('code') || type.includes('rlhf')) {
    const hasTechnicalReasoning = /\b(def |function |const |async |await |lock|mutex|race|o\(|complexity|thread|edge|test|return|error|null|type)\b/i.test(answer);
    const hasStructuredDetail = words.length >= 8;
    checklist.push({
      rule: customRules?.[2] || 'Technical reasoning / code accuracy markers',
      passed: hasTechnicalReasoning,
      note: hasTechnicalReasoning ? 'Concrete engineering terminology verified' : 'Missing concrete technical justification'
    });
    if (!hasTechnicalReasoning) {
      compositeScore -= 22;
    }

    checklist.push({
      rule: customRules?.[3] || 'Actionable review depth (>= 8 words)',
      passed: hasStructuredDetail,
      note: hasStructuredDetail ? `${words.length} words of review depth` : 'Review lacks sufficient explanation'
    });
    if (!hasStructuredDetail) {
      compositeScore -= 15;
    }
  } else {
    const hasCoordsOrLabels = /(\[\s*\d+|\b(vehicle|pedestrian|lane|bbox|confidence|x:|y:|label|class)\b)/i.test(answer);
    const hasDetail = words.length >= 5;
    checklist.push({
      rule: customRules?.[2] || 'Annotation label / coordinate structure present',
      passed: hasCoordsOrLabels,
      note: hasCoordsOrLabels ? 'Structured annotation markers found' : 'Missing coordinates or class labels'
    });
    if (!hasCoordsOrLabels) {
      compositeScore -= 20;
    }

    checklist.push({
      rule: customRules?.[3] || 'Verifier description completeness',
      passed: hasDetail,
      note: hasDetail ? 'Sufficient descriptive detail' : 'Too brief for QA audit'
    });
    if (!hasDetail) {
      compositeScore -= 15;
    }
  }

  compositeScore = Math.max(0, Math.min(100, Number(compositeScore.toFixed(1))));
  const authorized = compositeScore >= 70 && noSlop;
  const decision = authorized ? 'APPROVED' : 'REVISION_REQUIRED';

  return {
    compositeScore,
    checklist,
    decision,
    escrowReleaseAuthorized: authorized,
    confidenceScore: noSlop ? 0.94 : 0.98
  };
}

async function tryLiveLlmEvaluation(answer, campaignType, hostRubric) {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openaiKey) {
    return null;
  }

  const prompt = [
    'You are the SolWork Protocol Task Arbiter. Evaluate the worker submission strictly as JSON.',
    `Campaign Type: ${String(campaignType || 'general')}`,
    `Rubric: ${JSON.stringify(hostRubric || {})}`,
    `Submission: ${answer.slice(0, 4000)}`,
    'Return ONLY JSON: {"compositeScore": number (0-100), "decision": "APPROVED"|"REVISION_REQUIRED", "checklist": [{"rule": string, "passed": boolean, "note": string}], "confidenceScore": number}'
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    if (geminiKey) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText);
          if (typeof parsed.compositeScore === 'number' && Array.isArray(parsed.checklist)) {
            const score = Math.max(0, Math.min(100, Number(parsed.compositeScore.toFixed(1))));
            const authorized = score >= 70 && parsed.decision === 'APPROVED';
            return {
              compositeScore: score,
              checklist: parsed.checklist.slice(0, 6),
              decision: authorized ? 'APPROVED' : 'REVISION_REQUIRED',
              escrowReleaseAuthorized: authorized,
              confidenceScore: typeof parsed.confidenceScore === 'number' ? parsed.confidenceScore : 0.95,
              evaluatorMode: 'llm_oracle'
            };
          }
        }
      }
    } else if (openaiKey) {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }]
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const rawText = data?.choices?.[0]?.message?.content;
        if (rawText) {
          const parsed = JSON.parse(rawText);
          if (typeof parsed.compositeScore === 'number' && Array.isArray(parsed.checklist)) {
            const score = Math.max(0, Math.min(100, Number(parsed.compositeScore.toFixed(1))));
            const authorized = score >= 70 && parsed.decision === 'APPROVED';
            return {
              compositeScore: score,
              checklist: parsed.checklist.slice(0, 6),
              decision: authorized ? 'APPROVED' : 'REVISION_REQUIRED',
              escrowReleaseAuthorized: authorized,
              confidenceScore: typeof parsed.confidenceScore === 'number' ? parsed.confidenceScore : 0.95,
              evaluatorMode: 'llm_oracle'
            };
          }
        }
      }
    }
  } catch (err) {
    console.warn('[SolWork Evaluate] Live LLM fallback triggered:', err.name || 'error');
  } finally {
    clearTimeout(timer);
  }
  return null;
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
    const { taskId, campaignType, submission, hostRubric, workerAddress } = body;

    if (typeof submission !== 'string' && typeof submission !== 'number') {
      return res.status(400).json({ error: 'Submission content is required' });
    }

    const answer = String(submission).trim();
    if (!answer) {
      return res.status(400).json({ error: 'Submission content cannot be empty' });
    }
    if (answer.length > 20_000) {
      return res.status(413).json({ error: 'Submission exceeds 20,000 character limit' });
    }

    const cleanTaskId = String(taskId || 'task_solwork_v2').slice(0, 64);
    const cleanWorker = String(workerAddress || 'worker_pda').slice(0, 64);

    // Deterministic audit runs always; optionally upgrade to live LLM if API key is configured
    const detEval = evaluateDeterministically(answer, campaignType, hostRubric);
    let finalEval = { ...detEval, evaluatorMode: 'deterministic_rubric' };

    // Always block obvious slop deterministically before calling LLM
    const slopFailed = detEval.checklist.some((c) => !c.passed && c.rule.toLowerCase().includes('negative constraint'));
    if (!slopFailed) {
      const llmEval = await tryLiveLlmEvaluation(answer, campaignType, hostRubric);
      if (llmEval) {
        finalEval = llmEval;
      }
    }

    const timestamp = new Date().toISOString();
    const canonicalPayload = JSON.stringify({
      taskId: cleanTaskId,
      workerAddress: cleanWorker,
      compositeScore: finalEval.compositeScore,
      decision: finalEval.decision,
      timestamp
    });

    const { privateKey, publicKeyPem, keyMode } = getOracleKeyBundle();
    const signatureBuf = crypto.sign(null, Buffer.from(canonicalPayload, 'utf8'), privateKey);
    const oracleSignature = signatureBuf.toString('base64');

    return res.status(200).json({
      taskId: cleanTaskId,
      decision: finalEval.decision,
      compositeScore: finalEval.compositeScore,
      checklist: finalEval.checklist,
      confidenceScore: finalEval.confidenceScore,
      escrowReleaseAuthorized: finalEval.escrowReleaseAuthorized,
      evaluatorMode: finalEval.evaluatorMode,
      signatureAlgorithm: 'Ed25519',
      keyMode,
      canonicalPayload,
      oracleSignature,
      oraclePublicKey: publicKeyPem,
      evaluatedAt: timestamp
    });
  } catch (err) {
    console.error('[SolWork Evaluate] Internal failure:', err?.message || err);
    return res.status(500).json({ error: 'Evaluation service unavailable' });
  }
};
