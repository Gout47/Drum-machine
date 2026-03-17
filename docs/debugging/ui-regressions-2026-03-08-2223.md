# Debugging Session: UI and Logic Regressions

**Date:** 2026-03-08 22:23
**Issue:** User reported regressions in Spacebar functionality, Power-off aesthetics, and Sequencer step highlighting.

## 1. Initialize the Session
*   **System Context**: Drum Machine application (Braun/Rams redesign).
*   **Problem Statement**: 
    *   Spacebar should trigger instrument recording, not Play/Pause.
    *   Power-off screen state is incorrect (not black, 'Off' text is green).
    *   Active step indicator (blue highlight) is broken.
    *   Pattern Drop behavior is inconsistent.

## 2. Formulate Hypotheses

### Hypothesis 1: Spacebar listener override
*   **Description**: The global `keydown` listener for `Space` is explicitly calling `togglePlay()` instead of the instrument triggering logic.

### Hypothesis 2: Power-off CSS/JS mismatch
*   **Description**: The `togglePower` method in `app.js` is applying `.active` to both labels or the CSS is not distinguishing between On/Off colors correctly. The `updatePatternDrop` might not be clearing the canvas correctly in the off state.

### Hypothesis 3: Pad highlighting logic regression
*   **Description**: In the `draw` loop, the logic for finding and highlighting pads with the `playing` class might be failing due to recent changes in how `allPads` or `currentNote` are handled.

## 3. Design Validation Tasks

### Task 1: Audit Spacebar Listener
*   **Objective**: Restore recording behavior.
*   **Steps**: Find `keydown` for `Space` in `app.js` and redirect to `playSound` for `selectedInstrument`.

### Task 2: Audit Power State Styling
*   **Objective**: Fix On/Off colors and screen state.
*   **Steps**: 
    1. Check `style.css` for `.power-label.active`.
    2. Check `app.js` `updatePatternDrop` for `powerOn` check.

### Task 3: Audit `draw()` loop for Pad Highlighting
*   **Objective**: Restore the blue active step indicator.
*   **Steps**: Check `app.js` `draw()` method and how `pad.classList.add('playing')` is determined.

## 4. Execute and Document
... (to be filled during execution)
