import { useState } from "react";

/** A photo that removes itself if it fails to load, so a dead link never leaves a broken box. */
export function Thumb({ src, className }: { src: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <img src={src} alt="" loading="lazy" className={`shrink-0 bg-amb-well object-cover ${className}`} onError={() => setFailed(true)} />;
}
