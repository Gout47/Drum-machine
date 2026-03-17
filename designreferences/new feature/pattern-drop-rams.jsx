import { useState, useEffect, useRef, useCallback } from "react";

const SCREEN_W = 120;
const SCREEN_H = 300;
const BLOCK_SIZE = 44;
const STEP_COUNT = 16;
const BPM = 120;
const STEP_MS = (60000 / BPM) / 4;

// Rams palette — restrained, functional color
const BRAUN = {
  shell: "#f5f0e8",
  shellDark: "#e8e3db",
  bezel: "#d4cfc7",
  screen: "#dcd8cf",
  screenOff: "#c8c4bc",
  charcoal: "#2c2c2c",
  warmGray: "#8a8580",
  lightGray: "#b5b0a8",
  accent: "#4a8c3f",       // Braun green
  accentDim: "#4a8c3f40",
  orange: "#d4762c",       // Braun orange for contrast
  white: "#fefdfb",
};

// Patterns use the accent sparingly — identity through position, not color
const PATTERN_TONES = {
  1: { fill: "#2c2c2c", label: "#fefdfb" },
  2: { fill: "#5a5550", label: "#fefdfb" },
  3: { fill: "#4a8c3f", label: "#fefdfb" },
  4: { fill: "#d4762c", label: "#fefdfb" },
  5: { fill: "#3a6a8c", label: "#fefdfb" },
  6: { fill: "#8c3a3a", label: "#fefdfb" },
};

const TOP_Y = 12;
const BOTTOM_Y = SCREEN_H - BLOCK_SIZE - 12;
const CENTER_X = SCREEN_W / 2 - BLOCK_SIZE / 2;

function getDropY(dropStep) {
  if (dropStep <= 0) return TOP_Y;
  if (dropStep >= 8) return BOTTOM_Y;
  return TOP_Y + (BOTTOM_Y - TOP_Y) * (dropStep / 8);
}

function PatternSquare({ pattern, y, isActive, isCurrent, showArrows }) {
  const tone = PATTERN_TONES[pattern];

  return (
    <div style={{
      position: "absolute",
      left: CENTER_X,
      top: y,
      width: BLOCK_SIZE,
      height: BLOCK_SIZE,
      background: tone.fill,
      borderRadius: 3,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      boxShadow: isActive
        ? `0 2px 8px rgba(0,0,0,0.15)`
        : isCurrent
        ? `0 1px 3px rgba(0,0,0,0.1)`
        : "none",
      transition: "top 0.07s steps(1, end), box-shadow 0.2s",
      userSelect: "none",
      zIndex: isActive ? 5 : isCurrent ? 4 : 1,
    }}>
      {/* Clean arrow indicators */}
      {isActive && showArrows && (
        <>
          <div style={{
            position: "absolute", left: -16, top: 0, bottom: 0, width: 12,
            display: "flex", alignItems: "center", justifyContent: "center",
            animation: "ramsArrowL 1.2s ease-in-out infinite",
          }}>
            <svg width="6" height="10" viewBox="0 0 6 10">
              <path d="M5 1L1 5L5 9" stroke={BRAUN.warmGray} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <div style={{
            position: "absolute", right: -16, top: 0, bottom: 0, width: 12,
            display: "flex", alignItems: "center", justifyContent: "center",
            animation: "ramsArrowR 1.2s ease-in-out infinite",
          }}>
            <svg width="6" height="10" viewBox="0 0 6 10">
              <path d="M1 1L5 5L1 9" stroke={BRAUN.warmGray} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
        </>
      )}

      <span style={{
        fontFamily: "'Helvetica Neue', Helvetica, sans-serif",
        fontSize: 18,
        fontWeight: 300,
        color: tone.label,
        letterSpacing: 1,
      }}>
        {pattern}
      </span>
    </div>
  );
}

// Rams-style "clear" — a clean ring expansion, not particle chaos
function ClearRing({ y, color }) {
  return (
    <div style={{
      position: "absolute",
      left: CENTER_X - 6,
      top: y - 6,
      width: BLOCK_SIZE + 12,
      height: BLOCK_SIZE + 12,
      borderRadius: 4,
      border: `2px solid ${color}`,
      animation: "ramsClear 0.5s ease-out forwards",
      zIndex: 10, pointerEvents: "none",
    }} />
  );
}

