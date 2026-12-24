const clamp = (x: number) => Math.max(0, Math.min(1, x));

function ease(start: number, end: number, progress: number) {
  const t = clamp((progress - start) / (end - start));
  return t * t * (3 - 2 * t);
}

export const stops = [0, 0.494, 1];
export const duration = 10_100;

export function playbackProgress(ms: number) {
  return stops[1] * ease(1600, 4450, ms) + (1 - stops[1]) * ease(6350, 9250, ms);
}

// Hold each page long enough to read it before turning to the next.
export function sequenceFrame(progress: number) {
  const position = ease(0.095, 0.399, progress) + ease(0.584, 0.888, progress);
  const step = Math.round(position);
  const returning = position > 1;
  const turn = returning ? position - 1 : position;
  const arc = Math.sin(turn * Math.PI);
  const slide = ease(0.04, 0.96, returning ? 1 - turn : turn);
  // The guide's face sits 35% farther right in the envelope illustration.
  // Align the drawings as the card turns edge-on and the pose changes.
  const left = 145 - 149 * slide + 35 * (slide - (step === 1 ? 1 : 0));
  const hop = arc * arc * 2.5 + Math.sin(turn * 5 * Math.PI) * arc * 1.6;
  return {
    position,
    step,
    left,
    hop,
    tilt: (returning ? 1 : -1) * arc * 4.5,
    scale: 1 - 0.05 * arc,
    bubble: ease(0.76, 1, Math.abs(1 - 2 * turn))
  };
}
