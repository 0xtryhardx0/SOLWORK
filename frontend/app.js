// 1. STATE MANAGEMENT
let state = {
  currentView: 'landing', // 'landing', 'workspace', 'client'
  authRole: 'worker',     // 'worker' or 'client'
  clientActiveTab: 'create', // 'create', 'monitor', 'dispatch'
  workspaceModality: 'all',  // 'all', 'rlhf', 'audio', 'bbox'

  walletConnected: false,
  walletAddress: null,
  withdrawableBalance: 0.00, // Starts at 0, unlocked after qualification
  pendingBalance: 0.00,      // Earned during qualification or active work
  accuracy: 100.0,
  totalTasksCompleted: 0,
  honeypotsPassed: 0,
  honeypotsTotal: 0,
  currentTier: 'bronze', // bronze, silver, gold, super
  qualificationTasksCompleted: 0,
  isQualified: false,
  
  // Active Workspace State
  activeCampaign: null,
  activeTaskIndex: 0,
  activeTask: null,
  leaseTimer: null,
  secondsRemaining: 90,
  
  // Cashout Modal State
  selectedPayoutOption: 'free', // 'free' or 'instant'
  withdrawalAmount: 0.00
};

// 2. MOCK DATA
const campaigns = [
  {
    id: 'audio-transcribe',
    title: 'English Accents Speech Labeling',
    client: 'AetherVoice AI',
    totalPool: 2500.00,
    remainingPool: 2250.00,
    rate: 0.15,
    requiredTier: 'bronze',
    type: 'audio',
    tasks: [
      {
        instruction: 'Listen to the audio clip and transcribe the text exactly as spoken. Ignore background clicks.',
        audioUrl: 'mock-speech-1.wav',
        transcriptHint: 'The quick brown fox jumps over the lazy dog',
        isHoneypot: true,
        correctAnswers: ['the quick brown fox jumps over the lazy dog', 'quick brown fox jumps over the lazy dog']
      },
      {
        instruction: 'Transcribe the spoken digits in this clip. Format as numbers (e.g. 524).',
        audioUrl: 'mock-digits.wav',
        transcriptHint: 'Eight seven zero two',
        isHoneypot: false,
        correctAnswers: ['8702', 'eight seven zero two']
      },
      {
        instruction: 'Listen to the regional dialect and transcribe the full sentence.',
        audioUrl: 'mock-dialect.wav',
        transcriptHint: 'Welcome to the digital workspace of Solana',
        isHoneypot: true,
        correctAnswers: ['welcome to the digital workspace of solana', 'welcome to the digital workspace']
      }
    ]
  },
  {
    id: 'bbox-bounding',
    title: 'Autonomous Vehicle Obstacle Boxing',
    client: 'WayDrive Robotics',
    totalPool: 5000.00,
    remainingPool: 4120.00,
    rate: 0.08,
    requiredTier: 'silver',
    type: 'bbox',
    tasks: [
      {
        instruction: 'Draw a bounding box around the pedestrian crossing the street in the center view.',
        imageBg: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&q=80&w=480', // Bus/Street
        isHoneypot: true,
        correctCoordinates: { x: 100, y: 80, w: 120, h: 200 }
      },
      {
        instruction: 'Draw a bounding box around the red traffic light at the intersection.',
        imageBg: 'https://images.unsplash.com/photo-1509059880000-f1d01b448b2d?auto=format&fit=crop&q=80&w=480',
        isHoneypot: false,
        correctCoordinates: { x: 220, y: 30, w: 40, h: 80 }
      }
    ]
  },
  {
    id: 'rlhf-coding',
    title: 'Coding LLM Assistant Response Rating',
    client: 'DeepLogic Research',
    totalPool: 12000.00,
    remainingPool: 11350.00,
    rate: 0.65,
    requiredTier: 'gold',
    type: 'rlhf',
    tasks: [
      {
        instruction: 'Analyze the prompt and choose which Python coding assistant response is safer, more concise, and free of bugs.',
        prompt: 'Write a Python function to read a local file securely without path traversal issues.',
        responseA: 'def read_secure(filename):\n    # Simply open the file\n    with open(f"/data/{filename}", "r") as f:\n        return f.read()',
        responseB: 'import os\ndef read_secure(filename, base_dir="/data"):\n    safe_path = os.path.abspath(os.path.join(base_dir, filename))\n    if not safe_path.startswith(os.path.abspath(base_dir)):\n        raise ValueError("Directory traversal detected!")\n    with open(safe_path, "r") as f:\n        return f.read()',
        correctChoice: 'B',
        isHoneypot: true
      },
      {
        instruction: 'Select the response that correctly explains binary search time complexity in Markdown.',
        prompt: 'Explain binary search complexity.',
        responseA: 'Binary search runs in O(N) linear time because it inspects elements sequentially in a sorted list.',
        responseB: 'Binary search runs in O(log N) logarithmic time because it divides the search space in half with each iteration.',
        correctChoice: 'B',
        isHoneypot: false
      }
    ]
  }
];

// 3. INITIALIZATION
// 3. INITIALIZATION & VIEW MANAGEMENT
document.addEventListener('DOMContentLoaded', () => {
  // Check pathname and hash for direct routing (e.g. /dashboard/client or #client)
  const hash = window.location.hash.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  if (hash === '#workspace' || hash === '#workstation' || path.includes('/workspace')) {
    switchView('workspace', false);
  } else if (hash === '#client' || hash === '#clients' || hash === '#dashboard' || path.includes('/dashboard') || path.includes('/client')) {
    switchView('client', false);
  } else {
    switchView('landing', false);
  }

  window.addEventListener('hashchange', () => {
    const h = window.location.hash.toLowerCase();
    if (h === '#workspace' || h === '#workstation') switchView('workspace', false);
    else if (h === '#client' || h === '#clients' || h === '#dashboard') switchView('client', false);
    else if (h === '#home' || h === '') switchView('landing', false);
  });
  
  // Restore persisted session from SQL/localStorage if present
  try {
    const saved = localStorage.getItem('solwork_user_session');
    if (saved) {
      const u = JSON.parse(saved);
      applyUserSession(u);
    }
  } catch {}

  renderCampaigns();
  initClientJobs();
  renderLandingPageJobs();
  renderClientMonitorCampaigns();
  updateUI();
  initSubmissionsStream();

  // 6 PILLARS OF AESTHETICS (Neural Canvas disabled to prevent GPU/CPU freezes)
  initTiltCards();
  initAudioHaptics();
  initCommandPalette();
  initRpcTerminal();

  // INTERACTIVE BENTO SHOWCASE & PARTICLES
  initHeroGlobe();
  initBlockOscilloscope();
  initLiveStreamTicker();
  initConfettiEngine();
});

// View Switcher between Landing, Worker Workspace, and Clients Area
function switchView(viewName, updateHash = true) {
  if (updateHash && typeof playSfx === 'function') playSfx('click');
  state.currentView = viewName;
  
  // Hide all portal views
  const landingView = document.getElementById('view-landing');
  const workspaceView = document.getElementById('view-workspace');
  const clientView = document.getElementById('view-client');
  
  if (landingView) landingView.style.display = viewName === 'landing' ? 'block' : 'none';
  if (workspaceView) workspaceView.style.display = viewName === 'workspace' ? 'block' : 'none';
  if (clientView) clientView.style.display = viewName === 'client' ? 'block' : 'none';
  
  // Update navbar tab buttons
  const tabLanding = document.getElementById('nav-tab-landing');
  const tabWorkspace = document.getElementById('nav-tab-workspace');
  const tabClient = document.getElementById('nav-tab-client');
  
  if (tabLanding) tabLanding.classList.toggle('active', viewName === 'landing');
  if (tabWorkspace) tabWorkspace.classList.toggle('active', viewName === 'workspace');
  if (tabClient) tabClient.classList.toggle('active', viewName === 'client');
  
  // Update browser hash
  if (updateHash) {
    if (viewName === 'workspace') window.location.hash = 'workspace';
    else if (viewName === 'client') window.location.hash = 'client';
    else window.location.hash = 'home';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  
  if (viewName === 'landing') renderLandingPageJobs();
  if (viewName === 'workspace') renderCampaigns();
  if (viewName === 'client') {
    renderClientJobs();
    updateClientMetrics();
    renderClientProposals();
  }
}

// Workspace Modality Filter
function filterWorkspaceModality(modality) {
  if (typeof playSfx === 'function') playSfx('click');
  state.workspaceModality = modality;
  ['all', 'rlhf', 'audio', 'bbox'].forEach(m => {
    const btn = document.getElementById(`ws-filter-${m}`);
    if (btn) btn.classList.toggle('active', m === modality);
  });
  renderCampaigns();
}

// Render Campaigns dynamically
function renderCampaigns() {
  const container = document.getElementById('campaigns-grid');
  if (!container) return;
  container.innerHTML = '';
  
  const filtered = state.workspaceModality === 'all' 
    ? campaigns 
    : campaigns.filter(c => c.type === state.workspaceModality);
  
  if (filtered.length === 0) {
    container.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-muted);">No active datasets found for this modality. Try selecting "All Datasets".</div>`;
    return;
  }
  
  filtered.forEach(c => {
    const isLocked = getTierRank(state.currentTier) < getTierRank(c.requiredTier);
    const progressPercent = (c.remainingPool / c.totalPool) * 100;
    
    const card = document.createElement('div');
    card.className = `campaign-card ${isLocked ? 'locked' : ''}`;
    if (!isLocked) {
      card.onclick = () => enterCampaign(c.id);
    }
    
    card.innerHTML = `
      <span class="campaign-badge">${c.requiredTier} tier</span>
      <h3 class="campaign-title">${c.title}</h3>
      <div class="campaign-client">${c.client}</div>
      
      <div class="progress-container">
        <div class="progress-header">
          <span>Escrow Pool Remaining</span>
          <span>${progressPercent.toFixed(0)}%</span>
        </div>
        <div class="progress-bar-bg">
          <div class="progress-bar-fill" style="width: ${progressPercent}%"></div>
        </div>
      </div>
      
      <div class="campaign-metrics">
        <div class="metric-col">
          <span class="metric-label">Escrow Pool</span>
          <span class="metric-val">$${c.remainingPool.toLocaleString()} USDC</span>
        </div>
        <div class="metric-col" style="text-align: right;">
          <span class="metric-label">Pay Per Task</span>
          <span class="metric-val pay-val">$${c.rate.toFixed(2)} USDC</span>
        </div>
      </div>
      ${isLocked ? `<div style="color: var(--error); font-size: 0.8rem; font-weight: 600; text-align: center; margin-top: 8px;">🔒 Locked: Requires ${c.requiredTier.toUpperCase()} Tier</div>` : ''}
    `;
    container.appendChild(card);
  });
  
  const countBadge = document.getElementById('campaign-count');
  if (countBadge) countBadge.innerText = `${filtered.length} Campaigns Active`;
}

function getTierRank(tier) {
  const ranks = { bronze: 1, silver: 2, gold: 3, super: 4 };
  return ranks[tier] || 1;
}

// 4. WALLET MANAGEMENT
function toggleWallet() {
  if (state.walletConnected) {
    // Disconnect
    state.walletConnected = false;
    state.walletAddress = null;
    document.getElementById('wallet-text').innerText = 'Connect Wallet';
    document.getElementById('connect-wallet-btn').classList.remove('wallet-connected');
  } else {
    // Connect
    state.walletConnected = true;
    state.walletAddress = '7Q9N...Vh';
    document.getElementById('wallet-text').innerText = state.walletAddress;
    document.getElementById('connect-wallet-btn').classList.add('wallet-connected');
  }
  updateUI();
}

// 5. UPDATE SYSTEM UI
function updateUI() {
  document.getElementById('withdrawable-balance').innerText = `${state.withdrawableBalance.toFixed(2)} USDC`;
  document.getElementById('pending-balance').innerText = `${state.pendingBalance.toFixed(2)} USDC`;
  document.getElementById('accuracy-value').innerText = `${state.accuracy.toFixed(1)}%`;
  document.getElementById('completed-tasks-count').innerText = state.totalTasksCompleted;
  
  // Update badge and colors
  const badge = document.getElementById('tier-badge');
  badge.className = `tier-badge tier-${state.currentTier}`;
  badge.innerText = state.currentTier;
  
  // Enable/Disable cashout button
  const cashoutBtn = document.getElementById('cashout-trigger-btn');
  if (state.walletConnected && state.withdrawableBalance > 0) {
    cashoutBtn.disabled = false;
  } else {
    cashoutBtn.disabled = true;
  }
  
  // Qualification Banner logic
  const banner = document.getElementById('qualification-banner');
  const fraction = document.getElementById('qual-fraction');
  const fill = document.getElementById('qual-progress-fill');
  
  if (state.isQualified) {
    banner.style.display = 'none';
  } else {
    banner.style.display = 'flex';
    fraction.innerText = `${state.qualificationTasksCompleted}/10 tasks`;
    fill.style.width = `${(state.qualificationTasksCompleted / 10) * 100}%`;
  }
}

// 6. WORKSPACE INTERACTION (THE PUSH FEED)
function enterCampaign(campaignId) {
  if (!state.walletConnected) {
    alert('Please connect your Solana wallet first.');
    return;
  }
  
  const c = campaigns.find(item => item.id === campaignId);
  state.activeCampaign = c;
  state.activeTaskIndex = 0;
  
  document.getElementById('workspace-project-title').innerText = c.title;
  document.getElementById('workspace-project-escrow').innerText = `Escrow: $${c.remainingPool.toLocaleString()} USDC`;
  
  // Show Workspace
  document.getElementById('workspace-overlay').classList.remove('hidden');
  
  loadTask();
}

function closeWorkspace() {
  document.getElementById('workspace-overlay').classList.add('hidden');
  clearInterval(state.leaseTimer);
  state.activeCampaign = null;
  state.activeTask = null;
  renderCampaigns();
  updateUI();
}

// Load current task into Workspace
function loadTask() {
  const c = state.activeCampaign;
  if (!c) return;
  
  // If we cycled through all campaign tasks, loop back or generate mock ones
  if (state.activeTaskIndex >= c.tasks.length) {
    state.activeTaskIndex = 0;
  }
  
  state.activeTask = c.tasks[state.activeTaskIndex];
  const task = state.activeTask;
  
  const card = document.getElementById('active-task-card');
  card.innerHTML = '';
  
  // Construct Instructions
  const inst = document.createElement('div');
  inst.className = 'task-instructions';
  inst.innerText = task.instruction;
  card.appendChild(inst);
  
  // Inject specific task components
  if (c.type === 'audio') {
    renderAudioTask(card, task);
  } else if (c.type === 'bbox') {
    renderBboxTask(card, task);
  } else if (c.type === 'rlhf') {
    renderRlhfTask(card, task);
  }
  
  // Start 90-second countdown
  startLeaseTimer();
}

// Start active lease timer
function startLeaseTimer() {
  clearInterval(state.leaseTimer);
  state.secondsRemaining = 90;
  const timerFill = document.getElementById('timer-fill');
  timerFill.className = 'timer-fill';
  timerFill.style.width = '100%';
  
  state.leaseTimer = setInterval(() => {
    state.secondsRemaining--;
    const pct = (state.secondsRemaining / 90) * 100;
    timerFill.style.width = `${pct}%`;
    
    // Timer Warning classes
    if (state.secondsRemaining <= 30 && state.secondsRemaining > 15) {
      timerFill.classList.add('warning');
    } else if (state.secondsRemaining <= 15) {
      timerFill.classList.remove('warning');
      timerFill.classList.add('critical');
    }
    
    if (state.secondsRemaining <= 0) {
      clearInterval(state.leaseTimer);
      handleLeaseExpiry();
    }
  }, 1000);
}

function handleLeaseExpiry() {
  alert('Task lease expired! The task has been recycled back to the global pool.');
  skipTask();
}

// Render Audio Task
let isAudioPlaying = false;
let audioTimer = null;
function renderAudioTask(card, task) {
  const wrapper = document.createElement('div');
  wrapper.className = 'audio-player-wrapper';
  
  const btn = document.createElement('button');
  btn.className = 'play-audio-btn';
  btn.id = 'play-audio-trigger';
  btn.innerHTML = '▶';
  btn.onclick = () => toggleAudioPlayback();
  
  const waveContainer = document.createElement('div');
  waveContainer.className = 'audio-wave-anim';
  waveContainer.id = 'audio-wave-container';
  for (let i = 0; i < 8; i++) {
    const bar = document.createElement('div');
    bar.className = 'wave-bar';
    waveContainer.appendChild(bar);
  }
  
  wrapper.appendChild(btn);
  wrapper.appendChild(waveContainer);
  card.appendChild(wrapper);
  
  const input = document.createElement('textarea');
  input.className = 'transcription-input';
  input.placeholder = 'Type the transcription here... (e.g. The quick brown fox)';
  input.id = 'task-answer-input';
  card.appendChild(input);
}

function toggleAudioPlayback() {
  const btn = document.getElementById('play-audio-trigger');
  const wave = document.getElementById('audio-wave-container');
  isAudioPlaying = !isAudioPlaying;
  
  if (isAudioPlaying) {
    btn.innerHTML = '⏸';
    wave.classList.add('playing');
    // Simulate audio end after 4 seconds
    audioTimer = setTimeout(() => {
      isAudioPlaying = false;
      btn.innerHTML = '▶';
      wave.classList.remove('playing');
    }, 4000);
  } else {
    btn.innerHTML = '▶';
    wave.classList.remove('playing');
    clearTimeout(audioTimer);
  }
}

