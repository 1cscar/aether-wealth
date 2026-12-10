import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RotateCcw, X } from 'lucide-react';
import { SPRING_SNAPPY } from './MotionPrimitives';

export interface UndoToastItem {
  id: string;
  label: string;
  onUndo: () => Promise<void> | void;
}

interface UndoToastProps {
  item: UndoToastItem | null;
  durationMs?: number;
  onDismiss: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({
  item,
  durationMs = 6000,
  onDismiss,
}) => {
  useEffect(() => {
    if (!item) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [item, durationMs, onDismiss]);

  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[65] pointer-events-none px-4 w-full max-w-md flex justify-center">
      <AnimatePresence mode="wait">
        {item && (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 28, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.94 }}
            transition={SPRING_SNAPPY}
            className="pointer-events-auto relative overflow-hidden surface-card-raised border border-hairline-strong shadow-2xl px-4 py-3 flex items-center justify-between gap-3 w-full"
          >
            <span className="text-[13px] text-ink truncate">{item.label}</span>

            <div className="flex items-center gap-1.5 shrink-0">
              <motion.button
                whileTap={{ scale: 0.92 }}
                transition={SPRING_SNAPPY}
                onClick={async () => {
                  await item.onUndo();
                  onDismiss();
                }}
                className="px-3 py-1 rounded-full bg-accent hover:bg-accent-hover text-white text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>復原</span>
              </motion.button>
              <button
                onClick={onDismiss}
                title="關閉"
                className="p-1 rounded-full text-ink-subtle hover:text-ink hover:bg-surface-3 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Animated countdown progress bar */}
            <motion.div
              key={`${item.id}-bar`}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: durationMs / 1000, ease: 'linear' }}
              style={{ transformOrigin: 'left' }}
              className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-accent"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
