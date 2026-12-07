# SolWork B2B Sales Kit & First-Revenue Playbook
**Product:** SolWork (`https://solwork-eight.vercel.app`)  
**Rule #1:** Never pitch *Anchor PDAs*, *SVM*, or *Token-2022* to an AI client. Sell **clean data, zero ChatGPT slop, 72-hour delivery, and a 5% fee** — and let them test the live verifier in 10 seconds.  
**Rule #2:** Keep SolWork 100% separate from SolPlay when talking to AI labs, African ML collectives, and enterprise data buyers.

---

## 1. One-Page B2B Pilot Pitch (Zero Crypto Jargon)

### The Problem AI & Data Teams Hate
When you outsource Python/code evaluation, Excel/Word workflows, or African-language audio/text tasks to legacy platforms:
1. **You drown in AI slop:** Contributors paste lazy ChatGPT answers and hardcoded numbers that pass shallow checks and poison your dataset.
2. **You waste engineering hours on manual QA:** Reviewing 500 deliverables takes days.
3. **You lose 15%–25% to middlemen and slow cross-border payouts:** Especially when paying skilled contributors in Nigeria and across Africa.

### What SolWork Delivers Today
1. **Deterministic Artifact Gatekeeper (Before Any Human or LLM Approves):**
   * **Python (`.py`):** AST parsing, banned-call/import blocking (`eval`, `exec`, `os`, `subprocess`), placeholder/AI-slop detection, and isolated hidden unit-test execution.
   * **Excel (`.xlsx`):** Raw OOXML `<f>` formula inspection — rejects hardcoded static numbers and verifies real `XLOOKUP` / `SUMIFS` / Data Validation rules.
   * **Word (`.docx`):** Inspects real OOXML Heading styles, Auto-TOC fields, Track Changes, and rejects Enter-spam formatting.
2. **Policy Control Per Batch:** Tag engineering tasks `AI_ASSISTED_ALLOWED` (passes if hidden tests pass and slop is stripped) or native dialect/rationale tasks `HUMAN_GROUNDED_ONLY` (guarded by 2x weighted honeypots).
3. **5% Flat Fee & 72-Hour Lagos STEM Talent Pool:** Direct access to vetted Nigerian developers and university STEM talent without 20% Upwork/Scale markups.

### Test It Yourself in 10 Seconds
Open `https://solwork-eight.vercel.app` and click the **Live Programmatic Artifact Verifier** presets (`Valid Python`, `Cheated Excel`, `Valid Styled Word`) or upload your own `.py` / `.xlsx` / `.docx` sample (up to 2 MB).

---

## 2. Three Short, High-Converting Outreach Templates

### Template A — African ML Collectives (Lelapa AI, Zindi, Masakhane, Sunbird AI, DSN)
**Subject:** 72h verified Python / dialect QA pilot — test our live verifier in 10s

```text
Hi [Name],

Quick question — how many hours is your team spending each week manually rejecting lazy ChatGPT submissions or hardcoded files from contributors?

We built an automated artifact verifier in Lagos that checks real .py ASTs & hidden unit tests, .xlsx formula XML, and .docx styles deterministically before payout — paired with a vetted pool of Nigerian STEM grads and dialect contributors at a flat 5% fee (vs. 15–25% on legacy platforms).

You don't have to take my word for it: open https://solwork-eight.vercel.app and click "Cheated Excel (Hardcoded)" or upload a sample .py/.xlsx/.docx file to watch it reject bad submissions live.

If useful, let's run a small scoped 100–250 task pilot over 72 hours (zero long-term lock-in). Open to a 10-minute look this week?

— Erioluwa Ayodeji
Founder, SolWork (Lagos)
https://solwork-eight.vercel.app | https://github.com/0xtryhardx0/SOLWORK
```

### Template B — Global AI Startups & Crypto-AI Teams (Sahara, Allora, Open-Source Eval Teams)
**Subject:** Deterministic code/office QA + 5% escrow pilot for [Company]