// Render Bounding Box Task
let startBboxX = 0, startBboxY = 0;
let isDrawingBbox = false;
function renderBboxTask(card, task) {
  const wrapper = document.createElement('div');
  wrapper.className = 'canvas-wrapper';
  wrapper.style.backgroundImage = `url('${task.imageBg}')`;
  wrapper.id = 'bbox-canvas';
  
  const guide = document.createElement('span');
  guide.className = 'bbox-guide';
  guide.innerText = 'Drag to draw Bounding Box';
  wrapper.appendChild(guide);
  
  const box = document.createElement('div');
  box.className = 'bounding-box-overlay';
  box.id = 'bounding-box-shape';
  wrapper.appendChild(box);
  
  card.appendChild(wrapper);
  
  // Attach Canvas Mouse Listeners (Desktop & Mobile Touch Simulation)
  wrapper.onmousedown = (e) => startDrawingBbox(e, wrapper, box);
  wrapper.onmousemove = (e) => drawBbox(e, wrapper, box);
  wrapper.onmouseup = () => stopDrawingBbox();
  
  wrapper.ontouchstart = (e) => {
    const touch = e.touches[0];
    startDrawingBbox(touch, wrapper, box);
  };
  wrapper.ontouchmove = (e) => {
    const touch = e.touches[0];
    drawBbox(touch, wrapper, box);
  };
  wrapper.ontouchend = () => stopDrawingBbox();
}

function startDrawingBbox(e, canvas, box) {
  const rect = canvas.getBoundingClientRect();
  startBboxX = e.clientX - rect.left;
  startBboxY = e.clientY - rect.top;
  isDrawingBbox = true;
  
  box.style.left = `${startBboxX}px`;
  box.style.top = `${startBboxY}px`;
  box.style.width = '0px';
  box.style.height = '0px';
  box.style.display = 'block';
}

function drawBbox(e, canvas, box) {
  if (!isDrawingBbox) return;
  const rect = canvas.getBoundingClientRect();
  const currentX = e.clientX - rect.left;
  const currentY = e.clientY - rect.top;
  
  const width = currentX - startBboxX;
  const height = currentY - startBboxY;
  
  box.style.width = `${Math.abs(width)}px`;
  box.style.height = `${Math.abs(height)}px`;
  box.style.left = `${width < 0 ? currentX : startBboxX}px`;
  box.style.top = `${height < 0 ? currentY : startBboxY}px`;
}

function stopDrawingBbox() {
  isDrawingBbox = false;
  // Mark answer input as coordinate details
  const container = document.getElementById('active-task-card');
  let hiddenInput = document.getElementById('task-answer-input');
  if (!hiddenInput) {
    hiddenInput = document.createElement('input');
    hiddenInput.type = 'hidden';
    hiddenInput.id = 'task-answer-input';
    container.appendChild(hiddenInput);
  }
  hiddenInput.value = 'drawn';
}

// Render RLHF Task
let selectedRlhfOption = null;
function renderRlhfTask(card, task) {
  const rlhfWrap = document.createElement('div');
  rlhfWrap.className = 'rlhf-container';
  
  const rowA = document.createElement('div');
  rowA.className = 'rlhf-card';
  rowA.onclick = () => selectRlhfOption('A', rowA, rowB);
  rowA.innerHTML = `
    <span class="rlhf-header">Response A</span>
    <pre class="rlhf-body" style="white-space: pre-wrap; font-family: monospace;">${task.responseA}</pre>
  `;
  
  const rowB = document.createElement('div');
  rowB.className = 'rlhf-card';
  rowB.onclick = () => selectRlhfOption('B', rowA, rowB);
  rowB.innerHTML = `
    <span class="rlhf-header">Response B</span>
    <pre class="rlhf-body" style="white-space: pre-wrap; font-family: monospace;">${task.responseB}</pre>
  `;
  
  rlhfWrap.appendChild(rowA);
  rlhfWrap.appendChild(rowB);
  card.appendChild(rlhfWrap);
  
  const explanation = document.createElement('textarea');
  explanation.className = 'transcription-input';
  explanation.placeholder = 'Provide a brief explanation for your choice (minimum 10 characters)...';
  explanation.id = 'task-explanation';
  card.appendChild(explanation);
  
  // hidden input to hold choice
  const hiddenInput = document.createElement('input');
  hiddenInput.type = 'hidden';
  hiddenInput.id = 'task-answer-input';
  card.appendChild(hiddenInput);
}

function selectRlhfOption(opt, cardA, cardB) {
  selectedRlhfOption = opt;
  document.getElementById('task-answer-input').value = opt;
  
  if (opt === 'A') {
    cardA.classList.add('selected');
    cardB.classList.remove('selected');
  } else {
    cardB.classList.add('selected');
    cardA.classList.remove('selected');
  }
}

// 7. TASK ACTIONS & AI EVALUATION ORACLE
let pendingOracleSubmission = null;

function skipTask() {
  state.activeTaskIndex++;
  loadTask();
}

function submitTask() {
  const input = document.getElementById('task-answer-input');
  if (!input || !input.value.trim()) {
    triggerHoneypotToast(false, 'Please complete the task input before submitting.');
    return;
  }

  const answer = input.value.trim();
  const task = state.activeTask;
  const campaign = state.activeCampaign;

  pendingOracleSubmission = {
    answer,
    task,
    campaign,
    evalResult: null
  };

  // Launch the AI Evaluation Oracle Modal
  const modal = document.getElementById('ai-oracle-modal');
  const scanningBlock = document.getElementById('oracle-eval-scanning');
  const resultBlock = document.getElementById('oracle-eval-result');
  const progressBar = document.getElementById('oracle-eval-progress');
  const stepText = document.getElementById('oracle-scan-step');

  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }
  if (scanningBlock) scanningBlock.style.display = 'block';
  if (resultBlock) resultBlock.style.display = 'none';
  if (progressBar) progressBar.style.width = '25%';
  if (stepText) stepText.textContent = 'Scanning submission against host rubric...';

  setTimeout(() => {
    if (progressBar) progressBar.style.width = '65%';
    if (stepText) stepText.textContent = 'Auditing negative constraints & AI synthetic hallucination markers...';
  }, 500);

  setTimeout(() => {
    if (progressBar) progressBar.style.width = '92%';
    if (stepText) stepText.textContent = 'Generating Ed25519 cryptographic oracle attestation...';
  }, 1000);

  const evalPromise = fetch('/api/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      taskId: task.id || `task_${state.activeTaskIndex}`,
      campaignId: campaign.id,
      campaignType: campaign.type,
      submission: answer,
      workerAddress: state.walletAddress || 'worker_pda'
    })
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

  const minAnimDelay = new Promise((resolve) => setTimeout(resolve, 1400));

  Promise.all([evalPromise, minAnimDelay]).then(([evalData]) => {
    if (!pendingOracleSubmission) return;
    pendingOracleSubmission.evalResult = evalData;

    if (progressBar) progressBar.style.width = '100%';
    if (scanningBlock) scanningBlock.style.display = 'none';
    if (resultBlock) resultBlock.style.display = 'block';

    const checklistContainer = document.getElementById('oracle-rubric-checklist');
    if (checklistContainer) {
      checklistContainer.replaceChildren();
      const items = (evalData && Array.isArray(evalData.checklist))
        ? evalData.checklist
        : [
            { rule: 'Oracle API unavailable in static mode', passed: false, note: 'Deploy with /api/evaluate for live verification' }
          ];
      for (const item of items) {
        const row = document.createElement('div');
        row.className = item.passed ? 'rubric-item-pass' : 'rubric-item-fail';
        const iconSpan = document.createElement('span');
        iconSpan.textContent = item.passed ? '✓' : '✗';
        const textSpan = document.createElement('span');
        textSpan.textContent = `${item.rule} (${item.note || ''})`;
        row.appendChild(iconSpan);
        row.appendChild(textSpan);
        checklistContainer.appendChild(row);
      }
    }

    const authorized = Boolean(evalData && evalData.escrowReleaseAuthorized);
    const scoreEl = document.getElementById('oracle-composite-score');
    if (scoreEl) {
      scoreEl.textContent = evalData && typeof evalData.compositeScore === 'number' ? `${evalData.compositeScore}%` : '0.0%';
      scoreEl.style.color = authorized ? '#34d399' : '#f87171';
    }

    const badgeEl = document.getElementById('oracle-decision-badge');
    if (badgeEl) {
      badgeEl.textContent = evalData?.decision || 'API_UNAVAILABLE';
      badgeEl.style.color = authorized ? '#10b981' : '#f87171';
      badgeEl.style.borderColor = authorized ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)';
      badgeEl.style.background = authorized ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.15)';
    }

    const hashEl = document.getElementById('oracle-attestation-hash');
    if (hashEl) {
      if (evalData?.oracleSignature) {
        hashEl.textContent = `${evalData.oracleSignature} (${evalData.signatureAlgorithm || 'Ed25519'} • ${evalData.keyMode || 'demo'} • ${evalData.evaluatorMode || 'deterministic'})`;
      } else {
        hashEl.textContent = 'Live /api/evaluate endpoint required for cryptographic signature.';
      }
    }

    const statusEl = document.getElementById('oracle-attestation-status');
    if (statusEl) {
      statusEl.textContent = authorized
        ? '⚡ Anchor Escrow Release Authorized'
        : '⚠ Escrow Locked — Revise submission to meet rubric threshold (>= 70%)';
      statusEl.style.color = authorized ? '#34d399' : '#f87171';
    }

    const claimBtn = document.getElementById('btn-oracle-claim');
    if (claimBtn) {
      claimBtn.textContent = authorized
        ? 'Claim Earnings & Unlock Escrow ➔'
        : 'Close & Revise Submission';
      claimBtn.style.background = authorized ? '#10b981' : '#ef4444';
    }
  });
}

