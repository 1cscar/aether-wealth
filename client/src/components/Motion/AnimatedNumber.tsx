import React, { useEffect, useRef } from 'react';
import { useMotionValue, useSpring } from 'framer-motion';

interface AnimatedNumberProps {
  value: number;
  format: (val: number) => string;
  className?: string;
}

/**
 * Smooth interruptible spring number counter that updates DOM text directly
 * on animation frames for 60fps performance without React re-renders,
 * and snaps cleanly when resuming from background/idle throttling.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  format,
  className = '',
}) => {
  const safeValue = Number.isFinite(value) ? value : 0;
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;
  const latestValueRef = useRef<number>(safeValue);
  latestValueRef.current = safeValue;

  const motionVal = useMotionValue(safeValue);
  const spring = useSpring(motionVal, {
    stiffness: 220,
    damping: 28,
    mass: 0.7,
    restDelta: 0.0005,
    restSpeed: 0.0005,
  });

  useEffect(() => {
    const safe = Number.isFinite(value) ? value : 0;
    latestValueRef.current = safe;
    if (typeof document !== 'undefined' && document.hidden) {
      motionVal.jump(safe);
      if (spanRef.current) {
        spanRef.current.textContent = formatRef.current(safe);
      }
      return;
    }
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

    const handleWakeAlign = () => {
      if (document.hidden) return;
      const target = latestValueRef.current;
      motionVal.jump(target);
      if (spanRef.current) {
        spanRef.current.textContent = formatRef.current(target);
      }
    };
    window.addEventListener('focus', handleWakeAlign);
    document.addEventListener('visibilitychange', handleWakeAlign);

    return () => {
      unsub();
      window.removeEventListener('focus', handleWakeAlign);
      document.removeEventListener('visibilitychange', handleWakeAlign);
    };
  }, [spring, motionVal]);

  // Also refresh formatted text immediately when formatter (e.g. currency / hideAmounts) changes
  useEffect(() => {
    if (spanRef.current) {
      spanRef.current.textContent = format(latestValueRef.current);
    }
  }, [format]);

  return (
    <span ref={spanRef} className={className}>
      {format(safeValue)}
    </span>
  );
};
