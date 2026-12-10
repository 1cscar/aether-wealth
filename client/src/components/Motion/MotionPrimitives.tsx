import React, { useRef, useState } from 'react';
import {
  AnimatePresence,
  HTMLMotionProps,
  motion,
  useMotionValue,
  useSpring,
} from 'framer-motion';

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 30,
  mass: 0.75,
};

export const SPRING_SMOOTH = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 30,
  mass: 0.85,
};

export const SPRING_SORT = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 34,
  mass: 0.85,
};

/**
 * Mouse Spotlight Card — tracks pointer position for a smooth radial sheen.
 */
interface SpotlightCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
}

export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  children,
  className = '',
  onMouseMove,
  onMouseLeave,
  ...rest
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
      el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
      el.style.setProperty('--spot-opacity', '1');
    }
    onMouseMove?.(e);
  };

  const handleLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (el) {
      el.style.setProperty('--spot-opacity', '0');
    }
    onMouseLeave?.(e);
  };

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`surface-card spotlight-card ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

/**
 * Tactile spring button press primitive.
 */
interface MotionButtonProps extends HTMLMotionProps<'button'> {
  children: React.ReactNode;
}

export const MotionButton: React.FC<MotionButtonProps> = ({
  children,
  className = '',
  ...rest
}) => (
  <motion.button
    whileTap={{ scale: 0.95 }}
    transition={SPRING_SNAPPY}
    className={className}
    {...rest}
  >
    {children}
  </motion.button>
);

/**
 * Magnetic Button — subtly tracks pointer inside bounds with interruptible spring physics + tactile press.
 */
interface MagneticButtonProps extends HTMLMotionProps<'button'> {
  children: React.ReactNode;
  strength?: number;
}

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  children,
  className = '',
  strength = 0.22,
  onMouseMove,
  onMouseLeave,
  ...rest
}) => {
  const ref = useRef<HTMLButtonElement | null>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 360, damping: 22, mass: 0.5 });
  const y = useSpring(rawY, { stiffness: 360, damping: 22, mass: 0.5 });

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = ref.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const dx = (e.clientX - (rect.left + rect.width / 2)) * strength;
      const dy = (e.clientY - (rect.top + rect.height / 2)) * strength;
      rawX.set(Math.max(-8, Math.min(8, dx)));
      rawY.set(Math.max(-6, Math.min(6, dy)));
    }
    onMouseMove?.(e);
  };

  const handleLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    rawX.set(0);
    rawY.set(0);
    onMouseLeave?.(e);
  };

  return (
    <motion.button
      ref={ref}
      style={{ x, y }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      whileTap={{ scale: 0.94 }}
      transition={SPRING_SNAPPY}
      className={className}
      {...rest}
    >
      {children}
    </motion.button>
  );
};

/**
 * Expanding Button — compact icon pill that smoothly expands to show its label on hover/focus or when pinned.
 */
interface ExpandingButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  icon: React.ReactNode;
  label: string;
  alwaysExpanded?: boolean;
}

export const ExpandingButton: React.FC<ExpandingButtonProps> = ({
  icon,
  label,
  alwaysExpanded = false,
  className = '',
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  ...rest
}) => {
  const [hovered, setHovered] = useState(false);
  const open = alwaysExpanded || hovered;

  return (
    <motion.button
      layout
      whileTap={{ scale: 0.95 }}
      transition={SPRING_SNAPPY}
      onMouseEnter={(e) => {
        setHovered(true);
        onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setHovered(false);
        onMouseLeave?.(e);
      }}
      onFocus={(e) => {
        setHovered(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setHovered(false);
        onBlur?.(e);
      }}
      className={`inline-flex items-center overflow-hidden ${className}`}
      {...rest}
    >
      <span className="shrink-0 flex items-center justify-center">{icon}</span>
      <motion.span
        initial={false}
        animate={{
          maxWidth: open ? 120 : 0,
          opacity: open ? 1 : 0,
          marginLeft: open ? 6 : 0,
        }}
        transition={SPRING_SNAPPY}
        className="overflow-hidden whitespace-nowrap inline-block"
      >
        {label}
      </motion.span>
    </motion.button>
  );
};

/**
 * Icon Morphing wrapper — interruptible spring rotate + scale + fade morph when iconKey changes.
 */
interface MorphIconProps {
  iconKey: string;
  children: React.ReactNode;
  className?: string;
}

export const MorphIcon: React.FC<MorphIconProps> = ({ iconKey, children, className = '' }) => (
  <span className={`inline-flex items-center justify-center relative ${className}`}>
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={iconKey}
        initial={{ opacity: 0, scale: 0.55, rotate: -75 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        exit={{ opacity: 0, scale: 0.55, rotate: 75 }}
        transition={{ type: 'spring', stiffness: 520, damping: 28, mass: 0.6 }}
        className="inline-flex items-center justify-center"
      >
        {children}
      </motion.span>
    </AnimatePresence>
  </span>
);