```text
Hi [Name],

Instead of paying Scale/Outlier 20–25% and manually reviewing deliverables, we built SolWork:
1. Contributors submit real .py, .xlsx, or .docx files (or dialect/RLHF responses).
2. Our programmatic verifier runs AST checks, hidden unit tests, XML formula verification, and AI-slop gating — generating an Ed25519 attestation before USDC escrow release.
3. Flat 5% fee.

Try uploading a .py or .xlsx test file live at https://solwork-eight.vercel.app (scroll to Live Programmatic Artifact Verifier) or click the 1-click presets.

Can we scope a 250-task benchmark batch for [Company] this week?

Best,
Erioluwa Ayodeji
```

### Template C — Superteam Nigeria $10k Micro-Grant Update (Honest & Technical)
```text
Hey @SuperteamNG leads 👋

Update on SolWork (https://solwork-eight.vercel.app) — our deterministic AI artifact verifier & Solana Anchor escrow prototype built in Lagos:

What is LIVE right now for anyone to test:
✅ Deployed Solana Devnet Anchor escrow (`D6Ft7B9d32DbEaGegkMtBwHaUqJsdGiiDvayiyHhSZPy`)
✅ Live Programmatic Artifact Verifier API (`/api/verify_artifact`) running real .py AST + isolated hidden unit tests, .xlsx formula XML checks, and .docx OOXML style checks on Vercel
✅ Live `/api/evaluate` endpoint generating real Ed25519 cryptographic signatures + rubric checks
✅ B2B Pilot quote & brief generator (`/api/pilot_inquiry`)

What the $10k grant unlocks next:
1. Mainnet Anchor deployment + security audit
2. Seed bounty pool for 500 Nigerian STEM contributors
3. Production Kotani Pay / Yellow Card B2B Naira off-ramp wiring (currently previewed in UI for Devnet)

Would love a 3-minute lightning demo slot on the next community call!
```

---

## 3. Exact 60-Second Live Demo Script
1. **0:00–0:15 (Hook):** Open `https://solwork-eight.vercel.app` and scroll straight to **Live Programmatic Artifact Verifier**. Say: *"Most data vendors rely on trust or slow manual review. Watch what happens when a worker submits lazy work."*
2. **0:15–0:30 (Show Rejection):** Click **`Cheated Excel (Hardcoded)`** → points out `REJECTED`, `0 formula cell(s) found`, composite capped at `40%`. Then click **`Unsafe Python (eval/os)`** → points out AST negative constraint violation.
3. **0:30–0:45 (Show Approval):** Click **`Valid Python (3/3 Tests)`** → points out `APPROVED`, 3/3 hidden unit tests passing, SHA-256 artifact hash, and attestation hash.
4. **0:45–1:00 (Close on Pilot):** Click **`Request AI Pilot`** → choose `250 Tasks`, show the transparent `5% SolWork fee` vs `20% legacy savings`, and offer a 72-hour pilot.

---

## 4. How to Deliver Your First $1,500–$5,000 Pilot THIS WEEK (No Waiting)
You do **not** need Kotani Pay automated or a Mainnet audit to fulfill your first 1–3 paid B2B pilots:
1. **Collect payment cleanly:** Client pays USDC (or invoice) into your pilot escrow/treasury wallet.
2. **Recruit 20–50 vetted Lagos devs/students:** Run them through a paid 3-minute qualification task graded by `/api/verify_artifact` (`backend/oracle/artifact_verifier.py`).
3. **Verify every deliverable deterministically:** Batch-verify submissions with `artifact_verifier.py` and export the SHA-256 + checklist QA report to the client.
4. **Pay workers manually in 1 batch:** Send USDC directly or batch-pay via OPay/Kuda from your pilot revenue.
5. **Reinvest pilot profit:** Use real client revenue + proof of delivery to close Kotani Pay B2B integration and seed funding.