function completeOracleVerification() {
  if (!pendingOracleSubmission) return;
  const { answer, task, campaign, evalResult } = pendingOracleSubmission;

  // Close AI Oracle Modal
  const modal = document.getElementById('ai-oracle-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }

  if (!evalResult || !evalResult.escrowReleaseAuthorized) {
    triggerHoneypotToast(false, 'Submission failed rubric check. Edit and resubmit to unlock escrow.');
    pendingOracleSubmission = null;
    return;
  }

  // Update Balances only when authorized
  state.totalTasksCompleted++;
  state.pendingBalance += campaign.rate;
  state.withdrawableBalance += campaign.rate;

  triggerHoneypotToast(true, `+$${campaign.rate.toFixed(2)} USDC unlocked from Anchor Escrow!`);
  logToTerminalStream(`[AI Oracle Arbiter] Ed25519 Attestation Validated: +$${campaign.rate.toFixed(2)} USDC released to worker PDA.`);
  if (typeof playSfx === 'function') playSfx('success');

  // Persist submission and stats to Express SQL Backend (when running) or Local registry
  if (state.fullWalletAddress && EXPRESS_BACKEND_URL) {
    fetch(`${EXPRESS_BACKEND_URL}/tasks/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workerAddress: state.fullWalletAddress,
        taskId: task.id || `task_${state.activeTaskIndex}`,
        campaignId: campaign.id,
        answer: answer
      })
    }).then(res => res.json()).then(data => {
      if (data && data.user) {
        applyUserSession(data.user);
      }
    }).catch(() => {
      if (state.userEmail) {
        const u = getOrCreateLocalUser(state.userEmail, state.authRole);
        u.tasks_completed = state.totalTasksCompleted;
        u.balance = parseFloat((u.balance + campaign.rate).toFixed(2));
        u.accuracy = parseFloat(state.accuracy.toFixed(1));
        applyUserSession(u);
      }
    });
  } else if (state.userEmail) {
    const u = getOrCreateLocalUser(state.userEmail, state.authRole);
    u.tasks_completed = state.totalTasksCompleted;
    u.balance = parseFloat((u.balance + campaign.rate).toFixed(2));
    u.accuracy = parseFloat(state.accuracy.toFixed(1));
    applyUserSession(u);
  }

  const input = document.getElementById('task-answer-input');
  if (input) input.value = '';

  state.activeTaskIndex++;
  loadTask();
  updateUI();
  pendingOracleSubmission = null;
}

// 8. TOAST NOTIFICATIONS
function triggerHoneypotToast(passed, bodyText) {
  const toast = document.getElementById('toast-container');
  const icon = document.getElementById('toast-icon');
  const header = document.getElementById('toast-header');
  const body = document.getElementById('toast-body');
  
  if (passed) {
    icon.className = 'toast-status-icon toast-pass';
    icon.innerText = '✓';
    header.innerText = 'Verification Passed';
    body.innerText = bodyText;
  } else {
    icon.className = 'toast-status-icon toast-fail';
    icon.innerText = '✗';
    header.innerText = 'Verification Mismatch';
    body.innerText = bodyText;
  }
  
  toast.classList.add('visible');
  setTimeout(() => {
    toast.classList.remove('visible');
  }, 4000);
}

// 9. CASHOUT SYSTEM
function openCashoutModal() {
  if (state.withdrawableBalance <= 0) return;
  
  state.selectedPayoutOption = 'free';
  state.withdrawalAmount = state.withdrawableBalance;
  
  // Reset selected styles
  document.getElementById('payout-opt-free').classList.add('selected');
  document.getElementById('payout-opt-instant').classList.remove('selected');
  document.getElementById('withdrawal-calculator').style.display = 'none';
  
  // Configure slider
  const slider = document.getElementById('withdrawal-slider');
  slider.max = state.withdrawableBalance.toFixed(2);
  slider.value = state.withdrawableBalance.toFixed(2);
  
  updateWithdrawalFeeMath();
  
  document.getElementById('cashout-modal').classList.remove('hidden');
}

function closeCashoutModal() {
  document.getElementById('cashout-modal').classList.add('hidden');
}

function selectPayoutOption(opt) {
  state.selectedPayoutOption = opt;
  const optFree = document.getElementById('payout-opt-free');
  const optInst = document.getElementById('payout-opt-instant');
  const optMhop = document.getElementById('payout-opt-multihopper');
  const optFiat = document.getElementById('payout-opt-fiat');
  const calc = document.getElementById('withdrawal-calculator');
  const visualizer = document.getElementById('multihopper-solwork-visualizer');
  const fiatDrawer = document.getElementById('fiat-offramp-drawer');
  
  if (optFree) optFree.classList.toggle('selected', opt === 'free');
  if (optInst) optInst.classList.toggle('selected', opt === 'instant');
  if (optMhop) optMhop.classList.toggle('selected', opt === 'multihopper');
  if (optFiat) optFiat.classList.toggle('selected', opt === 'fiat');
  
  if (opt === 'free') {
    if (calc) calc.style.display = 'none';
    if (visualizer) visualizer.style.display = 'none';
    if (fiatDrawer) fiatDrawer.style.display = 'none';
  } else if (opt === 'instant') {
    if (calc) calc.style.display = 'flex';
    if (visualizer) visualizer.style.display = 'none';
    if (fiatDrawer) fiatDrawer.style.display = 'none';
  } else if (opt === 'multihopper') {
    if (calc) calc.style.display = 'flex';
    if (visualizer) visualizer.style.display = 'block';
    if (fiatDrawer) fiatDrawer.style.display = 'none';
  } else if (opt === 'fiat') {
    if (calc) calc.style.display = 'flex';
    if (visualizer) visualizer.style.display = 'none';
    if (fiatDrawer) fiatDrawer.style.display = 'block';
    resolveBankAccount();
  }
  
  updateWithdrawalFeeMath();
}

function resolveBankAccount() {
  const accountInput = document.getElementById('fiat-account-number');
  const resolvedBox = document.getElementById('fiat-account-resolved');
  const netNairaLabel = document.getElementById('fiat-net-naira');
  const amount = state.withdrawalAmount || 15.0;
  const rate = 1685; // 1 USDC = ₦1,685 NGN
  const netNaira = Math.floor(amount * rate);
  
  if (netNairaLabel) {
    netNairaLabel.innerText = `₦${netNaira.toLocaleString()}`;
  }

  if (accountInput && accountInput.value.trim().length === 10) {
    if (resolvedBox) resolvedBox.style.display = 'block';
  } else {
    if (resolvedBox) resolvedBox.style.display = 'none';
  }
}

function updateWithdrawalFeeMath() {
  const slider = document.getElementById('withdrawal-slider');
  const amount = parseFloat(slider.value) || 0.00;
  state.withdrawalAmount = amount;
  
  const withdrawLabel = document.getElementById('calc-withdraw-label');
  if (withdrawLabel) withdrawLabel.innerText = `${amount.toFixed(2)} USDC`;
  
  const feeLabel = document.getElementById('calc-fee-label');
  const netLabel = document.getElementById('calc-net-receive');

  if (state.selectedPayoutOption === 'free') {
    if (feeLabel) feeLabel.innerText = '$0.00';
    if (netLabel) netLabel.innerText = `$${amount.toFixed(2)}`;
  } else if (state.selectedPayoutOption === 'instant') {
    const fee = 0.05 + (amount * 0.015);
    const net = Math.max(0, amount - fee);
    if (feeLabel) feeLabel.innerText = `$${fee.toFixed(2)}`;
    if (netLabel) netLabel.innerText = `$${net.toFixed(2)}`;
  } else if (state.selectedPayoutOption === 'multihopper') {
    const fee = amount * 0.005; // 0.5% (0.25% SolWork share, 0.25% MultiHopper pool)
    const net = Math.max(0, amount - fee);
    if (feeLabel) feeLabel.innerText = `$${fee.toFixed(3)} (0.5% MultiHopper Token-2022)`;
    if (netLabel) netLabel.innerText = `$${net.toFixed(2)}`;
  } else if (state.selectedPayoutOption === 'fiat') {
    const fee = 0.05 + (amount * 0.01); // 1% off-ramp fee
    const net = Math.max(0, amount - fee);
    const rate = 1685;
    const netNaira = Math.floor(net * rate);
    if (feeLabel) feeLabel.innerText = `$${fee.toFixed(2)} (Kotani Pay / MultiHopper B2B)`;
    if (netLabel) netLabel.innerText = `₦${netNaira.toLocaleString()} ($${net.toFixed(2)})`;
    const netNairaEl = document.getElementById('fiat-net-naira');
    if (netNairaEl) netNairaEl.innerText = `₦${netNaira.toLocaleString()}`;
  }
}

async function processCashout() {
  const opt = state.selectedPayoutOption;
  const amount = state.withdrawalAmount;
  
  if (amount <= 0) {
    showHoneypotToast(false, 'Please enter a valid cash-out amount.');
    return;
  }
  
  const recipient = state.walletAddress || '7Q9NkMhop...Token2022';
  const dummyTx = Array.from({length: 44}, () => "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"[Math.floor(Math.random()*58)]).join('');
  const confirmBtn = document.getElementById('btn-solwork-cashout-confirm');
  
  if (opt === 'free') {
    state.withdrawableBalance = Math.max(0, state.withdrawableBalance - amount);
    logToTerminalStream(`[Anchor 0.29] Scheduled Batch Escrow: $${amount.toFixed(2)} USDC earmarked for ${recipient}`);
    showHoneypotToast(true, `📅 Auto-Batch Scheduled! $${amount.toFixed(2)} USDC queued for release.`);
    if (typeof playSfx === 'function') playSfx('success');
    closeCashoutModal();
    updateUI();
  } else if (opt === 'instant') {
    const fee = 0.05 + (amount * 0.015);
    const net = Math.max(0, amount - fee);
    state.withdrawableBalance = Math.max(0, state.withdrawableBalance - amount);
    logToTerminalStream(`[Anchor 0.29] CPI release_payout confirmed: $${net.toFixed(2)} USDC -> ${recipient}`);
    logToTerminalStream(`[Devnet Explorer] Tx Sig: ${dummyTx.slice(0, 24)}... (Status: Finalized)`);
    showHoneypotToast(true, `⚡ Instant Escrow Payout: $${net.toFixed(2)} USDC released to ${recipient}!`);
    if (typeof playSfx === 'function') playSfx('success');
    closeCashoutModal();
    updateUI();
  } else if (opt === 'fiat') {
    const rate = 1685;
    const fee = 0.05 + (amount * 0.01);
    const netUsdc = Math.max(0, amount - fee);
    const netNaira = Math.floor(netUsdc * rate);
    const bankSelect = document.getElementById('fiat-bank-select');
    const bankName = bankSelect ? bankSelect.options[bankSelect.selectedIndex].text : 'OPay Digital Services';
    const accNumber = (document.getElementById('fiat-account-number')?.value.trim()) || '8012345678';
    const dummyRef = `NIBSS-PAY-${Math.floor(100000 + Math.random() * 900000)}`;

    if (confirmBtn) {
      confirmBtn.disabled = true;
      confirmBtn.innerText = 'Routing via Kotani Pay & MultiHopper...';
    }

    logToTerminalStream(`[MultiHopper Protocol] Converting $${amount.toFixed(2)} USDC to NGN via Kotani Pay Gateway`);
    logToTerminalStream(`[Kotani Pay B2B] Initiating NIBSS Instant Payout of ₦${netNaira.toLocaleString()}`);

    setTimeout(() => {
      state.withdrawableBalance = Math.max(0, state.withdrawableBalance - amount);
      logToTerminalStream(`[NIBSS NIP Core] Credit Settled to ${bankName} (Acc: ${accNumber})`);
      logToTerminalStream(`[Bank Transfer Confirmation] Ref: ${dummyRef} | Status: SUCCESSFUL`);

      showHoneypotToast(true, `🇳🇬 ₦${netNaira.toLocaleString()} transferred to your ${bankName} account!`);
      if (typeof playSfx === 'function') playSfx('success');

      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerText = 'Transfer Complete ✓';
      }

      setTimeout(() => {
        closeCashoutModal();
        updateUI();
      }, 1400);
    }, 1800);
    return;
  } else if (opt === 'multihopper') {
    if (!window.multiHopper) {
      showHoneypotToast(false, 'MultiHopper client engine initializing...');
      return;
    }

    try {
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.innerText = 'Creating MultiHopper Route...';
      }

      const visualizer = document.getElementById('multihopper-solwork-visualizer');
      if (visualizer) visualizer.style.display = 'block';

      logToTerminalStream(`[MultiHopper Protocol] Initializing Token-2022 Permanent Delegate Route ($${amount.toFixed(2)} USDC)`);

      const route = await window.multiHopper.createRoute({
        origin: 'SolWork_Task_Milestone_PDA',
        destination: recipient,
        amount,
        asset: 'USDC',
        hopCount: 3,
        delaySeconds: 5,
        memo: 'SolWork Task Payout via MultiHopper'
      });

      window.multiHopper.renderVisualizer(route, visualizer);

      logToTerminalStream(`[TRM Labs Screening] Inspecting destination ${recipient.substring(0, 10)}...`);
      if (confirmBtn) confirmBtn.innerText = 'TRM Labs Compliance Screening...';
      
      await window.multiHopper.prepareRoute(route.routeId);
      window.multiHopper.renderVisualizer(route, visualizer);
      logToTerminalStream(`[TRM Labs Sanction Guard] Destination verified: Risk Score ${route.trmRiskScore}/100 (STATUS: CLEAN)`);

      if (confirmBtn) confirmBtn.innerText = 'Routing Ephemeral Token-2022 Hops...';

      await window.multiHopper.executeRoute(route.routeId, (r, hopIdx, hopStatus) => {
        window.multiHopper.renderVisualizer(r, visualizer);
        logToTerminalStream(`[MultiHopper Core] Hop ${hopIdx + 1}/${r.hopsList.length} (${r.hopsList[hopIdx].nodeLabel}): ${hopStatus}`);
      });

      state.withdrawableBalance = Math.max(0, state.withdrawableBalance - amount);
      logToTerminalStream(`[MultiHopper Protocol] Route Finalized! Tx Sig: ${route.txSignature}`);
      showHoneypotToast(true, `🔀 MultiHopper Route Delivered! $${route.netDispersal.toFixed(2)} USDC sent to ${recipient}!`);

      if (typeof playSfx === 'function') playSfx('success');
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerText = 'Route Completed ✓';
      }
      setTimeout(() => {
        closeCashoutModal();
        updateUI();
      }, 1500);
    } catch (err) {
      console.error('[MultiHopper SolWork] Cashout error:', err);
      logToTerminalStream(`[MultiHopper Error] ${err.message}`);
      showHoneypotToast(false, `MultiHopper Error: ${err.message}`);
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerText = 'Confirm & Release Escrow';
      }
    }
  }
}

// 12. EMPLOYER CAMPAIGN CREATION HANDLERS
function openCreateCampaignModal() {
  const modal = document.getElementById('create-campaign-modal');
  if (modal) {
    modal.classList.remove('hidden');
    calculateCampaignBudget();
  }
}

function closeCreateCampaignModal() {
  const modal = document.getElementById('create-campaign-modal');
  if (modal) {
    modal.classList.add('hidden');
  }
}

function calculateCampaignBudget() {
  const rateInput = document.getElementById('camp-rate');
  const countInput = document.getElementById('camp-count');
  const budgetLabel = document.getElementById('camp-total-budget');
  
  if (rateInput && countInput && budgetLabel) {
    const rate = parseFloat(rateInput.value) || 0;
    const count = parseInt(countInput.value) || 0;
    const total = (rate * count).toFixed(2);
    budgetLabel.innerText = `$${total} USDC`;
  }
}

function handleCreateCampaign(e) {
  e.preventDefault();
  
  const title = document.getElementById('camp-title').value.trim();
  const client = document.getElementById('camp-client').value.trim();
  const type = document.getElementById('camp-type').value;
  const tier = document.getElementById('camp-tier').value;
  const rate = parseFloat(document.getElementById('camp-rate').value) || 0.10;
  const count = parseInt(document.getElementById('camp-count').value) || 50;
  const totalBudget = rate * count;
  
  if (!title || !client) {
    alert('Please enter a title and organization name.');
    return;
  }
  
  // Sample task template based on selected modality
  let tasks = [];
  if (type === 'rlhf') {
    tasks = [
      {
        instruction: 'Evaluate the following Python function for concurrency safety and memory leaks. Grade 1-5.',
        modelA: 'def fetch_data():\n    results = []\n    for url in urls:\n        results.append(requests.get(url).text)\n    return results',
        modelB: 'async def fetch_data(session):\n    tasks = [session.get(url) for url in urls]\n    return await asyncio.gather(*tasks)',
        isHoneypot: false,
        correctAnswers: ['modelB', 'model b']
      }
    ];
  } else if (type === 'audio') {
    tasks = [
      {
        instruction: 'Transcribe spoken West African English audio accurately without hallucination.',
        audioUrl: 'mock-speech-1.wav',
        transcriptHint: 'Solana settles transactions in four hundred milliseconds',
        isHoneypot: false,
        correctAnswers: ['solana settles transactions in four hundred milliseconds']
      }
    ];
  } else {
    tasks = [
      {
        instruction: 'Draw a tight 2D bounding box around the vehicle in the frame.',
        imageBg: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&q=80&w=480',
        isHoneypot: false,
        correctCoordinates: { x: 120, y: 100, w: 150, h: 180 }
      }
    ];
  }
  
  const newCampaign = {
    id: `camp-${Date.now()}`,
    title: title,
    client: client,
    totalPool: totalBudget,
    remainingPool: totalBudget,
    rate: rate,
    requiredTier: tier,
    type: type,
    tasks: tasks
  };
  
  // Add campaign to global list and re-render
  campaigns.unshift(newCampaign);
  renderCampaigns();
  
  // Update count in header
  const countElem = document.getElementById('campaign-count');
  if (countElem) {
    countElem.innerText = `${campaigns.length} Campaigns`;
  }
  
  closeCreateCampaignModal();
  document.getElementById('create-campaign-form').reset();
  
  alert(`⚡ Campaign Launched Successfully!\nFunded $${totalBudget.toFixed(2)} USDC into Anchor PDA Escrow.\nDataset "${title}" is now active on the public job board.`);
}

// 8. INTERACTIVE PROTOCOL SANDBOX LOGIC
let currentSandboxModality = 'rlhf';

function setSandboxModality(modality) {
  currentSandboxModality = modality;
  const rlhf = document.getElementById('tab-sb-rlhf');
  if (!rlhf) return;

  // Tab buttons
  rlhf.classList.toggle('active', modality === 'rlhf');
  document.getElementById('tab-sb-audio')?.classList.toggle('active', modality === 'audio');
  document.getElementById('tab-sb-vision')?.classList.toggle('active', modality === 'vision');

  // Content panels
  const codePrev = document.getElementById('sandbox-code-preview');
  const audioPrev = document.getElementById('sandbox-audio-preview');
  const visionPrev = document.getElementById('sandbox-vision-preview');
  if (codePrev) codePrev.style.display = modality === 'rlhf' ? 'block' : 'none';
  if (audioPrev) audioPrev.style.display = modality === 'audio' ? 'block' : 'none';
  if (visionPrev) visionPrev.style.display = modality === 'vision' ? 'block' : 'none';

  // Reward & PDA tags
  const rewardTag = document.getElementById('sandbox-reward-amount');
  const statusPill = document.getElementById('sandbox-status-pill');
  const txHash = document.getElementById('sandbox-tx-hash');

  if (statusPill) {
    statusPill.className = 'status-pill ready';
    statusPill.textContent = '● Ready for Verification';
  }

  if (modality === 'rlhf') {
    if (rewardTag) rewardTag.textContent = '+0.65 USDC Reward';
    if (txHash) txHash.textContent = 'Anchor PDA Escrow: Seed ["campaign", DeepLogic, 0x9f]';
  } else if (modality === 'audio') {
    if (rewardTag) rewardTag.textContent = '+0.25 USDC Reward';
    if (txHash) txHash.textContent = 'Anchor PDA Escrow: Seed ["campaign", AetherVoice, 0x14]';
  } else {
    if (rewardTag) rewardTag.textContent = '+0.15 USDC Reward';
    if (txHash) txHash.textContent = 'Anchor PDA Escrow: Seed ["campaign", WayDrive, 0x4a]';
  }
}

function runSandboxVerification() {
  const statusPill = document.getElementById('sandbox-status-pill');
  const txHash = document.getElementById('sandbox-tx-hash');
  
  statusPill.className = 'status-pill processing';
  statusPill.innerHTML = '⚡ Checking Honeypot Consensus...';
  txHash.innerText = 'Signing Solana instruction: execute_task_payout (CPI SPL Transfer)...';
  
  setTimeout(() => {
    const randomSig = Array.from({length: 44}, () => '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Math.floor(Math.random()*58)]).join('');
    statusPill.className = 'status-pill verified';
    statusPill.innerHTML = '✓ Consensus Verified (Accuracy 100%)';
    txHash.innerHTML = `Settled on Solana Devnet: <span style="color: #14f195;">${randomSig.slice(0, 14)}...${randomSig.slice(-6)}</span> (342ms)`;
    
    // Increment contributor pending balance
    let bump = currentSandboxModality === 'rlhf' ? 0.65 : currentSandboxModality === 'audio' ? 0.25 : 0.15;
    state.withdrawableBalance += bump;
    state.totalTasksCompleted += 1;
    updateUI();
    
    if (typeof triggerConfetti === 'function') triggerConfetti();
    if (typeof playSfx === 'function') playSfx('escrow');
    showHoneypotToast(true, `Verified! +${bump.toFixed(2)} USDC credited to your SolWork balance in 342ms.`);
  }, 450);
}

// 9. ENTERPRISE ROI & ESCROW CALCULATOR LOGIC
let calcModality = 'code';

function setCalcModality(modality) {
  calcModality = modality;
  document.getElementById('calc-btn-code').classList.toggle('active', modality === 'code');
  document.getElementById('calc-btn-audio').classList.toggle('active', modality === 'audio');
  document.getElementById('calc-btn-vision').classList.toggle('active', modality === 'vision');
  
  const label = document.getElementById('calc-modality-display');
  const rateSlider = document.getElementById('calc-rate-slider');
  
  if (modality === 'code') {
    label.innerText = 'Python / STEM Code RLHF';
    rateSlider.value = 0.50;
  } else if (modality === 'audio') {
    label.innerText = 'Multilingual Audio & Speech';
    rateSlider.value = 0.20;
  } else {
    label.innerText = 'Computer Vision 2D/3D Bounding Box';
    rateSlider.value = 0.12;
  }
  
  updateLabRoiMath();
}

function updateLabRoiMath() {
  const sliderEl = document.getElementById('calc-task-slider');
  const rateSliderEl = document.getElementById('calc-rate-slider');
  if (!sliderEl || !rateSliderEl) return;
  const taskCount = parseInt(sliderEl.value, 10) || 10000;
  const rate = parseFloat(rateSliderEl.value) || 0.50;
  
  document.getElementById('calc-task-count-display').innerText = `${taskCount.toLocaleString()} Tasks`;
  document.getElementById('calc-rate-display').innerText = `$${rate.toFixed(2)} USDC`;
  
  // SolWork cost = direct worker payout + 2.5% protocol fee
  const directPayout = taskCount * rate;
  const solworkTotal = directPayout * 1.025;
  
  // Scale AI / Web2 cost = 1.35x base rate + 30% overhead take-rate
  const web2Total = (taskCount * (rate * 1.25)) * 1.30;
  const savings = web2Total - solworkTotal;
  const savingsPercent = ((savings / web2Total) * 100).toFixed(1);
  
  document.getElementById('calc-solwork-price').innerText = `$${Math.round(solworkTotal).toLocaleString()}`;
  document.getElementById('calc-web2-price').innerText = `$${Math.round(web2Total).toLocaleString()}`;
  document.getElementById('calc-savings-percent').innerText = `${savingsPercent}% ($${Math.round(savings).toLocaleString()} Saved)`;
}

function deployCalculatedCampaign() {
  const taskCount = parseInt(document.getElementById('calc-task-slider').value) || 10000;
  const rate = parseFloat(document.getElementById('calc-rate-slider').value) || 0.50;
  
  openCreateCampaignModal();
  
  document.getElementById('camp-rate').value = rate.toFixed(2);
  document.getElementById('camp-count').value = Math.min(taskCount, 50000);
  document.getElementById('camp-type').value = calcModality === 'code' ? 'rlhf' : calcModality === 'audio' ? 'audio' : 'bbox';
  
  calculateCampaignBudget();
}

// 10. INVESTOR & ARCHITECTURE ONE-PAGER MODAL
function openInvestorModal() {
  const modal = document.getElementById('investor-modal');
  if (modal) modal.classList.remove('hidden');
}

function closeInvestorModal() {
  const modal = document.getElementById('investor-modal');
  if (modal) modal.classList.add('hidden');
}

const PILOT_UNIT_RATES = {
  code_rlhf: 2.5,
  office_excel_docx: 2.0,
  african_audio_dialect: 0.6,
  vision_qa: 0.45,
  adversarial_redteam: 1.8
};

function updatePilotEstimatePreview() {
  const modalityEl = document.querySelector('input[name="pilot-modality"]:checked');
  const modality = modalityEl ? modalityEl.value : 'code_rlhf';
  const taskCount = parseInt(document.getElementById('pilot-batch-size')?.value || '250', 10) || 250;
  const unitRate = PILOT_UNIT_RATES[modality] || 2.5;
  const subtotal = taskCount * unitRate;
  const solworkFee = subtotal * 0.05;
  const legacyFee = subtotal * 0.20;
  const savings = legacyFee - solworkFee;

  const subEl = document.getElementById('pilot-est-subtotal');
  const feeEl = document.getElementById('pilot-est-fee');
  const savEl = document.getElementById('pilot-est-savings');
  if (subEl) subEl.textContent = `$${subtotal.toFixed(2)} USDC`;
  if (feeEl) feeEl.textContent = `$${solworkFee.toFixed(2)} USDC`;
  if (savEl) savEl.textContent = `Save $${savings.toFixed(2)}`;
}

// 10B. INSTANT AI LAB PILOT MODAL & DISPATCH
function openPilotModal() {
  if (typeof playSfx === 'function') playSfx('click');
  const modal = document.getElementById('pilot-modal');
  if (modal) {
    modal.classList.remove('hidden');
    const form = document.getElementById('pilot-request-form');
    const banner = document.getElementById('pilot-success-banner');
    if (form) form.style.display = 'block';
    if (banner) banner.classList.add('hidden');
    updatePilotEstimatePreview();
    const orgInput = document.getElementById('pilot-org-input');
    if (orgInput) orgInput.focus();
  }
}

function closePilotModal() {
  if (typeof playSfx === 'function') playSfx('click');
  const modal = document.getElementById('pilot-modal');
  if (modal) modal.classList.add('hidden');
}

function renderPilotBriefOutput(data) {
  const container = document.getElementById('pilot-brief-output');
  if (!container) return;
  container.replaceChildren();

  const summary = document.createElement('div');
  summary.style.marginBottom = '10px';
  summary.textContent = `Reference: ${data.referenceId} • Total: $${data.estimate.totalSolworkUsd.toFixed(2)} USDC (5% fee = $${data.estimate.solworkFeeUsd.toFixed(2)}, saves $${data.estimate.estimatedSavingsUsd.toFixed(2)} vs 20% legacy).`;
  container.appendChild(summary);

  const pre = document.createElement('pre');
  pre.style.background = 'rgba(0, 0, 0, 0.35)';
  pre.style.padding = '10px';
  pre.style.borderRadius = '8px';
  pre.style.fontSize = '0.75rem';
  pre.style.whiteSpace = 'pre-wrap';
  pre.style.marginBottom = '10px';
  pre.textContent = data.briefText;
  container.appendChild(pre);

  const btnRow = document.createElement('div');
  btnRow.style.display = 'flex';
  btnRow.style.gap = '10px';
  btnRow.style.flexWrap = 'wrap';

  const copyBtn = document.createElement('button');
  copyBtn.setAttribute('type', 'button');
  copyBtn.className = 'btn-deck-git';
  copyBtn.textContent = 'Copy Pilot Brief';
  copyBtn.addEventListener('click', () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(data.briefText).catch(() => {});
    }
    copyBtn.textContent = 'Copied!';
  });

  const mailLink = document.createElement('a');
  mailLink.className = 'btn-confirm-cashout';
  mailLink.style.textDecoration = 'none';
  mailLink.style.padding = '10px 14px';
  mailLink.style.width = 'auto';
  mailLink.setAttribute('href', data.mailtoBrief);
  mailLink.textContent = 'Send via Email Client';

  btnRow.appendChild(copyBtn);
  btnRow.appendChild(mailLink);
  container.appendChild(btnRow);
}

async function handlePilotSubmit(e) {
  if (e) e.preventDefault();
  const companyName = document.getElementById('pilot-org-input')?.value.trim() || 'AI Research Lab';
  const workEmail = document.getElementById('pilot-contact-input')?.value.trim() || '';
  const taskCount = parseInt(document.getElementById('pilot-batch-size')?.value || '250', 10) || 250;
  const notes = document.getElementById('pilot-notes-input')?.value.trim() || '';
  const modalityEl = document.querySelector('input[name="pilot-modality"]:checked');
  const modality = modalityEl ? modalityEl.value : 'code_rlhf';

  const submitBtn = document.getElementById('btn-submit-pilot');
  if (submitBtn) submitBtn.textContent = 'Calculating Quote & Generating Brief...';

  let resultData = null;
  try {
    const resp = await fetch('/api/pilot_inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companyName, workEmail, modality, taskCount, notes })
    });
    const json = await resp.json().catch(() => null);
    if (resp.ok && json && json.ok) {
      resultData = json;
    } else if (json && json.error) {
      triggerHoneypotToast(false, json.error);
      if (submitBtn) submitBtn.textContent = '🚀 Dispatch Pilot Inquiry to Founder';
      return;
    }
  } catch (_) {
    // Graceful static fallback below
  }

  if (!resultData) {
    const unitRateUsd = PILOT_UNIT_RATES[modality] || 2.5;
    const subtotal = Number((taskCount * unitRateUsd).toFixed(2));
    const solworkFeeUsd = Number((subtotal * 0.05).toFixed(2));
    const totalSolworkUsd = Number((subtotal + solworkFeeUsd).toFixed(2));
    const estimatedSavingsUsd = Number((subtotal * 0.15).toFixed(2));
    const briefText = `SolWork Pilot Brief (LOCAL-PREVIEW)\nCompany: ${companyName}\nContact: ${workEmail}\nModality: ${modality}\nBatch Size: ${taskCount} tasks\nTotal (inc 5% fee): $${totalSolworkUsd.toFixed(2)} USDC`;
    resultData = {
      referenceId: 'LOCAL-PREVIEW',
      estimate: { totalSolworkUsd, solworkFeeUsd, estimatedSavingsUsd },
      briefText,
      mailtoBrief: `mailto:xxii.services@gmail.com?subject=${encodeURIComponent(`SolWork Pilot — ${companyName}`)}&body=${encodeURIComponent(briefText)}`
    };
  }

  if (submitBtn) submitBtn.textContent = '🚀 Dispatch Pilot Inquiry to Founder';
  if (typeof triggerConfetti === 'function') triggerConfetti();
  if (typeof playSfx === 'function') playSfx('success');

  renderPilotBriefOutput(resultData);

  const form = document.getElementById('pilot-request-form');
  const banner = document.getElementById('pilot-success-banner');
  if (form) form.style.display = 'none';
  if (banner) banner.classList.remove('hidden');

  triggerHoneypotToast(true, `Pilot Brief ${resultData.referenceId} generated for ${companyName}!`);
}

// Global Productivity Hotkeys
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      if (typeof submitTask === 'function') submitTask();
    }
    return;
  }

  if (e.key.toLowerCase() === 'p' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    openPilotModal();
    return;
  }

  if (state.currentView === 'workspace' && state.activeTask) {
    if (['1', '2', '3', '4', '5'].includes(e.key)) {
      const radio = document.querySelector(`input[name="rlhf-rating"][value="${e.key}"]`);
      if (radio) {
        radio.checked = true;
        if (typeof playSfx === 'function') playSfx('click');
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (typeof submitTask === 'function') submitTask();
    }
  }
});

// 11. WEB3 AUTHENTICATION & ROLE SELECTION MODAL
function openAuthModal() {
  if (typeof playSfx === 'function') playSfx('click');
  if (state.walletConnected) {
    if (confirm(`Currently connected as ${state.authRole.toUpperCase()}: ${state.walletAddress}\nDo you want to disconnect?`)) {
      disconnectWallet();
    }
    return;
  }
  const modal = document.getElementById('auth-modal');
  if (modal) modal.classList.remove('hidden');
}

function closeAuthModal() {
  if (typeof playSfx === 'function') playSfx('click');
  const modal = document.getElementById('auth-modal');
  if (modal) modal.classList.add('hidden');
}

function selectAuthRole(role) {
  if (typeof playSfx === 'function') playSfx('click');
  state.authRole = role;
  const workerOpt = document.getElementById('role-opt-worker');
  const clientOpt = document.getElementById('role-opt-client');
  if (workerOpt) workerOpt.classList.toggle('selected', role === 'worker');
  if (clientOpt) clientOpt.classList.toggle('selected', role === 'client');
}

const SOLANA_DEVNET_RPC = "https://api.devnet.solana.com";
let solanaConnection = null;

function getSolanaConnection() {
  if (!solanaConnection && window.solanaWeb3) {
    solanaConnection = new solanaWeb3.Connection(SOLANA_DEVNET_RPC, "confirmed");
  }
  return solanaConnection;
}

const API_BASE_URL = '/api';
const EXPRESS_BACKEND_URL = window.SOLWORK_EXPRESS_URL || '';

// Helper: Deterministic Base58 mock wallet generator for email sign-in fallback
function generateEmbeddedWalletAddress(seedStr) {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = ((hash << 5) - hash) + seedStr.charCodeAt(i);
    hash |= 0;
  }
  const base58Chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let addr = 'Sol';
  for (let i = 0; i < 41; i++) {
    const idx = Math.abs(Math.sin(hash + i) * 100000) % base58Chars.length;
    addr += base58Chars[Math.floor(idx)];
  }
  return addr;
}

function getLocalUsersRegistry() {
  try {
    const data = localStorage.getItem('solwork_sql_users_mock');
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

function saveLocalUsersRegistry(users) {
  try {
    localStorage.setItem('solwork_sql_users_mock', JSON.stringify(users));
  } catch {}
}

function getOrCreateLocalUser(email, role) {
  const users = getLocalUsersRegistry();
  const existing = users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (existing) {
    existing.last_login = new Date().toISOString();
    saveLocalUsersRegistry(users);
    return existing;
  }

  const embeddedWallet = generateEmbeddedWalletAddress(email);
  const newUser = {
    id: users.length + 1,
    email: email.toLowerCase(),
    wallet_address: embeddedWallet,
    role: role || 'worker',
    balance: 0.00,
    accuracy: 100.0,
    tasks_completed: 0,
    created_at: new Date().toISOString(),
    last_login: new Date().toISOString()
  };
  users.unshift(newUser);
  saveLocalUsersRegistry(users);
  return newUser;
}

function applyUserSession(user) {
  state.walletConnected = true;
  state.userEmail = user.email || null;
  state.fullWalletAddress = user.wallet_address;
  state.walletAddress = `${user.wallet_address.slice(0, 4)}...${user.wallet_address.slice(-4)}`;
  state.authRole = user.role || state.authRole;
  state.withdrawableBalance = parseFloat(user.balance || 0);
  state.accuracy = parseFloat(user.accuracy || 100.0);
  state.totalTasksCompleted = parseInt(user.tasks_completed || 0);

  localStorage.setItem('solwork_user_session', JSON.stringify(user));
  updateAuthUI();
  updateUI();
}

function handleGoogleSignIn() {
  if (typeof playSfx === 'function') playSfx('click');
  const role = state.authRole || 'worker';
  const dummyEmail = "user." + Math.floor(1000 + Math.random() * 9000) + "@gmail.com";
  const btn = document.getElementById('btn-google-sign');
  if (btn) btn.innerHTML = `<span>⏳ Authenticating Google Turnkey MPC Keypair...</span>`;

  setTimeout(() => {
    const localUser = getOrCreateLocalUser(dummyEmail, role);
    applyUserSession(localUser);
    if (typeof playSfx === 'function') playSfx('connect');
    closeAuthModal();
    showHoneypotToast(true, `Logged in via Google (${dummyEmail})! Invisible Solana wallet active.`);
    if (btn) {
      btn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.87c2.26-2.09 3.67-5.17 3.67-9.15z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3.05c-1.08.72-2.45 1.16-4.06 1.16-3.13 0-5.78-2.11-6.73-4.96H1.26v3.15C3.25 21.36 7.35 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.24c-.25-.72-.38-1.49-.38-2.24s.13-1.52.38-2.24V6.61H1.26C.46 8.23 0 10.06 0 12s.46 3.77 1.26 5.39l4.01-3.15z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.25 2.64 1.26 6.61l4.01 3.15c.95-2.85 3.6-4.96 6.73-4.96z"/></svg> Continue with Google (Instant Invisible Wallet)`;
    }
    if (role === 'worker') switchView('workspace');
    else switchView('client');
  }, 1200);
}