export default function PatternDropRams() {
  const [currentPattern, setCurrentPattern] = useState(1);
  const [nextPattern, setNextPattern] = useState(1);
  const [stepIndex, setStepIndex] = useState(-1);
  const [phase, setPhase] = useState("idle");
  const [dropStep, setDropStep] = useState(0);
  const [songLog, setSongLog] = useState([]);
  const [clearing, setClearing] = useState(null);
  const [showNext, setShowNext] = useState(false);
  const [powerOn, setPowerOn] = useState(false);

  const stepRef = useRef(-1);
  const phaseRef = useRef("idle");
  const nextPatternRef = useRef(1);
  const currentPatternRef = useRef(1);
  const timerRef = useRef(null);

  const advanceStep = useCallback(() => {
    stepRef.current += 1;

    if (stepRef.current >= STEP_COUNT) {
      const finishedPattern = currentPatternRef.current;
      setClearing({ color: PATTERN_TONES[finishedPattern].fill, id: Date.now() });
      setTimeout(() => setClearing(null), 550);

      currentPatternRef.current = nextPatternRef.current;
      setCurrentPattern(nextPatternRef.current);
      setSongLog(prev => [...prev.slice(-34), finishedPattern]);

      stepRef.current = 0;
      setStepIndex(0);
      setDropStep(0);
      setShowNext(true);

      nextPatternRef.current = currentPatternRef.current;
      setNextPattern(currentPatternRef.current);
      return;
    }

    setStepIndex(stepRef.current);

    if (stepRef.current === 0) {
      setShowNext(true);
      setDropStep(0);
    }

    if (stepRef.current >= 8) {
      setDropStep(stepRef.current - 8 + 1);
    }
  }, []);

  const startSequence = useCallback(() => {
    if (phaseRef.current === "playing") return;
    phaseRef.current = "playing";
    setPhase("playing");
    stepRef.current = -1;
    nextPatternRef.current = currentPatternRef.current;
    setNextPattern(currentPatternRef.current);
    advanceStep();
    timerRef.current = setInterval(advanceStep, STEP_MS);
  }, [advanceStep]);

  const togglePower = useCallback(() => {
    setPowerOn(prev => {
      if (prev) {
        if (timerRef.current) clearInterval(timerRef.current);
        phaseRef.current = "idle";
        stepRef.current = -1;
        currentPatternRef.current = 1;
        nextPatternRef.current = 1;
        setPhase("idle");
        setCurrentPattern(1);
        setNextPattern(1);
        setStepIndex(-1);
        setDropStep(0);
        setSongLog([]);
        setClearing(null);
        setShowNext(false);
      }
      return !prev;
    });
  }, []);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!powerOn) return;
        if (phaseRef.current === "idle") startSequence();
        return;
      }
      if (phaseRef.current !== "playing") return;
      if (e.key === "ArrowRight" || e.key === "d") {
        e.preventDefault();
        nextPatternRef.current = (nextPatternRef.current % 6) + 1;
        setNextPattern(nextPatternRef.current);
      }
      if (e.key === "ArrowLeft" || e.key === "a") {
        e.preventDefault();
        nextPatternRef.current = ((nextPatternRef.current - 2 + 6) % 6) + 1;
        setNextPattern(nextPatternRef.current);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [startSequence, powerOn]);

  const nextY = showNext ? getDropY(Math.max(0, dropStep)) : -60;

  // Step progress as clean dots
  const stepDots = phase === "playing" ? Array.from({ length: 16 }) : [];

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center",
      background: "#e8e4dc",
      fontFamily: "'Helvetica Neue', Helvetica, sans-serif",
    }}>
      <style>{`
        @keyframes ramsArrowL {
          0%, 100% { opacity: 0.25; transform: translateX(0); }
          50% { opacity: 0.7; transform: translateX(-1.5px); }
        }
        @keyframes ramsArrowR {
          0%, 100% { opacity: 0.25; transform: translateX(0); }
          50% { opacity: 0.7; transform: translateX(1.5px); }
        }
        @keyframes ramsClear {
          0% { opacity: 0.6; transform: scale(1); }
          100% { opacity: 0; transform: scale(1.25); }
        }
        @keyframes ramsFadeIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes ramsBreath {
          0%, 100% { opacity: 0.3; }
          50% { opacity: 0.7; }
        }
      `}</style>

      {/* Device — Braun-inspired chassis */}
      <div style={{
        background: BRAUN.shell,
        borderRadius: 12,
        padding: "28px 20px 24px",
        boxShadow: "0 1px 0 rgba(255,255,255,0.8) inset, 0 4px 20px rgba(0,0,0,0.12), 0 1px 3px rgba(0,0,0,0.08)",
        position: "relative",
        minWidth: 180,
      }}>

        {/* Top label — embossed style */}
        <div style={{
          display: "flex", justifyContent: "space-between", alignItems: "baseline",
          marginBottom: 16, padding: "0 4px",
        }}>
          <span style={{
            fontSize: 9, fontWeight: 500, letterSpacing: 4,
            color: BRAUN.charcoal, textTransform: "uppercase",
          }}>
            Braun
          </span>
          <span style={{
            fontSize: 7, fontWeight: 400, letterSpacing: 2,
            color: BRAUN.warmGray, textTransform: "uppercase",
          }}>
            PD-6
          </span>
        </div>

        {/* Screen recess */}
        <div style={{
          background: BRAUN.bezel,
          borderRadius: 6,
          padding: 6,
          boxShadow: "inset 0 1px 3px rgba(0,0,0,0.1), 0 1px 0 rgba(255,255,255,0.5)",
          display: "flex",
          justifyContent: "center",
        }}>
          {/* Display */}
          <div style={{
            width: SCREEN_W, height: SCREEN_H,
            background: powerOn ? BRAUN.screen : BRAUN.screenOff,
            borderRadius: 3,
            position: "relative", overflow: "hidden",
            transition: "background 0.6s ease",
          }}>

            {powerOn && (<>

              {/* Subtle grid texture */}
              <div style={{
                position: "absolute", inset: 0,
                backgroundImage: `radial-gradient(${BRAUN.lightGray}30 0.5px, transparent 0.5px)`,
                backgroundSize: "8px 8px",
                pointerEvents: "none", zIndex: 0,
              }} />

              {/* Landing zone — thin baseline */}
              <div style={{
                position: "absolute",
                left: CENTER_X,
                bottom: 10,
                width: BLOCK_SIZE,
                height: 1,
                background: BRAUN.lightGray,
                zIndex: 0,
              }} />

              {/* Step progress dots (left edge) */}
              {phase === "playing" && (
                <div style={{
                  position: "absolute",
                  left: 6, top: 12, bottom: 12,
                  display: "flex", flexDirection: "column",
                  justifyContent: "space-between",
                  zIndex: 15,
                }}>
                  {stepDots.map((_, i) => (
                    <div key={i} style={{
                      width: 4, height: 4,
                      borderRadius: "50%",
                      background: i === stepIndex
                        ? BRAUN.accent
                        : i < stepIndex
                        ? BRAUN.lightGray
                        : `${BRAUN.lightGray}50`,
                      transition: "background 0.05s",
                    }} />
                  ))}
                </div>
              )}

              {/* Current block */}
              {phase === "playing" && (
                <PatternSquare
                  pattern={currentPattern}
                  y={BOTTOM_Y}
                  isCurrent={true}
                  isActive={false}
                  stepIndex={stepIndex}
                  showArrows={false}
                />
              )}

              {/* Next block */}
              {phase === "playing" && showNext && (
                <PatternSquare
                  pattern={nextPattern}
                  y={nextY}
                  isCurrent={false}
                  isActive={true}
                  stepIndex={-1}
                  showArrows={dropStep <= 0}
                />
              )}

              {/* Song log (right side) */}
              {phase === "playing" && songLog.length > 0 && (
                <div style={{
                  position: "absolute",
                  right: 6, top: 12, bottom: 12,
                  display: "flex", flexDirection: "column",
                  gap: 3, zIndex: 15,
                  justifyContent: "flex-end",
                }}>
                  {songLog.slice(-30).map((p, i, arr) => (
                    <div key={i} style={{
                      width: 5, height: 5,
                      borderRadius: "50%",
                      background: PATTERN_TONES[p].fill,
                      opacity: i === arr.length - 1 ? 1 : 0.35,
                      transition: "opacity 0.3s",
                    }} />
                  ))}
                </div>
              )}

              {/* Clear ring */}
              {clearing && <ClearRing y={BOTTOM_Y} color={clearing.color} />}

              {/* Idle state */}
              {phase === "idle" && (
                <div style={{
                  position: "absolute", inset: 0,
                  display: "flex", flexDirection: "column",
                  alignItems: "center", justifyContent: "center",
                  zIndex: 15,
                }}>
                  <PatternSquare
                    pattern={1}
                    y={SCREEN_H / 2 - BLOCK_SIZE / 2 - 8}
                    isActive={true}
                    isCurrent={false}
                    stepIndex={-1}
                    showArrows={true}
                  />
                  <div style={{
                    fontSize: 7, fontWeight: 400, letterSpacing: 3,
                    color: BRAUN.warmGray,
                    animation: "ramsBreath 2.5s ease-in-out infinite",
                    position: "absolute", bottom: 36,
                    textTransform: "uppercase",
                  }}>
                    Start
                  </div>
                </div>
              )}

            </>)}
          </div>
        </div>

        {/* Controls area — clean Braun layout */}
        <div style={{
          marginTop: 18,
          display: "flex", flexDirection: "column",
          alignItems: "center", gap: 14,
        }}>

          {/* Power toggle — Braun sliding switch style */}
          <div style={{
            display: "flex", alignItems: "center", gap: 10,
          }}>
            <span style={{
              fontSize: 6, fontWeight: 500, letterSpacing: 2,
              color: BRAUN.warmGray, textTransform: "uppercase",
            }}>Off</span>

            <div
              onClick={togglePower}
              style={{
                width: 36, height: 16,
                borderRadius: 8,
                background: powerOn ? BRAUN.accent : BRAUN.lightGray,
                position: "relative",
                cursor: "pointer",
                transition: "background 0.3s ease",
                boxShadow: "inset 0 1px 2px rgba(0,0,0,0.15)",
              }}
            >
              <div style={{
                position: "absolute",
                top: 2, 
                left: powerOn ? 19 : 2,
                width: 12, height: 12,
                borderRadius: "50%",
                background: BRAUN.white,
                boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                transition: "left 0.2s ease",
              }} />
            </div>

            <span style={{
              fontSize: 6, fontWeight: 500, letterSpacing: 2,
              color: powerOn ? BRAUN.accent : BRAUN.warmGray,
              textTransform: "uppercase",
              transition: "color 0.3s",
            }}>On</span>
          </div>

          {/* Divider line */}
          <div style={{
            width: 60, height: 1,
            background: BRAUN.bezel,
          }} />

          {/* Key hints */}
          <div style={{
            display: "flex", gap: 16, alignItems: "center",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <svg width="8" height="8" viewBox="0 0 8 8"><path d="M6 1L2 4L6 7" stroke={BRAUN.warmGray} strokeWidth="1.2" fill="none" strokeLinecap="round"/></svg>
              <svg width="8" height="8" viewBox="0 0 8 8"><path d="M2 1L6 4L2 7" stroke={BRAUN.warmGray} strokeWidth="1.2" fill="none" strokeLinecap="round"/></svg>
              <span style={{ fontSize: 6, color: BRAUN.warmGray, letterSpacing: 1, marginLeft: 2 }}>SELECT</span>
            </div>
          </div>

          {/* Pattern key — minimal circles */}
          <div style={{
            display: "flex", gap: 6, alignItems: "center",
          }}>
            {[1,2,3,4,5,6].map(p => (
              <div key={p} style={{
                width: 12, height: 12,
                borderRadius: "50%",
                background: PATTERN_TONES[p].fill,
                opacity: phase === "playing" && nextPattern === p ? 1 : 0.3,
                transition: "opacity 0.2s",
                boxShadow: phase === "playing" && nextPattern === p
                  ? `0 0 0 2px ${BRAUN.shell}, 0 0 0 3px ${PATTERN_TONES[p].fill}40`
                  : "none",
              }} />
            ))}
          </div>
        </div>

        {/* Bottom branding — subtle */}
        <div style={{
          marginTop: 16,
          textAlign: "center",
        }}>
          <div style={{
            fontSize: 5, fontWeight: 400, letterSpacing: 3,
            color: BRAUN.lightGray, textTransform: "uppercase",
          }}>
            Pattern · Drop
          </div>
        </div>
      </div>
    </div>
  );
}
