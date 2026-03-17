# RHYTHM-808 Architecture Overview

This document provides a high-level overview of the RHYTHM-808 drum machine architecture.

## Core Components

1. **Sequencer Engine**
   - Manages timing and step progression.
   - Uses a scheduling loop (`scheduler()`, `nextStep()`) with lookahead to ensure tight timing decoupled from the main UI thread.
   - Triggers notes ahead of time via `scheduleNote()`.

2. **Synthesis Engine (Web Audio API)**
   - Responsible for generating the sounds procedurally.
   - `playSound()`: Handles playback of standard drum instruments (e.g., hats, toms, snare, rim) using combinations of oscillators, noise buffers, and filters.
   - `playKick()`: A complex synthesis routing for the custom Kick Shaper, featuring three combined oscillators (with independent tune, envelope, tone, and punch settings) routed through a wave shaper (for drive/saturation) and master envelope.

3. **UI & State Management**
   - **Initialization**: `initUI()`, `initKickShaper()`, `initKnobs()` set up complex event listeners for custom control surfaces (grid pads, rotary knobs).
   - **Interaction**: Mouse and touch event handlers manage user manipulations, mapping coordinate changes to parameter values.
   - **Render Loop**: `draw()` uses `requestAnimationFrame` to decouple audio timing from visual updates, smoothly updating the playhead, knob visuals, and pad states to match the audio context time.

## Architecture Diagram

The diagram below illustrates the central role of the `DrumMachine` controller class connecting the user interface, internal pattern state, audio synthesis, and timing sequencer.

```mermaid
graph TD
    subgraph UI["User Interface (DOM)"]
        controls[Transport Controls & Knobs]
        grid[Step Sequencer Grid]
        modal[Kick Shaper Modal]
    end

    subgraph State["State Management"]
        dm[DrumMachine Controller]
        pattern[(Pattern & Kit Data)]
    end

    subgraph Audio["Audio Engine (Web Audio API)"]
        synth[Synthesis: playSound / playKick]
        audioCtx[AudioContext]
        master[Master Output / Destination]
    end

    subgraph Timing["Timing & Scheduling"]
        scheduler[Audio Scheduler]
        animation[Visual Render Loop]
    end

    controls -->|User Input| dm
    grid -->|Toggle Steps| pattern
    modal -->|Adjust Params| pattern
    
    dm -->|Mutates| pattern
    dm -->|Manages| scheduler
    dm -->|Manages| animation
    
    scheduler -->|Reads pattern, checks time| synth
    synth -->|Configures audio nodes| audioCtx
    audioCtx -->|Generates Audio| master
    
    animation -->|Polls state, updates DOM| UI
```

## Data Flow

1. **User Input:** The user interacts with the graphical interface (toggling a pad, dialing a knob). Event listeners update the internal state (`this.kit` for parameters, multidimensional array for the step pattern).
2. **Scheduling:** The `scheduler()` function runs periodically. It checks if `nextNoteTime` is within the lookahead window. If so, it reads the pattern state for the `currentStep` and explicitly schedules events in the Web Audio API timeline via `scheduleNote()`.
3. **Sound Generation:** `scheduleNote()` triggers `playSound()` or `playKick()`. These functions construct an ephemeral graph of Web Audio nodes (Oscillators, GainNodes, BiquadFilters) for each hit, configure their automation curves (envelopes), schedule their start/stop times accurately, and pipe them to the master destination.
4. **Visual Feedback:** The `draw()` loop runs continuously via the browser's refresh rate. It observes the currently playing step relative to the audio context time, and updates the DOM (active column highlighting, parameter readouts) to provide syncronized visual feedback.
