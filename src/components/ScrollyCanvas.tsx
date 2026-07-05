"use client";

import { useEffect, useRef, useState, RefObject, useCallback } from "react";
import { useScroll, useMotionValueEvent, useSpring, AnimatePresence, motion } from "framer-motion";

const FRAME_COUNT = 192;

const currentFrame = (index: number) =>
  `/sequence/frame_${index.toString().padStart(3, "0")}_delay-0.041s.png`;

export default function ScrollyCanvas({
  containerRef,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 400,
    damping: 90,
  });

  const [images, setImages] = useState<HTMLImageElement[]>([]);
  const [loadedStatus, setLoadedStatus] = useState<boolean[]>(new Array(FRAME_COUNT).fill(false));
  const [phase1Complete, setPhase1Complete] = useState(false);

  // Progressive loading setup
  useEffect(() => {
    const allImages = Array.from({ length: FRAME_COUNT }, () => new Image());
    setImages(allImages);

    // Phase 1 (Interactive priority - 49 frames): Start and end frames + every 4th frame
    const p1: number[] = [0, FRAME_COUNT - 1];
    // Phase 2 (Medium priority - 48 frames): Every 2nd frame that is not in Phase 1
    const p2: number[] = [];
    // Phase 3 (Background priority - 95 frames): All remaining odd frames
    const p3: number[] = [];

    for (let i = 1; i < FRAME_COUNT - 1; i++) {
      if (i % 4 === 0) {
        p1.push(i);
      } else if (i % 2 === 0) {
        p2.push(i);
      } else {
        p3.push(i);
      }
    }

    let isMounted = true;

    const loadBatch = async (indices: number[], onProgress: (index: number) => void) => {
      const promises = indices.map(index => {
        return new Promise<void>((resolve) => {
          const img = allImages[index];
          img.src = currentFrame(index);
          img.onload = () => {
            if (isMounted) {
              onProgress(index);
            }
            resolve();
          };
          img.onerror = () => {
            resolve(); // Don't block loading queue on individual error
          };
        });
      });
      await Promise.all(promises);
    };

    const loadAll = async () => {
      // Phase 1: High priority (loads first to enable interactivity quickly)
      await loadBatch(p1, (index) => {
        setLoadedStatus(prev => {
          const next = [...prev];
          next[index] = true;
          return next;
        });
      });

      if (isMounted) {
        setPhase1Complete(true);
      }

      // Phase 2: Medium priority (background loading starts after Phase 1)
      await loadBatch(p2, (index) => {
        setLoadedStatus(prev => {
          const next = [...prev];
          next[index] = true;
          return next;
        });
      });

      // Phase 3: Background low priority (loads remaining frames)
      await loadBatch(p3, (index) => {
        setLoadedStatus(prev => {
          const next = [...prev];
          next[index] = true;
          return next;
        });
      });
    };

    loadAll();

    return () => {
      isMounted = false;
    };
  }, []);

  const drawImage = useCallback((index: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    // Search outwards from target index to find the closest loaded image
    let img: HTMLImageElement | null = null;
    let offset = 0;
    while (index - offset >= 0 || index + offset < FRAME_COUNT) {
      const lower = index - offset;
      if (lower >= 0 && images[lower] && loadedStatus[lower]) {
        img = images[lower];
        break;
      }
      const higher = index + offset;
      if (higher < FRAME_COUNT && images[higher] && loadedStatus[higher]) {
        img = images[higher];
        break;
      }
      offset++;
    }

    if (!img) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const isMobile = window.innerWidth < 768;

    const scaleByWidth = canvas.width / img.width;
    const scaleByHeight = canvas.height / img.height;

    // Cover logic
    let scale = Math.max(scaleByWidth, scaleByHeight);

    if (isMobile) {
      // Zoom out on mobile to prevent cropping of dancer's movements
      scale *= 0.65;
    } else {
      // Slight desktop zoom to crop out edge watermarks
      scale *= 1.1;
    }

    const drawWidth = img.width * scale;
    const drawHeight = img.height * scale;

    const offsetX = (canvas.width - drawWidth) / 2;
    const offsetY = (canvas.height - drawHeight) / 2;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
  }, [images, loadedStatus]);

  // Redraw canvas on resize, load status changes, or when scroll progress updates
  useEffect(() => {
    if (images.length > 0) {
      const currentIdx = Math.round(smoothProgress.get() * (FRAME_COUNT - 1));
      drawImage(currentIdx);
    }

    const handleResize = () => {
      const canvas = canvasRef.current;
      if (canvas && images.length > 0) {
        const currentIdx = Math.round(smoothProgress.get() * (FRAME_COUNT - 1));
        drawImage(currentIdx);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [drawImage, images, smoothProgress]);

  useMotionValueEvent(smoothProgress, "change", (latest) => {
    const maxFrameIndex = FRAME_COUNT - 1;
    const frameIndex = Math.min(
      maxFrameIndex,
      Math.max(0, Math.floor(latest * maxFrameIndex))
    );
    requestAnimationFrame(() => drawImage(frameIndex));
  });

  // Calculate percentage of Phase 1 loaded
  const p1Count = 49;
  const loadedP1Count = loadedStatus.filter((val, idx) => {
    if (idx === 0 || idx === FRAME_COUNT - 1) return val;
    return idx % 4 === 0 && val;
  }).length;
  const progressPercentage = Math.min(100, Math.round((loadedP1Count / p1Count) * 100));

  return (
    <div className="absolute inset-0 z-0">
      <div className="sticky top-0 h-screen w-full overflow-hidden bg-[#121212]">
        <AnimatePresence>
          {!phase1Complete && (
            <motion.div
              initial={{ opacity: 1 }}
              exit={{
                opacity: 0,
                scale: 1.05,
                transition: { duration: 0.8, ease: [0.43, 0.13, 0.23, 0.96] }
              }}
              className="absolute inset-0 flex flex-col items-center justify-center z-50 bg-[#121212]"
            >
              <div className="flex flex-col items-center gap-6">
                {/* Visual Accent */}
                <motion.div
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.8, ease: "easeOut" }}
                  className="text-white/70 text-xs font-semibold tracking-[0.3em] uppercase"
                >
                  Dhruval Solanki
                </motion.div>

                {/* Animated progress circle track */}
                <div className="relative flex items-center justify-center w-24 h-24">
                  <motion.div
                    className="absolute inset-0 rounded-full border border-white/5"
                    animate={{ scale: [1, 1.2, 1], opacity: [0.1, 0.3, 0.1] }}
                    transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
                  />
                  <motion.div
                    className="absolute inset-2 rounded-full border border-orange-500/20 border-t-orange-500"
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                  />
                  {/* Glowing numeric indicator */}
                  <div className="text-white text-2xl font-light tracking-wider tabular-nums">
                    {progressPercentage}%
                  </div>
                </div>

                {/* Progress bar and text */}
                <div className="flex flex-col items-center gap-2">
                  <div className="w-48 h-[2px] bg-white/10 rounded-full overflow-hidden relative">
                    <motion.div
                      className="absolute left-0 top-0 h-full bg-linear-to-r from-amber-500 to-orange-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]"
                      animate={{ width: `${progressPercentage}%` }}
                      transition={{ duration: 0.1 }}
                    />
                  </div>
                  <motion.span
                    className="text-white/40 text-[10px] tracking-[0.2em] uppercase font-light mt-1"
                    animate={{ opacity: [0.4, 0.8, 0.4] }}
                    transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                  >
                    Initializing Experience
                  </motion.span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <canvas className="w-full h-full object-cover" ref={canvasRef} />
      </div>
    </div>
  );
}