async function handleEmailSignIn() {
  if (typeof playSfx === 'function') playSfx('click');
  const emailInput = document.getElementById('auth-email-input');
  if (!emailInput || !emailInput.value.trim()) {
    showHoneypotToast(false, 'Please enter a valid email address.');
    return;
  }

  const email = emailInput.value.trim().toLowerCase();
  if (!email.includes('@') || !email.includes('.')) {
    showHoneypotToast(false, 'Please enter a valid email format.');
    return;
  }

  const role = state.authRole || 'worker';
  const btn = document.getElementById('btn-email-sign');
  if (btn) btn.innerText = 'Connecting...';

  if (EXPRESS_BACKEND_URL) {
    try {
      const res = await fetch(`${EXPRESS_BACKEND_URL}/auth/email-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role })
      });

      if (res.ok) {
        const data = await res.json();
        applyUserSession(data.user);
        if (typeof playSfx === 'function') playSfx('connect');
        closeAuthModal();
        showHoneypotToast(true, `Logged in as ${email}! Embedded Solana wallet synchronized.`);
        if (role === 'worker') switchView('workspace');
        else switchView('client');
        return;
      }
    } catch (err) {
      console.warn("Backend server not responding, using offline synchronized SQL store:", err);
    } finally {
      if (btn) btn.innerText = 'Continue ➔';
    }
  } else if (btn) {
    btn.innerText = 'Continue ➔';
  }

  // Fallback for static Vercel preview or standalone hosting
  const localUser = getOrCreateLocalUser(email, role);
  applyUserSession(localUser);
  if (typeof playSfx === 'function') playSfx('connect');
  closeAuthModal();
  showHoneypotToast(true, `Logged in as ${email}! (Embedded Solana Wallet: ${state.walletAddress})`);
  if (role === 'worker') switchView('workspace');
  else switchView('client');
}

async function handleWalletSignIn() {
  if (typeof playSfx === 'function') playSfx('click');

  if (window.solana && (window.solana.isPhantom || window.solana.isSolflare)) {
    try {
      const resp = await window.solana.connect();
      const pubkey = resp.publicKey.toString();
      
      // Query Express backend for user profile if configured
      if (EXPRESS_BACKEND_URL) {
        try {
          const res = await fetch(`${EXPRESS_BACKEND_URL}/auth/wallet-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ walletAddress: pubkey, role: state.authRole })
          });
          if (res.ok) {
            const data = await res.json();
            applyUserSession(data.user);
          } else {
            applyUserSession({ wallet_address: pubkey, role: state.authRole, balance: 0.00, accuracy: 100.0, tasks_completed: 0 });
          }
        } catch {
          applyUserSession({ wallet_address: pubkey, role: state.authRole, balance: 0.00, accuracy: 100.0, tasks_completed: 0 });
        }
      } else {
        applyUserSession({ wallet_address: pubkey, role: state.authRole, balance: 0.00, accuracy: 100.0, tasks_completed: 0 });
      }

      // Query real Solana Devnet balance
      try {
        const conn = getSolanaConnection();
        if (conn) {
          const bal = await conn.getBalance(resp.publicKey);
          const solBal = (bal / solanaWeb3.LAMPORTS_PER_SOL).toFixed(3);
          logToTerminalStream(`[Devnet RPC] Wallet Connected: ${pubkey} | Balance: ${solBal} SOL`);
        }
      } catch (err) {
        console.warn("Devnet balance query error:", err);
      }

      if (typeof playSfx === 'function') playSfx('connect');
      closeAuthModal();
      showHoneypotToast(true, `Phantom connected: ${state.walletAddress}`);

      if (state.authRole === 'worker') {
        switchView('workspace');
      } else {
        switchView('client');
      }
      return;
    } catch (err) {
      console.warn("Wallet connection rejected or cancelled:", err);
    }
  }

  // Fallback to Devnet Keypair
  applyUserSession({
    email: 'devnet_tester@solwork.fun',
    wallet_address: '7Q9NYXodMBXjcAYRhDbxFgDStYRMJBrRCrkVn8iNPsVh',
    role: state.authRole,
    balance: 15.50,
    accuracy: 99.2,
    tasks_completed: 48
  });

  if (typeof playSfx === 'function') playSfx('connect');
  closeAuthModal();
  showHoneypotToast(true, `Signed in with Devnet keypair!`);

  if (state.authRole === 'worker') {
    switchView('workspace');
  } else {
    switchView('client');
  }
}

async function requestDevnetAirdrop() {
  if (!state.fullWalletAddress || !window.solanaWeb3) {
    showHoneypotToast(false, "Connect Phantom wallet on Devnet first!");
    return;
  }
  try {
    showHoneypotToast(true, "Requesting 1 SOL Devnet airdrop from Solana faucet...");
    const conn = getSolanaConnection();
    const pubkey = new solanaWeb3.PublicKey(state.fullWalletAddress);
    const sig = await conn.requestAirdrop(pubkey, 1 * solanaWeb3.LAMPORTS_PER_SOL);
    logToTerminalStream(`[Devnet RPC] Airdrop Requested: tx/${sig.slice(0, 16)}...`);
    await conn.confirmTransaction(sig, "confirmed");
    showHoneypotToast(true, "1 Devnet SOL received! Ready to transact.");
    logToTerminalStream(`[Devnet RPC] Airdrop Confirmed on Solana Devnet.`);
    const bal = await conn.getBalance(pubkey);
    state.withdrawableBalance = parseFloat((bal / solanaWeb3.LAMPORTS_PER_SOL).toFixed(3));
    updateUI();
  } catch (e) {
    showHoneypotToast(false, "Devnet Faucet rate limited. Use faucet.solana.com");
  }
}

