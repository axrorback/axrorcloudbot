import { useId } from "react";

/** Repeats the reader's mark across a protected article, so a leaked screenshot names its source. */
export function Watermark({ text, opacity }: { text: string; opacity: number }) {
  const id = useId();
  const width = Math.max(260, text.length * 9);
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 z-10 size-full" style={{ opacity }}>
      <defs>
        <pattern id={id} width={width} height="170" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
          <text x="10" y="60" fill="currentColor" fontSize="15" fontFamily="sans-serif">
            {text}
          </text>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
