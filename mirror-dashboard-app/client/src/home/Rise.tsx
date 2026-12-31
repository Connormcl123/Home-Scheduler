import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";

let played = false;

/** True only for the first time Home opens after a page load, and never when the device asks for less motion. */
export function useFirstEntrance(): boolean {
  const [first] = useState(() => !played && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => { played = true; }, []);
  return first;
}

/** Home's one entrance: a short rise, staggered by position. Transform and opacity only, so the Pi composites it. */
export function Rise({ step, className, children }: { step: number; className?: string; children: ReactNode }) {
  const first = useFirstEntrance();
  return (
    <motion.div
      className={className}
      initial={first ? { opacity: 0, y: 18 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.72, ease: [0.2, 0.7, 0.2, 1], delay: step * 0.08 }}
    >
      {children}
    </motion.div>
  );
}
