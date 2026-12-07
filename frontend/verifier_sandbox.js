/**
 * SolWork Protocol v2 — Live Programmatic Artifact Verifier UI Controller
 * Connects #live-artifact-verifier-root to POST /api/verify_artifact.
 *
 * Security Invariants (mandatory-secure-web-skills):
 * - Zero innerHTML, outerHTML, insertAdjacentHTML, document.write, eval, new Function.
 * - All DOM elements constructed strictly via document.createElement + textContent + appendChild + replaceChildren.
 * - Zero alert/confirm/prompt dialogs.
 */
(function (global) {
  'use strict';

  const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
  const ALLOWED_EXTENSIONS = {
    '.py': 'python',
    '.xlsx': 'xlsx',
    '.docx': 'docx'
  };

  const PRESETS = [
    { id: 'valid_python', label: 'Valid Python (3/3 Tests)', tone: 'pass' },
    { id: 'slop_python', label: 'Cheated Python (AI Slop)', tone: 'fail' },
    { id: 'banned_python', label: 'Unsafe Python (eval/os)', tone: 'fail' },
    { id: 'valid_xlsx', label: 'Valid Excel (Formula XML)', tone: 'pass' },
    { id: 'cheated_xlsx', label: 'Cheated Excel (Hardcoded)', tone: 'fail' },
    { id: 'valid_docx', label: 'Valid Styled Word (.docx)', tone: 'pass' }
  ];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function detectArtifactType(filename) {
    const lower = String(filename || '').toLowerCase();
    for (const [ext, type] of Object.entries(ALLOWED_EXTENSIONS)) {
      if (lower.endsWith(ext)) return type;
    }
    return null;
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });
  }

  function renderStatusMessage(container, message, isError) {
    const box = el(
      'div',
      isError ? 'av-status-msg av-status-error' : 'av-status-msg av-status-loading',
      message
    );
    container.replaceChildren(box);
  }

  function renderResult(container, payload) {
    const res = payload?.result;
    const meta = payload?.meta || {};
    if (!res || !res.scores) {
      renderStatusMessage(container, 'Unexpected verifier response.', true);
      return;
    }

    const decision = String(res.decision || 'REJECTED');
    const isApproved = decision === 'APPROVED';
    const isReview = decision === 'REVIEW_REQUIRED';

    const card = el('div', 'av-result-card');

    // Header row
    const header = el('div', 'av-result-header');
    const titleGroup = el('div', 'av-result-title-group');
    const filenameLabel = meta.filename || meta.originalFilename || res.taskId || 'Artifact';
    titleGroup.appendChild(el('div', 'av-result-filename', `${filenameLabel} (${String(res.artifactType || '').toUpperCase()})`));
    titleGroup.appendChild(
      el('div', 'av-result-sub', `Policy: ${res.aiPolicyMode || 'AI_ASSISTED_ALLOWED'} • Rubric ${res.rubricVersion || 'v1.0'}`)
    );

    const badgeClass = isApproved
      ? 'av-decision-badge av-badge-approved'
      : isReview
        ? 'av-decision-badge av-badge-review'
        : 'av-decision-badge av-badge-rejected';
    const badge = el('span', badgeClass, decision);

    header.appendChild(titleGroup);
    header.appendChild(badge);
    card.appendChild(header);

    // Metrics grid
    const metricsGrid = el('div', 'av-metrics-grid');
    const metricItems = [
      { label: 'Composite Score', value: `${res.scores.compositeScore}%` },
      { label: 'Deterministic Score', value: `${res.scores.deterministicCheckScore}%` },
      { label: 'Negative Constraints', value: res.scores.negativeConstraintPass ? 'PASS' : 'FAILED' },
      { label: 'AI Slop Signal', value: `${res.scores.aiSlopSignalScore}/100` }
    ];
    for (const m of metricItems) {
      const mBox = el('div', 'av-metric-box');
      mBox.appendChild(el('span', 'av-metric-label', m.label));
      mBox.appendChild(el('strong', 'av-metric-val', m.value));
      metricsGrid.appendChild(mBox);
    }
    card.appendChild(metricsGrid);

    // Checklist
    const checklistTitle = el('div', 'av-section-label', 'DETERMINISTIC COMPLIANCE CHECKLIST');
    card.appendChild(checklistTitle);

    const checklistEl = el('div', 'av-checklist');
    const items = Array.isArray(res.complianceChecklist) ? res.complianceChecklist : [];
    for (const item of items) {
      const row = el('div', item.passed ? 'av-check-item av-check-pass' : 'av-check-item av-check-fail');
      row.appendChild(el('span', 'av-check-icon', item.passed ? '✓' : '✗'));
      const textWrap = el('div', 'av-check-body');
      textWrap.appendChild(el('div', 'av-check-rule', item.rule || 'Check'));
      if (item.detail) {
        textWrap.appendChild(el('div', 'av-check-detail', item.detail));
      }
      row.appendChild(textWrap);
      checklistEl.appendChild(row);
    }
    card.appendChild(checklistEl);

    // Actionable feedback
    const feedback = Array.isArray(res.feedback) ? res.feedback : [];
    if (feedback.length > 0) {
      card.appendChild(el('div', 'av-section-label', 'REMEDIATION FEEDBACK'));
      const fbList = el('ul', 'av-feedback-list');
      for (const line of feedback) {
        fbList.appendChild(el('li', '', line));
      }
      card.appendChild(fbList);
    }

    // Hashes
    const hashBox = el('div', 'av-hash-box');
    hashBox.appendChild(el('div', 'av-hash-line', `Artifact SHA-256: ${res.artifactSha256 || 'n/a'}`));
    hashBox.appendChild(el('div', 'av-hash-line', `Attestation Hash: ${res.attestationPayloadHash || 'n/a'}`));
    card.appendChild(hashBox);

    container.replaceChildren(card);
  }

  async function callVerifierEndpoint(body, resultBox) {
    renderStatusMessage(resultBox, 'Running deterministic AST / OOXML & unit-test verification...', false);
    try {
      const resp = await fetch('/api/verify_artifact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        renderStatusMessage(resultBox, data.error || `Verification request failed (HTTP ${resp.status}).`, true);
        return;
      }
      renderResult(resultBox, data);
    } catch (_) {
      renderStatusMessage(
        resultBox,
        'Live verifier API is unreachable from static file mode. Deploy on Vercel or run with API server to test live.',
        true
      );
    }
  }

  function initArtifactVerifierSandbox() {
    const root = document.getElementById('live-artifact-verifier-root');
    if (!root) return;

    const wrapper = el('div', 'av-sandbox-card');

    // Top bar
    const topBar = el('div', 'av-top-bar');
    const headLeft = el('div', '');
    headLeft.appendChild(el('div', 'av-badge-pill', 'REAL PYTHON / OOXML ENGINE • ZERO MOCKS'));
    headLeft.appendChild(el('h3', 'av-heading', 'Live Programmatic Artifact Verifier'));
    headLeft.appendChild(
      el(
        'p',
        'av-subtext',
        'Click any preset below or upload a real .py, .xlsx, or .docx file (<= 2 MB) to inspect AST rules, hidden unit tests, XML formula cells, and AI-slop gating.'
      )
    );
    topBar.appendChild(headLeft);
    wrapper.appendChild(topBar);

    // Preset buttons
    const presetLabel = el('div', 'av-section-label', '1-CLICK LIVE TEST ARTIFACTS');
    wrapper.appendChild(presetLabel);

    const presetGrid = el('div', 'av-preset-grid');
    const resultBox = el('div', 'av-result-container');
    renderStatusMessage(resultBox, 'Select a preset above or upload a file to run deterministic verification.', false);

    for (const preset of PRESETS) {
      const btn = el('button', `av-preset-btn av-preset-${preset.tone}`, preset.label);
      btn.setAttribute('type', 'button');
      btn.addEventListener('click', () => {
        callVerifierEndpoint({ preset: preset.id }, resultBox);
      });
      presetGrid.appendChild(btn);
    }
    wrapper.appendChild(presetGrid);

    // Upload form
    const uploadBox = el('div', 'av-upload-box');
    uploadBox.appendChild(el('div', 'av-section-label', 'OR UPLOAD YOUR OWN ARTIFACT (.PY, .XLSX, .DOCX)'));

    const controlsRow = el('div', 'av-upload-controls');
    const fileInput = el('input', 'av-file-input');
    fileInput.setAttribute('type', 'file');
    fileInput.setAttribute('accept', '.py,.xlsx,.docx');
    fileInput.setAttribute('id', 'av-file-upload-input');

    const policySelect = el('select', 'av-policy-select');
    policySelect.setAttribute('aria-label', 'AI Policy Mode');
    const optAi = el('option', '', 'AI-Assisted Allowed');
    optAi.setAttribute('value', 'AI_ASSISTED_ALLOWED');
    const optHuman = el('option', '', 'Human-Grounded Only');
    optHuman.setAttribute('value', 'HUMAN_GROUNDED_ONLY');
    policySelect.appendChild(optAi);
    policySelect.appendChild(optHuman);

    const verifyBtn = el('button', 'btn-run-sandbox av-upload-btn', 'Verify Uploaded File');
    verifyBtn.setAttribute('type', 'button');

    verifyBtn.addEventListener('click', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) {
        renderStatusMessage(resultBox, 'Please choose a .py, .xlsx, or .docx file first.', true);
        return;
      }
      const artifactType = detectArtifactType(file.name);
      if (!artifactType) {
        renderStatusMessage(resultBox, 'Unsupported file type. Only .py, .xlsx, and .docx files are allowed.', true);
        return;
      }
      if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
        renderStatusMessage(resultBox, 'File must be between 1 byte and 2 MB.', true);
        return;
      }
      try {
        const contentBase64 = await readFileAsBase64(file);
        await callVerifierEndpoint(
          {
            filename: file.name,
            artifactType,
            aiPolicyMode: policySelect.value,
            contentBase64
          },
          resultBox
        );
      } catch (_) {
        renderStatusMessage(resultBox, 'Failed to read selected file.', true);
      }
    });

    controlsRow.appendChild(fileInput);
    controlsRow.appendChild(policySelect);
    controlsRow.appendChild(verifyBtn);
    uploadBox.appendChild(controlsRow);
    wrapper.appendChild(uploadBox);
    wrapper.appendChild(resultBox);

    root.replaceChildren(wrapper);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initArtifactVerifierSandbox);
  } else {
    initArtifactVerifierSandbox();
  }
})(window);