function handleDemoSignIn() {
  applyUserSession({
    email: 'guest_demo@solwork.fun',
    wallet_address: '7Q9NYXodMBXjcAYRhDbxFgDStYRMJBrRCrkVn8iNPsVh',
    role: state.authRole,
    balance: 15.50,
    accuracy: 99.2,
    tasks_completed: 48
  });

  if (typeof playSfx === 'function') playSfx('connect');
  closeAuthModal();

  showHoneypotToast(true, `Demo Keypair active with 15.50 USDC! Entering ${state.authRole === 'worker' ? 'Workstation' : 'Clients Area'}.`);

  if (state.authRole === 'worker') {
    switchView('workspace');
  } else {
    switchView('client');
  }
}

function disconnectWallet() {
  if (typeof playSfx === 'function') playSfx('click');
  state.walletConnected = false;
  state.walletAddress = null;
  state.fullWalletAddress = null;
  state.userEmail = null;
  state.withdrawableBalance = 0.00;
  
  localStorage.removeItem('solwork_user_session');

  const walletBtn = document.getElementById('connect-wallet-btn');
  const walletText = document.getElementById('wallet-text');
  if (walletBtn) walletBtn.classList.remove('wallet-connected');
  if (walletText) walletText.innerText = 'Connect Wallet / Email';
  
  updateUI();
  showHoneypotToast(false, 'Session disconnected.');
}

function updateAuthUI() {
  const walletBtn = document.getElementById('connect-wallet-btn');
  const walletText = document.getElementById('wallet-text');
  if (walletBtn && walletText && state.walletConnected) {
    walletBtn.classList.add('wallet-connected');
    const roleIcon = state.authRole === 'worker' ? '🛠️' : '🏢';
    if (state.userEmail) {
      const emailShort = state.userEmail.length > 18 ? `${state.userEmail.slice(0, 15)}...` : state.userEmail;
      walletText.innerText = `✉️ ${emailShort}`;
    } else {
      walletText.innerText = `${roleIcon} ${state.walletAddress}`;
    }
  }
  updateUI();
}

// 12. ENTERPRISE CLIENT DASHBOARD LOGIC & JOBS
let mockClientJobs = [
  {
    id: 'job-1',
    title: 'Smart Contract Development for NFT Marketplace',
    status: 'open',
    budget: '5000 SOL',
    budgetNum: 5000,
    category: 'Development',
    description: 'Need an experienced Solana developer to build smart contracts for an NFT marketplace with royalty splits, instant settlement, and sub-second milestone escrows.',
    proposalsCount: 7,
    due: '12/30/2025',
    milestones: [
      { id: 'm1', num: 1, title: 'NFT Marketplace Escrow #1', amount: 2500, status: 'PAID' }
    ]
  },
  {
    id: 'job-2',
    title: 'Frontend Development for DeFi Dashboard',
    status: 'open',
    budget: '3500 SOL',
    budgetNum: 3500,
    category: 'Development',
    description: 'Looking for a React/Next.js developer to build a beautiful, responsive dashboard with Phantom wallet adapter, liquidity pool APR monitoring, and real-time transaction telemetry.',
    proposalsCount: 12,
    due: '12/25/2025',
    milestones: []
  }
];

const mockTalentProposals = [
  {
    id: 'worker-1',
    name: 'Kofi Mensah (Lagos, Nigeria)',
    title: 'Lead African NLP & Speech Consensus Node',
    rating: 4.99,
    projectsDone: 1840,
    avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&q=80&w=120',
    skills: ['Yoruba/Pidgin', 'Phonetic Alignment', 'Masakhane Corpus', 'PyTorch'],
    bid: 180,
    timeline: '32s avg latency',
    note: 'Supervised 1,840 West African audio corpora with 99.8% honeypot consensus accuracy. MultiHopper SPL USDC address verified.'
  },
  {
    id: 'worker-2',
    name: 'Alex Chen (Taipei)',
    title: 'Senior Rust & Python AST Code Reviewer',
    rating: 5.0,
    projectsDone: 640,
    avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=120',
    skills: ['Rust AST', 'Anchor 0.29', 'Python RLHF', 'Fuzzing Harnesses'],
    bid: 250,
    timeline: '58s avg latency',
    note: 'Audited 640 Python/Rust code pairs with 100% unit test verification. Automated honeypot trap accuracy: 100%.'
  },
  {
    id: 'worker-3',
    name: 'Amina Bello (Kano, Nigeria)',
    title: 'Computer Vision & 3D Bounding Box Specialist',
    rating: 4.97,
    projectsDone: 3120,
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=120',
    skills: ['LiDAR 3D Boxes', 'Polygon Segmentation', 'African Road Traps', 'CVAT'],
    bid: 310,
    timeline: '24s avg latency',
    note: '3,120 urban African driving frames segmented with 99.6% Intersection-over-Union (IoU) accuracy.'
  }
];

let activeModalTarget = { jobId: null, milestoneId: null };

function initClientJobs() {
  try {
    const saved = localStorage.getItem('solwork_client_jobs_v2');
    if (saved) {
      mockClientJobs = JSON.parse(saved);
    }
  } catch (e) {
    console.warn("Failed to load saved client jobs:", e);
  }
  initDefaultMilestoneBuilder();
  renderClientJobs();
  updateClientMetrics();
  renderClientProposals();
  renderLandingPageJobs();
}

function saveClientJobs() {
  try {
    localStorage.setItem('solwork_client_jobs_v2', JSON.stringify(mockClientJobs));
  } catch (e) {}
}

function toggleClientMode(mode) {
  const stdStats = document.getElementById('client-stats-standard');
  const aiStats = document.getElementById('client-stats-ailab');
  const btnStd = document.getElementById('btn-mode-standard');
  const btnAi = document.getElementById('btn-mode-ailab');
  const titleText = document.querySelector('.client-dash-title');
  const subText = document.getElementById('client-dash-subtitle-text');
  const createLabel = document.getElementById('btn-create-label');

  if (mode === 'ailab') {
    if (stdStats) stdStats.style.display = 'none';
    if (aiStats) aiStats.style.display = 'grid';
    if (btnAi) {
      btnAi.style.background = '#8b5cf6';
      btnAi.style.color = '#fff';
    }
    if (btnStd) {
      btnStd.style.background = 'transparent';
      btnStd.style.color = '#94a3b8';
    }
    if (titleText) titleText.innerText = '🏢 AI Lab Command Center';
    if (subText) subText.innerText = 'Manage non-custodial Anchor escrow vaults & MultiHopper batch micro-payouts';
    if (createLabel) createLabel.innerText = '+ Launch AI Campaign';
  } else {
    if (stdStats) stdStats.style.display = 'grid';
    if (aiStats) aiStats.style.display = 'none';
    if (btnStd) {
      btnStd.style.background = '#8b5cf6';
      btnStd.style.color = '#fff';
    }
    if (btnAi) {
      btnAi.style.background = 'transparent';
      btnAi.style.color = '#94a3b8';
    }
    if (titleText) titleText.innerText = 'Client Dashboard';
    if (subText) subText.innerText = 'Manage your projects and find talent';
    if (createLabel) createLabel.innerText = 'Post a Job';
  }
}

