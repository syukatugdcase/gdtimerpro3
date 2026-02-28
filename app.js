// --- State & Data Models ---
let state = {
    topic: '',
    genre: 'other',
    timeSettingMode: 'duration',
    totalDuration: 30, // input via UI
    endTime: null,

    // Default sections will be overwritten by genre selection
    sections: [],

    // Alarm settings (Common)
    alarmSettings: {
        soundType: 'beep', // beep, chime, alert
        atEnd: true,
        preAlert: false,
        preAlertSecondsList: [60] // Array of seconds (e.g. [60, 90, 120]), default 1 min
    },

    // Timer State
    currentSectionIndex: 0,
    remainingSeconds: 0,
    isRunning: false,
    intervalId: null,
    realtimeIntervalId: null,
    triggeredAlarms: new Set(), // Track which alarms have already rung in the current section

    // Drag State
    isDraggingSeek: false,
    dragProgress: 0
};

const defaultConfigurations = {
    sales: [
        { id: generateId(), name: '前提確認', duration: 3, isCompleted: false },
        { id: generateId(), name: '現状分析', duration: 7, isCompleted: false },
        { id: generateId(), name: '課題特定', duration: 5, isCompleted: false },
        { id: generateId(), name: '施策立案', duration: 10, isCompleted: false },
        { id: generateId(), name: '発表準備', duration: 5, isCompleted: false }
    ],
    abstract: [
        { id: generateId(), name: '前提確認', duration: 5, isCompleted: false },
        { id: generateId(), name: '発散', duration: 10, isCompleted: false },
        { id: generateId(), name: '収束', duration: 10, isCompleted: false },
        { id: generateId(), name: '発表準備', duration: 5, isCompleted: false }
    ],
    public: [
        { id: generateId(), name: '前提確認', duration: 3, isCompleted: false },
        { id: generateId(), name: '現状分析', duration: 7, isCompleted: false },
        { id: generateId(), name: '課題特定', duration: 5, isCompleted: false },
        { id: generateId(), name: '施策立案', duration: 10, isCompleted: false },
        { id: generateId(), name: '発表準備', duration: 5, isCompleted: false }
    ],
    other: [
        { id: generateId(), name: '前提確認', duration: 3, isCompleted: false },
        { id: generateId(), name: '現状分析', duration: 7, isCompleted: false },
        { id: generateId(), name: '課題特定', duration: 5, isCompleted: false },
        { id: generateId(), name: '施策立案', duration: 10, isCompleted: false },
        { id: generateId(), name: '発表準備', duration: 5, isCompleted: false }
    ]
};

