import { useState, useEffect, useRef, useCallback } from "react";

const SCREEN_SIZE = 380;
const BLOCK_H = 38;
const STEP_COUNT = 16;
const BPM = 120;
const STEP_MS = (60000 / BPM) / 4;

const PATTERN_COLORS = {
  1: { bg: "#2d4a1e", text: "#8bac0f", border: "#6b8f00", glow: "#8bac0f40" },
  2: { bg: "#1e3a4a", text: "#0fbcac", border: "#008f80", glow: "#0fbcac40" },
  3: { bg: "#4a1e3a", text: "#bc0f8b", border: "#8f006b", glow: "#bc0f8b40" },
  4: { bg: "#4a3a1e", text: "#bcac0f", border: "#8f8000", glow: "#bcac0f40" },
  5: { bg: "#1e2d4a", text: "#0f8bbc", border: "#006b8f", glow: "#0f8bbc40" },
  6: { bg: "#4a1e1e", text: "#bc4a0f", border: "#8f3500", glow: "#bc4a0f40" },
};

const PATTERN_LABELS = ["1", "2", "3", "4", "5", "6"];

const STEP_PATTERNS = {
  1: [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
  2: [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
  3: [1,0,0,1,0,0,1,0,0,0,1,1,0,0,1,0],
  4: [1,1,0,0,1,0,0,1,1,1,0,0,1,0,0,1],
  5: [0,0,1,0,0,0,1,0,0,0,1,0,0,1,1,0],
  6: [1,0,1,1,0,1,0,0,1,0,1,1,0,1,0,0],
};

const TOP_Y = 8;
const BOTTOM_Y = SCREEN_SIZE - BLOCK_H - 8;

function getDropY(dropStep) {
  if (dropStep <= 0) return TOP_Y;
  if (dropStep >= 8) return BOTTOM_Y;
  return TOP_Y + (BOTTOM_Y - TOP_Y) * (dropStep / 8);
}

function PatternBlock({ pattern, y, isActive, isCurrent, stepIndex, showArrows }) {
  const colors = PATTERN_COLORS[pattern];
  const steps = STEP_PATTERNS[pattern];
  const blockWidth = SCREEN_SIZE - 32;

  return (
    <div
      style={{
        position: "absolute",
        left: 16,
        top: y,
        width: blockWidth,
        height: BLOCK_H,
        background: colors.bg,
        border: `2px solid ${isActive ? colors.text : colors.border}`,
        borderRadius: 3,
        display: "flex",
        alignItems: "center",
        boxShadow: isActive ? `0 0 12px ${colors.glow}, inset 0 0 12px ${colors.glow}` : "none",
        transition: "top 0.07s steps(1, end), border-color 0.15s, box-shadow 0.15s",
        overflow: "hidden",
        userSelect: "none",
        zIndex: isActive ? 5 : isCurrent ? 4 : 1,
      }}
    >
      {isActive && showArrows && (
        <>
          <div style={{
            position: "absolute", left: 2, top: 0, bottom: 0, width: 14,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 9, color: colors.text, zIndex: 10,
            animation: "arrowPulseL 0.8s ease-in-out infinite",
          }}>◀</div>
          <div style={{
            position: "absolute", right: 2, top: 0, bottom: 0, width: 14,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 9, color: colors.text, zIndex: 10,
            animation: "arrowPulseR 0.8s ease-in-out infinite",
          }}>▶</div>
        </>
      )}

      <div style={{
        width: 38, height: "100%",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: "'Press Start 2P', monospace", fontSize: 11,
        color: colors.text,
        borderRight: `1px solid ${colors.border}`,
        flexShrink: 0,
        textShadow: `0 0 8px ${colors.text}80`,
      }}>
        {PATTERN_LABELS[pattern - 1]}
      </div>

      <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 1.5, padding: "0 6px" }}>
        {steps.map((on, i) => {
          const isCurrentStep = isCurrent && i === stepIndex;
          const isPast = isCurrent && i < stepIndex;
          return (
            <div key={i} style={{
              flex: 1,
              height: on ? 18 : 6,
              background: isCurrentStep ? "#ffffff"
                : isPast ? (on ? `${colors.text}50` : `${colors.text}10`)
                : on ? colors.text : `${colors.text}20`,
              borderRadius: 1,
              boxShadow: isCurrentStep ? `0 0 8px #ffffff, 0 0 4px ${colors.text}` : (on && !isPast ? `0 0 3px ${colors.text}60` : "none"),
              transition: "background 0.05s, box-shadow 0.05s, height 0.05s",
            }} />
          );
        })}
      </div>
    </div>
  );
}