function switchClientTab(tabName) {
  state.clientActiveTab = tabName;
  
  const allTabs = ['jobs', 'create', 'proposals', 'monitor', 'dispatch', 'users'];
  allTabs.forEach(t => {
    const btn = document.getElementById(`client-subtab-${t}`);
    const panel = document.getElementById(`client-tab-${t}-panel`);
    if (btn) {
      btn.classList.toggle('active', t === tabName);
    }
    if (panel) panel.style.display = t === tabName ? 'block' : 'none';
  });
  
  if (tabName === 'jobs') renderClientJobs();
  if (tabName === 'proposals') renderClientProposals();
  if (tabName === 'monitor') renderClientMonitorCampaigns();
  if (tabName === 'users') fetchAndRenderSqlUsers();

  const targetPanel = document.getElementById(`client-tab-${tabName}-panel`);
  if (targetPanel) {
    targetPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function updateClientMetrics() {
  const activeJobs = mockClientJobs.filter(j => j.status !== 'Completed').length;
  const activeJobsEl = document.getElementById('client-stat-active-jobs');
  const totalEscrowEl = document.getElementById('client-stat-total-escrow');
  const jobsCounterBadge = document.getElementById('client-jobs-counter-badge');

  if (activeJobsEl) activeJobsEl.innerText = `${activeJobs}`;
  if (totalEscrowEl) totalEscrowEl.innerText = `28.5 SOL`;
  if (jobsCounterBadge) jobsCounterBadge.innerText = `${mockClientJobs.length} Jobs`;
}

function renderClientJobs() {
  const container = document.getElementById('client-escrow-jobs-list');
  if (!container) return;
  container.innerHTML = '';

  mockClientJobs.forEach(job => {
    const card = document.createElement('div');
    card.className = 'clean-job-item';
    card.style.cursor = 'pointer';

    const proposals = job.proposalsCount || 7;
    const due = job.due || '12/30/2025';
    const displayBudget = typeof job.budget === 'string' ? job.budget : `${job.budget} SOL`;

    card.innerHTML = `
      <div class="clean-job-top">
        <div class="clean-job-title-row">
          <h4 class="clean-job-title">${job.title}</h4>
          <span class="badge-clean-open">${job.status || 'open'}</span>
        </div>
        <span class="clean-job-price">${displayBudget}</span>
      </div>
      <p class="clean-job-desc">${job.description}</p>
      <div class="clean-job-meta-row">
        <span>👥 ${proposals} proposals</span>
        <span>⏱️ Awaiting hire</span>
        <span>📅 Due ${due}</span>
      </div>
    `;

    container.appendChild(card);
  });
}

function triggerBatchMultihopperPayoutDemo(campaignId) {
  const job = mockClientJobs.find(j => j.id === campaignId) || mockClientJobs[0];
  const workers = [
    { wallet: "7Q9N...PsVh", amount: 12.50, tasks: 50 },
    { wallet: "4xKm...DeFg", amount: 18.75, tasks: 75 },
    { wallet: "9zLp...1234", amount: 10.00, tasks: 40 },
    { wallet: "3mVa...90Pk", amount: 15.00, tasks: 60 }
  ];
  const totalPayout = workers.reduce((sum, w) => sum + w.amount, 0);

  const txHash = "5Kn8" + Math.random().toString(36).substring(2, 10) + "4vX19" + Math.random().toString(36).substring(2, 8);

  const modalHtml = `
    <div id="multihopper-payout-modal" style="position: fixed; inset: 0; background: rgba(0,0,0,0.85); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 20px;">
      <div style="background: #151722; border: 1px solid rgba(168, 85, 247, 0.4); border-radius: 16px; max-width: 520px; width: 100%; padding: 24px; box-shadow: 0 20px 50px rgba(0,0,0,0.8);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 1.4rem;">⚡</span>
            <h3 style="margin: 0; color: #fff; font-size: 1.15rem;">MultiHopper Batch Dispersal</h3>
          </div>
          <span class="badge-status-escrow" style="background: rgba(20,241,149,0.15); color: #14f195; font-size: 0.75rem;">Sub-Second Settlement</span>
        </div>

        <p style="font-size: 0.85rem; color: #94a3b8; margin: 0 0 16px 0;">
          Executing on-chain batch disbursement from Anchor Escrow Vault to 4 active consensus-verified worker nodes.
        </p>

        <div style="background: rgba(0,0,0,0.4); border: 1px solid rgba(255,255,255,0.06); border-radius: 10px; padding: 12px; margin-bottom: 16px;">
          <div style="font-size: 0.75rem; color: #94a3b8; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.05em;">Batch Routing Destinations:</div>
          ${workers.map(w => `
            <div style="display: flex; justify-content: space-between; font-size: 0.82rem; margin-bottom: 6px; font-family: monospace;">
              <span style="color: #38bdf8;">${w.wallet} (${w.tasks} tasks)</span>
              <strong style="color: #14f195;">+${w.amount.toFixed(2)} USDC</strong>
            </div>
          `).join('')}
          <div style="border-top: 1px solid rgba(255,255,255,0.1); margin-top: 8px; padding-top: 8px; display: flex; justify-content: space-between; font-size: 0.88rem; font-weight: 700;">
            <span style="color: #fff;">Total Dispersed:</span>
            <span style="color: #14f195;">$${totalPayout.toFixed(2)} USDC</span>
          </div>
        </div>

        <div style="font-size: 0.78rem; color: #94a3b8; margin-bottom: 20px;">
          <span>Transaction Signature: </span>
          <span style="font-family: monospace; color: #a855f7;">${txHash}</span>
        </div>

        <div style="display: flex; gap: 10px;">
          <button class="btn-primary-purple" style="flex: 1; justify-content: center;" onclick="document.getElementById('multihopper-payout-modal').remove()">
            ✓ Confirm & Close
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

function exportParquetDatasetDemo(title) {
  const sampleRecords = [
    { id: 1, prompt: "Optimize Python async scraper with semaphore", ground_truth: "asyncio.Semaphore(10)", consensus_score: 0.998, annotator_quorum: 3 },
    { id: 2, prompt: "Audit reentrancy guard in Anchor 0.29 program", ground_truth: "has_one = authority, constraint = vault.amount >= rate", consensus_score: 1.0, annotator_quorum: 3 }
  ];
  const blob = new Blob([JSON.stringify(sampleRecords, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}_verified.jsonl`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function updateCampaignTemplateMath() {
  const countEl = document.getElementById('new-job-task-count');
  const rateEl = document.getElementById('new-job-rate-unit');
  const sumEl = document.getElementById('job-builder-milestones-sum');
  const totalEl = document.getElementById('job-builder-total-escrow');

  const count = parseFloat(countEl ? countEl.value : 1000) || 1000;
  const rate = parseFloat(rateEl ? rateEl.value : 0.25) || 0.25;
  const total = (count * rate).toFixed(2);

  if (sumEl) sumEl.innerText = `${count.toLocaleString()} tasks × $${rate.toFixed(2)}`;
  if (totalEl) totalEl.innerText = `$${total} USDC`;
}

function openDeliverableModal(jobId, milestoneId) {
  const job = mockClientJobs.find(j => j.id === jobId);
  if (!job) return;
  const milestone = job.milestones.find(m => m.id === milestoneId);
  if (!milestone) return;

  activeModalTarget = { jobId, milestoneId };

  document.getElementById('modal-dev-name').innerText = job.freelancer.name;
  document.getElementById('modal-dev-wallet').innerText = `${job.freelancer.wallet.slice(0, 6)}...${job.freelancer.wallet.slice(-6)}`;
  document.getElementById('modal-milestone-title').innerText = `Milestone ${milestone.num}: ${milestone.title}`;
  document.getElementById('modal-milestone-amount').innerText = `$${milestone.amount.toLocaleString()} USDC`;
  document.getElementById('modal-pda-address').innerText = job.pda;
  
  if (milestone.deliverable && milestone.deliverable.notes) {
    document.getElementById('modal-deliverable-notes').innerText = milestone.deliverable.notes;
  }

  const modal = document.getElementById('deliverable-modal');
  if (modal) modal.classList.remove('hidden');
}

function closeDeliverableModal() {
  const modal = document.getElementById('deliverable-modal');
  if (modal) modal.classList.add('hidden');
  activeModalTarget = { jobId: null, milestoneId: null };
}

function confirmReleaseFromModal() {
  if (activeModalTarget.jobId && activeModalTarget.milestoneId) {
    const { jobId, milestoneId } = activeModalTarget;
    closeDeliverableModal();
    releaseMilestoneEscrow(jobId, milestoneId);
  }
}

function releaseMilestoneEscrow(jobId, milestoneId) {
  const job = mockClientJobs.find(j => j.id === jobId);
  if (!job) return;
  const milestone = job.milestones.find(m => m.id === milestoneId);
  if (!milestone) return;

  milestone.status = 'PAID';
  saveClientJobs();

  // Play audio haptic chime
  if (typeof playHapticTone === 'function') {
    playHapticTone(880, 0.15, 'triangle');
    setTimeout(() => playHapticTone(1320, 0.2, 'triangle'), 120);
  }

  // Trigger celebration confetti
  if (typeof createConfettiBurst === 'function') {
    createConfettiBurst();
  }

  // Add Terminal Log
  const simulatedTx = '5K2p' + Math.random().toString(36).substring(2, 12) + 'Devnet';
  if (typeof logAnchorRpcEvent === 'function') {
    logAnchorRpcEvent(`Instruction: release_milestone_escrow`, `Released $${milestone.amount} USDC to ${job.freelancer.wallet.slice(0, 8)}... | Tx: ${simulatedTx}`);
  }

  renderClientJobs();
  updateClientMetrics();

  showHoneypotToast(true, `⚡ Escrow Released! $${milestone.amount} USDC settled to ${job.freelancer.name} via Anchor PDA.`);
}

// DYNAMIC MILESTONE BUILDER FOR JOB POSTING
let milestoneCounter = 0;

function initDefaultMilestoneBuilder() {
  const list = document.getElementById('milestone-builder-list');
  if (!list) return;
  list.innerHTML = '';
  milestoneCounter = 0;
  addMilestoneRow('Architecture & Smart Contract Specifications', 1500, 'Deliverable includes technical spec & interface definitions');
  addMilestoneRow('Implementation & Unit Tests', 2500, 'Deliverable includes functional code with 100% test coverage');
}

function addMilestoneRow(defaultTitle = '', defaultAmount = 1000, defaultDesc = '') {
  const list = document.getElementById('milestone-builder-list');
  if (!list) return;
  milestoneCounter++;

  const row = document.createElement('div');
  row.className = 'builder-milestone-row';
  row.id = `builder-row-${milestoneCounter}`;
  row.innerHTML = `
    <div>
      <input type="text" class="form-input milestone-row-title" placeholder="Milestone ${milestoneCounter} Title" value="${defaultTitle}" required oninput="calculateJobEscrowTotal()">
    </div>
    <div>
      <input type="number" class="form-input milestone-row-amount" placeholder="Amount (USDC)" value="${defaultAmount}" min="10" step="10" required oninput="calculateJobEscrowTotal()">
    </div>
    <div>
      <input type="text" class="form-input milestone-row-desc" placeholder="Deliverable requirements..." value="${defaultDesc}">
    </div>
    <div>
      <button type="button" class="btn-remove-milestone" onclick="removeMilestoneRow(${milestoneCounter})" title="Remove Milestone">&times;</button>
    </div>
  `;
  list.appendChild(row);
  calculateJobEscrowTotal();
}

function removeMilestoneRow(id) {
  const row = document.getElementById(`builder-row-${id}`);
  if (row) row.remove();
  calculateJobEscrowTotal();
}

function calculateJobEscrowTotal() {
  const amountInputs = document.querySelectorAll('.milestone-row-amount');
  let sum = 0;
  amountInputs.forEach(inp => {
    const val = parseFloat(inp.value) || 0;
    sum += val;
  });

  const sumEl = document.getElementById('job-builder-milestones-sum');
  const totalEl = document.getElementById('job-builder-total-escrow');

  if (sumEl) sumEl.innerText = `$${sum.toFixed(2)} USDC`;
  if (totalEl) totalEl.innerText = `$${sum.toFixed(2)} USDC`;
}

function handleCreateClientJob(e) {
  e.preventDefault();

  const title = document.getElementById('new-job-title').value.trim();
  const category = document.getElementById('new-job-category').value;
  const desc = document.getElementById('new-job-desc').value.trim();

  const titleInputs = document.querySelectorAll('.milestone-row-title');
  const amountInputs = document.querySelectorAll('.milestone-row-amount');
  const descInputs = document.querySelectorAll('.milestone-row-desc');

  const milestones = [];
  let totalBudget = 0;

  titleInputs.forEach((inp, idx) => {
    const mTitle = inp.value.trim() || `Milestone ${idx + 1}`;
    const mAmount = parseFloat(amountInputs[idx]?.value) || 500;
    const mDesc = descInputs[idx]?.value.trim() || '';
    totalBudget += mAmount;

    milestones.push({
      id: `m-${Date.now()}-${idx}`,
      num: idx + 1,
      title: mTitle,
      amount: mAmount,
      status: 'PENDING',
      deliverable: { notes: mDesc }
    });
  });

  const newJob = {
    id: `job-${Date.now()}`,
    title: title,
    category: category,
    budget: totalBudget,
    status: 'In Escrow',
    pda: 'PDA' + Math.random().toString(36).substring(2, 8).toUpperCase() + '...Devnet',
    client: '7xKX...9mP4 (You)',
    freelancer: null,
    description: desc,
    milestones: milestones
  };

  mockClientJobs.unshift(newJob);
  saveClientJobs();

  // Play haptics + celebrate
  if (typeof playHapticTone === 'function') {
    playHapticTone(600, 0.15, 'sine');
    setTimeout(() => playHapticTone(900, 0.25, 'triangle'), 150);
  }
  if (typeof createConfettiBurst === 'function') {
    createConfettiBurst();
  }

  showHoneypotToast(true, `⚡ Job Posted! $${totalBudget.toFixed(2)} USDC Escrow locked in Anchor PDA & Live on SolWork Main Page.`);
  
  // Reset form, refresh jobs list, and update main page feed
  document.getElementById('client-new-job-form').reset();
  initDefaultMilestoneBuilder();
  switchClientTab('jobs');
  updateClientMetrics();
  renderLandingPageJobs();
}

function renderClientProposals() {
  const grid = document.getElementById('client-proposals-grid');
  if (!grid) return;
  grid.innerHTML = '';

  mockTalentProposals.forEach(p => {
    const card = document.createElement('div');
    card.className = 'proposal-candidate-card';
    card.innerHTML = `
      <div class="candidate-top">
        <img src="${p.avatar}" class="candidate-avatar" alt="${p.name}">
        <div class="candidate-info">
          <h4>${p.name}</h4>
          <div class="candidate-title">${p.title}</div>
          <div class="candidate-rating-row">
            <span class="star-rating">★ ${p.rating}</span>
            <span style="color: var(--text-muted);">&bull; ${p.projectsDone} projects</span>
          </div>
        </div>
      </div>

      <div style="display: flex; gap: 6px; flex-wrap: wrap;">
        ${p.skills.map(s => `<span class="badge-tag-category">${s}</span>`).join('')}
      </div>

      <p class="proposal-note">"${p.note}"</p>

      <div class="candidate-bid-box">
        <div>
          <span style="font-size: 0.72rem; color: var(--text-muted); display: block;">VERIFIED UNITS</span>
          <span class="bid-val" style="color: #14f195;">${p.projectsDone.toLocaleString()} Tasks</span>
        </div>
        <div>
          <span style="font-size: 0.72rem; color: var(--text-muted); display: block;">CONSENSUS LATENCY</span>
          <strong style="color: #38bdf8; font-size: 0.85rem;">${p.timeline}</strong>
        </div>
      </div>

      <button class="btn-hotpink" style="width: 100%; justify-content: center;" onclick="acceptCandidateProposal('${p.id}')">
        ⚡ Prioritize Node in Quorum Consensus
      </button>
    `;
    grid.appendChild(card);
  });
}

function acceptCandidateProposal(propId) {
  const prop = mockTalentProposals.find(p => p.id === propId);
  if (!prop) return;

  if (typeof playHapticTone === 'function') {
    playHapticTone(520, 0.08);
  }
  if (typeof createConfettiBurst === 'function') {
    createConfettiBurst();
  }
  showHoneypotToast(true, `✓ Worker Node ${prop.name} prioritized for MultiHopper batch routing!`);
}

async function fetchAndRenderSqlUsers() {
  const tableBody = document.getElementById('sql-users-table-body');
  if (!tableBody) return;

  tableBody.innerHTML = '<tr><td colspan="7" style="padding: 24px; text-align: center; color: var(--text-muted);">Fetching records from SQLite database...</td></tr>';

  let users = [];
  let stats = null;

  if (EXPRESS_BACKEND_URL) {
    try {
      const res = await fetch(`${EXPRESS_BACKEND_URL}/auth/users`);
      if (res.ok) {
        const data = await res.json();
        users = data.users || [];
        stats = data.stats || null;
      }
    } catch (err) {
      console.warn("Could not query backend SQL server directly, falling back to local registry:", err);
    }
  }

  if (users.length === 0) {
    const localUsers = getLocalUsersRegistry();
    const demoUsers = [
      { id: 1, email: 'demo@solwork.fun', wallet_address: '7Q9NYXodMBXjcAYRhDbxFgDStYRMJBrRCrkVn8iNPsVh', role: 'worker', balance: 15.50, accuracy: 99.2, tasks_completed: 48, last_login: new Date().toISOString() },
      { id: 2, email: 'kofi.mensah@ghana-ai.org', wallet_address: '4xKmYQnd87aBvBncDkL9M2N1PqRSTuVwXyZ34aBcDeFg', role: 'worker', balance: 42.15, accuracy: 98.4, tasks_completed: 184, last_login: new Date().toISOString() },
      { id: 3, email: 'zainab.ann@lagos.tech', wallet_address: '9zLpQwerty1234567890abcdefABCDEF1234567890', role: 'worker', balance: 28.75, accuracy: 96.8, tasks_completed: 95, last_login: new Date().toISOString() },
      { id: 4, email: 'eval-lead@sahara.ai', wallet_address: '3MocK54Signature8472947194721947192847291827', role: 'client', balance: 2500.00, accuracy: 100.0, tasks_completed: 0, last_login: new Date().toISOString() }
    ];
    users = [...localUsers, ...demoUsers];
    const totalBal = users.reduce((acc, u) => acc + (parseFloat(u.balance) || 0), 0);
    const totalTasks = users.reduce((acc, u) => acc + (parseInt(u.tasks_completed) || 0), 0);
    const avgAcc = (users.reduce((acc, u) => acc + (parseFloat(u.accuracy) || 100), 0) / (users.length || 1)).toFixed(1);
    stats = {
      totalUsers: users.length,
      totalBalance: totalBal.toFixed(2),
      totalTasksCompleted: totalTasks,
      avgAccuracy: avgAcc
    };
  }

  const totalUsersEl = document.getElementById('sql-total-users');
  const totalTasksEl = document.getElementById('sql-total-tasks');
  const totalBalEl = document.getElementById('sql-total-balance');
  const avgAccEl = document.getElementById('sql-avg-accuracy');

  if (totalUsersEl) totalUsersEl.innerText = stats ? stats.totalUsers : users.length;
  if (totalTasksEl) totalTasksEl.innerText = stats ? stats.totalTasksCompleted : '--';
  if (totalBalEl) totalBalEl.innerText = `$${stats ? Number(stats.totalBalance).toFixed(2) : '0.00'} USDC`;
  if (avgAccEl) avgAccEl.innerText = `${stats ? Number(stats.avgAccuracy).toFixed(1) : '100'}%`;

  tableBody.innerHTML = users.map(u => {
    const roleBadge = u.role === 'client' 
      ? '<span style="background: rgba(255,0,127,0.15); color: #ff3399; padding: 3px 8px; border-radius: 6px; font-weight: 600; font-size: 0.75rem;">🏢 Client</span>'
      : '<span style="background: rgba(20,241,149,0.15); color: #14f195; padding: 3px 8px; border-radius: 6px; font-weight: 600; font-size: 0.75rem;">🛠️ Contributor</span>';
    
    const shortWallet = u.wallet_address ? `${u.wallet_address.slice(0, 6)}...${u.wallet_address.slice(-6)}` : 'N/A';
    const timeFormatted = u.last_login ? new Date(u.last_login).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recently';

    return `
      <tr style="border-bottom: 1px solid rgba(255,255,255,0.06); transition: background 0.2s;" onmouseenter="this.style.background='rgba(255,255,255,0.02)'" onmouseleave="this.style.background='transparent'">
        <td style="padding: 14px 16px; font-weight: 600; color: #fff;">
          ${u.email || 'Anonymous Wallet'}
        </td>
        <td style="padding: 14px 16px; font-family: monospace; color: #94a3b8;">
          <span title="${u.wallet_address}">${shortWallet}</span>
        </td>
        <td style="padding: 14px 16px;">
          ${roleBadge}
        </td>
        <td style="padding: 14px 16px; font-weight: 600; color: #ff3399;">
          ${u.tasks_completed || 0}
        </td>
        <td style="padding: 14px 16px; font-weight: 600; color: ${u.accuracy >= 95 ? '#14f195' : '#f59e0b'};">
          ${Number(u.accuracy || 100).toFixed(1)}%
        </td>
        <td style="padding: 14px 16px; font-weight: 700; color: #14f195;">
          $${Number(u.balance || 0).toFixed(2)}
        </td>
        <td style="padding: 14px 16px; color: var(--text-muted); font-size: 0.78rem;">
          ${timeFormatted}
        </td>
      </tr>
    `;
  }).join('');
}

// Client Campaigns Monitor List
const mockClientCampaigns = [
  {
    id: 'audio-transcribe',
    title: 'English Accents Speech Labeling',
    client: 'AetherVoice AI',
    type: 'African Audio',
    completed: 1480,
    total: 2000,
    escrowRemaining: 2250.00,
    consensusRate: '99.8%'
  },
  {
    id: 'rlhf-coding',
    title: 'Coding LLM Assistant Response Rating',
    client: 'DeepLogic Research',
    type: 'Python RLHF',
    completed: 1150,
    total: 1500,
    escrowRemaining: 11350.00,
    consensusRate: '99.4%'
  },
  {
    id: 'bbox-bounding',
    title: 'Autonomous Vehicle Obstacle Boxing',
    client: 'WayDrive Robotics',
    type: 'Vision 2D BBox',
    completed: 212,
    total: 500,
    escrowRemaining: 4120.00,
    consensusRate: '98.9%'
  }
];

function renderClientMonitorCampaigns() {
  const container = document.getElementById('client-active-campaigns-list');
  if (!container) return;
  container.innerHTML = '';
  
  mockClientCampaigns.forEach(c => {
    const percent = ((c.completed / c.total) * 100).toFixed(0);
    
    const row = document.createElement('div');
    row.className = 'client-campaign-row';
    row.innerHTML = `
      <div class="camp-row-top">
        <div class="camp-row-meta">
          <span class="pda-badge">${c.type}</span>
          <strong style="font-size: 1.05rem;">${c.title}</strong>
          <span style="font-size: 0.8rem; color: var(--text-muted);">&bull; ${c.client}</span>
        </div>
        <div class="camp-row-stats">
          <span class="stat-tag-sm">Progress: <strong>${c.completed.toLocaleString()} / ${c.total.toLocaleString()} (${percent}%)</strong></span>
          <span class="stat-tag-sm">PDA Balance: <strong>$${c.escrowRemaining.toLocaleString()} USDC</strong></span>
          <span class="stat-tag-sm">Consensus: <strong style="color: #14f195;">${c.consensusRate}</strong></span>
        </div>
      </div>
      <div class="client-progress-track">
        <div class="client-progress-fill" style="width: ${percent}%;"></div>
      </div>
    `;
    container.appendChild(row);
  });
}

// 13. DATA EXTRACTION & DISPATCH
function handleRequestDataDispatch(e) {
  e.preventDefault();
  const email = document.getElementById('dispatch-email').value.trim();
  const campaign = document.getElementById('dispatch-campaign-select').value;
  const format = document.getElementById('dispatch-format-select').value.toUpperCase();
  
  alert(`📦 DATASET DISPATCH QUEUED!\n\nRecipient: ${email}\nDataset: ${campaign}\nFormat: ${format}\nProtocol Authority: xxii.services@gmail.com\n\nOur data engineering team has cryptographically verified consensus proofs. An authenticated dispatch link has been scheduled for transmission to ${email}.`);
  
  document.getElementById('dispatch-request-form').reset();
}

function downloadSampleJsonl() {
  const sampleData = [
    { id: "task-001", modality: "speech_audio", dialect: "Nigerian Pidgin / West African English", audio_duration_sec: 4.2, verified_transcript: "Solana settles transactions in four hundred milliseconds", honeypot_audit: "passed", quorum_score: 1.0, consensus_validators: 3, anchor_pda_tx: "5k2pM4xQ9vLtYw" },
    { id: "task-002", modality: "code_rlhf", language: "Python 3.12", prompt: "Evaluate async web scraping for race conditions", selected_model: "Model B (AsyncIO Semaphore)", safety_score: 5, accuracy_consensus: 0.99, anchor_pda_tx: "3n8qW2vPt7xKlM" },
    { id: "task-003", modality: "vision_bbox", object_class: "obstacle_vehicle", coordinates: { x: 120, y: 85, w: 180, h: 110 }, confidence_threshold: 0.986, validator_tier: "Silver", anchor_pda_tx: "9r4tY6uIo3pAsD" },
    { id: "task-004", modality: "speech_audio", dialect: "Yoruba Accented English", audio_duration_sec: 3.8, verified_transcript: "Non custodial smart escrows guarantee zero remittance friction", honeypot_audit: "passed", quorum_score: 1.0, consensus_validators: 3, anchor_pda_tx: "2v7bN9mK1lPoIu" },
    { id: "task-005", modality: "code_rlhf", language: "Rust Anchor", prompt: "Check PDA signer bump validation", selected_model: "Model A (Context Seeds Verification)", safety_score: 5, accuracy_consensus: 1.0, anchor_pda_tx: "7x1zC3vB5nMdFg" }
  ];
  
  const jsonlContent = sampleData.map(item => JSON.stringify(item)).join('\n');
  const blob = new Blob([jsonlContent], { type: 'application/jsonl' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `solwork_verified_dataset_sample_${Date.now()}.jsonl`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  
  showHoneypotToast(true, 'Verified JSONL dataset sample downloaded successfully!');
}

// 14. REAL-TIME SUBMISSIONS STREAM SIMULATOR
const sampleSubmissions = [
  { worker: '0x8f...4e', location: 'Lagos', task: 'Nigerian Pidgin Audio Transcript', consensus: '3/3 Consensus (100%)', reward: '+0.25 USDC', time: '4s ago' },
  { worker: '0x3a...91', location: 'Nairobi', task: 'Python RLHF Concurrency Audit', consensus: 'Honeypot Gold Passed', reward: '+0.65 USDC', time: '12s ago' },
  { worker: '0xd1...87', location: 'Kigali', task: 'WayDrive 2D Obstacle Bounding Box', consensus: '98.6% IoU Match', reward: '+0.15 USDC', time: '21s ago' },
  { worker: '0x6c...14', location: 'Accra', task: 'Medical Terminology Phonetic Label', consensus: '3/3 Consensus (100%)', reward: '+0.40 USDC', time: '38s ago' },
  { worker: '0x9e...5a', location: 'Johannesburg', task: 'Rust SBF Security Constraint Rating', consensus: 'Honeypot Gold Passed', reward: '+0.80 USDC', time: '52s ago' }
];

function initSubmissionsStream() {
  const container = document.getElementById('client-submissions-stream');
  if (!container) return;
  container.innerHTML = '';
  
  sampleSubmissions.forEach(s => {
    const item = document.createElement('div');
    item.className = 'audit-stream-item';
    item.innerHTML = `
      <div>
        <strong style="color: #14f195;">${s.worker}</strong> in <em>${s.location}</em> &bull;
        <span>${s.task}</span>
      </div>
      <div style="display: flex; gap: 14px; align-items: center;">
        <span style="font-size: 0.75rem; color: #a78bfa;">✓ ${s.consensus}</span>
        <strong style="color: #fff;">${s.reward}</strong>
        <span style="color: var(--text-muted); font-size: 0.7rem;">${s.time}</span>
      </div>
    `;
    container.appendChild(item);
  });
}

// ============================================================================
// 15. PILLAR 1: KINETIC BACKGROUND (DISABLED PER USER REQUEST FOR PERFORMANCE)
// ============================================================================
let neuralCanvasState = {
  canvas: null,
  ctx: null,
  particles: [],
  mouse: { x: null, y: null, radius: 140 },
  animId: null
};

function initNeuralCanvas() {
  // Disabled to eliminate GPU composite overhead and eliminate IDE freezes
  if (neuralCanvasState.animId) {
    cancelAnimationFrame(neuralCanvasState.animId);
    neuralCanvasState.animId = null;
  }
}

// ============================================================================
// 15B. REAL-TIME LANDING PAGE JOBS FEED (SYNCS WITH CLIENT ESCROW POSTS)
// ============================================================================
let landingJobFilter = 'all';

function filterLandingJobs(cat) {
  landingJobFilter = cat;
  if (typeof playSfx === 'function') playSfx('click');
  const buttons = document.querySelectorAll('.landing-filter-btn');
  buttons.forEach(b => b.classList.remove('active'));
  
  const targetBtn = document.getElementById(
    cat === 'all' ? 'job-filter-all' :
    cat === 'Smart Contracts & Anchor' ? 'job-filter-smart' :
    cat === 'Frontend DeFi & Web3' ? 'job-filter-defi' : 'job-filter-ai'
  );
  if (targetBtn) targetBtn.classList.add('active');
  
  renderLandingPageJobs();
}

function renderLandingPageJobs() {
  const grid = document.getElementById('landing-jobs-grid');
  if (!grid) return;
  
  const countEl = document.getElementById('landing-jobs-count');
  const escrowValEl = document.getElementById('landing-total-escrow-val');
  
  const filtered = landingJobFilter === 'all'
    ? mockClientJobs
    : mockClientJobs.filter(j => j.category === landingJobFilter);
    
  if (countEl) countEl.innerText = mockClientJobs.length;
  
  let totalEscrow = 0;
  mockClientJobs.forEach(j => {
    (j.milestones || []).forEach(m => {
      if (m.status !== 'PAID') totalEscrow += (m.amount || 0);
    });
  });
  if (escrowValEl) escrowValEl.innerText = `$${totalEscrow.toLocaleString()} USDC`;
  
  if (filtered.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 48px; background: rgba(13,17,32,0.6); border: 1px dashed rgba(255,255,255,0.1); border-radius: 16px;">
        <p style="color: var(--text-secondary); margin-bottom: 14px; font-size: 0.95rem;">No active client opportunities found in this category.</p>
        <button class="btn-primary-purple" onclick="switchView('client'); switchClientTab('create');">+ Post the First Job</button>
      </div>
    `;
    return;
  }
  
  grid.innerHTML = '';
  filtered.forEach(job => {
    const card = document.createElement('div');
    card.className = 'landing-job-card';
    
    const milestones = job.milestones || [];
    const paidCount = milestones.filter(m => m.status === 'PAID').length;
    const totalMilestones = milestones.length;
    const progressPct = totalMilestones > 0 ? (paidCount / totalMilestones) * 100 : 0;
    
    const isCompleted = job.status === 'Completed';
    const statusLabel = isCompleted ? '✓ Completed' : '● In Escrow';
    const statusClass = isCompleted ? 'settled' : 'in-escrow';
    
    card.innerHTML = `
      <div class="landing-job-top">
        <div class="landing-job-meta-row">
          <span class="badge-tag-category">${job.category || 'General Web3'}</span>
          <span class="landing-job-pda" title="Solana Devnet Anchor PDA">⚓ ${job.pda ? job.pda.substring(0, 14) + '...' : 'Devnet Escrow'}</span>
        </div>
        <div class="badge-tag-budget">$${(job.budget || 0).toLocaleString()} USDC</div>
      </div>
      
      <h3 class="landing-job-title">${job.title}</h3>
      <p class="landing-job-desc">${job.description ? (job.description.length > 140 ? job.description.substring(0, 140) + '...' : job.description) : 'Milestone-based verified escrow opportunity.'}</p>
      
      <div class="landing-job-milestones-bar">
        <div class="landing-job-progress-info">
          <span>Milestones: ${paidCount}/${totalMilestones} settled</span>
          <span class="landing-job-status-pill ${statusClass}">${statusLabel}</span>
        </div>
        <div class="progress-bar-bg" style="height: 6px; margin-top: 6px;">
          <div class="progress-bar-fill" style="width: ${progressPct}%; background: var(--primary);"></div>
        </div>
      </div>
      
      <div class="landing-job-footer">
        <div class="landing-job-client">
          <span style="color: var(--text-muted); font-size: 0.76rem;">Client:</span>
          <span style="font-family: var(--font-mono); font-size: 0.78rem; color: #fff;">${job.client || 'Verified Client'}</span>
        </div>
        <div class="landing-job-actions">
          <button class="btn-job-details" onclick="openJobInspectionModal('${job.id}')">
            View Details
          </button>
          <button class="btn-job-apply" onclick="handleApplyJob('${job.id}')">
            Apply &rarr;
          </button>
        </div>
      </div>
    `;
    grid.appendChild(card);
  });
}

function openJobInspectionModal(jobId) {
  if (typeof playSfx === 'function') playSfx('click');
  switchView('client');
  switchClientTab('jobs');
}

function handleApplyJob(jobId) {
  const job = mockClientJobs.find(j => j.id === jobId);
  if (typeof playSfx === 'function') playSfx('click');
  showHoneypotToast(true, `📋 Viewing requirements for "${job ? job.title : 'Job'}".`);
  switchView('client');
  switchClientTab('proposals');
}

// ============================================================================
// 16. PILLAR 2: ACETERNITY 3D CARD TILT & SPOTLIGHT GLARE
// ============================================================================
function initTiltCards() {
  const cards = document.querySelectorAll('.tilt-card, .stat-card, .campaign-card, .console-card, .beam-node-card');
  cards.forEach(card => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      
      const rotateX = -((y - centerY) / centerY) * 6;
      const rotateY = ((x - centerX) / centerX) * 6;
      
      card.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-4px) scale3d(1.01, 1.01, 1.01)`;
      card.style.setProperty('--mouse-x', `${(x / rect.width) * 100}%`);
      card.style.setProperty('--mouse-y', `${(y / rect.height) * 100}%`);
    });
    
    card.addEventListener('mouseleave', () => {
      card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0px) scale3d(1, 1, 1)';
    });
  });
}

// ============================================================================
// 17. PILLAR 3: WEB AUDIO API SYNTHESIZER MICRO-HAPTICS
// ============================================================================
let audioCtx = null;
let sfxEnabled = true;

function initAudioHaptics() {
  const saved = localStorage.getItem('solwork_sfx');
  if (saved !== null) {
    sfxEnabled = saved === 'true';
  }
  updateSfxIcon();
}

function updateSfxIcon() {
  const icon = document.getElementById('sfx-icon');
  if (icon) {
    icon.innerText = sfxEnabled ? '🔊' : '🔇';
  }
}

function toggleSfx() {
  sfxEnabled = !sfxEnabled;
  localStorage.setItem('solwork_sfx', sfxEnabled.toString());
  updateSfxIcon();
  if (sfxEnabled) {
    playSfx('click');
    showHoneypotToast(true, 'Synthesizer micro-haptics unmuted.');
  } else {
    showHoneypotToast(false, 'Audio micro-haptics muted.');
  }
}

function getAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function playSfx(type = 'click') {
  if (!sfxEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  
  const now = ctx.currentTime;
  
  if (type === 'click') {
    // Crisp tactile click
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.04);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  } else if (type === 'success') {
    // Dual bell chime
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.1, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.23);
    });
  } else if (type === 'connect') {
    // Solana 3-note ascending chord
    [440, 554.37, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.12, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.36);
    });
  } else if (type === 'escrow') {
    // Sub-second Anchor escrow settlement warp
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.22);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }
}

