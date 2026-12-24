/**
 * ReplayScrubBar — pure UI on top of a useReplayClock instance.
 *
 * VIS-PIPELINE-DAG-1 Phase 3.
 *
 * Renders pause / play, speed selector (0.5× / 1× / 2×), and a seek slider
 * with elapsed/total time labels. All state lives in the clock — this
 * component is purely a controller surface.
 */

import { useCallback, useMemo } from 'react';
import { tokenColor } from '../core/themeColors';

const SPEEDS = [0.5, 1, 2];

// Seconds one arrow key press moves. Set here because with step="any" each browser picks its own (Firefox: a whole second).
const ARROW_STEP_SEC = 0.05;
const ARROW_DIRECTION = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };

function fmtSeconds(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '0:00';
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const totalSec = Math.floor(totalMs / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * @param {Object} props
 * @param {Object} props.clock - useReplayClock() return value.
 * @param {Object} [props.style]
 */
export default function ReplayScrubBar({ clock, style }) {
  const {
    now,
    paused,
    speed,
    firstTs,
    lastTs,
    durationSec,
    isReady,
    play,
    pause,
    setSpeed,
    seek,
  } = clock || {};

  const elapsedSec = useMemo(() => {
    if (!isReady || firstTs == null || now == null) return 0;
    const raw = Math.max(0, now - firstTs);
    // Clamp to durationSec — if playback ran past the final event, the label
    // would otherwise display elapsed > total. Slider already clamps via
    // value=Math.min(...); now the label matches.
    if (typeof durationSec === 'number' && durationSec > 0) {
      return Math.min(raw, durationSec);
    }
    return raw;
  }, [now, firstTs, isReady, durationSec]);

  // The one place that turns a slider value into a time. The end of the slider is the last event itself, not a sum that
  // may round to just before it.
  const seekTo = useCallback(
    (elapsed) => {
      if (!isReady || firstTs == null) return;
      seek(elapsed >= durationSec ? lastTs : firstTs + Math.max(0, elapsed));
    },
    [seek, firstTs, lastTs, durationSec, isReady],
  );

  const handleArrow = (e) => {
    const direction = ARROW_DIRECTION[e.key];
    if (!direction || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    seekTo(elapsedSec + direction * ARROW_STEP_SEC);
  };

  const togglePlay = useCallback(() => {
    if (paused) play();
    else pause();
  }, [paused, play, pause]);

  if (!clock) return null;

  return (
    <div
      data-testid="replay-scrub-bar"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '6px 10px',
        background: tokenColor('card', '#1f2937'),
        color: tokenColor('foreground', '#e5e7eb'),
        borderRadius: 6,
        fontSize: 13,
        ...style,
      }}
    >
      <button
        type="button"
        onClick={togglePlay}
        disabled={!isReady}
        aria-label={paused ? 'Play' : 'Pause'}
        style={{
          background: tokenColor('muted', '#374151'),
          color: tokenColor('foreground', '#e5e7eb'),
          border: 'none',
          padding: '4px 10px',
          borderRadius: 4,
          cursor: isReady ? 'pointer' : 'not-allowed',
          minWidth: 60,
        }}
      >
        {paused ? '▶ Play' : '⏸ Pause'}
      </button>

      <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: 80 }}>
        {fmtSeconds(elapsedSec)} / {fmtSeconds(durationSec)}
      </span>

      <input
        type="range"
        min={0}
        max={Math.max(0, durationSec)}
        step="any" // a fixed step cannot land on the end of a measured length
        value={Math.min(elapsedSec, durationSec)}
        onChange={(e) => seekTo(Number(e.target.value))}
        onKeyDown={handleArrow}
        disabled={!isReady || durationSec === 0}
        style={{ flex: 1, minWidth: 100 }}
        aria-label="Seek replay position"
        aria-valuetext={`${fmtSeconds(elapsedSec)} of ${fmtSeconds(durationSec)}`}
      />

      <span style={{ display: 'flex', gap: 4 }}>
        {SPEEDS.map((s) => (
          <button
            type="button"
            key={s}
            onClick={() => setSpeed(s)}
            style={{
              background: speed === s ? tokenColor('primary', '#0e7490') : tokenColor('muted', '#374151'),
              color: speed === s ? tokenColor('primary-foreground', '#ffffff') : tokenColor('foreground', '#e5e7eb'),
              border: 'none',
              padding: '4px 8px',
              borderRadius: 4,
              cursor: 'pointer',
              fontVariantNumeric: 'tabular-nums',
            }}
            aria-label={`${s}× speed`}
            aria-pressed={speed === s}
          >
            {s}×
          </button>
        ))}
      </span>
    </div>
  );
}

export { fmtSeconds };
