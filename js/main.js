/**
 * Main Entry Point - With Sound Effects
 */

let game = null;
let poseDetection = null;
let networking = null;

const elements = {
    connectionPanel: document.getElementById('connection-panel'),
    hostBtn: document.getElementById('host-btn'),
    joinBtn: document.getElementById('join-btn'),
    roomCodeInput: document.getElementById('room-code-input'),
    roomCodeDisplay: document.getElementById('room-code-display'),
    generatedCode: document.getElementById('generated-code'),
    copyCodeBtn: document.getElementById('copy-code-btn'),
    connectionStatus: document.getElementById('connection-status'),
    gameArena: document.getElementById('game-arena'),
    fightCanvas: document.getElementById('fight-canvas'),
    healthP1: document.getElementById('health-p1'),
    healthP2: document.getElementById('health-p2'),
    healthTextP1: document.getElementById('health-text-p1'),
    healthTextP2: document.getElementById('health-text-p2'),
    roundNumber: document.getElementById('round-number'),
    timer: document.getElementById('timer'),
    actionIndicator: document.getElementById('action-indicator'),
    webcamContainer: document.getElementById('webcam-container'),
    webcam: document.getElementById('webcam'),
    poseCanvas: document.getElementById('pose-canvas'),
    poseStatusText: document.getElementById('pose-status-text'),
    toggleWebcam: document.getElementById('toggle-webcam'),
    gameOver: document.getElementById('game-over'),
    winnerText: document.getElementById('winner-text'),
    statHits: document.getElementById('stat-hits'),
    statDamage: document.getElementById('stat-damage'),
    rematchBtn: document.getElementById('rematch-btn'),
    quitBtn: document.getElementById('quit-btn'),
    controlsGuide: document.getElementById('controls-guide')
};

function init() {
    console.log('🥊 Stick Fighter PVP Loading...');

    setupCanvas();
    setupEventListeners();

    networking = new Networking({
        onConnectionChange: handleConnectionChange,
        onGameData: handleGameData,
        onError: handleNetworkError,
        onOpponentJoined: handleOpponentJoined
    });

    console.log('✅ Ready!');
}

function setupCanvas() {
    elements.fightCanvas.width = 1000;
    elements.fightCanvas.height = 500;
    elements.poseCanvas.width = 320;
    elements.poseCanvas.height = 240;
}

function setupEventListeners() {
    // Initialize sound on first interaction
    document.addEventListener('click', initSound, { once: true });
    document.addEventListener('keydown', initSound, { once: true });

    elements.hostBtn.addEventListener('click', hostGame);
    elements.joinBtn.addEventListener('click', joinGame);

    elements.roomCodeInput.addEventListener('input', (e) => {
        e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    });

    elements.roomCodeInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') joinGame();
    });

    elements.copyCodeBtn.addEventListener('click', copyRoomCode);
    elements.toggleWebcam.addEventListener('click', toggleWebcamVisibility);
    elements.rematchBtn.addEventListener('click', requestRematch);
    elements.quitBtn.addEventListener('click', quitGame);
}

function initSound() {
    soundManager.init();
}

async function hostGame() {
    initSound();
    elements.hostBtn.disabled = true;
    elements.hostBtn.innerHTML = '<span class="btn-text">Creating...</span>';
    showStatus('info', 'Creating game room...');

    try {
        const roomCode = await networking.hostGame();

        elements.generatedCode.textContent = roomCode;
        elements.roomCodeDisplay.classList.remove('hidden');
        elements.roomCodeInput.disabled = true;
        elements.joinBtn.disabled = true;

        showStatus('success', `Room ${roomCode} created! Waiting...`);
        soundManager.playBeep();

        await initializePoseDetection();

    } catch (error) {
        console.error('Host failed:', error);
        elements.hostBtn.disabled = false;
        elements.hostBtn.innerHTML = '<span class="btn-text">Host Game</span>';
        showStatus('error', 'Failed to create room.');
    }
}

async function joinGame() {
    initSound();
    const roomCode = elements.roomCodeInput.value.trim();

    if (roomCode.length < 4) {
        showStatus('error', 'Enter a valid 4-character room code');
        return;
    }

    elements.joinBtn.disabled = true;
    elements.joinBtn.innerHTML = '<span class="btn-text">Joining...</span>';
    showStatus('info', `Joining room ${roomCode}...`);

    try {
        await networking.joinGame(roomCode);
        elements.hostBtn.disabled = true;
        soundManager.playBeep();
        await initializePoseDetection();

    } catch (error) {
        console.error('Join failed:', error);
        elements.joinBtn.disabled = false;
        elements.joinBtn.innerHTML = '<span class="btn-text">Join Game</span>';
        showStatus('error', 'Could not join. Check code.');
    }
}

async function copyRoomCode() {
    const code = elements.generatedCode.textContent;
    try {
        await navigator.clipboard.writeText(code);
        elements.copyCodeBtn.textContent = '✅';
        setTimeout(() => elements.copyCodeBtn.textContent = '📋', 2000);
    } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        elements.copyCodeBtn.textContent = '✅';
        setTimeout(() => elements.copyCodeBtn.textContent = '📋', 2000);
    }
}