// ============================================================================
// 18. PILLAR 4: SPOTLIGHT COMMAND PALETTE (RAYCAST / LINEAR STYLE ⌘K)
// ============================================================================
const commandPaletteItems = [
  { id: 'view-workstation', title: 'Open Task Workstation', desc: 'Browse AI microtasks and earn USDC', icon: '🛠️', badge: 'Earn', group: 'Navigation', action: () => switchView('workspace') },
  { id: 'view-client', title: 'Open Clients Area', desc: 'Enterprise data dispatch & campaign creation', icon: '🏢', badge: 'AI Labs', group: 'Navigation', action: () => switchView('client') },
  { id: 'view-overview', title: 'Protocol Overview & Architecture', desc: 'SolWork value proposition and benchmarks', icon: '🌐', badge: 'Home', group: 'Navigation', action: () => switchView('landing') },
  { id: 'mod-rlhf', title: 'Filter: RLHF Coding Datasets', desc: 'Python, Rust, and TypeScript logic evaluation', icon: '💻', badge: '0.65 USDC', group: 'Modality', action: () => { switchView('workspace'); filterWorkspaceModality('rlhf'); } },
  { id: 'mod-audio', title: 'Filter: Audio Speech Labeling', desc: 'African regional accents & dialect transcription', icon: '🎙️', badge: '0.15 USDC', group: 'Modality', action: () => { switchView('workspace'); filterWorkspaceModality('audio'); } },
  { id: 'mod-bbox', title: 'Filter: 2D Bounding Boxes', desc: 'Autonomous driving & robotics object annotation', icon: '🎯', badge: '0.08 USDC', group: 'Modality', action: () => { switchView('workspace'); filterWorkspaceModality('bbox'); } },
  { id: 'connect-wallet', title: 'Connect Solana Wallet', desc: 'Authenticate via Phantom or Devnet keypair', icon: '👻', badge: 'Web3', group: 'Protocol', action: () => openAuthModal() },
  { id: 'open-cashout', title: 'Instant Cashout / Claims', desc: 'Withdraw earned USDC via zero-fee Anchor escrow', icon: '💸', badge: 'Treasury', group: 'Protocol', action: () => openCashoutModal() },
  { id: 'view-deck', title: 'View Protocol One-Pager & Deck', desc: 'Problem, solution, unit economics & Solana synergy', icon: '📑', badge: 'Pitch', group: 'Protocol', action: () => openInvestorModal() },
  { id: 'open-terminal', title: 'Toggle On-Chain RPC Terminal', desc: 'Real-time Anchor PDA instruction stream', icon: '📟', badge: 'Devnet', group: 'Developer', action: () => toggleTerminalDrawer() },
  { id: 'toggle-sfx', title: 'Toggle Audio Micro-Haptics', desc: 'Mute or unmute Web Audio synthesizer sound effects', icon: '🔊', badge: 'Haptics', group: 'Developer', action: () => toggleSfx() }
];

let paletteActiveIndex = 0;
let filteredPaletteItems = [...commandPaletteItems];

function initCommandPalette() {
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const palette = document.getElementById('command-palette');
      if (palette && !palette.classList.contains('hidden')) {
        closeCommandPalette();
      } else {
        openCommandPalette();
      }
    }
  });
}

function openCommandPalette() {
  playSfx('click');
  const palette = document.getElementById('command-palette');
  const input = document.getElementById('palette-search-input');
  if (palette) {
    palette.classList.remove('hidden');
    if (input) {
      input.value = '';
      input.focus();
    }
    filterPaletteCommands();
  }
}

function closeCommandPalette() {
  playSfx('click');
  const palette = document.getElementById('command-palette');
  if (palette) {
    palette.classList.add('hidden');
  }
}

function handlePaletteBackdropClick(e) {
  if (e.target.id === 'command-palette') {
    closeCommandPalette();
  }
}

function filterPaletteCommands() {
  const query = (document.getElementById('palette-search-input')?.value || '').toLowerCase().trim();
  if (!query) {
    filteredPaletteItems = [...commandPaletteItems];
  } else {
    filteredPaletteItems = commandPaletteItems.filter(item => 
      item.title.toLowerCase().includes(query) || 
      item.desc.toLowerCase().includes(query) ||
      item.group.toLowerCase().includes(query) ||
      item.badge.toLowerCase().includes(query)
    );
  }
  paletteActiveIndex = 0;
  renderPaletteCommands();
}

function renderPaletteCommands() {
  const container = document.getElementById('palette-results-list');
  if (!container) return;
  
  if (filteredPaletteItems.length === 0) {
    container.innerHTML = `<div style="text-align: center; padding: 24px; color: var(--text-muted); font-size: 0.85rem;">No matching commands found. Try "workspace", "client", "rlhf", or "wallet".</div>`;
    return;
  }
  
  let html = '';
  let currentGroup = '';
  
  filteredPaletteItems.forEach((item, idx) => {
    if (item.group !== currentGroup) {
      currentGroup = item.group;
      html += `<div class="palette-group-title">${currentGroup}</div>`;
    }
    
    const isActive = idx === paletteActiveIndex ? 'active' : '';
    html += `
      <div class="palette-item ${isActive}" onclick="executePaletteCommand(${idx})">
        <div class="palette-item-left">
          <span class="palette-item-icon">${item.icon}</span>
          <div class="palette-item-content">
            <span class="palette-item-title">${item.title}</span>
            <span class="palette-item-desc">${item.desc}</span>
          </div>
        </div>
        <span class="palette-item-badge">${item.badge}</span>
      </div>
    `;
  });
  
  container.innerHTML = html;
}

function handlePaletteKeydown(e) {
  if (e.key === 'Escape') {
    closeCommandPalette();
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (filteredPaletteItems.length > 0) {
      paletteActiveIndex = (paletteActiveIndex + 1) % filteredPaletteItems.length;
      renderPaletteCommands();
      playSfx('click');
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (filteredPaletteItems.length > 0) {
      paletteActiveIndex = (paletteActiveIndex - 1 + filteredPaletteItems.length) % filteredPaletteItems.length;
      renderPaletteCommands();
      playSfx('click');
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (filteredPaletteItems[paletteActiveIndex]) {
      executePaletteCommand(paletteActiveIndex);
    }
  }
}

function executePaletteCommand(index) {
  const item = filteredPaletteItems[index];
  if (item && item.action) {
    closeCommandPalette();
    item.action();
  }
}

// ============================================================================
// 19. PILLAR 5 & 6: ON-CHAIN ANCHOR RPC TERMINAL DRAWER
// ============================================================================
let currentDevnetSlot = 312849201;
let terminalInterval = null;

const rpcEventsPool = [
  { type: 'pda', tag: 'PDA_ESCROW', msg: 'Anchor::init_campaign_escrow [seed: "campaign", creator: 0x8f...4e, vault: $2,500 USDC]' },
  { type: 'tx', tag: 'SUBMIT_TX', msg: 'Anchor::verify_task_submission [worker: 0x3a...91, task: "Python RLHF Concurrency"]' },
  { type: 'quorum', tag: 'QUORUM_OK', msg: 'ConsensusEngine::quorum_reached [votes: 3/3, consensus_score: 1.00]' },
  { type: 'audit', tag: 'HONEYPOT', msg: 'HoneypotOracle::validate_trap [seed_hash: 0x7c...fa, result: PASSED (100%)]' },
  { type: 'tx', tag: 'CPI_RELEASE', msg: 'Anchor::release_pda_escrow_cpi [transfer: 0.65 USDC -> 0x3a...91, latency: 388ms]' },
  { type: 'pda', tag: 'PDA_UPDATE', msg: 'Anchor::update_worker_reputation [account: 0x3a...91, tier: GOLD, accuracy: 100%]' },
  { type: 'tx', tag: 'SUBMIT_TX', msg: 'Anchor::verify_task_submission [worker: 0xd1...87, task: "WayDrive 2D Obstacle Box"]' },
  { type: 'audit', tag: 'IOU_AUDIT', msg: 'VisionConsensus::compute_iou [iou_score: 0.986, threshold: 0.95 -> ACCEPTED]' },
  { type: 'tx', tag: 'CPI_RELEASE', msg: 'Anchor::release_pda_escrow_cpi [transfer: 0.15 USDC -> 0xd1...87, latency: 412ms]' }
];

function initRpcTerminal() {
  rpcEventsPool.slice(0, 4).forEach(e => appendTerminalLog(e));
  
  if (!terminalInterval) {
    terminalInterval = setInterval(() => {
      currentDevnetSlot += Math.floor(Math.random() * 3) + 1;
      const btn = document.getElementById('terminal-trigger-btn');
      if (btn) {
        const textSpan = btn.querySelector('.terminal-btn-text');
        if (textSpan) {
          textSpan.innerText = `⚡ Devnet Slot #${currentDevnetSlot.toLocaleString()} \u2022 Anchor 0.29 Logs`;
        }
      }
      
      const randEvent = rpcEventsPool[Math.floor(Math.random() * rpcEventsPool.length)];
      appendTerminalLog(randEvent);
    }, 3600);
  }
}

function appendTerminalLog(event) {
  const container = document.getElementById('terminal-log-stream');
  if (!container) return;
  
  const d = new Date();
  const timeStr = `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}.${String(Math.floor(d.getMilliseconds()/10)).padStart(2,'0')}`;
  const mockSig = Array.from({length: 10}, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random()*36)]).join('');
  
  const line = document.createElement('div');
  line.className = 'term-log-entry';
  line.innerHTML = `
    <span class="term-time">[${timeStr}]</span>
    <span class="term-type ${event.type}">[${event.tag}]</span>
    <span class="term-msg">${event.msg}</span>
    <span class="term-tx">sig: 5${mockSig}...</span>
  `;
  
  container.appendChild(line);
  container.scrollTop = container.scrollHeight;
}

