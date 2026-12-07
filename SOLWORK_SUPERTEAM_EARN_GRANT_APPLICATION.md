# 🇳🇬 SolWork Protocol: Superteam Earn Grant Application
**Program**: Solana Foundation Nigeria Grants / Superteam Earn Micro-Grants  
**Grant Amount Requested**: $10,000 USDC (Equity-Free)  
**Project Name**: SolWork Protocol  
**Live Demo**: https://solwork.vercel.app  
**GitHub Repository**: https://github.com/0xtryhardx0/SOLWORK  
**Smart Contract (Devnet)**: `D6Ft7B9d32DbEaGegkMtBwHaUqJsdGiiDvayiyHhSZPy`  
**Founder**: Erioluwa Ayodeji (Lagos, Nigeria)  

---

## 1. Executive Summary & One-Liner
**SolWork is an autonomous AI data microtasking and escrow protocol on Solana that enables African developers and students to earn in sub-second SPL USDC, verified by an on-chain Multimodal AI Oracle, with instant automated withdrawals to Nigerian bank accounts (OPay, Kuda) in under 30 seconds.**

---

## 2. Problem Statement
In Nigeria, hundreds of thousands of English-fluent, STEM-educated university students and graduates face extreme barriers to global digital labor:
1. **High Take-Rates & Exploitation**: Centralized platforms (Upwork, Remotasks, Scale AI, Appen) extract 15% to 25% in platform take-rates.
2. **Settlement Delays**: Payouts take 7 to 14 days to clear international banking rails and local FX wire transfers.
3. **Arbitrary Account Freezes**: Nigerian freelancers are routinely banned or had funds withheld by PayPal, Upwork, and Payoneer without recourse.
4. **The Web3 Usability Barrier**: Most Nigerian students are intimidated by crypto seed phrases, gas fees, and the risk of P2P fraud on centralized exchanges.

---

## 3. The SolWork v2 Solution
SolWork abstracts away all crypto friction while maintaining 100% non-custodial decentralized settlement on the Solana Virtual Machine (SVM):

* **"Invisible Web3" Onboarding**: Users sign in with Google in 1 tap via Turnkey MPC embedded keypairs. Zero seed phrase anxiety.
* **Paid 3-Minute Micro-Auditions (Zero Unpaid Interviews / Zero Geo-Blocks)**: Replaces 30-minute unpaid webcam interviews and blanket country geo-blocks with a single paid 3-minute qualification task. Passing (`>= 85%`) unlocks immediate audition payout and bounty pool access.
* **Zero-Dependency Programmatic Artifact Verifier + Multimodal LLM-as-a-Judge**: Before hitting the LLM oracle, `backend/oracle/artifact_verifier.py` deterministically audits `.py` ASTs & isolated hidden unit tests, `.xlsx` formula XML (rejecting hardcoded static sheets), and `.docx` OOXML Heading styles/Auto-TOC/Track Changes. Tasks support both `AI_ASSISTED_ALLOWED` (frontier-failure coding/office work with AI-slop filtering) and `HUMAN_GROUNDED_ONLY` (native voice/vision/rationales with 2× weighted hidden honeypots), issuing an Ed25519 attestation hash in ~3 seconds that unlocks the Anchor PDA escrow.
* **Instant Nigerian Fiat Off-Ramping**: Workers can click "Cash Out" and withdraw directly in Nigerian Naira to OPay, Kuda, PalmPay, or GTBank in 20 seconds at fair market rates (₦1,685/USDC) via Kotani Pay & the MultiHopper B2B router.
* **Ultra-Low Cost & Sub-Second Settlement**: Solana's 400ms slot times allow micro-payouts ($0.10 to $5.00) with sub-penny transaction fees that are impossible on Ethereum or Layer 2s.

---

## 4. Current Prototype Status & Traction
* ✅ **Anchor Smart Contract**: Deployed on Solana Devnet (`D6Ft7B9d32DbEaGegkMtBwHaUqJsdGiiDvayiyHhSZPy`) with non-custodial PDA milestone vault releases.
* ✅ **Live Web App**: Production frontend live at [solwork.vercel.app](https://solwork.vercel.app).
* ✅ **Programmatic Artifact Verifier & AI Evaluation Oracle**: Deterministic Python/OOXML verifier (`backend/oracle/artifact_verifier.py`, **10/10 unit & integration tests passing**) paired with serverless `/api/evaluate` rubric parsing, synthetic AI-slop detection, 2× honeypot fast-track routing, and Ed25519 attestation proofs.
* ✅ **MultiHopper & Fiat Gateway**: Interactive off-ramp drawer supporting 8 Nigerian commercial and digital banks.
* ✅ **Live Outreach & Pilot Pipeline**: Direct outreach dispatched to **13 African & global AI organizations** (Zindi Africa, Data Science Nigeria, Lelapa AI — support ticket logged, Masakhane Research Collective, Sunbird AI, Karya, Amini, PublicAI, Deep Learning Indaba, CcHUB Lagos, Jacaranda Health, EleutherAI, and Lacuna Fund), alongside Sahara AI and Allora Network.

---

## 5. Milestone Roadmap & Budget Allocation ($10,000 USDC)

| Milestone | Target Deliverable | Timeline | Budget |
| :--- | :--- | :--- | :--- |
| **Milestone 1: Mainnet Contract Deployment & Security Audit** | Deploy audited Anchor program to Solana Mainnet-Beta with PDA treasury controls, multi-sig guardrails, and automated fee distribution. | Month 1 | **$3,000 USDC** |
| **Milestone 2: Worker Bounty Seed Pool (Campus Onboarding)** | Fund the first verified task bounty pool to pay our initial batch of 500 Nigerian university student contributors for 5,000 real-world AI evaluation and audio transcription tasks. | Month 2 | **$4,000 USDC** |
| **Milestone 3: Production Off-Ramp API Integration & AI Oracle Scaling** | Finalize live B2B API contracts with Kotani Pay / Yellow Card for production NIBSS settlements and connect live multimodal Gemini Flash 2.0 evaluation pipeline. | Month 2–3 | **$2,000 USDC** |
| **Milestone 4: Superteam Demo Day & Ecosystem Growth** | Deliver live 3-minute lightning demo at Superteam Nigeria Community Call, open-source the AI Oracle validator SDK, and publish complete case study metrics. | Month 3 | **$1,000 USDC** |

---

## 6. Why This Elevates Superteam Nigeria & The Solana Ecosystem
1. **Real-World Utility Over Speculation**: Gives hundreds of Nigerian students a reason to interact with the Solana blockchain every single day to earn their livelihoods.
2. **Massive On-Chain Transaction Velocity**: Microtasking generates high transaction density (thousands of daily PDA claims and treasury disbursements), showcasing Solana's high TPS capabilities to global AI enterprises.
3. **The Web2 $\rightarrow$ Web3 On-Ramp**: By providing instant Naira bank payouts, SolWork acts as the single most effective grassroots on-ramp for bringing non-crypto native Africans into the Solana ecosystem.

---

## 7. Submission Checklist & Channels
* **Portal**: Submit via [earn.superteam.fun](https://earn.superteam.fun) under *Solana Foundation Nigeria Grants*.
* **Telegram Contact**: Post in Superteam Nigeria Main Chat / DM Community Leads.

