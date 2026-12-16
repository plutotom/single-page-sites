"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

const startedOptions = ["Just now", "5 min", "15 min", "1 hr+"] as const;

const stances = [
  { id: "riding", label: "Riding it" },
  { id: "about-to", label: "About to act" },
  { id: "acted", label: "Already acted" },
  { id: "interrupted", label: "Interrupted it" },
] as const;

type StanceId = (typeof stances)[number]["id"];

type Blend = {
  body: number;
  feeling: number;
  pull: number;
};

type CheckInPayload = {
  intensity: number;
  started: string | null;
  stance: StanceId | null;
  blend: Blend;
  blendTouched: boolean;
  elapsedMs: number;
  loggedAt: string;
};

const DEFAULT_BLEND: Blend = { body: 34, feeling: 33, pull: 33 };

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes > 0) {
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  }
  return `${seconds}s`;
}

function roundBlend(blend: Blend): Blend {
  return {
    body: Math.round(blend.body),
    feeling: Math.round(blend.feeling),
    pull: Math.round(blend.pull),
  };
}

export default function UrgeCheckInPrototypePage() {
  const [sessionKey, setSessionKey] = useState(0);

  return <UrgeCheckInForm key={sessionKey} onReset={() => setSessionKey((k) => k + 1)} />;
}