function toggleTerminalDrawer() {
  playSfx('click');
  const drawer = document.getElementById('terminal-drawer');
  const chevron = document.querySelector('.terminal-chevron');
  if (drawer) {
    const isHidden = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden');
    if (chevron) chevron.innerText = isHidden ? '▼' : '▲';
  }
}

function clearTerminalLogs() {
  playSfx('click');
  const container = document.getElementById('terminal-log-stream');
  if (container) {
    container.innerHTML = `<div style="color: var(--text-muted); font-size: 0.72rem;">Terminal buffer flushed. Waiting for next Solana RPC event...</div>`;
  }
}

// ============================================================================
// 20. 3D HOLOGRAPHIC GLOBE & SOLANA ESCROW TOPOLOGY ENGINE
// ============================================================================
let globeState = {
  canvas: null,
  ctx: null,
  rotY: 0.8,
  rotX: 0.2,
  targetRotY: 0.8,
  targetRotX: 0.2,
  isDragging: false,
  lastMouseX: 0,
  lastMouseY: 0,
  hoveredCity: null,
  radius: 95,
  arcs: [
    { from: 'sf', to: 'lagos', progress: 0.15, speed: 0.008 },
    { from: 'ny', to: 'nairobi', progress: 0.55, speed: 0.009 },
    { from: 'london', to: 'kigali', progress: 0.35, speed: 0.007 },
    { from: 'sf', to: 'accra', progress: 0.85, speed: 0.010 }
  ],
  cities: {
    sf: { name: 'San Francisco AI Lab', stat: 'Sahara AI PDA Vault ($25,000)', lat: 37.77, lon: -122.4, color: '#38bdf8' },
    ny: { name: 'New York AI Lab', stat: 'Allora Foundation Escrow ($18,500)', lat: 40.71, lon: -74.0, color: '#38bdf8' },
    london: { name: 'London Research Lab', stat: 'Masakhane AI Anchor PDA ($12,000)', lat: 51.5, lon: -0.12, color: '#38bdf8' },
    lagos: { name: 'Lagos Contributor Hub', stat: '1,420 Active Wallets (400ms USDC)', lat: 6.5, lon: 3.3, color: '#14f195' },
    nairobi: { name: 'Nairobi Swahili NLP Hub', stat: '890 Verified RLHF Annotators', lat: -1.29, lon: 36.8, color: '#14f195' },
    kigali: { name: 'Kigali Robotics Vision Hub', stat: '640 2D/3D Bounding Box Workers', lat: -1.94, lon: 30.06, color: '#14f195' },
    accra: { name: 'Accra Code Verification Hub', stat: '510 Rust/Python Consensus Auditors', lat: 5.6, lon: -0.18, color: '#14f195' }
  }
};

function latLonToVec3(lat, lon, r) {
  const phi = (lat * Math.PI) / 180;
  const theta = (lon * Math.PI) / 180;
  return {
    x: r * Math.cos(phi) * Math.sin(theta),
    y: -r * Math.sin(phi),
    z: r * Math.cos(phi) * Math.cos(theta)
  };
}

function rotateVec3(v, rotX, rotY) {
  // Rotate around Y
  const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
  const x1 = v.x * cosY + v.z * sinY;
  const z1 = -v.x * sinY + v.z * cosY;
  // Rotate around X
  const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
  const y2 = v.y * cosX - z1 * sinX;
  const z2 = v.y * sinX + z1 * cosX;
  return { x: x1, y: y2, z: z2 };
}

function initHeroGlobe() {
  globeState.canvas = document.getElementById('hero-globe-canvas');
  if (!globeState.canvas) return;
  globeState.ctx = globeState.canvas.getContext('2d');

  function resize() {
    const rect = globeState.canvas.getBoundingClientRect();
    globeState.canvas.width = rect.width || 420;
    globeState.canvas.height = rect.height || 310;
    globeState.radius = Math.min(globeState.canvas.width, globeState.canvas.height) * 0.35;
  }
  resize();
  window.addEventListener('resize', resize);

  // Drag listeners
  globeState.canvas.addEventListener('mousedown', (e) => {
    globeState.isDragging = true;
    globeState.lastMouseX = e.clientX;
    globeState.lastMouseY = e.clientY;
  });

  window.addEventListener('mousemove', (e) => {
    if (globeState.isDragging) {
      const dx = e.clientX - globeState.lastMouseX;
      const dy = e.clientY - globeState.lastMouseY;
      globeState.targetRotY += dx * 0.008;
      globeState.targetRotX += dy * 0.008;
      globeState.targetRotX = Math.max(-0.8, Math.min(0.8, globeState.targetRotX));
      globeState.lastMouseX = e.clientX;
      globeState.lastMouseY = e.clientY;
    }
  });

  window.addEventListener('mouseup', () => {
    globeState.isDragging = false;
  });

  // Touch support
  globeState.canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      globeState.isDragging = true;
      globeState.lastMouseX = e.touches[0].clientX;
      globeState.lastMouseY = e.touches[0].clientY;
    }
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (globeState.isDragging && e.touches.length === 1) {
      const dx = e.touches[0].clientX - globeState.lastMouseX;
      const dy = e.touches[0].clientY - globeState.lastMouseY;
      globeState.targetRotY += dx * 0.008;
      globeState.targetRotX += dy * 0.008;
      globeState.targetRotX = Math.max(-0.8, Math.min(0.8, globeState.targetRotX));
      globeState.lastMouseX = e.touches[0].clientX;
      globeState.lastMouseY = e.touches[0].clientY;
    }
  }, { passive: true });

  window.addEventListener('touchend', () => {
    globeState.isDragging = false;
  });

  function render() {
    const { ctx, canvas, radius, cities, arcs } = globeState;
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Smooth inertia rotation
    if (!globeState.isDragging) {
      globeState.targetRotY += 0.0025; // Continuous subtle spin
    }
    globeState.rotY += (globeState.targetRotY - globeState.rotY) * 0.1;
    globeState.rotX += (globeState.targetRotX - globeState.rotX) * 0.1;

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    // 1. Draw Globe Atmosphere Ring
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const radGlow = ctx.createRadialGradient(cx, cy, radius * 0.4, cx, cy, radius * 1.15);
    radGlow.addColorStop(0, 'rgba(20, 241, 149, 0.03)');
    radGlow.addColorStop(0.7, 'rgba(153, 69, 255, 0.05)');
    radGlow.addColorStop(1, 'transparent');
    ctx.fillStyle = radGlow;
    ctx.fill();
    ctx.restore();

    // 2. Draw Latitude & Longitude Wireframe Rings
    ctx.lineWidth = 0.8;
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      let first = true;
      for (let lon = 0; lon <= 360; lon += 10) {
        const p = latLonToVec3(lat, lon, radius);
        const r = rotateVec3(p, globeState.rotX, globeState.rotY);
        if (first) {
          ctx.moveTo(cx + r.x, cy + r.y);
          first = false;
        } else {
          ctx.lineTo(cx + r.x, cy + r.y);
        }
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.stroke();
    }

    // 3. Draw Connecting Escrow Arcs & Traveling Photons
    arcs.forEach(arc => {
      const cityA = cities[arc.from];
      const cityB = cities[arc.to];
      if (!cityA || !cityB) return;

      const pA = latLonToVec3(cityA.lat, cityA.lon, radius);
      const pB = latLonToVec3(cityB.lat, cityB.lon, radius);

      // Arc midpoint elevated above surface
      const mid = {
        x: (pA.x + pB.x) / 2,
        y: (pA.y + pB.y) / 2,
        z: (pA.z + pB.z) / 2
      };
      const midLen = Math.sqrt(mid.x * mid.x + mid.y * mid.y + mid.z * mid.z) || 1;
      const elevatedR = radius * 1.35;
      const pMid = {
        x: (mid.x / midLen) * elevatedR,
        y: (mid.y / midLen) * elevatedR,
        z: (mid.z / midLen) * elevatedR
      };

      const rA = rotateVec3(pA, globeState.rotX, globeState.rotY);
      const rMid = rotateVec3(pMid, globeState.rotX, globeState.rotY);
      const rB = rotateVec3(pB, globeState.rotX, globeState.rotY);

      // Draw quadratic bezier curve
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx + rA.x, cy + rA.y);
      ctx.quadraticCurveTo(cx + rMid.x, cy + rMid.y, cx + rB.x, cy + rB.y);
      ctx.strokeStyle = 'rgba(153, 69, 255, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Traveling photon
      arc.progress = (arc.progress + arc.speed) % 1.0;
      const t = arc.progress;
      // Bezier interpolation
      const ptX = (1 - t) * (1 - t) * rA.x + 2 * (1 - t) * t * rMid.x + t * t * rB.x;
      const ptY = (1 - t) * (1 - t) * rA.y + 2 * (1 - t) * t * rMid.y + t * t * rB.y;

      ctx.beginPath();
      ctx.arc(cx + ptX, cy + ptY, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#14f195';
      ctx.shadowColor = '#14f195';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.restore();
    });

    // 4. Draw City Hub Nodes
    Object.keys(cities).forEach(key => {
      const city = cities[key];
      const p = latLonToVec3(city.lat, city.lon, radius);
      const r = rotateVec3(p, globeState.rotX, globeState.rotY);

      // Only draw with full opacity if on visible hemisphere
      const isVisible = r.z > -10;
      const alpha = isVisible ? 1 : 0.2;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx + r.x, cy + r.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = city.color;
      ctx.globalAlpha = alpha;
      ctx.shadowColor = city.color;
      ctx.shadowBlur = 10;
      ctx.fill();

      // Pulsing outer beacon for African nodes
      if (isVisible && city.color === '#14f195') {
        ctx.beginPath();
        ctx.arc(cx + r.x, cy + r.y, 7 + Math.sin(Date.now() * 0.005) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(20, 241, 149, 0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    });

    requestAnimationFrame(render);
  }
  render();
}

// ============================================================================
// 21. 400MS SOLANA BLOCK CADENCE OSCILLOSCOPE
// ============================================================================
let oscState = {
  canvas: null,
  ctx: null,
  points: new Array(120).fill(40),
  step: 0,
  slotVal: 312849201
};

function initBlockOscilloscope() {
  oscState.canvas = document.getElementById('block-oscilloscope-canvas');
  if (!oscState.canvas) return;
  oscState.ctx = oscState.canvas.getContext('2d');

  function resize() {
    const rect = oscState.canvas.getBoundingClientRect();
    oscState.canvas.width = rect.width || 340;
    oscState.canvas.height = rect.height || 85;
  }
  resize();
  window.addEventListener('resize', resize);

  function animateOsc() {
    const { ctx, canvas, points } = oscState;
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    oscState.step++;
    points.shift();

    // High amplitude spike every ~400ms (every 24 frames)
    let newY = canvas.height / 2;
    if (oscState.step % 26 === 0) {
      newY -= (Math.random() * 26 + 18);
      // Increment slot counter display
      oscState.slotVal += 1;
      const slotEl = document.getElementById('osc-slot-val');
      if (slotEl) slotEl.innerText = `#${oscState.slotVal.toLocaleString()}`;
    } else if (oscState.step % 26 === 1) {
      newY += 16;
    } else {
      newY += (Math.random() - 0.5) * 6;
    }
    points.push(newY);

    // Draw wave path
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, points[0]);
    const dx = canvas.width / (points.length - 1);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(i * dx, points[i]);
    }
    const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
    grad.addColorStop(0, '#9945ff');
    grad.addColorStop(0.5, '#14f195');
    grad.addColorStop(1, '#9945ff');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.8;
    ctx.shadowColor = '#14f195';
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.restore();

    requestAnimationFrame(animateOsc);
  }
  animateOsc();
}

// ============================================================================
// 22. INTERACTIVE HONEYPOT DEFENSE SIMULATOR
// ============================================================================
function simulateHoneypotTest(isGood) {
  const statusEl = document.getElementById('honeypot-hud-status');
  const banner = document.getElementById('honeypot-result-banner');
  if (!banner) return;

  if (isGood) {
    if (typeof playSfx === 'function') {
      playSfx('success');
      playSfx('escrow');
    }
    if (typeof triggerConfetti === 'function') triggerConfetti();

    banner.className = 'honeypot-result-banner passed';
    banner.innerHTML = `<strong>✅ 3/3 QUORUM CONSENSUS MATCH:</strong> Anchor PDA Escrow released <strong>+0.65 USDC</strong> via CPI SPL Transfer in <strong>388ms</strong>. Contributor accuracy logged at 100%.`;
    if (statusEl) {
      statusEl.innerHTML = `<span class="status-dot online"></span><span style="color: #14f195;">Verified Ground Truth Quorum Confirmed</span>`;
    }
  } else {
    if (typeof playSfx === 'function') playSfx('click');
    banner.className = 'honeypot-result-banner failed';
    banner.innerHTML = `<strong>⚠️ HONEYPOT TRAP TRIGGERED:</strong> Anchor Oracle caught low-effort / AI hallucination pattern (Quorum IoU 0.14 &bull; Threshold 0.95). <strong>0.00 USDC released</strong>. Sybil attempt blocked.`;
    if (statusEl) {
      statusEl.innerHTML = `<span class="status-dot" style="background: #ef4444; box-shadow: 0 0 6px #ef4444;"></span><span style="color: #fca5a5;">Consensus Quorum: Trap Caught & Quarantined</span>`;
    }
  }
}

// ============================================================================
// 23. LIVE SPL REMITTANCE STREAM TICKER
// ============================================================================
let liveStreamTotal = 142850.40;
function initLiveStreamTicker() {
  const counterEl = document.getElementById('stream-live-counter');
  if (!counterEl) return;

  setInterval(() => {
    const bump = (Math.random() * 0.5 + 0.1);
    liveStreamTotal += bump;
    counterEl.innerText = liveStreamTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }, 950);
}

// ============================================================================
// 24. MATRIX CYBER TEXT SCRAMBLER EFFECT
// ============================================================================
const cipherChars = '!<>-_\\/[]{}—=+*^?#________';
function scrambleTitle(el) {
  if (!el || el.dataset.scrambling === 'true') return;
  el.dataset.scrambling = 'true';
  const originalHTML = el.innerHTML;
  const originalText = el.innerText;
  let iteration = 0;
  const interval = setInterval(() => {
    el.innerText = originalText
      .split('')
      .map((letter, index) => {
        if (index < iteration) return originalText[index];
        return cipherChars[Math.floor(Math.random() * cipherChars.length)];
      })
      .join('');

    if (iteration >= originalText.length) {
      clearInterval(interval);
      el.innerHTML = originalHTML; // restore gradients/tags
      el.dataset.scrambling = 'false';
    }
    iteration += 1.5;
  }, 25);
}

// ============================================================================
// 25. CANVASES CONFETTI ENGINE (ZERO EXTERNAL DEPENDENCIES)
// ============================================================================
let confettiState = {
  canvas: null,
  ctx: null,
  particles: [],
  animating: false
};

function initConfettiEngine() {
  confettiState.canvas = document.getElementById('confetti-canvas');
  if (!confettiState.canvas) return;
  confettiState.ctx = confettiState.canvas.getContext('2d');

  function resize() {
    confettiState.canvas.width = window.innerWidth;
    confettiState.canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);
}

function triggerConfetti() {
  if (!confettiState.canvas || !confettiState.ctx) return;
  const count = 75;
  const colors = ['#14f195', '#9945ff', '#38bdf8', '#fbbf24', '#ffffff', '#a855f7'];

  for (let i = 0; i < count; i++) {
    confettiState.particles.push({
      x: window.innerWidth / 2 + (Math.random() - 0.5) * 120,
      y: window.innerHeight * 0.35 + (Math.random() - 0.5) * 80,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.5) * 12 - 5,
      size: Math.random() * 8 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * 360,
      rotSpeed: (Math.random() - 0.5) * 10,
      opacity: 1
    });
  }

  if (!confettiState.animating) {
    confettiState.animating = true;
    animateConfetti();
  }
}

function animateConfetti() {
  const { ctx, canvas, particles } = confettiState;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.35; // gravity
    p.vx *= 0.98; // drag
    p.rotation += p.rotSpeed;
    p.opacity -= 0.009;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((p.rotation * Math.PI) / 180);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, p.opacity);
    ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
    ctx.restore();

    if (p.opacity <= 0 || p.y > canvas.height) {
      particles.splice(i, 1);
    }
  }

  if (particles.length > 0) {
    requestAnimationFrame(animateConfetti);
  } else {
    confettiState.animating = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

