import React, { useEffect, useRef } from 'react';
import { useMotionValue, useSpring } from 'framer-motion';

interface AnimatedNumberProps {
  value: number;
  format: (val: number) => string;
  className?: string;
}

/**
 * Smooth interruptible spring number counter that updates DOM text directly
 * on animation frames for 60fps performance without React re-renders.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  format,
  className = '',
}) => {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;

  const motionVal = useMotionValue(Number.isFinite(value) ? value : 0);
  const spring = useSpring(motionVal, {
    stiffness: 180,
    damping: 26,
    mass: 0.8,
  });

  useEffect(() => {
    const safe = Number.isFinite(value) ? value : 0;
    motionVal.set(safe);
    if (spanRef.current) {
      spanRef.current.textContent = formatRef.current(spring.get());
    }
  }, [value, motionVal, spring]);

  useEffect(() => {
    if (spanRef.current) {
      spanRef.current.textContent = formatRef.current(spring.get());
    }
    const unsub = spring.on('change', (latest) => {
      if (spanRef.current) {
        spanRef.current.textContent = formatRef.current(latest);
      }
    });
    return () => unsub();
  }, [spring]);

  // Also refresh formatted text immediately when formatter (e.g. currency) changes
  useEffect(() => {
    if (spanRef.current) {
      spanRef.current.textContent = format(spring.get());
    }
  }, [format, spring]);

  return (
    <span ref={spanRef} className={className}>
      {format(Number.isFinite(value) ? value : 0)}
    </span>
  );
};