function ExplosionLine({ y, color }) {
  return (
    <div style={{
      position: "absolute", left: 16, right: 16, top: y, height: BLOCK_H,
      zIndex: 10, pointerEvents: "none",
    }}>
      {Array.from({ length: 20 }).map((_, i) => (
        <div key={i} style={{
          position: "absolute",
          left: `${(i / 20) * 100}%`,
          top: "50%",
          width: 5, height: 5,
          background: color, borderRadius: 1,
          animation: `explodeParticle 0.5s ${i * 0.015}s ease-out forwards`,
          boxShadow: `0 0 6px ${color}`,
        }} />
      ))}
      {/* Flash line */}
      <div style={{
        position: "absolute", left: 0, right: 0, top: "40%", height: "20%",
        background: color, opacity: 0.8, borderRadius: 2,
        animation: "flashLine 0.3s ease-out forwards",
      }} />
    </div>
  );
}

export default function PatternDrop() {
  const [currentPattern, setCurrentPattern] = useState(1);
  const [nextPattern, setNextPattern] = useState(1);
  const [stepIndex, setStepIndex] = useState(-1);
  const [phase, setPhase] = useState("idle");
  const [dropStep, setDropStep] = useState(0);
  const [songLog, setSongLog] = useState([]);
  const [explosion, setExplosion] = useState(null);
  const [showNext, setShowNext] = useState(false);
  const [beatFlash, setBeatFlash] = useState(false);

  const stepRef = useRef(-1);
  const phaseRef = useRef("idle");
  const nextPatternRef = useRef(1);
  const currentPatternRef = useRef(1);
  const timerRef = useRef(null);

  const advanceStep = useCallback(() => {
    stepRef.current += 1;

    if (stepRef.current >= STEP_COUNT) {
      const finishedPattern = currentPatternRef.current;
      const colors = PATTERN_COLORS[finishedPattern];

      setExplosion({ y: BOTTOM_Y, color: colors.text, id: Date.now() });
      setTimeout(() => setExplosion(null), 600);

      currentPatternRef.current = nextPatternRef.current;
      setCurrentPattern(nextPatternRef.current);
      setSongLog(prev => [...prev.slice(-19), finishedPattern]);

      stepRef.current = 0;
      setStepIndex(0);
      setDropStep(0);
      setShowNext(true);

      nextPatternRef.current = currentPatternRef.current;
      setNextPattern(currentPatternRef.current);

      // Beat flash on downbeat
      setBeatFlash(true);
      setTimeout(() => setBeatFlash(false), 80);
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

    // Flash on beats (every 4 steps)
    if (stepRef.current % 4 === 0) {
      setBeatFlash(true);
      setTimeout(() => setBeatFlash(false), 60);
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

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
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
  }, [startSequence]);

  const nextY = showNext ? getDropY(Math.max(0, dropStep)) : -50;

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "#1a1a2e",
        fontFamily: "'Press Start 2P', monospace",
      }}
    >
      <link
        href="https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap"
        rel="stylesheet"
      />
      <style>{`
        @keyframes arrowPulseL {
          0%, 100% { opacity: 0.3; transform: translateX(0); }
          50% { opacity: 0.9; transform: translateX(-3px); }
        }
        @keyframes arrowPulseR {
          0%, 100% { opacity: 0.3; transform: translateX(0); }
          50% { opacity: 0.9; transform: translateX(3px); }
        }
        @keyframes explodeParticle {
          0% { opacity: 1; transform: translate(0, 0) scale(1); }
          40% { opacity: 1; }
          100% { opacity: 0; transform: translate(${String(Math.random() * 20 - 10)}px, -30px) scale(0.3); }
        }
        @keyframes flashLine {
          0% { opacity: 0.9; transform: scaleX(1); }
          100% { opacity: 0; transform: scaleX(1.1); }
        }
        @keyframes idlePulse {
          0%, 100% { opacity: 0.35; }
          50% { opacity: 1; }
        }
      `}</style>

      {/* Gameboy shell */}
      <div style={{
        background: "linear-gradient(145deg, #c8c4bc, #a8a4a0)",
        borderRadius: 20,
        padding: "20px 20px 24px",
        boxShadow: "4px 8px 24px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.3)",
      }}>
        <div style={{ textAlign: "center", fontSize: 7, color: "#4a4a5a", letterSpacing: 3, marginBottom: 8 }}>
          PATTERN DROP
        </div>

        {/* Screen bezel */}
        <div style={{
          background: "#3a3a4a", borderRadius: 8, padding: 12,
          boxShadow: "inset 0 2px 8px rgba(0,0,0,0.6)",
        }}>
          <div style={{
            width: SCREEN_SIZE, height: SCREEN_SIZE,
            background: "#0f1f0a", borderRadius: 4,
            position: "relative", overflow: "hidden",
            boxShadow: `inset 0 0 30px rgba(0,0,0,0.5)${beatFlash ? `, inset 0 0 20px ${PATTERN_COLORS[currentPattern].glow}` : ""}`,
            transition: "box-shadow 0.05s",
          }}>
            {/* Scanlines */}
            <div style={{
              position: "absolute", inset: 0,
              background: "repeating-linear-gradient(transparent, transparent 2px, rgba(0,0,0,0.06) 2px, rgba(0,0,0,0.06) 4px)",
              pointerEvents: "none", zIndex: 20,
            }} />

            {/* Bottom play zone */}
            <div style={{
              position: "absolute", left: 8, right: 8, bottom: 4,
              height: BLOCK_H + 8,
              border: `1px solid ${phase === "playing" ? PATTERN_COLORS[currentPattern].text + "25" : "#8bac0f12"}`,
              borderRadius: 3, zIndex: 0,
            }} />

            {/* Step progress bar */}
            {phase === "playing" && (
              <div style={{
                position: "absolute", left: 16, right: 16,
                bottom: BLOCK_H + 18,
                display: "flex", gap: 2, zIndex: 15,
              }}>
                {Array.from({ length: 16 }).map((_, i) => {
                  const colors = PATTERN_COLORS[currentPattern];
                  const active = i === stepIndex;
                  const past = i < stepIndex;
                  return (
                    <div key={i} style={{
                      flex: 1,
                      height: active ? 5 : 3,
                      background: active ? colors.text : past ? `${colors.text}40` : `${colors.text}12`,
                      borderRadius: 1,
                      boxShadow: active ? `0 0 6px ${colors.text}` : "none",
                      transition: "all 0.04s",
                    }} />
                  );
                })}
              </div>
            )}

            {/* Half-way marker (where drop starts) */}
            {phase === "playing" && (
              <div style={{
                position: "absolute",
                left: 12, right: 12,
                top: SCREEN_SIZE / 2,
                height: 1,
                background: `${PATTERN_COLORS[currentPattern].text}08`,
                zIndex: 0,
              }} />
            )}

            {/* Current pattern block at bottom */}
            {phase === "playing" && (
              <PatternBlock
                pattern={currentPattern}
                y={BOTTOM_Y}
                isCurrent={true}
                isActive={false}
                stepIndex={stepIndex}
                showArrows={false}
              />
            )}

            {/* Next pattern block - falling */}
            {phase === "playing" && showNext && (
              <PatternBlock
                pattern={nextPattern}
                y={nextY}
                isCurrent={false}
                isActive={true}
                stepIndex={-1}
                showArrows={dropStep <= 0}
              />
            )}

            {/* Explosion */}
            {explosion && <ExplosionLine y={explosion.y} color={explosion.color} />}

            {/* Song log */}
            <div style={{
              position: "absolute", right: 5, top: 6,
              display: "flex", flexDirection: "column", gap: 3, zIndex: 15,
            }}>
              {songLog.map((p, i) => (
                <div key={i} style={{
                  width: 7, height: 7, borderRadius: 1,
                  background: PATTERN_COLORS[p].text + (i === songLog.length - 1 ? "" : "50"),
                  boxShadow: i === songLog.length - 1 ? `0 0 4px ${PATTERN_COLORS[p].text}` : "none",
                }} />
              ))}
            </div>

            {/* Idle state */}
            {phase === "idle" && (
              <div style={{
                position: "absolute", inset: 0,
                display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center",
                zIndex: 15,
              }}>
                <PatternBlock
                  pattern={1}
                  y={SCREEN_SIZE / 2 - BLOCK_H / 2 - 10}
                  isActive={true}
                  isCurrent={false}
                  stepIndex={-1}
                  showArrows={true}
                />
                <div style={{
                  fontSize: 8, color: "#8bac0f", letterSpacing: 2,
                  textAlign: "center",
                  animation: "idlePulse 2s ease-in-out infinite",
                  position: "absolute", bottom: 70,
                }}>
                  PRESS SPACE
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Controls */}
        <div style={{
          marginTop: 14,
          display: "flex", justifyContent: "center", gap: 20, alignItems: "center",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {["◀", "▶"].map(arrow => (
              <div key={arrow} style={{
                background: "#8a8a8a", borderRadius: 3,
                padding: "3px 6px", fontSize: 7,
                color: "#2a2a2a", boxShadow: "0 2px 0 #6a6a6a",
              }}>{arrow}</div>
            ))}
            <div style={{ fontSize: 6, color: "#6a6a7a", letterSpacing: 1 }}>
              CHANGE
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{
              background: "#8a8a8a", borderRadius: 3,
              padding: "3px 10px", fontSize: 7,
              color: "#2a2a2a", boxShadow: "0 2px 0 #6a6a6a",
            }}>SPACE</div>
            <div style={{ fontSize: 6, color: "#6a6a7a", letterSpacing: 1 }}>
              START
            </div>
          </div>
        </div>

        {/* Pattern legend */}
        <div style={{ marginTop: 10, display: "flex", justifyContent: "center", gap: 6 }}>
          {[1,2,3,4,5,6].map(p => (
            <div key={p} style={{
              width: 30, height: 18,
              background: PATTERN_COLORS[p].bg,
              border: `1px solid ${phase === "playing" && nextPattern === p ? PATTERN_COLORS[p].text : PATTERN_COLORS[p].border}`,
              borderRadius: 2,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 7, color: PATTERN_COLORS[p].text,
              boxShadow: phase === "playing" && nextPattern === p ? `0 0 6px ${PATTERN_COLORS[p].glow}` : "none",
              transition: "all 0.15s",
            }}>
              {PATTERN_LABELS[p - 1]}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