function UrgeCheckInForm({ onReset }: Readonly<{ onReset: () => void }>) {
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [intensity, setIntensity] = useState(0);
  const [started, setStarted] = useState<string | null>(null);
  const [stance, setStance] = useState<StanceId | null>(null);
  const [blend, setBlend] = useState<Blend>(DEFAULT_BLEND);
  const [blendTouched, setBlendTouched] = useState(false);
  const [logged, setLogged] = useState<CheckInPayload | null>(null);

  useEffect(() => {
    if (logged) return;
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [logged]);

  const elapsedMs = logged?.elapsedMs ?? now - startedAt;
  const canLog = intensity > 0 && blendTouched && (stance !== null || started !== null);

  function handleLog() {
    if (!canLog || logged) return;
    const payload: CheckInPayload = {
      intensity,
      started,
      stance,
      blend: roundBlend(blend),
      blendTouched,
      elapsedMs: Date.now() - startedAt,
      loggedAt: new Date().toISOString(),
    };
    setLogged(payload);
    console.log("[reformed/prototype1] urge check-in", payload);
  }

  return (
    <main className="h-dvh overflow-hidden">
      <div className="mx-auto flex h-full w-full max-w-[430px] bg-black sm:items-center sm:justify-center sm:p-4">
        <section className="component-playground-phone relative flex h-full min-h-0 w-full flex-col overflow-hidden sm:h-[min(900px,100dvh)] sm:rounded-[2.2rem]">
          <StatusBar />

          <header className="flex shrink-0 items-center justify-between border-b border-(--cp-line) bg-(--cp-bg-deep)/80 px-5 py-4 backdrop-blur-xl">
            <Link
              href="/reformed"
              className="text-[0.72rem] font-extrabold uppercase tracking-[0.16em] text-(--cp-muted)"
            >
              Lab
            </Link>
            <h1 className="text-lg font-extrabold tracking-[-0.02em] text-(--cp-cream)">
              Urge check-in
            </h1>
            <span
              className={`reformed-timer text-[0.72rem] font-extrabold uppercase tracking-[0.12em] ${
                elapsedMs > 10_000 && !logged
                  ? "reformed-timer-hot"
                  : "text-(--cp-accent-strong)"
              }`}
              aria-live="polite"
            >
              {formatElapsed(elapsedMs)}
            </span>
          </header>

          {logged ? (
            <DoneState payload={logged} onReset={onReset} />
          ) : (
            <>
              <div className="reformed-checkin-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 pb-3 pt-4">
                <div className="flex flex-col gap-3.5">
                  <p className="text-[0.78rem] font-bold leading-5 text-(--cp-muted)">
                    Tap strength, drag the blend once, then log.
                  </p>

                  <Section
                    label="How strong?"
                    hint={intensity ? `${intensity}/10` : "tap"}
                  >
                    <div
                      className="reformed-intensity-row"
                      role="group"
                      aria-label="Urge intensity"
                    >
                      {Array.from({ length: 10 }, (_, index) => {
                        const value = index + 1;
                        const active = intensity >= value;
                        return (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setIntensity(value)}
                            className={`reformed-intensity-step ${
                              active ? "reformed-intensity-step-active" : ""
                            }`}
                            style={
                              {
                                "--rp-step-height": `${1.55 + value * 0.16}rem`,
                              } as CSSProperties
                            }
                            aria-pressed={intensity === value}
                            aria-label={`Intensity ${value}`}
                          >
                            {value}
                          </button>
                        );
                      })}
                    </div>
                  </Section>

                  <Section
                    label="Where is it sitting?"
                    hint={blendTouched ? "set" : "drag"}
                  >
                    <TernaryBlendPad
                      value={blend}
                      touched={blendTouched}
                      onChange={(next) => {
                        setBlend(next);
                        setBlendTouched(true);
                      }}
                    />
                  </Section>

                  <Section label="Right now">
                    <div
                      className="reformed-stance-grid"
                      role="group"
                      aria-label="Current stance"
                    >
                      {stances.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setStance((current) =>
                              current === item.id ? null : item.id,
                            )
                          }
                          className={`reformed-stance-chip ${
                            stance === item.id ? "reformed-stance-chip-active" : ""
                          }`}
                          aria-pressed={stance === item.id}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </Section>

                  <Section label="Started">
                    <PillRow
                      options={startedOptions}
                      selected={started ? [started] : []}
                      onToggle={(value) =>
                        setStarted((current) => (current === value ? null : value))
                      }
                    />
                  </Section>
                </div>
              </div>

              <footer className="shrink-0 border-t border-(--cp-line) bg-(--cp-bg-deep)/90 px-5 py-4 backdrop-blur-xl">
                <div className="mb-3 flex items-center justify-between text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-(--cp-muted-soft)">
                  <span>
                    {blendTouched
                      ? `${Math.round(blend.body)}/${Math.round(blend.feeling)}/${Math.round(blend.pull)}`
                      : "Blend unset"}
                  </span>
                  <span>
                    {canLog ? "Ready" : "Need strength + blend + stance/time"}
                  </span>
                </div>
                <button
                  type="button"
                  className="reformed-log-button"
                  disabled={!canLog}
                  onClick={handleLog}
                >
                  Log urge
                </button>
              </footer>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

type Point = { x: number; y: number };

/** Equilateral-ish triangle in unit box coords (0–1). */
const TRI = {
  body: { x: 0.5, y: 0.08 },
  feeling: { x: 0.08, y: 0.92 },
  pull: { x: 0.92, y: 0.92 },
} as const;

function blendToPoint(blend: Blend): Point {
  const total = blend.body + blend.feeling + blend.pull || 1;
  const b = blend.body / total;
  const f = blend.feeling / total;
  const p = blend.pull / total;
  return {
    x: TRI.body.x * b + TRI.feeling.x * f + TRI.pull.x * p,
    y: TRI.body.y * b + TRI.feeling.y * f + TRI.pull.y * p,
  };
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function pointToBlend(point: Point): Blend {
  const a = TRI.body;
  const b = TRI.feeling;
  const c = TRI.pull;
  const denom =
    (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y) || 1;
  let body =
    ((b.y - c.y) * (point.x - c.x) + (c.x - b.x) * (point.y - c.y)) / denom;
  let feeling =
    ((c.y - a.y) * (point.x - c.x) + (a.x - c.x) * (point.y - c.y)) / denom;
  let pull = 1 - body - feeling;

  body = clamp01(body);
  feeling = clamp01(feeling);
  pull = clamp01(pull);
  const sum = body + feeling + pull || 1;

  return {
    body: (body / sum) * 100,
    feeling: (feeling / sum) * 100,
    pull: (pull / sum) * 100,
  };
}

function projectOntoTriangle(point: Point): Point {
  // If already inside, keep. Else project to nearest edge/vertex.
  const blend = pointToBlend(point);
  // pointToBlend already clamps barycentric and renormalizes → always inside
  return blendToPoint(blend);
}

function TernaryBlendPad({
  value,
  touched,
  onChange,
}: Readonly<{
  value: Blend;
  touched: boolean;
  onChange: (next: Blend) => void;
}>) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const marker = useMemo(() => blendToPoint(value), [value]);
  const rounded = roundBlend(value);

  function readPoint(clientX: number, clientY: number): Point | null {
    const el = padRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const raw = {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    };
    return projectOntoTriangle(raw);
  }

  function applyPointer(clientX: number, clientY: number) {
    const point = readPoint(clientX, clientY);
    if (!point) return;
    onChange(pointToBlend(point));
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    applyPointer(event.clientX, event.clientY);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    applyPointer(event.clientX, event.clientY);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <div className="reformed-ternary">
      <div
        ref={padRef}
        className={`reformed-ternary-pad ${touched ? "reformed-ternary-pad-active" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="group"
        aria-label={`Blend pad. Body ${rounded.body}, feeling ${rounded.feeling}, pull ${rounded.pull}. Drag to set.`}
        tabIndex={0}
      >
        <svg
          className="reformed-ternary-svg"
          viewBox="0 0 100 100"
          aria-hidden="true"
        >
          <polygon
            className="reformed-ternary-face"
            points="50,8 8,92 92,92"
          />
          <line className="reformed-ternary-grid" x1="50" y1="8" x2="50" y2="92" />
          <line className="reformed-ternary-grid" x1="8" y1="92" x2="71" y2="50" />
          <line className="reformed-ternary-grid" x1="92" y1="92" x2="29" y2="50" />
        </svg>

        <span className="reformed-ternary-label reformed-ternary-label-body">
          Body
        </span>
        <span className="reformed-ternary-label reformed-ternary-label-feeling">
          Feeling
        </span>
        <span className="reformed-ternary-label reformed-ternary-label-pull">
          Pull
        </span>

        <span
          className={`reformed-ternary-knob ${touched ? "reformed-ternary-knob-on" : ""}`}
          style={{
            left: `${marker.x * 100}%`,
            top: `${marker.y * 100}%`,
          }}
        />
      </div>

      <div className="reformed-ternary-readout" aria-live="polite">
        <span>
          <strong>{rounded.body}</strong> body
        </span>
        <span>
          <strong>{rounded.feeling}</strong> feeling
        </span>
        <span>
          <strong>{rounded.pull}</strong> pull
        </span>
      </div>
    </div>
  );
}

function Section({
  label,
  hint,
  children,
}: Readonly<{
  label: string;
  hint?: string;
  children: ReactNode;
}>) {
  return (
    <section className="reformed-checkin-section grid gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[0.72rem] font-extrabold uppercase tracking-[0.16em] text-(--cp-muted-soft)">
          {label}
        </h2>
        {hint ? (
          <span className="text-[0.72rem] font-extrabold text-(--cp-accent-strong)">
            {hint}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function PillRow({
  options,
  selected,
  onToggle,
}: Readonly<{
  options: ReadonlyArray<string>;
  selected: string[];
  onToggle: (value: string) => void;
}>) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const isSelected = selected.includes(option);
        return (
          <button
            key={option}
            type="button"
            onClick={() => onToggle(option)}
            className={`component-playground-pill ${
              isSelected ? "component-playground-pill-selected" : ""
            }`}
            aria-pressed={isSelected}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

function DoneState({
  payload,
  onReset,
}: Readonly<{
  payload: CheckInPayload;
  onReset: () => void;
}>) {
  const underTen = payload.elapsedMs <= 10_000;
  const blend = roundBlend(payload.blend);

  return (
    <div className="reformed-checkin-scroll flex min-h-0 flex-1 flex-col justify-center gap-5 overflow-y-auto px-5 py-8">
      <div className="reformed-done-card">
        <p className="text-[0.72rem] font-extrabold uppercase tracking-[0.16em] text-(--cp-accent-strong)">
          Logged
        </p>
        <h2 className="mt-2 text-[2rem] font-extrabold leading-[1.05] tracking-[-0.06em] text-(--cp-cream)">
          {underTen ? "Under 10 seconds." : "Logged."}
        </h2>
        <p className="mt-2 text-sm font-bold leading-5 text-(--cp-muted)">
          {formatElapsed(payload.elapsedMs)} · intensity {payload.intensity}/10
          {payload.stance ? ` · ${stanceLabel(payload.stance)}` : ""}
          {payload.started ? ` · ${payload.started}` : ""}
        </p>
      </div>

      <div className="grid gap-2 text-sm font-bold leading-5 text-(--cp-muted)">
        <p>
          <span className="text-(--cp-muted-soft)">Body · </span>
          {blend.body}
        </p>
        <p>
          <span className="text-(--cp-muted-soft)">Feeling · </span>
          {blend.feeling}
        </p>
        <p>
          <span className="text-(--cp-muted-soft)">Pull · </span>
          {blend.pull}
        </p>
      </div>

      <button type="button" className="reformed-log-button" onClick={onReset}>
        Log another
      </button>
    </div>
  );
}

function stanceLabel(id: StanceId): string {
  return stances.find((item) => item.id === id)?.label ?? id;
}

function StatusBar() {
  return (
    <div className="flex h-11 shrink-0 items-end justify-between px-6 pb-2 text-[0.78rem] font-extrabold text-(--cp-cream)">
      <span>Now</span>
      <div className="h-5 w-28 rounded-b-[1.1rem] bg-black" />
      <div className="flex items-center gap-1.5">
        <span className="h-2.5 w-4 rounded-sm border border-(--cp-cream)" />
        <span className="h-3 w-6 rounded-sm bg-(--cp-cream)" />
      </div>
    </div>
  );
}
