import { prefersReducedMotion } from "@medias/ui/effects";

const vertex = `attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

const fragment = `precision mediump float;
uniform vec2 size;
uniform float time;
uniform float rib;
uniform vec3 pointer;
uniform vec3 blue;
uniform vec3 green;
uniform vec3 warm;
uniform vec3 paper;

float blob(vec2 at, vec2 centre, float radius) {
  vec2 d = (at - centre) / radius;
  return exp(-dot(d, d));
}

vec3 light(vec2 at) {
  float wide = size.x / size.y;
  float t = time * 0.22;
  vec3 tone = paper;
  tone = mix(tone, blue, 0.6 * blob(at, vec2(wide * (0.16 + 0.1 * sin(t)), 0.72 + 0.2 * cos(t * 1.3)), 0.52));
  tone = mix(tone, green, 0.52 * blob(at, vec2(wide * (0.86 + 0.09 * cos(t * 0.8)), 0.3 + 0.22 * sin(t * 1.1)), 0.48));
  tone = mix(tone, warm, 0.26 * blob(at, vec2(wide * (0.66 + 0.22 * sin(t * 0.6)), 1.02 + 0.08 * cos(t)), 0.34));
  tone = mix(tone, blue, 0.38 * blob(at, vec2(wide * (0.5 + 0.34 * cos(t * 0.45)), 0.02 + 0.14 * sin(t * 0.9)), 0.36));
  return mix(tone, blue, 0.4 * pointer.z * blob(at, pointer.xy / size.y, 0.2));
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float across = fract(pixel.x / rib) - 0.5;
  float bend = across * rib * 3.2 + sin(across * 6.2831853) * rib * 0.35;
  vec3 tone = light((pixel + vec2(bend, 0.0)) / size.y);
  float shine = exp(-pow((across + 0.3) * 9.0, 2.0));
  float shade = smoothstep(0.16, 0.5, across);
  tone = mix(tone, vec3(1.0), shine * 0.32);
  tone *= 1.0 - shade * 0.05;
  float grain = fract(sin(dot(pixel, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor = vec4(tone + grain * 0.012, 1.0);
}`;

function compile(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  return (name: string) => gl.getUniformLocation(program, name);
}

const channels = (color: string) => {
  const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map((part) => Number(part) / 255);
  return [r, g, b] as const;
};

function trackPointer(canvas: HTMLCanvasElement) {
  const target = { x: 0, y: 0, force: 0 };
  const eased = { x: 0, y: 0, force: 0 };
  const area = canvas.parentElement ?? canvas;
  area.addEventListener("pointermove", ({ clientX, clientY }) => {
    const box = canvas.getBoundingClientRect();
    Object.assign(target, { x: clientX - box.left, y: clientY - box.top, force: 1 });
    if (eased.force < 0.05) Object.assign(eased, { x: target.x, y: target.y });
  });
  area.addEventListener("pointerleave", () => (target.force = 0));
  return () => {
    eased.x += (target.x - eased.x) * 0.12;
    eased.y += (target.y - eased.y) * 0.12;
    eased.force += (target.force - eased.force) * 0.08;
    return eased;
  };
}

function mount(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { antialias: false, powerPreference: "low-power" });
  if (!gl) return;
  const uniform = compile(gl);
  if (!uniform) return;
  const still = prefersReducedMotion();
  const pointer = trackPointer(canvas);
  const at = {
    size: uniform("size"),
    time: uniform("time"),
    rib: uniform("rib"),
    pointer: uniform("pointer"),
  };
  const { color, accentColor, outlineColor, backgroundColor } = getComputedStyle(canvas);
  gl.uniform3f(uniform("blue"), ...channels(color));
  gl.uniform3f(uniform("green"), ...channels(accentColor));
  gl.uniform3f(uniform("warm"), ...channels(outlineColor));
  gl.uniform3f(uniform("paper"), ...channels(backgroundColor));
  let ratio = 1;
  let request = 0;
  let painted = 0;

  const draw = (now: number) => {
    const near = pointer();
    gl.uniform1f(at.time, still ? 12 : now / 1000);
    gl.uniform3f(at.pointer, near.x * ratio, near.y * ratio, still ? 0 : near.force);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now: number) => {
    request = requestAnimationFrame(loop);
    if (now - painted < 30) return;
    painted = now;
    draw(now);
  };
  new ResizeObserver(() => {
    ratio = Math.min(window.devicePixelRatio, 1.5);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.size, canvas.width, canvas.height);
    gl.uniform1f(at.rib, Math.max(22, Math.min(46, canvas.clientWidth / 34)) * ratio);
    draw(performance.now());
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(request);
    if (entry?.isIntersecting && !still) request = requestAnimationFrame(loop);
  }).observe(canvas);
}

document.querySelectorAll<HTMLCanvasElement>("canvas[data-shader]").forEach(mount);
