class DrumMachine {
    constructor() {
        this.tempo = 120;
        this.isPlaying = false;
        this.currentStep = 0;
        this.stepCount = 16;
        this.nextNoteTime = 0;
        this.timerID = null;
        this.lookahead = 25.0; // ms
        this.scheduleAheadTime = 0.1; // s

        // Expanded Instrument List
        this.instruments = ['Kick', 'Snare', 'Hi-hat', 'Open Hat', 'Low Tom', 'High Tom', 'Rim', 'Clap'];
        // Multi-Pattern Support (Pattern 1-6)
        this.stepCount = 16;
        this.patternCount = 6;
        this.currentPatternIdx = 0; // The pattern currently being EDITed
        this.playingPatternIdx = 0; // The pattern currently being PLAYed
        this.nextPatternIdx = 0;    // The pattern queued to play next

        // Initialize 6 grids
        this.patterns = Array(this.patternCount).fill().map(() =>
            Array(this.instruments.length).fill().map(() => Array(this.stepCount).fill(0.0))
        );

        // Tracking which patterns have been initialized (for mimicking)
        this.initializedPatterns = new Set([0]); // Pattern 1 (idx 0) is default

        this.allPads = []; // Cache for DOM elements

        // FreeSound Samples state
        this.samples = {}; // e.g. { 'Snare': { default: null, sample1: AudioBuffer, ... } }
        this.selectedSamples = {}; // e.g. { 'Snare': 'default' }
        this.instruments.forEach(inst => {
            if (inst !== 'Kick') this.selectedSamples[inst] = 'default';
        });

        // Recording & Finger Drumming State
        this.isRecording = false;
        this.selectedInstrument = 'Kick'; // Default selected for finger drumming

        this.audioCtx = null;
        this.notesInQueue = []; // { noteTime, step, velocity }
        this.activeSources = {}; // Track active sources for choke groups

        // Drag State (Pads)
        this.isDragging = false;
        this.dragStartY = 0;
        this.dragStartVel = 0;
        this.currentDragPad = null; // { row, col, element }
        this.dragThreshold = 5; // px movement to consider a drag

        // Kick Shaper Parameters — per-oscillator (level in dB, -50 to 0)
        this.kickParams = {
            oscillators: [
                {
                    type: 'sine', level: 0,
                    tune: 150, decay: 0.5, attack: 0.01,
                    pitchEnvAmount: 50, pitchEnvDecay: 0.1,
                    drive: 0, tone: 0.5, punch: false
                },
                {
                    type: 'triangle', level: -50,
                    tune: 150, decay: 0.5, attack: 0.01,
                    pitchEnvAmount: 50, pitchEnvDecay: 0.1,
                    drive: 0, tone: 0.5, punch: false
                },
                {
                    type: 'square', level: -50,
                    tune: 150, decay: 0.5, attack: 0.01,
                    pitchEnvAmount: 50, pitchEnvDecay: 0.1,
                    drive: 0, tone: 0.5, punch: false
                }
            ]
        };

        // Knob drag state
        this.activeKnob = null;
        this.knobDragStartY = 0;
        this.knobDragStartValue = 0;

        // Gameboy Pattern Drop State
        // Braun / Rams Pattern Palette
        this.patternColors = {
            1: { bg: "#2c2c2c", text: "#fefdfb", glow: "rgba(44, 44, 44, 0.4)", legend: "#2c2c2c" },
            2: { bg: "#5a5550", text: "#fefdfb", glow: "rgba(90, 85, 80, 0.4)", legend: "#5a5550" },
            3: { bg: "#4a8c3f", text: "#fefdfb", glow: "rgba(74, 140, 63, 0.4)", legend: "#4a8c3f" },
            4: { bg: "#d4762c", text: "#fefdfb", glow: "rgba(212, 118, 44, 0.4)", legend: "#d4762c" },
            5: { bg: "#3a6a8c", text: "#fefdfb", glow: "rgba(58, 106, 140, 0.4)", legend: "#3a6a8c" },
            6: { bg: "#8c3a3a", text: "#fefdfb", glow: "rgba(140, 58, 58, 0.4)", legend: "#8c3a3a" },
        };
        this.explosion = null; // { x, y, color, startTime }
        this.beatFlashTime = 0;
        this.songLog = []; // Visual history of played patterns
        this.powerOn = false; // Rams Power Switch State
        this.lastNoteDrawn = -1;
        this.lastPatternDrawn = -1;
        this.lastViewedPattern = -1;

        this.initUI();
        this.initKickShaper();
        this.initPatternDrop();
    }

    get grid() {
        return this.patterns[this.currentPatternIdx];
    }

