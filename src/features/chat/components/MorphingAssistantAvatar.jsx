import { useEffect, useRef } from "react";
import { Logo } from "../../../components/ui/Logo.jsx";

// Codarox Morph Signature: one set of corresponding strokes, three silhouettes.
// Only the currently generating assistant message mounts a canvas.
const point = (x, y) => ({ x, y });
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

function line(from, to, count) {
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    return point(lerp(from.x, to.x, t), lerp(from.y, to.y, t));
  });
}

function arc(cx, cy, radius, from, to, count) {
  return Array.from({ length: count }, (_, i) => {
    const angle = lerp(from, to, i / (count - 1));
    return point(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  });
}

function cubic(a, b, c, d, t) {
  const u = 1 - t;
  return point(
    u ** 3 * a.x + 3 * u ** 2 * t * b.x + 3 * u * t ** 2 * c.x + t ** 3 * d.x,
    u ** 3 * a.y + 3 * u ** 2 * t * b.y + 3 * u * t ** 2 * c.y + t ** 3 * d.y,
  );
}

function bezierPath(segments) {
  return segments.flatMap(([a, b, c, d], index) =>
    Array.from({ length: index ? 20 : 21 }, (_, i) =>
      cubic(a, b, c, d, (i + (index ? 1 : 0)) / 20),
    ),
  );
}

function resample(points, count) {
  const distances = [0];
  for (let i = 1; i < points.length; i += 1) {
    distances.push(
      distances[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y),
    );
  }
  const total = distances[distances.length - 1];
  return Array.from({ length: count }, (_, i) => {
    const distance = (i / (count - 1)) * total;
    let low = 0;
    let high = distances.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (distances[mid] < distance) low = mid;
      else high = mid;
    }
    const span = distances[high] - distances[low];
    const t = span ? (distance - distances[low]) / span : 0;
    return point(
      lerp(points[low].x, points[high].x, t),
      lerp(points[low].y, points[high].y, t),
    );
  });
}

const MAIN_POINTS = 110;
const DETAIL_POINTS = 36;
const CODAROX = {
  main: resample([point(-12, 11.8), point(0, -13), point(12, 11.8)], MAIN_POINTS),
  base: line(point(-12, 11.8), point(0, 11.8), DETAIL_POINTS),
  appendage: line(point(0, -13), point(0, -13), DETAIL_POINTS),
  appendageAlpha: 0,
  eyesAlpha: 0,
  mouthAlpha: 0,
  gleamAlpha: 0,
};
const ROBOT = {
  main: resample(bezierPath([
    [point(-11, 10.5), point(-11, 6.4), point(-11, -4.9), point(-11, -6.7)],
    [point(-11, -6.7), point(-11, -9.1), point(-9.4, -9.3), point(-7.4, -9.3)],
    [point(-7.4, -9.3), point(-3, -9.3), point(3, -9.3), point(7.4, -9.3)],
    [point(7.4, -9.3), point(9.4, -9.3), point(11, -9.1), point(11, -6.7)],
    [point(11, -6.7), point(11, -4.9), point(11, 6.4), point(11, 10.5)],
  ]), MAIN_POINTS),
  base: line(point(-11, 10.5), point(11, 10.5), DETAIL_POINTS),
  appendage: line(point(0, -9.3), point(0, -14.2), DETAIL_POINTS),
  appendageAlpha: 1,
  eyesAlpha: 1,
  mouthAlpha: 1,
  gleamAlpha: 0,
};
const SEARCH = {
  main: arc(-2.5, -2.5, 11.5, 0.75 * Math.PI, 2.25 * Math.PI, MAIN_POINTS),
  base: arc(-2.5, -2.5, 11.5, 0.75 * Math.PI, 0.25 * Math.PI, DETAIL_POINTS),
  appendage: line(point(5.6, 5.6), point(15.4, 15.4), DETAIL_POINTS),
  appendageAlpha: 1,
  eyesAlpha: 0,
  mouthAlpha: 0,
  gleamAlpha: 1,
};
const SHAPES = [CODAROX, ROBOT, SEARCH];

function interpolatePose(from, to, t) {
  const blend = (pointsA, pointsB) =>
    pointsA.map((p, index) => point(
      lerp(p.x, pointsB[index].x, t),
      lerp(p.y, pointsB[index].y, t),
    ));
  return {
    main: blend(from.main, to.main),
    base: blend(from.base, to.base),
    appendage: blend(from.appendage, to.appendage),
    appendageAlpha: lerp(from.appendageAlpha, to.appendageAlpha, t),
    eyesAlpha: lerp(from.eyesAlpha, to.eyesAlpha, t),
    mouthAlpha: lerp(from.mouthAlpha, to.mouthAlpha, t),
    gleamAlpha: lerp(from.gleamAlpha, to.gleamAlpha, t),
  };
}

