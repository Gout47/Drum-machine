import { useState, useEffect, useRef, useCallback } from "react";

const SCREEN_W = 120;
const SCREEN_H = 300;
const BLOCK_SIZE = 48;
const STEP_COUNT = 16;
const BPM = 120;
const STEP_MS = (60000 / BPM) / 4;

const PATTERN_COLORS = {
  1: { bg: "#2d4a1e", text: "#8bac0f", border: "#6b8f00", glow: "#8bac0f" },
  2: { bg: "#1e3a4a", text: "#0fbcac", border: "#008f80", glow: "#0fbcac" },
  3: { bg: "#4a1e3a", text: "#bc0f8b", border: "#8f006b", glow: "#bc0f8b" },
  4: { bg: "#4a3a1e", text: "#bcac0f", border: "#8f8000", glow: "#bcac0f" },
  5: { bg: "#1e2d4a", text: "#0f8bbc", border: "#006b8f", glow: "#0f8bbc" },
  6: { bg: "#4a1e1e", text: "#bc4a0f", border: "#8f3500", glow: "#bc4a0f" },
};

const TOP_Y = 10;
const BOTTOM_Y = SCREEN_H - BLOCK_SIZE - 10;
const CENTER_X = SCREEN_W / 2 - BLOCK_SIZE / 2;

function getDropY(dropStep) {
  if (dropStep <= 0) return TOP_Y;
  if (dropStep >= 8) return BOTTOM_Y;
  return TOP_Y + (BOTTOM_Y - TOP_Y) * (dropStep / 8);
}

function PatternSquare({ pattern, y, isActive, isCurrent, stepIndex, showArrows }) {
  const colors = PATTERN_COLORS[pattern];

  return (
    <div style={{
      position: "absolute",
      left: CENTER_X,
      top: y,
      width: BLOCK_SIZE,
      height: BLOCK_SIZE,
      background: colors.bg,
      border: `2px solid ${isActive ? colors.text : colors.border}`,
      borderRadius: 4,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      boxShadow: isActive
        ? `0 0 14px ${colors.glow}50, inset 0 0 10px ${colors.glow}30`
        : isCurrent ? `0 0 6px ${colors.glow}25` : "none",
      transition: "top 0.07s steps(1, end), border-color 0.15s, box-shadow 0.15s",
      userSelect: "none",
      zIndex: isActive ? 5 : isCurrent ? 4 : 1,
    }}>
      {isActive && showArrows && (
        <>
          <div style={{
            position: "absolute", left: -18, top: 0, bottom: 0, width: 16,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 9, color: colors.text,
            animation: "arrowPulseL 0.8s ease-in-out infinite",
          }}>◀</div>
          <div style={{
            position: "absolute", right: -18, top: 0, bottom: 0, width: 16,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 9, color: colors.text,
            animation: "arrowPulseR 0.8s ease-in-out infinite",
          }}>▶</div>
        </>
      )}

      <span style={{
        fontFamily: "'Press Start 2P', monospace",
        fontSize: 16,
        color: colors.text,
        textShadow: `0 0 10px ${colors.glow}80`,
      }}>
        {pattern}
      </span>


    </div>
  );
}

function SquareExplosion({ y, color }) {
  return (
    <div style={{
      position: "absolute", left: CENTER_X, top: y,
      width: BLOCK_SIZE, height: BLOCK_SIZE,
      zIndex: 10, pointerEvents: "none",
    }}>
      {Array.from({ length: 10 }).map((_, i) => {
        const angle = (i / 10) * Math.PI * 2;
        return (
          <div key={i} style={{
            position: "absolute",
            left: BLOCK_SIZE / 2 - 3, top: BLOCK_SIZE / 2 - 3,
            width: 5, height: 5,
            background: color, borderRadius: 1,
            boxShadow: `0 0 6px ${color}`,
            animation: `squareExplode 0.45s ${i * 0.02}s ease-out forwards`,
            "--dx": `${Math.cos(angle) * 30}px`,
            "--dy": `${Math.sin(angle) * 30}px`,
          }} />
        );
      })}
      <div style={{
        position: "absolute", inset: -3,
        background: color, borderRadius: 5,
        opacity: 0.6,
        animation: "flashOut 0.25s ease-out forwards",
      }} />
    </div>
  );
}

