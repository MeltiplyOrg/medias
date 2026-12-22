import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";

const PAD = 10;
const OVERSAMPLE = 1.3;
const SETTLE_MS = 1500;
const COLORS = [
  ["colorA", "--shader-a"],
  ["colorB", "--shader-b"],
  ["colorC", "--shader-c"],
] as const;

const VERTEX = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const FRAGMENT = `
precision mediump float;
uniform vec2 resolution;
uniform vec2 size;
uniform float pad;
uniform float time;
uniform float energy;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;

float pill(vec2 p, vec2 extent) {
  vec2 q = vec2(max(abs(p.x) - (extent.x - extent.y), 0.0), p.y);
  return length(q) - extent.y;
}

vec3 palette(float t) {
  float s = fract(t) * 3.0;
  if (s < 1.0) return mix(colorA, colorB, s);
  if (s < 2.0) return mix(colorB, colorC, s - 1.0);
  return mix(colorC, colorA, s - 2.0);
}

void main() {
  vec2 p = (gl_FragCoord.xy / resolution - 0.5) * size;
  vec2 extent = size * 0.5 - pad;
  float angle = atan(p.y / extent.y, p.x / extent.x);
  float wave = sin(angle * 3.0 + time * 2.4) * 0.6 + sin(angle * 5.0 - time * 1.7) * 0.4;
  float d = pill(p, extent) - wave * (0.5 + energy * 1.3);
  float ring = 1.0 - smoothstep(0.6, 1.8 + energy, abs(d - 0.8));
  float glow = exp(-max(d, 0.0) / (2.2 + energy * 2.0)) * (0.35 + energy * 0.45);
  float alpha = max(ring, glow) * (1.0 - smoothstep(pad * 0.55, pad, pill(p, extent)));
  float shimmer = 0.85 + 0.15 * sin(angle * 2.0 - time * 3.0);
  vec3 color = palette(angle / 6.2831853 + time * 0.16) * shimmer;
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function createProgram(gl: WebGLRenderingContext) {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.trim().slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function paintOutline(canvas: HTMLCanvasElement, reducedMotion: boolean) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true });
  const program = gl && createProgram(gl);
  if (!gl || !program) return undefined;

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.useProgram(program);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const resolution = uniform("resolution");
  const size = uniform("size");
  const time = uniform("time");
  const energy = uniform("energy");
  const styles = getComputedStyle(canvas);
  for (const [name, token] of COLORS) {
    gl.uniform3f(uniform(name), ...rgb(styles.getPropertyValue(token)));
  }
  gl.uniform1f(uniform("pad"), PAD);

  let elapsed = 0;
  let level = 0;
  let previous = 0;
  let frame = 0;
  let width = 0;
  let height = 0;
  const draw = () => {
    if (!width || !height) return;
    const scale = window.devicePixelRatio * OVERSAMPLE;
    if (canvas.width !== Math.round(width * scale)) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(resolution, canvas.width, canvas.height);
    gl.uniform2f(size, width, height);
    gl.uniform1f(time, elapsed);
    gl.uniform1f(energy, level);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.dataset.painted = "";
  };
  const tick = (now: number) => {
    const delta = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
    previous = now;
    const target = Number(canvas.closest<HTMLElement>("[data-energy]")?.dataset.energy ?? 0);
    level += (target - level) * Math.min(delta * 8, 1);
    elapsed += delta * (1 + level * 1.8);
    draw();
    frame = requestAnimationFrame(tick);
  };

  const observer = new ResizeObserver(() => {
    width = canvas.offsetWidth;
    height = canvas.offsetHeight;
    draw();
  });
  observer.observe(canvas);
  if (!reducedMotion) frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  };
}

export function ShaderOutline({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotionPreference();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof WebGLRenderingContext === "undefined") return;
    let dispose: (() => void) | undefined;
    const timer = setTimeout(() => {
      dispose = paintOutline(canvas, reducedMotion);
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      dispose?.();
    };
  }, [reducedMotion]);

  return (
    <span className="relative flex">
      <span aria-hidden="true" className="pointer-events-none absolute -inset-2.5">
        <canvas
          ref={canvasRef}
          className="size-full opacity-0 transition-opacity duration-700 data-painted:opacity-100 motion-reduce:transition-none"
        />
      </span>
      <span className="relative flex">{children}</span>
    </span>
  );
}