async function initializePoseDetection() {
    poseDetection = new PoseDetection({
        videoElement: elements.webcam,
        canvasElement: elements.poseCanvas,
        onPoseDetected: handlePoseDetected,
        onStatusChange: handlePoseStatusChange
    });

    const success = await poseDetection.start();

    if (success) {
        elements.webcamContainer.classList.remove('hidden');
    } else {
        showStatus('error', 'Camera access required!');
    }
}

function handlePoseDetected(poseData) {
    if (game && game.state === 'fighting') {
        game.handleLocalPose(poseData);
    }
}

function handlePoseStatusChange(message, isError = false) {
    elements.poseStatusText.textContent = message;
    elements.poseStatusText.className = isError ? 'error' : '';
}

function handleConnectionChange(state, message) {
    console.log(`Connection: ${state} - ${message}`);

    const statusTypes = {
        'waiting': 'info',
        'connecting': 'info',
        'connected': 'success',
        'disconnected': 'error',
        'unstable': 'error'
    };

    showStatus(statusTypes[state] || 'info', message);
}

function handleOpponentJoined() {
    console.log('🎮 Opponent joined!');
    showStatus('success', 'Opponent connected! Starting...');
    soundManager.playBeep();

    setTimeout(() => {
        startGame();
    }, 1500);
}

function handleNetworkError(message) {
    showStatus('error', message);
}

function handleGameData(data) {
    if (game) {
        game.handleGameData(data);
    }
}

function startGame() {
    elements.connectionPanel.classList.add('hidden');
    elements.gameArena.classList.remove('hidden');
    elements.controlsGuide.classList.remove('hidden');

    game = new Game({
        canvas: elements.fightCanvas,
        onHealthUpdate: updateHealthBars,
        onTimerUpdate: updateTimer,
        onRoundEnd: handleRoundEnd,
        onGameEnd: handleGameEnd,
        onActionIndicator: showActionIndicator,
        onSound: playGameSound  // Pass sound callback
    });

    game.init(networking, networking.isHost);
    game.start();
}

// Sound callback for game events
function playGameSound(type) {
    switch (type) {
        case 'punch':
            soundManager.playPunch();
            break;
        case 'kick':
            soundManager.playKick();
            break;
        case 'hit':
            soundManager.playHit();
            break;
        case 'block':
            soundManager.playBlock();
            break;
        case 'countdown':
            soundManager.playBeep();
            break;
        case 'fight':
            soundManager.playFight();
            break;
        case 'roundEnd':
            soundManager.playRoundEnd();
            break;
        case 'victory':
            soundManager.playVictory();
            break;
        case 'defeat':
            soundManager.playDefeat();
            break;
    }
}

function updateHealthBars(p1Health, p2Health) {
    elements.healthP1.style.width = Math.max(0, p1Health) + '%';
    elements.healthP2.style.width = Math.max(0, p2Health) + '%';
    elements.healthTextP1.textContent = Math.round(p1Health);
    elements.healthTextP2.textContent = Math.round(p2Health);

    elements.healthP1.classList.toggle('low', p1Health <= 25);
    elements.healthP2.classList.toggle('low', p2Health <= 25);
}

function updateTimer(time) {
    elements.timer.textContent = time;
    elements.timer.classList.toggle('warning', time <= 10);
}

function handleRoundEnd(winner, p1Wins, p2Wins) {
    console.log(`Round ended: ${winner}, Score: ${p1Wins}-${p2Wins}`);
    elements.roundNumber.textContent = `Round ${game.roundNumber}`;
    soundManager.playRoundEnd();
}

function handleGameEnd(result) {
    console.log('Game ended:', result);

    if (result.isLocalWinner) {
        elements.winnerText.textContent = 'VICTORY!';
        elements.winnerText.className = '';
        soundManager.playVictory();
    } else {
        elements.winnerText.textContent = 'DEFEAT';
        elements.winnerText.className = 'defeat';
        soundManager.playDefeat();
    }

    elements.statHits.textContent = result.stats.hitsLanded;
    elements.statDamage.textContent = Math.round(result.stats.damageDealt);
    elements.gameOver.classList.remove('hidden');
}

function showActionIndicator(text) {
    elements.actionIndicator.textContent = text;
    elements.actionIndicator.classList.remove('show');
    void elements.actionIndicator.offsetWidth;
    elements.actionIndicator.classList.add('show');

    // Play appropriate sound
    if (text === 'FIGHT!') {
        soundManager.playFight();
    } else if (/^\d$/.test(text)) {
        soundManager.playBeep();
    }
}

function requestRematch() {
    elements.gameOver.classList.add('hidden');
    game.requestRematch();
}

function quitGame() {
    if (game) game.destroy();
    if (poseDetection) poseDetection.stop();
    if (networking) networking.disconnect();
    window.location.reload();
}

function toggleWebcamVisibility() {
    elements.webcamContainer.classList.toggle('minimized');
}

function showStatus(type, message) {
    elements.connectionStatus.textContent = message;
    elements.connectionStatus.className = `status-message ${type}`;
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
