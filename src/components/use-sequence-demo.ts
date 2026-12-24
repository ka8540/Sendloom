"use client";

import { useEffect, useRef, useState } from "react";
import { duration, playbackProgress, sequenceFrame, stops } from "./sequence-motion";

type Command = "play" | "pause" | number;
type Playback = "Play demo" | "Pause" | "Resume";

export function useSequenceDemo() {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const command = useRef<(action: Command) => void>(() => {});
  const [active, setActive] = useState(0);
  const [playback, setPlayback] = useState<Playback>("Play demo");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const root = track.current!;
    const panel = stage.current!;
    const motion = window.matchMedia(
      "(prefers-reduced-motion: no-preference) and (min-height: 660px) and (min-width: 350px)"
    );
    let current = 0;
    let frame = 0;
    let settle = 0;
    let elapsed = 0;
    let lastY = window.scrollY;
    let lastProgress = -1;
    let scrub = 0;
    let previousTime = 0;
    let goal = 0;

    // Ease wheel and trackpad jumps without adding latency to playback.
    function follow(now: number) {
      const dt = previousTime ? Math.min(66, now - previousTime) : 16;
      const delta = goal - lastProgress;
      const finished = Math.abs(delta) < 0.00007;
      paint(finished ? goal : lastProgress + delta * (1 - Math.exp(-dt / 77)));
      previousTime = finished ? 0 : now;
      scrub = finished ? 0 : requestAnimationFrame(follow);
    }

    // All three layers share one timeline. Only step changes re-render React.
    function paint(progress: number) {
      if (lastProgress === progress) return;
      lastProgress = progress;
      const { position, step, left, hop, tilt, scale, bubble } = sequenceFrame(progress);
      const style = panel.style;
      style.setProperty("--position", String(position));
      style.setProperty("--scale", String(scale));
      style.setProperty("--guide", `translate3d(${left}%,${hop}%,0) rotate(${tilt}deg)`);
      style.setProperty("--bubble", String(bubble));
      style.setProperty("--progress", String(progress));
      if (current !== step) {
        current = step;
        const focused = document.activeElement;
        if (
          focused instanceof HTMLElement &&
          focused.closest("[data-demo-step]") &&
          panel.contains(focused)
        ) {
          panel.querySelectorAll<HTMLButtonElement>("[data-jump]")[step].focus({ preventScroll: true });
        }
        setActive(step);
      }
    }

    function stop(pause = false) {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      settle = 0;
      cancelAnimationFrame(scrub);
      scrub = 0;
      previousTime = 0;
      frame = 0;
      if (!pause) elapsed = 0;
      setPlayback(elapsed ? "Resume" : "Play demo");
    }

    function bounds() {
      const rect = root.getBoundingClientRect();
      return { top: rect.top + window.scrollY, travel: Math.max(1, rect.height - panel.offsetHeight) };
    }

    function sync() {
      if (!motion.matches || frame) return;
      const { top, travel } = bounds();
      const progress = Math.min(1, Math.max(0, (window.scrollY - top) / travel));
      const forward = window.scrollY > lastY;
      lastY = window.scrollY;
      clearTimeout(settle);
      settle = 0;
      goal = progress;
      if (lastProgress < 0 || progress === 0 || progress === 1) {
        paint(progress);
      } else if (!scrub && lastProgress !== goal) {
        scrub = requestAnimationFrame(follow);
      }
      // Finish a partial page turn locally. Never pull the page away from
      // another section, change history or intercept a visitor's scroll.
      const position = sequenceFrame(progress).position;
      if (!Number.isInteger(position) && !elapsed) {
        settle = window.setTimeout(() => {
          go(forward ? Math.ceil(position) : Math.floor(position));
        }, 470);
      }
    }

    function go(action: Command) {
      if (action === "pause") return stop(true);
      stop(action === "play");
      if (!motion.matches) {
        if (typeof action === "number") paint(stops[action]);
        return;
      }
      const { top, travel } = bounds();
      const from = lastProgress;
      const start = performance.now() - elapsed;
      const target = typeof action === "number" ? stops[action] : 0;
      const length = action === "play" ? duration : Math.abs(from - target) > 0.69 ? 2200 : 1150;
      if (action === "play") setPlayback("Pause");
      function tick(now: number) {
        const time = Math.max(0, now - start);
        if (action === "play") elapsed = time;
        const progress =
          action === "play" ? playbackProgress(time) : from + (target - from) * Math.min(1, time / length);
        window.scrollTo({ top: top + progress * travel, behavior: "instant" });
        paint(progress);
        lastY = window.scrollY;
        if (time < length) frame = requestAnimationFrame(tick);
        else stop();
      }
      frame = requestAnimationFrame(tick);
    }
    command.current = go;

    function interrupt() {
      if (frame || elapsed || settle) {
        stop();
      }
    }
    function key(event: KeyboardEvent) {
      if (
        ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", "Escape", "Tab"].includes(event.key) ||
        (event.key === " " && !(event.target instanceof HTMLButtonElement))
      )
        interrupt();
    }
    function pointer(event: Event) {
      if (!(event.target instanceof Element && event.target.closest("[data-play]"))) interrupt();
    }
    function configure() {
      stop();
      root.dataset.mode = motion.matches ? "scroll" : "manual";
      if (motion.matches) sync();
      else paint(stops[current]);
    }
    setReady(true);
    configure();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("wheel", interrupt, { passive: true });
    window.addEventListener("pointerdown", pointer);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", configure);
    motion.addEventListener("change", configure);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(scrub);
      clearTimeout(settle);
      window.removeEventListener("scroll", sync);
      window.removeEventListener("wheel", interrupt);
      window.removeEventListener("pointerdown", pointer);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", configure);
      motion.removeEventListener("change", configure);
    };
  }, []);

  return { track, stage, active, playback, ready, go: (action: Command) => command.current(action) };
}