// --- DOM Elements ---
const elements = {
    // Settings Panel
    settingsToggleBtn: document.getElementById('settingsToggleBtn'),
    settingsPanel: document.getElementById('settingsPanel'),

    // Basic Info
    topicInput: document.getElementById('topicInput'),
    genreSelect: document.getElementById('genreSelect'),

    // Time Settings
    totalDurationInput: document.getElementById('totalDurationInput'),

    // Alarm Settings
    soundTypeSelect: document.getElementById('soundTypeSelect'),
    alarmEnd: document.getElementById('alarmEnd'),
    alarmPre: document.getElementById('alarmPre'),
    preAlarmList: document.getElementById('preAlarmList'),
    addPreAlarmBtn: document.getElementById('addPreAlarmBtn'),

    // Sections
    sectionList: document.getElementById('sectionList'),
    addSectionBtn: document.getElementById('addSectionBtn'),
    totalDurationText: document.getElementById('totalDurationText'),

    // Timer Display
    realtimeClock: document.getElementById('realtimeClock'),
    estimatedEndTime: document.getElementById('estimatedEndTime'),
    topicDisplay: document.getElementById('topicDisplay'),
    genreBadge: document.getElementById('genreBadge'),
    topicTextDisplay: document.getElementById('topicTextDisplay'),
    sectionsTimerContainer: document.getElementById('sectionsTimerContainer'),

    // Controls
    playBtn: document.getElementById('playBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    nextBtn: document.getElementById('nextBtn'),
    resetBtn: document.getElementById('resetBtn'),
};

// --- Utilities ---
function generateId() {
    return Math.random().toString(36).substr(2, 9);
}

function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

// Deep Clone for initial templates
function cloneConfig(config) {
    return config.map(c => ({ ...c, id: generateId() }));
}

function distributeTime(newTotal) {
    if (state.sections.length === 0) return;

    const currentTotal = state.sections.reduce((sum, s) => sum + s.duration, 0);
    if (currentTotal === 0) return;

    let remainingToDistribute = newTotal;

    // Proportional distribution
    state.sections.forEach((sec, i) => {
        if (i === state.sections.length - 1) {
            sec.duration = Math.max(1, remainingToDistribute);
        } else {
            const ratio = sec.duration / currentTotal;
            const newSecDur = Math.max(1, Math.round(newTotal * ratio));
            sec.duration = newSecDur;
            remainingToDistribute -= newSecDur;
        }
    });

    // Update state based on current running status
    if (!state.isRunning) {
        state.remainingSeconds = state.sections[state.currentSectionIndex].duration * 60;
    } else {
        // If running, we might need to adjust remainingSeconds, but keeping it simple for now and letting it continue
        // Realistically, changing total duration while running should probably reset or adjust current sec carefully.
    }

    renderSectionList();
    renderTimerCards();
}

// --- Audio (Web Audio API) ---
let globalAudioContext = null;

function initAudioContext() {
    if (!globalAudioContext) {
        globalAudioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    // Unlock for mobile browsers
    if (globalAudioContext.state === 'suspended') {
        globalAudioContext.resume();
    }
}

function unlockAudio() {
    initAudioContext();
    // Play a tiny silent sound to unlock audio engine definitively on iOS/Android
    const osc = globalAudioContext.createOscillator();
    const gain = globalAudioContext.createGain();
    gain.gain.value = 0; // Silent
    osc.connect(gain);
    gain.connect(globalAudioContext.destination);
    osc.start();
    osc.stop(globalAudioContext.currentTime + 0.01);
}

function playAlarm(type) {
    initAudioContext();
    const context = globalAudioContext;

    // 音量を大きくするため gain を 1.0 に設定 (以前は0.1)
    const masterGain = context.createGain();
    masterGain.gain.setValueAtTime(1.0, context.currentTime);
    masterGain.connect(context.destination);

    if (type === 'beep') {
        // ピピピッ音（短く連続する3回の音）
        for (let i = 0; i < 3; i++) {
            // setTimeoutより正確なスケジューリングのため currentTime をベースにする
            const startTime = context.currentTime + (i * 0.15); // 各音の間隔を0.15秒

            const osc = context.createOscillator();
            osc.type = 'sine'; // 柔らかな音色
            osc.frequency.setValueAtTime(1200, startTime); // やや高めのタイマー音(1200Hz)

            // ポップノイズを防ぐためのエンベロープ（音量のフェード）
            const gainNode = context.createGain();
            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(1.0, startTime + 0.02); // アタック
            gainNode.gain.linearRampToValueAtTime(0, startTime + 0.1);    // リリース

            osc.connect(gainNode);
            gainNode.connect(masterGain);

            osc.start(startTime);
            osc.stop(startTime + 0.11);
        }

    } else if (type === 'chime') {
        // 学校のチャイム風（C5, E5）
        const osc1 = context.createOscillator();
        osc1.frequency.setValueAtTime(523.25, context.currentTime); // C5

        const osc2 = context.createOscillator();
        osc2.frequency.setValueAtTime(659.25, context.currentTime + 0.5); // E5

        osc1.connect(masterGain);
        osc2.connect(masterGain);

        osc1.start(context.currentTime);
        osc1.stop(context.currentTime + 0.5);

        osc2.start(context.currentTime + 0.5);
        osc2.stop(context.currentTime + 1.5);

        masterGain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 1.5);

    } else if (type === 'alert') {
        // 警告音風 (ピピピピ)
        for (let i = 0; i < 4; i++) {
            setTimeout(() => {
                const osc = context.createOscillator();
                osc.type = 'square';
                osc.frequency.setValueAtTime(600, context.currentTime);
                osc.connect(masterGain);
                osc.start(context.currentTime);
                osc.stop(context.currentTime + 0.1);
            }, i * 150);
        }
    }
}

// --- Initialization ---
function init() {
    lucide.createIcons();
    startRealtimeClock();

    // Set initial configuration based on "other" genre
    state.sections = cloneConfig(defaultConfigurations.other);
    state.remainingSeconds = state.sections[0].duration * 60;

    attachEventListeners();
    renderSectionList();
    renderPreAlarmList();
    renderTimerCards();
}

// --- Realtime Clock & Estimated End Time ---
function startRealtimeClock() {
    function updateClock() {
        const now = new Date();
        const h = now.getHours().toString().padStart(2, '0');
        const m = now.getMinutes().toString().padStart(2, '0');
        const s = now.getSeconds().toString().padStart(2, '0');
        elements.realtimeClock.textContent = `${h}:${m}:${s}`;

        // Calculate estimated end time
        updateEstimatedEndTime(now);
    }
    updateClock();
    state.realtimeIntervalId = setInterval(updateClock, 1000);
}

function updateEstimatedEndTime(now) {
    if (!elements.estimatedEndTime) return;

    // Calculate total remaining seconds across all sections
    let totalRemainingSecs = 0;

    state.sections.forEach((sec, index) => {
        if (index < state.currentSectionIndex) {
            // Already completed sections contribute 0
            return;
        } else if (index === state.currentSectionIndex) {
            // Active section contributes its actual remaining time
            totalRemainingSecs += state.remainingSeconds;
        } else {
            // Future sections contribute their full duration
            totalRemainingSecs += sec.duration * 60;
        }
    });

    // Add to current time
    const end = new Date(now.getTime() + totalRemainingSecs * 1000);
    const endH = end.getHours().toString().padStart(2, '0');
    const endM = end.getMinutes().toString().padStart(2, '0');

    // If all time is 0 (timer finished), display current time or clear
    if (totalRemainingSecs <= 0 && state.sections.length > 0 && state.currentSectionIndex >= state.sections.length) {
        elements.estimatedEndTime.textContent = "--:--";
    } else {
        elements.estimatedEndTime.textContent = `${endH}:${endM}`;
    }
}

// --- Event Listeners ---
function attachEventListeners() {
    // Settings Toggle
    elements.settingsToggleBtn.addEventListener('click', () => {
        elements.settingsPanel.classList.toggle('hidden');
    });

    // Basic Info
    elements.topicInput.addEventListener('input', (e) => {
        state.topic = e.target.value;
        elements.topicTextDisplay.textContent = state.topic || 'お題を入力してください';
    });

    // Genre Change -> Auto Update Sections
    elements.genreSelect.addEventListener('change', (e) => {
        state.genre = e.target.value;
        const option = e.target.options[e.target.selectedIndex].text;
        elements.genreBadge.textContent = option;

        // Auto configure sections based on genre
        if (defaultConfigurations[state.genre]) {
            state.sections = cloneConfig(defaultConfigurations[state.genre]);

            // Re-apply distribution if a custom total duration is set
            distributeTime(parseInt(elements.totalDurationInput.value) || 30);

            pauseTimer();
            state.currentSectionIndex = 0;
            state.remainingSeconds = state.sections[0].duration * 60;
            renderSectionList();
            renderTimerCards();
        }
    });

    elements.totalDurationInput.addEventListener('change', (e) => {
        const newDur = parseInt(e.target.value);
        if (newDur > 0) {
            state.totalDuration = newDur;
            distributeTime(newDur);
            // Immediately update end time display
            updateEstimatedEndTime(new Date());
        }
    });

    // Alarm Settings
    elements.soundTypeSelect.addEventListener('change', (e) => {
        state.alarmSettings.soundType = e.target.value;
        playAlarm(e.target.value); // お試し再生 (Requires user interaction context)
    });

    elements.alarmEnd.addEventListener('change', (e) => {
        state.alarmSettings.atEnd = e.target.checked;
    });

    elements.alarmPre.addEventListener('change', (e) => {
        state.alarmSettings.preAlert = e.target.checked;
        elements.addPreAlarmBtn.disabled = !e.target.checked;
        renderPreAlarmList();
    });

    elements.addPreAlarmBtn.addEventListener('click', () => {
        // Add default new entry (e.g. 1 minute)
        state.alarmSettings.preAlertSecondsList.push(60);
        renderPreAlarmList();
    });

    // Sections Modification
    elements.addSectionBtn.addEventListener('click', () => {
        state.sections.push({
            id: generateId(),
            name: '新規セクション',
            duration: 5,
            isCompleted: false
        });
        renderSectionList();
        renderTimerCards();
    });

    // Controls
    elements.playBtn.addEventListener('click', startTimer);
    elements.pauseBtn.addEventListener('click', pauseTimer);
    elements.nextBtn.addEventListener('click', skipToNextSection);
    elements.resetBtn.addEventListener('click', resetTimer);
}

// --- Render Logic ---
function renderSectionList() {
    elements.sectionList.innerHTML = '';
    let totalMins = 0;

    state.sections.forEach((section, index) => {
        totalMins += section.duration;
        const li = document.createElement('li');
        li.className = 'section-item';

        li.innerHTML = `
            <div class="section-item-inputs">
                <input type="text" value="${section.name}" class="section-name" placeholder="セクション名">
                <input type="number" value="${section.duration}" class="section-duration" min="1" max="180">
            </div>
            <button class="section-delete" title="削除"><i data-lucide="x"></i></button>
        `;

        // Input listeners
        const nameInput = li.querySelector('.section-name');
        nameInput.addEventListener('change', (e) => {
            state.sections[index].name = e.target.value;
            renderTimerCards();
        });

        const durationInput = li.querySelector('.section-duration');
        durationInput.addEventListener('change', (e) => {
            const newDur = parseInt(e.target.value) || 1;
            state.sections[index].duration = newDur;

            // Automatically update the total duration to reflect manual section changes
            const newTotalMins = state.sections.reduce((sum, s) => sum + s.duration, 0);
            state.totalDuration = newTotalMins;
            elements.totalDurationInput.value = newTotalMins;

            renderSectionList(); // recalculate total summary
            // Update remaining time if it's the current unmodified section, or reset
            if (index === state.currentSectionIndex && !state.isRunning) {
                state.remainingSeconds = newDur * 60;
            }
            renderTimerCards();
        });

        // Delete listener
        const deleteBtn = li.querySelector('.section-delete');
        deleteBtn.addEventListener('click', () => {
            if (state.sections.length <= 1) return; // Don't delete last section
            state.sections.splice(index, 1);
            if (state.currentSectionIndex >= state.sections.length) {
                state.currentSectionIndex = state.sections.length - 1;
                state.remainingSeconds = state.sections[state.currentSectionIndex].duration * 60;
            }
            renderSectionList();
            renderTimerCards();
        });

        elements.sectionList.appendChild(li);
    });

    elements.totalDurationText.textContent = totalMins;
    lucide.createIcons();
}

function renderPreAlarmList() {
    elements.preAlarmList.innerHTML = '';

    // Only show list content if preAlert is globally enabled
    if (!state.alarmSettings.preAlert) {
        elements.preAlarmList.style.display = 'none';
        return;
    } else {
        elements.preAlarmList.style.display = 'flex';
    }

    state.alarmSettings.preAlertSecondsList.forEach((totalSeconds, index) => {
        const li = document.createElement('li');
        li.className = 'pre-alarm-item';

        const min = Math.floor(totalSeconds / 60);
        const sec = totalSeconds % 60;

        li.innerHTML = `
            <select class="pre-alarm-min">
                ${Array.from({ length: 31 }, (_, i) => `<option value="${i}" ${i === min ? 'selected' : ''}>${i}</option>`).join('')}
            </select>
            <span>分</span>
            <select class="pre-alarm-sec">
                <option value="0" ${sec === 0 ? 'selected' : ''}>0</option>
                <option value="10" ${sec === 10 ? 'selected' : ''}>10</option>
                <option value="20" ${sec === 20 ? 'selected' : ''}>20</option>
                <option value="30" ${sec === 30 ? 'selected' : ''}>30</option>
                <option value="40" ${sec === 40 ? 'selected' : ''}>40</option>
                <option value="50" ${sec === 50 ? 'selected' : ''}>50</option>
            </select>
            <span>秒前</span>
            <button type="button" class="pre-alarm-delete" title="削除"><i data-lucide="x"></i></button>
        `;

        // Update logic
        const minSelect = li.querySelector('.pre-alarm-min');
        const secSelect = li.querySelector('.pre-alarm-sec');

        const updateTime = () => {
            const newMin = parseInt(minSelect.value) || 0;
            const newSec = parseInt(secSelect.value) || 0;
            const totalSec = newMin * 60 + newSec;
            state.alarmSettings.preAlertSecondsList[index] = Math.max(0, totalSec);
        };

        minSelect.addEventListener('change', updateTime);
        secSelect.addEventListener('change', updateTime);

        // Delete logic
        const deleteBtn = li.querySelector('.pre-alarm-delete');
        deleteBtn.addEventListener('click', () => {
            state.alarmSettings.preAlertSecondsList.splice(index, 1);
            renderPreAlarmList();
        });

        elements.preAlarmList.appendChild(li);
    });

    lucide.createIcons();
}

function renderTimerCards() {
    elements.sectionsTimerContainer.innerHTML = '';

    state.sections.forEach((section, index) => {
        const card = document.createElement('div');
        card.className = 'timer-card';

        let displaySecs = section.duration * 60;
        let progressPercent = 0;

        if (index < state.currentSectionIndex) {
            // Completed
            card.classList.add('completed');
            displaySecs = 0;
            progressPercent = 100;
        } else if (index === state.currentSectionIndex) {
            // Active
            card.classList.add('active');
            displaySecs = state.remainingSeconds;

            const totalSecs = section.duration * 60;
            progressPercent = ((totalSecs - state.remainingSeconds) / totalSecs) * 100;
            card.style.setProperty('--progress', `${progressPercent}%`);
        } else {
            // Upcoming
            displaySecs = section.duration * 60;
            progressPercent = 0;
        }

        const timeString = formatTime(displaySecs);

        // Colors for active timer
        let timeClass = '';
        if (index === state.currentSectionIndex && displaySecs > 0) {
            if (displaySecs <= 10) timeClass = 'danger';
            else if (displaySecs <= 60) timeClass = 'warning';
        }

        card.innerHTML = `
            <div class="card-header">
                <span class="card-title">${index + 1}. ${section.name}</span>
                <span class="card-time ${timeClass}">${timeString}</span>
            </div>
            <div class="seek-bar-container" ${index !== state.currentSectionIndex ? 'style="pointer-events:none;"' : ''}>
                <div class="seek-track">
                    ${index === state.currentSectionIndex ? `<div class="seek-fill" style="width: ${progressPercent}%"></div>` : ''}
                </div>
                ${index === state.currentSectionIndex ? `<div class="seek-thumb" style="left: ${progressPercent}%"></div>` : ''}
            </div>
        `;

        // Custom Seek Bar Drag Logic (only active section handles seeking)
        if (index === state.currentSectionIndex) {
            const container = card.querySelector('.seek-bar-container');
            const thumb = card.querySelector('.seek-thumb');
            const totalSecs = section.duration * 60;

            let isDragging = false;

            // Interaction handler
            const updateProgressFromEvent = (e) => {
                const rect = container.getBoundingClientRect();
                // Get mouse or touch x position
                const clientX = e.type.includes('mouse') ? e.clientX : e.touches[0].clientX;

                // Calculate percentage (0 to 1)
                let percent = (clientX - rect.left) / rect.width;
                percent = Math.max(0, Math.min(1, percent));

                // Update state
                const elapsed = Math.floor(percent * totalSecs);
                state.remainingSeconds = totalSecs - elapsed;

                // Immediately update current card visuals to feel responsive without full re-render
                const timeStr = formatTime(state.remainingSeconds);
                card.querySelector('.card-time').textContent = timeStr;

                const cssPercent = percent * 100;
                card.querySelector('.seek-fill').style.width = cssPercent + '%';
                thumb.style.left = cssPercent + '%';
            };

            // Mouse Events
            const onMouseDown = (e) => {
                isDragging = true;
                state.isDraggingSeek = true;
                updateProgressFromEvent(e);
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
            };

            const onMouseMove = (e) => {
                if (!isDragging) return;
                updateProgressFromEvent(e);
            };

            const onMouseUp = (e) => {
                isDragging = false;
                state.isDraggingSeek = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                // Force update on end time when drag finishes
                updateEstimatedEndTime(new Date());
                // Do a full render at the end
                renderTimerCards();
            };

            // Touch Events (for mobile/tablet)
            const onTouchStart = (e) => {
                isDragging = true;
                state.isDraggingSeek = true;
                updateProgressFromEvent(e);
                document.addEventListener('touchmove', onTouchMove, { passive: false });
                document.addEventListener('touchend', onTouchEnd);
            };

            const onTouchMove = (e) => {
                if (!isDragging) return;
                e.preventDefault(); // Prevent scrolling while seeking
                updateProgressFromEvent(e);
            };

            const onTouchEnd = (e) => {
                isDragging = false;
                state.isDraggingSeek = false;
                document.removeEventListener('touchmove', onTouchMove);
                document.removeEventListener('touchend', onTouchEnd);
                updateEstimatedEndTime(new Date());
                renderTimerCards();
            };

            // Attach listeners to container
            container.addEventListener('mousedown', onMouseDown);
            container.addEventListener('touchstart', onTouchStart, { passive: false });
        }

        elements.sectionsTimerContainer.appendChild(card);
    });
}


// --- Timer Actions ---
function startTimer() {
    if (state.sections.length === 0 || state.currentSectionIndex >= state.sections.length) return;
    if (state.isRunning) return;

    // Mobile specific: Unlock audio context on first explicit user interaction 'START'
    unlockAudio();

    state.isRunning = true;
    elements.playBtn.style.display = 'none';
    elements.pauseBtn.style.display = 'flex';

    state.intervalId = setInterval(() => {
        // ドラッグ中の場合、自動での秒数カウントダウン（表示更新）を一時停止する
        if (state.isDraggingSeek) return;

        state.remainingSeconds--;

        checkAlarms();

        if (state.remainingSeconds <= 0) {
            state.remainingSeconds = 0;
            handleSectionEnd();
        } else {
            renderTimerCards();
        }
    }, 1000);
}

function pauseTimer() {
    if (!state.isRunning) return;

    clearInterval(state.intervalId);
    state.isRunning = false;
    elements.playBtn.style.display = 'flex';
    elements.pauseBtn.style.display = 'none';
    renderTimerCards();
}

function resetTimer() {
    pauseTimer();
    state.currentSectionIndex = 0;
    state.triggeredAlarms.clear(); // Reset tracked alarms
    state.sections.forEach(s => s.isCompleted = false);
    if (state.sections.length > 0) {
        state.remainingSeconds = state.sections[0].duration * 60;
    } else {
        state.remainingSeconds = 0;
    }
    renderTimerCards();
}

function skipToNextSection() {
    pauseTimer();
    handleSectionEnd(true); // manual skip doesn't ring alarm
}

function handleSectionEnd(isManualSkip = false) {
    if (!isManualSkip && state.alarmSettings.atEnd) {
        playAlarm(state.alarmSettings.soundType);
    }

    state.sections[state.currentSectionIndex].isCompleted = true;
    state.currentSectionIndex++;
    state.triggeredAlarms.clear(); // Reset mapped alarms for the next section

    if (state.currentSectionIndex < state.sections.length) {
        // Move to next
        state.remainingSeconds = state.sections[state.currentSectionIndex].duration * 60;
        renderTimerCards();
        if (!isManualSkip) startTimer(); // auto-continue
    } else {
        // All done
        clearInterval(state.intervalId);
        state.isRunning = false;
        elements.playBtn.style.display = 'flex';
        elements.pauseBtn.style.display = 'none';
        state.remainingSeconds = 0;
        renderTimerCards();
    }
}

function checkAlarms() {
    if (state.alarmSettings.preAlert) {
        state.alarmSettings.preAlertSecondsList.forEach(triggerSec => {
            // Compare accurately on exactly the remaining seconds
            if (state.remainingSeconds === triggerSec && triggerSec > 0 && !state.triggeredAlarms.has(triggerSec)) {
                playAlarm(state.alarmSettings.soundType);
                state.triggeredAlarms.add(triggerSec);
            }
        });
    }
}

// --- Start ---
document.addEventListener('DOMContentLoaded', init);
