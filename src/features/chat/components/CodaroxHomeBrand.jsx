import { useEffect, useRef } from "react";

// Port of codarox.com/src/scripts/features/home-brand.ts.
// The SVG paths, entrance timing and pointer-distance interaction are
// intentionally preserved from the source project supplied by the owner.
const clamp01 = (value) => Math.min(1, Math.max(0, value));

function smoothstep(edgeStart, edgeEnd, value) {
  if (edgeStart === edgeEnd) return value >= edgeEnd ? 1 : 0;
  const normalized = clamp01((value - edgeStart) / (edgeEnd - edgeStart));
  return normalized * normalized * (3 - 2 * normalized);
}

function distanceToPath(path, pointerX, pointerY) {
  const matrix = path.getScreenCTM();
  if (!matrix) return Number.POSITIVE_INFINITY;

  const pathLength = path.getTotalLength();
  const sampleCount = 24;
  let nearest = Number.POSITIVE_INFINITY;

  for (let sample = 0; sample <= sampleCount; sample += 1) {
    const point = path
      .getPointAtLength((pathLength * sample) / sampleCount)
      .matrixTransform(matrix);
    nearest = Math.min(nearest, Math.hypot(pointerX - point.x, pointerY - point.y));
  }

  return nearest;
}

export function CodaroxHomeBrand() {
  const heroRef = useRef(null);
  const brandRef = useRef(null);

  useEffect(() => {
    const hero = heroRef.current;
    const brand = brandRef.current;
    const segments = Array.from(brand?.querySelectorAll("[data-home-brand-segment]") ?? []);
    if (!hero || !brand || segments.length !== 3) return undefined;

    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const states = segments.map((element) => ({ element, current: 0, target: 0 }));
    let interactionReady = reducedMotion.matches;
    let interactionActive = false;
    let eraseOrder = states.map((_, index) => index);
    let frame = 0;

    const setInteractiveState = () => {
      states.forEach(({ element }) => {
        // CSS animation-fill-mode: forwards otherwise wins over inline
        // strokeDashoffset, preventing the original pointer erasure logic.
        element.style.animation = "none";
        element.style.strokeDashoffset = "0";
      });
      interactionReady = true;
    };

    const handleSegmentEnd = (event) => {
      if (event.animationName !== "codaroxHomeBrandSegmentIn") return;
      completed += 1;
      if (completed === states.length) setInteractiveState();
    };

    let completed = 0;
    if (reducedMotion.matches) {
      setInteractiveState();
    } else {
      segments.forEach((segment) => segment.addEventListener("animationend", handleSegmentEnd));
    }

    const render = () => {
      let needsAnotherFrame = false;

      states.forEach((state) => {
        const difference = state.target - state.current;
        const damping = difference > 0 ? 0.16 : 0.095;
        state.current += difference * damping;

        if (Math.abs(difference) < 0.0008) {
          state.current = state.target;
        } else {
          needsAnotherFrame = true;
        }

        state.element.style.strokeDashoffset = clamp01(state.current).toFixed(4);
      });

      frame = needsAnotherFrame ? window.requestAnimationFrame(render) : 0;
    };

    const requestFrame = () => {
      if (reducedMotion.matches) {
        states.forEach((state) => {
          state.current = 0;
          state.target = 0;
          state.element.style.strokeDashoffset = "0";
        });
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
        return;
      }

      if (!frame) frame = window.requestAnimationFrame(render);
    };

    const restore = () => {
      interactionActive = false;
      states.forEach((state) => {
        state.target = 0;
      });
      requestFrame();
    };

    const update = (event) => {
      if (!finePointer.matches || reducedMotion.matches || !interactionReady) return;

      const rect = brand.getBoundingClientRect();
      const outerRadius = Math.max(rect.width * 0.76, 260);
      const innerRadius = Math.max(rect.width * 0.13, 46);
      const distances = states.map(({ element }) =>
        distanceToPath(element, event.clientX, event.clientY)
      );
      const nearestDistance = Math.min(...distances);

      if (!interactionActive && nearestDistance < outerRadius) {
        interactionActive = true;
        eraseOrder = distances
          .map((distance, index) => ({ distance, index }))
          .sort((first, second) => first.distance - second.distance)
          .map(({ index }) => index);
      }

      if (interactionActive && nearestDistance > outerRadius * 1.14) {
        restore();
        return;
      }

      if (!interactionActive) return;

      const proximity = clamp01(
        1 - (nearestDistance - innerRadius) / (outerRadius - innerRadius)
      );
      const stages = [
        [0.04, 0.44],
        [0.28, 0.7],
        [0.54, 0.94],
      ];

      eraseOrder.forEach((segmentIndex, orderIndex) => {
        const stage = stages[orderIndex];
        const state = states[segmentIndex];
        if (!stage || !state) return;
        state.target = smoothstep(stage[0], stage[1], proximity);
      });

      requestFrame();
    };

    const handleReducedMotionChange = (event) => {
      if (event.matches) {
        setInteractiveState();
        restore();
      }
    };

    hero.addEventListener("pointermove", update, { passive: true });
    hero.addEventListener("pointerleave", restore);
    finePointer.addEventListener("change", restore);
    reducedMotion.addEventListener("change", handleReducedMotionChange);

    return () => {
      hero.removeEventListener("pointermove", update);
      hero.removeEventListener("pointerleave", restore);
      finePointer.removeEventListener("change", restore);
      reducedMotion.removeEventListener("change", handleReducedMotionChange);
      segments.forEach((segment) => segment.removeEventListener("animationend", handleSegmentEnd));
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={heroRef} className="hero-compact codarox-home-brand-hero" aria-label="Codarox AI">
      <span ref={brandRef} className="codarox-home-brand-mark" aria-hidden="true">
        <svg
          className="codarox-home-brand-svg"
          viewBox="165 135 170 230"
          role="presentation"
          focusable="false"
        >
          <path
            className="codarox-home-brand-segment codarox-home-brand-segment--left"
            data-home-brand-segment
            pathLength="1"
            d="M 175 350 L 250 150"
          />
          <path
            className="codarox-home-brand-segment codarox-home-brand-segment--right"
            data-home-brand-segment
            pathLength="1"
            d="M 250 150 L 325 350"
          />
          <path
            className="codarox-home-brand-segment codarox-home-brand-segment--base"
            data-home-brand-segment
            pathLength="1"
            d="M 175 350 L 250 350"
          />
        </svg>
      </span>
    </div>
  );
}