    initUI() {
        const gridElement = document.getElementById('grid');
        gridElement.innerHTML = '';

        this.instruments.forEach((inst, row) => {
            // Track Label or Dropdown
            if (inst === 'Kick') {
                const label = document.createElement('div');
                label.className = 'track-name clickable clickable-select';
                label.textContent = inst;
                label.addEventListener('dblclick', () => this.openKickShaper());
                label.addEventListener('click', () => this.selectInstrumentForDrumming(inst));
                gridElement.appendChild(label);
            } else {
                const header = document.createElement('div');
                header.className = 'track-header';

                const label = document.createElement('span');
                label.className = 'track-name clickable-select';
                label.textContent = inst;
                label.style.display = 'block';
                label.style.cursor = 'pointer';
                label.addEventListener('click', () => this.selectInstrumentForDrumming(inst));
                header.appendChild(label);

                const select = document.createElement('select');
                select.className = 'instrument-select';
                select.id = `${inst.replace(/[^a-zA-Z]/g, '')}-select`;

                const optDefault = document.createElement('option');
                optDefault.value = 'default';
                optDefault.textContent = 'Default';
                select.appendChild(optDefault);

                for (let i = 1; i <= 3; i++) {
                    const opt = document.createElement('option');
                    opt.value = `sample${i}`;
                    opt.textContent = `Sample ${i}`;
                    select.appendChild(opt);
                }

                select.addEventListener('change', (e) => {
                    this.selectedSamples[inst] = e.target.value;
                    if (e.target.value !== 'default') {
                        const sampleObj = this.samples[inst] && this.samples[inst][e.target.value];
                        if (!sampleObj || !sampleObj.buffer) {
                            this.loadFreeSoundSample(inst, e.target.value);
                        }
                    }
                });

                header.appendChild(select);
                gridElement.appendChild(header);

                // Pre-fetch samples for this instrument in background
                this.fetchFreeSoundOptions(inst);
            }

            // Steps — group colors by time sig numerator (default 4 for 4/4)
            for (let col = 0; col < this.stepCount; col++) {
                const pad = document.createElement('div');
                pad.className = 'pad';
                pad.dataset.row = row;
                pad.dataset.col = col;

                const groupSize = 4; // 4/4 default
                const groupIndex = Math.floor(col / groupSize);
                pad.classList.add(groupIndex % 2 === 0 ? 'pad-color-a' : 'pad-color-b');

                // Add velocity drag listeners
                pad.addEventListener('mousedown', (e) => this.handlePadMouseDown(e, row, col));
                gridElement.appendChild(pad);
            }
        });

        this.initGlobalDragListeners();

        document.getElementById('play-pause-btn').addEventListener('click', () => this.togglePlay());
        document.getElementById('stop-btn').addEventListener('click', () => this.stop());

        const recBtn = document.getElementById('record-btn');
        if (recBtn) recBtn.addEventListener('click', () => this.toggleRecord());

        document.getElementById('tempo').addEventListener('input', (e) => {
            this.tempo = parseInt(e.target.value);
            document.getElementById('tempo-val').value = this.tempo;
        });

        // Editable BPM number input
        document.getElementById('tempo-val').addEventListener('input', (e) => {
            let val = parseInt(e.target.value);
            if (isNaN(val)) return;
            val = Math.max(60, Math.min(240, val));
            this.tempo = val;
            document.getElementById('tempo').value = val;
        });

        const timeSigSelect = document.getElementById('time-signature');
        if (timeSigSelect) {
            timeSigSelect.addEventListener('change', (e) => {
                const newCount = parseInt(e.target.value);
                this.changeStepCount(newCount);
            });
        }

        document.getElementById('clear-btn').addEventListener('click', () => this.clearPattern());

        // Pattern Button Listeners
        document.querySelectorAll('.pattern-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const pIdx = parseInt(btn.dataset.pattern) - 1;
                this.switchPattern(pIdx);
            });
        });

        // Rams Power Switch Listener
        const pwrSwitch = document.getElementById('power-switch');
        if (pwrSwitch) {
            pwrSwitch.addEventListener('click', () => this.togglePower());
        }

        // Global Key Listeners
        window.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT') return;

            if (e.code === 'Space') {
                e.preventDefault();
                this.handleFingerDrum();
            } else if (e.code === 'Enter') {
                e.preventDefault();
                if (this.powerOn && !this.isPlaying) {
                    this.togglePlay();
                }
            }
        });

        // Initialize visual draw loop
        requestAnimationFrame(() => this.draw());

        // Cache the pads after creation
        this.allPads = Array.from(document.querySelectorAll('.pad'));

        // Highlight default selected instrument (Kick)
        this.selectInstrumentForDrumming('Kick');
    }

    // Global mouse listeners for dragging
    initGlobalDragListeners() {
        window.addEventListener('mousemove', (e) => this.handlePadMouseMove(e));
        window.addEventListener('mouseup', (e) => this.handlePadMouseUp(e));
    }

    changeStepCount(newCount) {
        if (newCount === this.stepCount) return;

        // Adjust internal grid arrays for ALL patterns
        this.patterns = this.patterns.map(grid => {
            return grid.map(row => {
                if (newCount > this.stepCount) {
                    // Pad array with 0s
                    return [...row, ...Array(newCount - this.stepCount).fill(0.0)];
                } else {
                    // Trim array
                    return row.slice(0, newCount);
                }
            });
        });

        this.stepCount = newCount;
        // Keep playhead within bounds
        if (this.currentStep >= this.stepCount) {
            this.currentStep = 0;
        }

        // Adjust css grid styling dynamically
        const gridEl = document.getElementById('grid');
        gridEl.style.gridTemplateColumns = `120px repeat(${this.stepCount}, 1fr)`;

        // Re-render UI
        this.rebuildGrid();
    }

    rebuildGrid() {
        const gridElement = document.getElementById('grid');
        gridElement.innerHTML = '';

        // Determine beat grouping from time signature
        const timeSigSelect = document.getElementById('time-signature');
        const selectedOption = timeSigSelect ? timeSigSelect.selectedOptions[0] : null;
        const sigText = selectedOption ? selectedOption.textContent : '4/4';
        // Extract numerator: "3/4 (12 steps)" -> 3, "7/8 (14 steps)" -> 7
        const numerator = parseInt(sigText.split('/')[0]);
        // Group size = the numerator (3 for 3/4, 5 for 5/4, 7 for 7/8, 4 for 4/4)
        const groupSize = numerator;

        this.instruments.forEach((inst, row) => {
            if (inst === 'Kick') {
                const label = document.createElement('div');
                label.className = 'track-name clickable clickable-select';
                label.textContent = inst;
                label.addEventListener('dblclick', () => this.openKickShaper());
                label.addEventListener('click', () => this.selectInstrumentForDrumming(inst));
                gridElement.appendChild(label);
            } else {
                const header = document.createElement('div');
                header.className = 'track-header';

                const label = document.createElement('span');
                label.className = 'track-name clickable-select';
                label.textContent = inst;
                label.style.display = 'block';
                label.style.cursor = 'pointer';
                label.addEventListener('click', () => this.selectInstrumentForDrumming(inst));
                header.appendChild(label);

                const select = document.createElement('select');
                select.className = 'instrument-select';
                select.id = `${inst.replace(/[^a-zA-Z]/g, '')}-select`;

                const optDefault = document.createElement('option');
                optDefault.value = 'default';
                optDefault.textContent = 'Default';
                select.appendChild(optDefault);

                for (let i = 1; i <= 3; i++) {
                    const opt = document.createElement('option');
                    opt.value = `sample${i}`;
                    const sampleData = this.samples[inst] && this.samples[inst][`sample${i}`];
                    opt.textContent = sampleData && sampleData.name ? sampleData.name : `Sample ${i}`;
                    select.appendChild(opt);
                }

                // Restore current selection
                if (this.selectedSamples[inst]) {
                    select.value = this.selectedSamples[inst];
                }

                select.addEventListener('change', (e) => {
                    this.selectedSamples[inst] = e.target.value;
                    if (e.target.value !== 'default') {
                        const sampleObj = this.samples[inst] && this.samples[inst][e.target.value];
                        if (!sampleObj || !sampleObj.buffer) {
                            this.loadFreeSoundSample(inst, e.target.value);
                        }
                    }
                });

                header.appendChild(select);
                gridElement.appendChild(header);
            }

            // Steps with dynamic coloring
            for (let col = 0; col < this.stepCount; col++) {
                const pad = document.createElement('div');
                pad.className = 'pad';
                pad.dataset.row = row;
                pad.dataset.col = col;

                // Determine beat group for coloring
                const groupIndex = Math.floor(col / groupSize);
                pad.classList.add(groupIndex % 2 === 0 ? 'pad-color-a' : 'pad-color-b');

                // Restore active state from grid data
                const vel = this.grid[row][col];
                if (vel > 0) {
                    pad.classList.add('active');
                    pad.style.setProperty('--vel', vel);
                    pad.style.opacity = 0.5 + (vel * 0.5);
                }

                pad.addEventListener('mousedown', (e) => this.handlePadMouseDown(e, row, col));
                gridElement.appendChild(pad);
            }
        });

        // Re-cache pads
        this.allPads = Array.from(document.querySelectorAll('.pad'));

        // Restore selected instrument highlight
        this.selectInstrumentForDrumming(this.selectedInstrument);
    }

    refreshPadStates() {
        this.allPads.forEach(pad => {
            const row = parseInt(pad.dataset.row);
            const col = parseInt(pad.dataset.col);
            const vel = this.grid[row][col];
            if (vel > 0) {
                pad.classList.add('active');
                pad.style.setProperty('--vel', vel);
                pad.style.opacity = 0.5 + (vel * 0.5);
            } else {
                pad.classList.remove('active');
                pad.style.setProperty('--vel', 0);
                pad.style.opacity = '';
            }
        });
    }

    selectInstrumentForDrumming(inst) {
        this.selectedInstrument = inst;
        document.querySelectorAll('.track-name').forEach(el => {
            if (el.textContent === inst) {
                el.style.color = '#ff4757';
            } else {
                el.style.color = '';
            }
        });
    }

    switchPattern(pIdx) {
        if (pIdx === this.currentPatternIdx) return;

        // Copy from source to mirror only if mirror is empty (2←1, 4←3, 6←5)
        if (pIdx === 1 && this.isPatternEmpty(1)) this.copyPattern(0, 1);
        else if (pIdx === 3 && this.isPatternEmpty(3)) this.copyPattern(2, 3);
        else if (pIdx === 5 && this.isPatternEmpty(5)) this.copyPattern(4, 5);

        this.currentPatternIdx = pIdx;

        // Update UI
        document.querySelectorAll('.pattern-btn').forEach((btn) => {
            const btnIdx = parseInt(btn.dataset.pattern) - 1;
            btn.classList.toggle('active', btnIdx === pIdx);
        });

        this.refreshPadStates();
    }

    copyPattern(fromIdx, toIdx) {
        this.patterns[toIdx] = JSON.parse(JSON.stringify(this.patterns[fromIdx]));
    }

    isPatternEmpty(pIdx) {
        return this.patterns[pIdx].every(row => row.every(v => v === 0));
    }

    // Pattern Legend methods removed as they are integrated into the canvas dots

    toggleRecord() {
        this.isRecording = !this.isRecording;
        const btn = document.getElementById('record-btn');
        if (this.isRecording) {
            btn.style.boxShadow = '0 0 10px #ff4757';
            btn.style.background = '#441111';
        } else {
            btn.style.boxShadow = 'none';
            btn.style.background = '';
        }
    }

    handleFingerDrum() {
        if (!this.audioCtx) this.initAudio();
        const time = this.audioCtx.currentTime;

        // Play sound immediately
        this.playSound(this.selectedInstrument, time, 0.8);

        // If recording and playing, quantize recording
        if (this.isRecording && this.isPlaying) {
            // Calculate step based on tempo and current time relative to next note
            const secondsPerBeat = 60.0 / this.tempo;
            const stepDuration = 0.25 * secondsPerBeat;

            const timeDiff = this.nextNoteTime - time; // Time until next scheduled step starts

            let targetStep = this.currentStep;

            if (timeDiff > stepDuration / 2) {
                // Closer to the PREVIOUS step
                targetStep = (this.currentStep - 1 + this.stepCount) % this.stepCount;
            } else {
                // Closer to the CURRENT (next upcoming) step
                targetStep = this.currentStep;
            }

            const rowIndex = this.instruments.indexOf(this.selectedInstrument);
            this.grid[rowIndex][targetStep] = 0.8; // Set velocity hard

            // Visual update
            const pad = this.allPads.find(p => parseInt(p.dataset.row) === rowIndex && parseInt(p.dataset.col) === targetStep);
            if (pad) {
                this.updatePadVisuals(pad, 0.8);
            }
        }
    }

    // ============================================
    // Kick Shaper Modal & Knob System
    // ============================================

    // Parse param name like "osc1Tune" -> { index: 0, key: "tune" }
    parseOscParam(param) {
        const match = param.match(/^osc(\d)([A-Z].*)$/);
        if (!match) return null;
        const index = parseInt(match[1]) - 1;
        // Convert first char to lowercase for the key
        const key = match[2][0].toLowerCase() + match[2].slice(1);
        return { index, key };
    }

    initKickShaper() {
        const modal = document.getElementById('kick-shaper-modal');
        const closeBtn = document.getElementById('close-modal-btn');

        // Close modal
        closeBtn.addEventListener('click', () => this.closeKickShaper());

        // Click on backdrop to close
        modal.addEventListener('click', (e) => {
            if (e.target === modal) this.closeKickShaper();
        });

        // ESC to close
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
                this.closeKickShaper();
            }
        });

        // Initialize knob visuals and listeners
        this.initKnobs();

        // Initialize oscillator selects
        this.initOscSelects();

        // Initialize punch toggles (per-oscillator)
        for (let i = 1; i <= 3; i++) {
            const el = document.getElementById(`osc${i}-punch`);
            if (el) {
                el.addEventListener('change', (e) => {
                    this.kickParams.oscillators[i - 1].punch = e.target.checked;
                });
            }

            // Bind new Tune Input fields
            const tuneInput = document.getElementById(`osc${i}-tune-input`);
            const tuneKnob = document.getElementById(`osc${i}-tune`);
            if (tuneInput && tuneKnob) {
                tuneInput.addEventListener('input', (e) => {
                    let val = parseFloat(e.target.value);
                    if (isNaN(val)) return;
                    // Clamp to min/max
                    const min = parseFloat(tuneKnob.dataset.min);
                    const max = parseFloat(tuneKnob.dataset.max);
                    val = Math.max(min, Math.min(max, val));

                    // Update engine
                    this.kickParams.oscillators[i - 1].tune = val;
                    // Update knob visual
                    tuneKnob.dataset.value = val;
                    this.updateKnobVisual(tuneKnob);
                });
            }

            // Bind new Level Input fields
            const levelInput = document.getElementById(`osc${i}-level-input`);
            const levelKnob = document.getElementById(`osc${i}-level`);
            if (levelInput && levelKnob) {
                levelInput.addEventListener('input', (e) => {
                    let val = parseFloat(e.target.value);
                    if (isNaN(val)) return;
                    // Clamp to min/max (-50 to 0)
                    const min = parseFloat(levelKnob.dataset.min);
                    const max = parseFloat(levelKnob.dataset.max);
                    val = Math.max(min, Math.min(max, val));

                    // Update engine
                    this.kickParams.oscillators[i - 1].level = val;
                    // Update knob visual
                    levelKnob.dataset.value = val;
                    this.updateKnobVisual(levelKnob);
                });
            }
        }
    }

    openKickShaper() {
        const modal = document.getElementById('kick-shaper-modal');
        modal.classList.remove('hidden');
        // Sync UI to current params
        this.syncKickUI();
    }

    closeKickShaper() {
        const modal = document.getElementById('kick-shaper-modal');
        modal.classList.add('hidden');
    }

    syncKickUI() {
        // Sync knob visuals to current kickParams
        const knobs = document.querySelectorAll('#kick-shaper-modal .knob');
        knobs.forEach(knob => {
            const param = knob.dataset.param;
            const value = this.getKickParamValue(param);
            if (value !== null) {
                knob.dataset.value = value;
                this.updateKnobVisual(knob);
            }
        });

        // Sync oscillator selects, punch toggles, and text inputs
        for (let i = 0; i < 3; i++) {
            const osc = this.kickParams.oscillators[i];
            const sel = document.getElementById(`osc${i + 1}-type`);
            if (sel) sel.value = osc.type;
            const punch = document.getElementById(`osc${i + 1}-punch`);
            if (punch) punch.checked = osc.punch;

            const tuneInput = document.getElementById(`osc${i + 1}-tune-input`);
            if (tuneInput) tuneInput.value = Math.round(osc.tune);

            const levelInput = document.getElementById(`osc${i + 1}-level-input`);
            if (levelInput) levelInput.value = Math.round(osc.level);
        }
    }

    getKickParamValue(param) {
        const parsed = this.parseOscParam(param);
        if (!parsed) return null;
        const osc = this.kickParams.oscillators[parsed.index];
        return osc ? (osc[parsed.key] !== undefined ? osc[parsed.key] : null) : null;
    }

    setKickParamValue(param, value) {
        const parsed = this.parseOscParam(param);
        if (!parsed) return;
        const osc = this.kickParams.oscillators[parsed.index];
        if (osc && parsed.key in osc) {
            osc[parsed.key] = value;
        }
    }

    initKnobs() {
        const knobs = document.querySelectorAll('#kick-shaper-modal .knob');

        knobs.forEach(knob => {
            // Set initial visual
            this.updateKnobVisual(knob);

            // Mousedown starts drag
            knob.addEventListener('mousedown', (e) => this.handleKnobMouseDown(e, knob));
        });

        // Global knob drag handlers
        window.addEventListener('mousemove', (e) => this.handleKnobMouseMove(e));
        window.addEventListener('mouseup', (e) => this.handleKnobMouseUp(e));
    }

    handleKnobMouseDown(e, knob) {
        e.preventDefault();
        e.stopPropagation();

        this.activeKnob = knob;
        this.knobDragStartY = e.clientY;

        const min = parseFloat(knob.dataset.min);
        const max = parseFloat(knob.dataset.max);
        const currentValue = parseFloat(knob.dataset.value);
        this.knobDragStartValue = currentValue;

        // Show tooltip
        const tooltip = document.getElementById('knob-tooltip');
        tooltip.classList.remove('hidden');
        this.updateKnobTooltip(e.clientX, e.clientY, currentValue, knob);
    }

    handleKnobMouseMove(e) {
        if (!this.activeKnob) return;

        const knob = this.activeKnob;
        const min = parseFloat(knob.dataset.min);
        const max = parseFloat(knob.dataset.max);
        const range = max - min;

        // Sensitivity: 200px drag = full range
        const dy = this.knobDragStartY - e.clientY; // Up = positive
        const sensitivity = range / 200;
        let newValue = this.knobDragStartValue + (dy * sensitivity);
        newValue = Math.max(min, Math.min(max, newValue));

        // Update data
        knob.dataset.value = newValue;
        this.setKickParamValue(knob.dataset.param, newValue);

        // Update visual
        this.updateKnobVisual(knob);

        // Update tooltip
        this.updateKnobTooltip(e.clientX, e.clientY, newValue, knob);

        // Sync to text input if it's a tune knob
        const parsed = this.parseOscParam(knob.dataset.param);
        if (parsed && parsed.key === 'tune') {
            const input = document.getElementById(`osc${parsed.index + 1}-tune-input`);
            if (input) input.value = Math.round(newValue);
        }
    }

    handleKnobMouseUp(e) {
        if (!this.activeKnob) return;

        this.activeKnob = null;
        const tooltip = document.getElementById('knob-tooltip');
        tooltip.classList.add('hidden');
    }

    updateKnobVisual(knob) {
        const min = parseFloat(knob.dataset.min);
        const max = parseFloat(knob.dataset.max);
        const value = parseFloat(knob.dataset.value);

        // Map value to angle: -135° to +135° (270° total)
        const normalized = (value - min) / (max - min);
        const angle = -135 + (normalized * 270);

        knob.style.transform = `rotate(${angle}deg)`;
    }

    updateKnobTooltip(x, y, value, knob) {
        const tooltip = document.getElementById('knob-tooltip');
        const param = knob.dataset.param;

        // Strip osc prefix (e.g. "osc1Tune" -> "Tune")
        const parsed = this.parseOscParam(param);
        const key = parsed ? parsed.key : param;

        // Format display value
        let display;
        if (key === 'tune' || key === 'pitchEnvAmount') {
            display = `${Math.round(value)} Hz`;
        } else if (key === 'decay' || key === 'attack' || key === 'pitchEnvDecay') {
            display = `${value.toFixed(3)} s`;
        } else {
            display = `${Math.round(value * 100)}%`;
        }

        tooltip.textContent = display;
        tooltip.style.top = `${y - 40}px`;
        tooltip.style.left = `${x + 15}px`;
    }

    initOscSelects() {
        for (let i = 1; i <= 3; i++) {
            document.getElementById(`osc${i}-type`).addEventListener('change', (e) => {
                this.kickParams.oscillators[i - 1].type = e.target.value;
            });
        }
    }

    // ============================================
    // Pad Drag Interaction (unchanged)
    // ============================================

    handlePadMouseDown(e, row, col) {
        // Prevent default text selection
        e.preventDefault();

        const pad = e.target.closest('.pad');
        this.isDragging = false;
        this.dragStartY = e.clientY;

        // If step is OFF, start at 0.7 (default ON). If ON, start at current velocity.
        let currentVel = this.grid[row][col];
        if (currentVel === 0) currentVel = 0.7;

        this.dragStartVel = currentVel;
        this.currentDragPad = { row, col, element: pad };

        // Show overlay immediately on click? Or wait for drag?
        // Let's verify drag first, but we can set up the visual cue
        this.updateOverlay(e.clientX, e.clientY, currentVel);
    }

    handlePadMouseMove(e) {
        if (!this.currentDragPad) return;

        const dy = this.dragStartY - e.clientY; // Positive = Drag UP

        if (!this.isDragging && Math.abs(dy) > this.dragThreshold) {
            this.isDragging = true;
            // Activate overlay
            document.getElementById('velocity-overlay').classList.remove('hidden');
        }

        if (this.isDragging) {
            // Sensitivity: 200px = full range (0.0-1.0)
            const sensitivity = 0.005;
            let newVel = this.dragStartVel + (dy * sensitivity);
            newVel = Math.max(0.01, Math.min(1.0, newVel)); // Clamp 0.01-1.0

            // Update Data
            this.grid[this.currentDragPad.row][this.currentDragPad.col] = newVel;

            // Update Visuals
            this.updatePadVisuals(this.currentDragPad.element, newVel);
            this.updateOverlay(e.clientX, e.clientY, newVel);
        }
    }

    handlePadMouseUp(e) {
        if (!this.currentDragPad) return;

        const { row, col, element } = this.currentDragPad;

        if (!this.isDragging) {
            // Just a click -> Toggle
            // If dragging didn't happen, we toggle 0 <-> 0.7
            const currentVel = this.grid[row][col];
            const newVel = currentVel > 0 ? 0.0 : 0.7;
            this.grid[row][col] = newVel;
            this.updatePadVisuals(element, newVel);
        } else {
            // Was dragging -> Velocity already updated in MouseMove
            // If specific user requirement: "Dragging to 0 turns off"
            if (this.grid[row][col] < 0.02) {
                this.grid[row][col] = 0.0;
                this.updatePadVisuals(element, 0.0);
            }
        }

        // Cleanup
        this.currentDragPad = null;
        this.isDragging = false;
        document.getElementById('velocity-overlay').classList.add('hidden');
    }

    updatePadVisuals(pad, velocity) {
        if (velocity > 0) {
            pad.classList.add('active');
            pad.style.setProperty('--vel', velocity);
            // Optional: Adjust opacity of the main element too?
            pad.style.opacity = 0.5 + (velocity * 0.5); // 0.5 to 1.0
        } else {
            pad.classList.remove('active');
            pad.style.setProperty('--vel', 0);
            pad.style.opacity = '';
        }
    }

    updateOverlay(x, y, velocity) {
        const overlay = document.getElementById('velocity-overlay');
        const fill = document.getElementById('velocity-fill');
        const val = document.getElementById('velocity-value');

        const rect = overlay.getBoundingClientRect();
        overlay.style.top = `${y - rect.height - 20}px`;
        overlay.style.left = `${x - rect.width / 2}px`;

        fill.style.height = `${velocity * 100}%`;
        val.textContent = Math.round(velocity * 100);
    }

    // ============================================
    // Audio Context & Playback
    // ============================================

    initAudio() {
        if (!this.audioCtx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) {
                alert('Web Audio API is not supported in this browser.');
                return false;
            }
            this.audioCtx = new AudioContext();
        }
        if (this.audioCtx.state === 'suspended') {
            this.audioCtx.resume();
        }
        return true;
    }

    togglePlay() {
        if (!this.initAudio()) return;

        const btn = document.getElementById('play-pause-btn');
        const icon = btn.querySelector('.icon');

        if (this.isPlaying) {
            // Pause
            this.isPlaying = false;
            window.clearTimeout(this.timerID);
            this.allPads.forEach(pad => pad.classList.remove('playing'));
            icon.textContent = '▶'; // Play icon
        } else {
            // Play
            this.isPlaying = true;
            this.nextNoteTime = this.audioCtx.currentTime;
            this.notesInQueue = [];
            this.scheduler();
            icon.textContent = '❚❚'; // Pause icon
        }
    }

    stop() {
        if (this.isPlaying) {
            this.togglePlay(); // Handles clean pause state
        }

        this.currentStep = 0; // Reset playhead

        // Ensure visual reset
        this.allPads.forEach(pad => pad.classList.remove('playing'));
        this.lastNoteDrawn = null; // Force redraw of play position if needed

        // Reset play/pause button state just in case
        const btn = document.getElementById('play-pause-btn');
        const icon = btn.querySelector('.icon');
        icon.textContent = '▶';
    }

    clearPattern() {
        this.patterns[this.currentPatternIdx] = this.instruments.map(() => Array(this.stepCount).fill(0.0));
        document.querySelectorAll('.pad').forEach(pad => {
            pad.classList.remove('active');
            pad.style.removeProperty('--vel');
            pad.style.removeProperty('opacity');
        });
    }

    scheduler() {
        while (this.nextNoteTime < this.audioCtx.currentTime + this.scheduleAheadTime) {
            this.scheduleNote(this.currentStep, this.nextNoteTime);
            this.nextStep();
        }
        this.timerID = window.setTimeout(() => this.scheduler(), this.lookahead);
    }

    scheduleNote(stepNumber, time) {
        this.notesInQueue.push({ note: stepNumber, time: time, patternIdx: this.playingPatternIdx });

        const playingGrid = this.patterns[this.playingPatternIdx];
        this.instruments.forEach((inst, row) => {
            const velocity = playingGrid[row][stepNumber];
            if (velocity > 0) {
                this.playSound(inst, time, velocity);
            }
        });
    }

    nextStep() {
        const secondsPerBeat = 60.0 / this.tempo;
        this.nextNoteTime += 0.25 * secondsPerBeat; // 16th notes

        this.currentStep++;
        if (this.currentStep >= this.stepCount) {
            this.currentStep = 0;

            // Pattern transition logic
            const oldPattern = this.playingPatternIdx;
            this.playingPatternIdx = this.nextPatternIdx;

            if (oldPattern !== this.playingPatternIdx) {
                this.triggerExplosion();
            }

            this.songLog.push(this.playingPatternIdx + 1);
            if (this.songLog.length > 20) this.songLog.shift();
        }

        if (this.currentStep % 4 === 0) {
            this.beatFlashTime = Date.now();
        }
    }

    triggerExplosion() {
        this.explosion = {
            startTime: Date.now(),
            color: this.patternColors[this.playingPatternIdx + 1].text
        };
    }

    // ============================================
    // Gameboy Pattern Drop Rendering
    // ============================================

    initPatternDrop() {
        this.canvas = document.getElementById('pattern-drop-canvas');
        this.ctx = this.canvas.getContext('2d');

        // Handle dynamic sizing
        const resizeCanvas = () => {
            const rect = this.canvas.parentElement.getBoundingClientRect();
            this.canvas.width = rect.width;
            this.canvas.height = rect.height;
        };
        window.addEventListener('resize', resizeCanvas);
        resizeCanvas();

        window.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT') return;
            if (!this.powerOn) return;

            if (e.key === 'ArrowRight' || e.key === 'd') {
                this.cyclePatternDropSelection(1);
            } else if (e.key === 'ArrowLeft' || e.key === 'a') {
                this.cyclePatternDropSelection(-1);
            }
        });
    }

    togglePower() {
        this.powerOn = !this.powerOn;
        const pwrSwitch = document.getElementById('power-switch');
        const labels = document.querySelectorAll('.power-label');

        if (pwrSwitch) {
            pwrSwitch.classList.toggle('on', this.powerOn);
        }
        labels.forEach(l => {
            // Only the 'On' label gets the green 'active' highlight. 'Off' remains neutral.
            const isOnLabel = l.textContent.trim().toLowerCase() === 'on';
            l.classList.toggle('active', isOnLabel && this.powerOn);
        });

        if (!this.powerOn) {
            this.songLog = [];
        }
    }

    cyclePatternDropSelection(dir) {
        // Arrow keys only affect the internal pattern drop selection, not the top buttons/edit pattern
        this.nextPatternIdx = (this.nextPatternIdx + dir + 6) % 6;
    }

    updatePatternDrop(visualNote = -1) {
        if (!this.canvas) return;
        const ctx = this.ctx;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const now = Date.now();

        // If Power is Off, draw absolute black screen
        if (!this.powerOn) {
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, width, height);
            return;
        }

        // Clear background with Rams screen color
        ctx.fillStyle = '#dcd8cf';
        ctx.fillRect(0, 0, width, height);

        // Subtle grid texture
        ctx.fillStyle = 'rgba(181, 176, 168, 0.2)';
        const gridSize = 8;
        for (let x = 0; x < width; x += gridSize) {
            for (let y = 0; y < height; y += gridSize) {
                ctx.fillRect(x, y, 0.5, 0.5);
            }
        }

        const blockW = 44;
        const blockH = 44;
        const centerX = (width - blockW) / 2;
        const bottomY = height - blockH - 12;

        // Draw Landing Zone Baseline
        ctx.strokeStyle = 'rgba(181, 176, 168, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(centerX, height - 10);
        ctx.lineTo(centerX + blockW, height - 10);
        ctx.stroke();

        // Draw Current Block at bottom
        this.drawPatternBlock(this.playingPatternIdx, bottomY, true);

        // Draw Next Block (falling during steps 8-15)
        if (this.isPlaying) {
            let dropProgress = 0;
            const halfSteps = this.stepCount / 2;
            const topY = 12;
            if (this.currentStep >= halfSteps) {
                dropProgress = (this.currentStep - halfSteps + 1) / halfSteps;
            }
            const nextY = topY + (bottomY - topY) * dropProgress;
            this.drawPatternBlock(this.nextPatternIdx, nextY, false, dropProgress === 0);
        }

        // Song Log (Dots on the Right side)
        this.songLog.forEach((p, i, arr) => {
            const logY = height - 12 - (arr.length - 1 - i) * 8;
            if (logY < 12) return;
            ctx.fillStyle = this.patternColors[p].bg;
            ctx.globalAlpha = i === arr.length - 1 ? 1.0 : 0.35;
            ctx.beginPath();
            ctx.arc(width - 8, logY, 2.5, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1.0;

        // Clear Ring Effect 
        if (this.explosion) {
            const age = now - this.explosion.startTime;
            if (age < 500) {
                this.drawClearRing(bottomY, this.explosion.color, age / 500);
            } else {
                this.explosion = null;
            }
        }
    }

    drawPatternBlock(idx, y, isCurrent, showArrows) {
        const ctx = this.ctx;
        const colors = this.patternColors[idx + 1];
        const blockW = 44;
        const blockH = 44;
        const x = (this.canvas.width - blockW) / 2;

        // Drop shadow for current active blocks
        if (isCurrent || !showArrows) {
            ctx.shadowColor = 'rgba(0,0,0,0.15)';
            ctx.shadowBlur = 4;
            ctx.shadowOffsetY = 2;
        }

        ctx.fillStyle = colors.bg;
        ctx.beginPath();
        ctx.roundRect(x, y, blockW, blockH, 3);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        // Pattern Number
        ctx.fillStyle = colors.text;
        ctx.font = '300 18px "Helvetica Neue", Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(idx + 1, x + blockW / 2, y + blockH / 2);

        // Arrow Indicators for next block selection
        if (showArrows) {
            const pulse = (Math.sin(Date.now() / 200) + 1) / 2;
            ctx.fillStyle = 'rgba(138, 133, 128, ' + (0.25 + pulse * 0.45) + ')';
            ctx.font = 'bold 12px monospace';
            ctx.fillText('◀', x - 12, y + blockH / 2);
            ctx.fillText('▶', x + blockW + 12, y + blockH / 2);
        }
    }

    drawClearRing(y, color, progress) {
        const ctx = this.ctx;
        const blockW = 44;
        const blockH = 44;
        const x = (this.canvas.width - blockW) / 2;
        const centerX = x + blockW / 2;
        const centerY = y + blockH / 2;

        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.6 * (1 - progress);

        const size = blockW + progress * 20;
        ctx.strokeRect(centerX - size / 2, centerY - size / 2, size, size);
        ctx.globalAlpha = 1.0;
    }

    // ============================================
    // FreeSound API integration
    // ============================================

    async fetchFreeSoundOptions(instrument) {
        if (instrument === 'Kick') return;
        const query = instrument.replace(/[^a-zA-Z ]/g, ''); // alphanumeric only
        const token = 'B9X9UaueFT5PX9RLIgxtBIGSmobUISvlgGzchlCT';
        const url = `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(query)}&token=${token}&fields=id,name,previews&page_size=3`;

        try {
            const res = await fetch(url);
            const data = await res.json();
            if (data.results && data.results.length > 0) {
                if (!this.samples[instrument]) this.samples[instrument] = {};
                data.results.forEach((item, index) => {
                    if (index < 3 && item.previews && item.previews['preview-hq-mp3']) {
                        this.samples[instrument][`sample${index + 1}`] = {
                            url: item.previews['preview-hq-mp3'],
                            name: item.name || `Sample ${index + 1}`,
                            buffer: null
                        };
                    }
                });

                // Update dropdown options with actual sample names
                const selectId = `${instrument.replace(/[^a-zA-Z]/g, '')}-select`;
                const select = document.getElementById(selectId);
                if (select) {
                    for (let i = 1; i <= 3; i++) {
                        const opt = select.querySelector(`option[value="sample${i}"]`);
                        const sampleData = this.samples[instrument][`sample${i}`];
                        if (opt && sampleData) {
                            opt.textContent = sampleData.name;
                        }
                    }
                }
            }
        } catch (e) {
            console.error("Failed to fetch FreeSound results for", instrument, e);
        }
    }

    async loadFreeSoundSample(instrument, sampleId, callback) {
        if (!this.audioCtx) this.initAudio();
        const sampleObj = this.samples[instrument] && this.samples[instrument][sampleId];
        if (!sampleObj || !sampleObj.url) return;

        try {
            const res = await fetch(sampleObj.url);
            const arrayBuffer = await res.arrayBuffer();
            const decodedBuffer = await this.audioCtx.decodeAudioData(arrayBuffer);
            sampleObj.buffer = decodedBuffer;
            if (callback) callback();
        } catch (e) {
            console.error("Failed to load or decode audio for", instrument, sampleId, e);
        }
    }

    // ============================================
    // Sound Synthesis
    // ============================================

    playSound(instrument, time, velocity = 0.7) {
        // Gain calculation based on velocity (Linear for simplicity)
        const velGain = velocity;

        // Choke Logic: Closed Hat cuts Open Hat
        if (instrument === 'Hi-hat') {
            if (this.activeSources['Open Hat']) {
                try {
                    this.activeSources['Open Hat'].gain.gain.exponentialRampToValueAtTime(0.01, time + 0.01);
                    this.activeSources['Open Hat'].source.stop(time + 0.01);
                } catch (e) { /* ignore if already stopped */ }
                delete this.activeSources['Open Hat'];
            }
        }
        // Self-choke for Open Hat (restart it)
        if (instrument === 'Open Hat') {
            if (this.activeSources['Open Hat']) {
                try {
                    this.activeSources['Open Hat'].source.stop(time);
                } catch (e) { }
            }
        }

        if (instrument === 'Kick') {
            this.playKick(time, velGain);
            return;
        }

        // Custom Custom Sample from FreeSound
        const selected = this.selectedSamples[instrument];
        if (selected && selected !== 'default') {
            const sampleObj = this.samples[instrument] && this.samples[instrument][selected];
            if (sampleObj && sampleObj.buffer) {
                const source = this.audioCtx.createBufferSource();
                source.buffer = sampleObj.buffer;
                const gainNode = this.audioCtx.createGain();
                gainNode.gain.setValueAtTime(velGain, time);
                source.connect(gainNode);
                gainNode.connect(this.audioCtx.destination);
                source.start(time);

                if (instrument === 'Open Hat') {
                    this.activeSources['Open Hat'] = { source: source, gain: gainNode };
                }
                return;
            }
        }

        if (instrument === 'Snare') {
            const noise = this.audioCtx.createBufferSource();
            const buffer = this.audioCtx.createBuffer(1, this.audioCtx.sampleRate * 0.2, this.audioCtx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < buffer.length; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            noise.buffer = buffer;

            const noiseFilter = this.audioCtx.createBiquadFilter();
            noiseFilter.type = 'highpass';
            noiseFilter.frequency.value = 1000;

            const noiseGain = this.audioCtx.createGain();
            noise.connect(noiseFilter);
            noiseFilter.connect(noiseGain);
            noiseGain.connect(this.audioCtx.destination);
            noiseGain.gain.setValueAtTime(velGain, time);
            noiseGain.gain.exponentialRampToValueAtTime(0.01, time + 0.2);

            const osc = this.audioCtx.createOscillator();
            const oscGain = this.audioCtx.createGain();
            osc.connect(oscGain);
            oscGain.connect(this.audioCtx.destination);
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(250, time);

            oscGain.gain.setValueAtTime(0.5 * velGain, time);
            oscGain.gain.exponentialRampToValueAtTime(0.01, time + 0.1);

            noise.start(time);
            osc.start(time);
            osc.stop(time + 0.2);
        } else if (instrument === 'Hi-hat') {
            const bufferSize = this.audioCtx.sampleRate * 0.1; // 100ms
            const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            const noise = this.audioCtx.createBufferSource();
            noise.buffer = buffer;

            const bandpass = this.audioCtx.createBiquadFilter();
            bandpass.type = 'bandpass';
            bandpass.frequency.value = 10000;

            const hpgain = this.audioCtx.createGain();
            hpgain.gain.setValueAtTime(0.3 * velGain, time);
            hpgain.gain.exponentialRampToValueAtTime(0.01, time + 0.05);

            noise.connect(bandpass);
            bandpass.connect(hpgain);
            hpgain.connect(this.audioCtx.destination);

            noise.start(time);
        } else if (instrument === 'Open Hat') {
            const bufferSize = this.audioCtx.sampleRate * 0.5; // 500ms
            const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            const noise = this.audioCtx.createBufferSource();
            noise.buffer = buffer;

            const bandpass = this.audioCtx.createBiquadFilter();
            bandpass.type = 'bandpass';
            bandpass.frequency.value = 10000;

            const hpgain = this.audioCtx.createGain();
            hpgain.gain.setValueAtTime(0.3 * velGain, time);
            hpgain.gain.exponentialRampToValueAtTime(0.01, time + 0.4);

            noise.connect(bandpass);
            bandpass.connect(hpgain);
            hpgain.connect(this.audioCtx.destination);

            this.activeSources['Open Hat'] = { source: noise, gain: hpgain };

            noise.start(time);
        } else if (instrument === 'Low Tom' || instrument === 'High Tom') {
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();
            osc.connect(gain);
            gain.connect(this.audioCtx.destination);

            const startFreq = instrument === 'Low Tom' ? 100 : 200;
            const endFreq = instrument === 'Low Tom' ? 50 : 100;
            const decay = 0.4;

            osc.frequency.setValueAtTime(startFreq, time);
            osc.frequency.exponentialRampToValueAtTime(endFreq, time + decay);

            gain.gain.setValueAtTime(0.8 * velGain, time);
            gain.gain.exponentialRampToValueAtTime(0.01, time + decay);

            osc.start(time);
            osc.stop(time + decay);
        } else if (instrument === 'Rim') {
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();
            osc.connect(gain);
            gain.connect(this.audioCtx.destination);

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(800, time);

            gain.gain.setValueAtTime(0.6 * velGain, time);
            gain.gain.exponentialRampToValueAtTime(0.01, time + 0.05);

            osc.start(time);
            osc.stop(time + 0.05);
        } else if (instrument === 'Clap') {
            const noise = this.audioCtx.createBufferSource();
            const buffer = this.audioCtx.createBuffer(1, this.audioCtx.sampleRate * 0.2, this.audioCtx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < buffer.length; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            noise.buffer = buffer;

            const filter = this.audioCtx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 1500;
            filter.Q.value = 1;

            const gain = this.audioCtx.createGain();
            gain.gain.setValueAtTime(0, time);
            gain.gain.setValueAtTime(velGain, time + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.01, time + 0.15);

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(this.audioCtx.destination);

            noise.start(time);
        }
    }

    // ============================================
    // Kick Synthesis Engine (using kickParams)
    // ============================================

    playKick(time, velGain) {
        const ctx = this.audioCtx;
        const oscs = this.kickParams.oscillators;

        // Master gain for final output (velocity)
        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(velGain, time);
        masterGain.connect(ctx.destination);

        // Process each oscillator independently
        oscs.forEach((o) => {
            if (o.level <= -49.5) return; // Silent at -50dB
            const oscLinearGain = Math.pow(10, o.level / 20);

            const totalDuration = o.decay + 0.2; // decay + fixed release tail

            // --- Per-osc output chain ---
            // oscGain → [drive] → [tone] → [punch] → masterGain
            let chainEnd = masterGain;

            // --- Drive / Saturation (per-osc) ---
            if (o.drive > 0) {
                const waveshaper = ctx.createWaveShaper();
                waveshaper.curve = this.makeSaturationCurve(o.drive);
                waveshaper.oversample = '2x';

                const preGain = ctx.createGain();
                preGain.gain.value = 1 + (o.drive * 4);

                const postGain = ctx.createGain();
                postGain.gain.value = 1 / (1 + (o.drive * 2));

                postGain.connect(chainEnd);
                waveshaper.connect(postGain);
                preGain.connect(waveshaper);
                chainEnd = preGain;
            }

            // --- Tone (Tilt EQ, per-osc) ---
            const toneFilter = ctx.createBiquadFilter();
            if (o.tone < 0.45) {
                toneFilter.type = 'lowpass';
                toneFilter.frequency.value = 200 + (o.tone / 0.45) * 2000;
                toneFilter.Q.value = 0.7;
            } else if (o.tone > 0.55) {
                toneFilter.type = 'highshelf';
                toneFilter.frequency.value = 2000;
                toneFilter.gain.value = (o.tone - 0.55) / 0.45 * 6;
            } else {
                toneFilter.type = 'allpass';
            }
            toneFilter.connect(chainEnd);
            chainEnd = toneFilter;

            // --- Punch (per-osc) ---
            if (o.punch) {
                const compressor = ctx.createDynamicsCompressor();
                compressor.threshold.value = -20;
                compressor.knee.value = 5;
                compressor.ratio.value = 8;
                compressor.attack.value = 0.001;
                compressor.release.value = 0.05;
                compressor.connect(chainEnd);
                chainEnd = compressor;
            }

            // --- Oscillator gain (level + amplitude envelope) ---
            const oscGain = ctx.createGain();
            oscGain.gain.setValueAtTime(0.01, time);
            oscGain.gain.linearRampToValueAtTime(oscLinearGain, time + o.attack);
            oscGain.gain.exponentialRampToValueAtTime(0.01, time + o.attack + o.decay);
            oscGain.gain.exponentialRampToValueAtTime(0.001, time + totalDuration);
            oscGain.connect(chainEnd);

            // --- Oscillator ---
            const osc = ctx.createOscillator();
            osc.type = o.type;

            const baseFreq = o.tune;
            const pitchStart = baseFreq + o.pitchEnvAmount;
            osc.frequency.setValueAtTime(pitchStart, time);
            osc.frequency.exponentialRampToValueAtTime(
                Math.max(baseFreq, 1),
                time + o.pitchEnvDecay
            );

            osc.connect(oscGain);
            osc.start(time);
            osc.stop(time + totalDuration + 0.05);

            // --- Click / Attack transient (per-osc) ---
            if (o.attack > 0.002) {
                const clickDuration = Math.min(o.attack, 0.015);
                const clickBuffer = ctx.createBuffer(1, ctx.sampleRate * clickDuration, ctx.sampleRate);
                const clickData = clickBuffer.getChannelData(0);
                for (let j = 0; j < clickBuffer.length; j++) {
                    clickData[j] = (Math.random() * 2 - 1) * (1 - j / clickBuffer.length);
                }
                const clickSource = ctx.createBufferSource();
                clickSource.buffer = clickBuffer;

                const clickGain = ctx.createGain();
                clickGain.gain.setValueAtTime(o.attack * 10 * o.level, time);
                clickGain.gain.exponentialRampToValueAtTime(0.01, time + clickDuration);

                const clickFilter = ctx.createBiquadFilter();
                clickFilter.type = 'highpass';
                clickFilter.frequency.value = 3000;

                clickSource.connect(clickFilter);
                clickFilter.connect(clickGain);
                clickGain.connect(chainEnd);

                clickSource.start(time);
            }
        });
    }

    makeSaturationCurve(amount) {
        const k = amount * 50;
        const samples = 44100;
        const curve = new Float32Array(samples);
        const deg = Math.PI / 180;
        for (let i = 0; i < samples; i++) {
            const x = (i * 2) / samples - 1;
            curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
        }
        return curve;
    }

    // ============================================
    // Draw Loop
    // ============================================

    draw() {
        let currentNote = this.lastNoteDrawn;
        let notePatternIdx = this.playingPatternIdx;
        const currentTime = this.audioCtx ? this.audioCtx.currentTime : 0;

        while (this.notesInQueue.length && this.notesInQueue[0].time < currentTime) {
            currentNote = this.notesInQueue[0].note;
            notePatternIdx = this.notesInQueue[0].patternIdx;
            this.notesInQueue.splice(0, 1);   // remove note from queue
        }

        // We only need to draw if the note, pattern, or viewed pattern has moved.
        if (this.lastNoteDrawn !== currentNote ||
            this.lastPatternDrawn !== notePatternIdx ||
            this.lastViewedPattern !== this.currentPatternIdx) {

            const pads = this.allPads;
            pads.forEach(pad => {
                // Clear previous playback highlights
                pad.classList.remove('playing');

                // Highlight current column always (regardless of which pattern is being viewed)
                if (parseInt(pad.dataset.col) === currentNote) {
                    pad.classList.add('playing');
                }
            });
            this.lastNoteDrawn = currentNote;
            this.lastPatternDrawn = notePatternIdx;
            this.lastViewedPattern = this.currentPatternIdx;
        }

        // Update Gameboy Screen with visual current note
        this.updatePatternDrop(currentNote);

        requestAnimationFrame(() => this.draw());
    }


}

window.addEventListener('DOMContentLoaded', () => {
    window.drumMachine = new DrumMachine();
});