class AvatarMotion {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: true });
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.phase = "thinking";
    this.startedAt = performance.now();
    this.returnStartedAt = 0;
    this.returnFrom = CODAROX;
    this.frameId = 0;
    this.inViewport = true;
    this.lastPose = CODAROX;

    this.resize();
    this.resizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => this.resize())
      : null;
    this.resizeObserver?.observe(canvas);
    this.intersectionObserver = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => {
        this.inViewport = entry.isIntersecting;
        if (this.inViewport) this.start();
        else this.stop();
      })
      : null;
    this.intersectionObserver?.observe(canvas);
    this.onVisibilityChange = () => {
      if (document.hidden) this.stop();
      else this.start();
    };
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.start();
  }

  resize() {
    if (!this.ctx) return;
    const cssSize = this.canvas.getBoundingClientRect().width || 24;
    const pixels = Math.round(cssSize * Math.min(window.devicePixelRatio || 1, 3));
    this.canvas.width = pixels;
    this.canvas.height = pixels;
    this.ctx.setTransform(pixels / 64, 0, 0, pixels / 64, 0, 0);
    this.paint(this.lastPose, performance.now());
  }

  thinkingPose(now) {
    const hold = 720;
    const morph = 820;
    const step = hold + morph;
    const position = Math.max(0, now - this.startedAt) % (step * SHAPES.length);
    const index = Math.floor(position / step);
    const t = smooth((position % step - hold) / morph);
    return interpolatePose(SHAPES[index], SHAPES[(index + 1) % SHAPES.length], t);
  }

  pose(now) {
    if (this.reducedMotion) return CODAROX;
    if (this.phase === "thinking") return this.thinkingPose(now);
    return interpolatePose(this.returnFrom, CODAROX, smooth((now - this.returnStartedAt) / 560));
  }

  setPhase(phase) {
    if (phase === this.phase) return;
    const now = performance.now();
    if (phase === "streaming") {
      this.returnFrom = this.pose(now);
      this.returnStartedAt = now;
    } else {
      this.startedAt = now;
    }
    this.phase = phase;
    this.start();
  }

  start() {
    if (this.frameId || !this.ctx || this.reducedMotion || document.hidden || !this.inViewport) return;
    if (this.phase === "streaming" && performance.now() - this.returnStartedAt >= 560) {
      this.lastPose = CODAROX;
      this.paint(CODAROX, performance.now());
      return;
    }
    this.frameId = window.requestAnimationFrame(this.frame);
  }

  stop() {
    if (this.frameId) window.cancelAnimationFrame(this.frameId);
    this.frameId = 0;
  }

  frame = (now) => {
    this.frameId = 0;
    this.lastPose = this.pose(now);
    this.paint(this.lastPose, now);
    this.start();
  };

  stroke(points, width, alpha, color) {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
    ctx.restore();
  }

  paint(pose, now) {
    const ctx = this.ctx;
    if (!ctx) return;
    const color = getComputedStyle(this.canvas).color;
    ctx.clearRect(0, 0, 64, 64);
    ctx.save();
    ctx.translate(32, 32);
    ctx.scale(1.6, 1.6);
    this.stroke(pose.main, 2.15, 1, color);
    this.stroke(pose.base, 2.15, 1, color);
    this.stroke(pose.appendage, 2.15, pose.appendageAlpha, color);
    if (pose.eyesAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = pose.eyesAlpha;
      ctx.fillStyle = color;
      for (const x of [-4.3, 4.3]) {
        ctx.beginPath();
        ctx.arc(x, -0.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (pose.mouthAlpha > 0) {
      this.stroke([point(-3.2, 5), point(0, 5.4), point(3.2, 5)], 1.2, pose.mouthAlpha, color);
    }
    if (pose.gleamAlpha > 0) {
      this.stroke([point(-9, -7), point(-7.1, -9)], 1.25, pose.gleamAlpha * 0.78, color);
    }
    if (this.phase === "thinking" && !this.reducedMotion) {
      const index = Math.floor(((now - this.startedAt) % 2900) / 2900 * (pose.main.length - 1));
      const highlight = pose.main.slice(Math.max(0, index - 5), Math.min(pose.main.length, index + 3));
      if (highlight.length > 1) this.stroke(highlight, 2.5, 0.5, color);
    }
    ctx.restore();
  }

  destroy() {
    this.stop();
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
  }
}

export function MorphingAssistantAvatar({ phase }) {
  const canvasRef = useRef(null);
  const motionRef = useRef(null);
  const active = phase === "thinking" || phase === "streaming";

  useEffect(() => {
    if (!active || !canvasRef.current) return undefined;
    const motion = new AvatarMotion(canvasRef.current);
    motionRef.current = motion;
    return () => {
      motion.destroy();
      motionRef.current = null;
    };
  }, [active]);

  useEffect(() => {
    motionRef.current?.setPhase(phase);
  }, [phase]);

  return active ? (
    <canvas ref={canvasRef} className="assistant-avatar-morph" aria-hidden="true" />
  ) : (
    <Logo size={24} />
  );
}
