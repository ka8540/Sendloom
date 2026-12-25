import React, { useId } from "react";

type SendloomLogoProps = {
  className?: string;
};

export function SendloomLogo({ className }: SendloomLogoProps) {
  return <SendloomMark idPrefix={useId()} className={className} />;
}

// Static exports use a stable prefix. Inline copies need unique gradient IDs.
export function SendloomMark({ idPrefix, className, size }: SendloomLogoProps & { idPrefix: string; size?: number }) {
  const gradientId = `${idPrefix}-gradient`;
  const glowId = `${idPrefix}-glow`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={className}
      role="img"
      aria-label="Sendloom"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={gradientId} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop stopColor="#23A774" />
          <stop offset="1" stopColor="#167C5A" />
        </linearGradient>
        <radialGradient id={glowId} cx="0" cy="0" r="1" gradientTransform="translate(16 14) rotate(42) scale(26 26)" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" stopOpacity="0.22" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect x="2" y="2" width="44" height="44" rx="16" fill={`url(#${gradientId})`} />
      <rect x="2" y="2" width="44" height="44" rx="16" fill={`url(#${glowId})`} />
      <g stroke="#fff" strokeWidth="2.15" strokeLinecap="round">
        <path opacity="0.4" d="M16.5 12v23.8M31.5 22.8v13" />
        <path opacity="0.52" d="M24 10.5v27" />
      </g>
      <path
        d="M24.5 14H17a5 5 0 0 0-5 5v10a5 5 0 0 0 5 5h13.5a5 5 0 0 0 5-5v-5.5L30 19.5 24.5 14Z"
        fill="#fff"
        opacity="0.1"
      />
      <g fill="none" stroke="white" strokeLinejoin="round" strokeLinecap="round" strokeWidth="2.55">
        <path d="M24.5 14H17a5 5 0 0 0-5 5v10a5 5 0 0 0 5 5h13.5a5 5 0 0 0 5-5v-5.5" />
        <path d="m12.9 16.8 9 7.4q1.95 1.56 3.75-.1L36.3 13m-7 .35 7-.35-.4 6.9" />
      </g>
    </svg>
  );
}