export default function PatternDropNarrow() {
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
      setSongLog(prev => [...prev.slice(-39), finishedPattern]);

      stepRef.current = 0;
      setStepIndex(0);
      setDropStep(0);
      setShowNext(true);

      nextPatternRef.current = currentPatternRef.current;
      setNextPattern(currentPatternRef.current);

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

  const nextY = showNext ? getDropY(Math.max(0, dropStep)) : -60;
  const currentColors = PATTERN_COLORS[currentPattern];

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center",
      background: "#1a1a2e",
      fontFamily: "'Press Start 2P', monospace",
    }}>
      <link href="https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap" rel="stylesheet" />
      <style>{`
        @keyframes arrowPulseL {
          0%, 100% { opacity: 0.3; transform: translateX(0); }
          50% { opacity: 0.9; transform: translateX(-2px); }
        }
        @keyframes arrowPulseR {
          0%, 100% { opacity: 0.3; transform: translateX(0); }
          50% { opacity: 0.9; transform: translateX(2px); }
        }
        @keyframes squareExplode {
          0% { opacity: 1; transform: translate(0, 0) scale(1); }
          100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(0.3); }
        }
        @keyframes flashOut {
          0% { opacity: 0.6; transform: scale(1); }
          100% { opacity: 0; transform: scale(1.5); }
        }
        @keyframes idlePulse {
          0%, 100% { opacity: 0.35; }
          50% { opacity: 1; }
        }
      `}</style>

      {/* Device shell */}
      <div style={{
        background: "linear-gradient(145deg, #c8c4bc, #a8a4a0)",
        borderRadius: 16,
        padding: "16px 14px 20px",
        boxShadow: "4px 8px 24px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.3)",
      }}>
        <div style={{ textAlign: "center", fontSize: 5, color: "#4a4a5a", letterSpacing: 3, marginBottom: 6 }}>
          PATTERN DROP
        </div>

        {/* Screen bezel */}
        <div style={{
          background: "#3a3a4a", borderRadius: 6, padding: 8,
          boxShadow: "inset 0 2px 8px rgba(0,0,0,0.6)",
        }}>
          <div style={{
            width: SCREEN_W, height: SCREEN_H,
            background: "#0f1f0a", borderRadius: 3,
            position: "relative", overflow: "hidden",
            boxShadow: `inset 0 0 20px rgba(0,0,0,0.5)${beatFlash ? `, inset 0 0 15px ${currentColors.glow}25` : ""}`,
            transition: "box-shadow 0.05s",
          }}>
            {/* Scanlines */}
            <div style={{
              position: "absolute", inset: 0,
              background: "repeating-linear-gradient(transparent, transparent 2px, rgba(0,0,0,0.06) 2px, rgba(0,0,0,0.06) 4px)",
              pointerEvents: "none", zIndex: 20,
            }} />

            {/* Landing zone */}
            <div style={{
              position: "absolute",
              left: CENTER_X - 5,
              bottom: 6,
              width: BLOCK_SIZE + 10,
              height: BLOCK_SIZE + 10,
              border: `1px solid ${phase === "playing" ? currentColors.text + "18" : "#8bac0f08"}`,
              borderRadius: 5, zIndex: 0,
            }} />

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

            {/* Song log (right side, inside screen) */}
            {phase === "playing" && (
              <div style={{
                position: "absolute",
                right: 5, top: 8, bottom: 8,
                display: "flex", flexDirection: "column",
                gap: 2, zIndex: 15,
                justifyContent: "flex-end",
              }}>
                {songLog.slice(-30).map((p, i, arr) => (
                  <div key={i} style={{
                    width: 6, height: 6, borderRadius: 1,
                    background: PATTERN_COLORS[p].text + (i === arr.length - 1 ? "" : "40"),
                    boxShadow: i === arr.length - 1 ? `0 0 3px ${PATTERN_COLORS[p].text}` : "none",
                  }} />
                ))}
              </div>
            )}

            {/* Explosion */}
            {explosion && <SquareExplosion y={explosion.y} color={explosion.color} />}

            {/* Idle */}
            {phase === "idle" && (
              <div style={{
                position: "absolute", inset: 0,
                display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center",
                zIndex: 15,
              }}>
                <PatternSquare
                  pattern={1}
                  y={SCREEN_H / 2 - BLOCK_SIZE / 2 - 10}
                  isActive={true}
                  isCurrent={false}
                  stepIndex={-1}
                  showArrows={true}
                />
                <div style={{
                  fontSize: 5, color: "#8bac0f", letterSpacing: 2,
                  animation: "idlePulse 2s ease-in-out infinite",
                  position: "absolute", bottom: 30,
                  whiteSpace: "nowrap",
                }}>
                  SPACE
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Controls */}
        <div style={{
          marginTop: 8,
          display: "flex", justifyContent: "center", gap: 4, alignItems: "center",
        }}>
          {["◀", "▶"].map(a => (
            <div key={a} style={{
              background: "#8a8a8a", borderRadius: 2,
              padding: "2px 4px", fontSize: 5,
              color: "#2a2a2a", boxShadow: "0 1px 0 #6a6a6a",
            }}>{a}</div>
          ))}
          <div style={{ width: 4 }} />
          <div style={{
            background: "#8a8a8a", borderRadius: 2,
            padding: "2px 6px", fontSize: 5,
            color: "#2a2a2a", boxShadow: "0 1px 0 #6a6a6a",
          }}>SPC</div>
        </div>

        {/* Mini legend */}
        <div style={{ marginTop: 6, display: "flex", justifyContent: "center", gap: 3 }}>
          {[1,2,3,4,5,6].map(p => (
            <div key={p} style={{
              width: 14, height: 14,
              background: PATTERN_COLORS[p].bg,
              border: `1px solid ${phase === "playing" && nextPattern === p ? PATTERN_COLORS[p].text : PATTERN_COLORS[p].border}`,
              borderRadius: 2,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 5, color: PATTERN_COLORS[p].text,
              boxShadow: phase === "playing" && nextPattern === p ? `0 0 4px ${PATTERN_COLORS[p].glow}40` : "none",
              transition: "all 0.15s",
            }}>
              {p}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
