import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LandingSequences } from "./landing-sequences";
import { duration, playbackProgress, sequenceFrame, stops } from "./sequence-motion";

describe("guided Sequences chapter", () => {
  it("serves all the copy without JavaScript and uses only the three approved local poses", () => {
    const html = renderToStaticMarkup(createElement(LandingSequences));
    for (const phrase of ["Make it personal.", "own inbox.", "your schedule.", "{{first_name}}"]) {
      expect(html).toContain(phrase);
    }
    const poses = [...html.matchAll(/<img [^>]*src="(\/img\/sequences\/[^"]+)"/g)].map((match) => match[1]);
    expect(poses).toEqual([
      "/img/sequences/point.webp",
      "/img/sequences/envelope.webp",
      "/img/sequences/clock.webp"
    ]);
    for (const path of poses) expect(readFileSync("public" + path).toString("ascii", 8, 12)).toBe("WEBP");
    expect(html).not.toMatch(/<article[^>]*inert/);
  });

  it("moves right to left and back, with each card face-on at its stop", () => {
    const frames = stops.map(sequenceFrame);
    expect(frames.map((f) => f.left)).toEqual([145, -4, 145]);
    expect(frames.map((f) => f.position)).toEqual([0, 1, 2]);
    expect(frames.every((f) => f.scale === 1 && f.bubble === 1)).toBe(true);
  });

  it("keeps the guide's face aligned and hides the caption while swapping drawings", () => {
    for (const middle of [0.247, 0.736]) {
      const before = sequenceFrame(middle - 0.00001);
      const after = sequenceFrame(middle + 0.00001);
      const center = (frame: typeof before) => frame.left + (frame.step === 1 ? 35 : 0);
      expect(after.step).toBe(before.step + 1);
      expect(Math.abs(center(after) - center(before))).toBeLessThan(0.1);
      expect(before.bubble + after.bubble).toBe(0);
    }
  });

  it("holds all three readable steps during playback and never moves backward", () => {
    expect([1000, 5000, duration].map(playbackProgress)).toEqual(stops);
    let previous = 0;
    for (let t = 0; t <= duration; t += 50) {
      const { position, step } = sequenceFrame(playbackProgress(t));
      expect(position).toBeGreaterThanOrEqual(previous);
      expect(Math.abs(step - position)).toBeLessThanOrEqual(0.5);
      previous = position;
    }
  });
});
