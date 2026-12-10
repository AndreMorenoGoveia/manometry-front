import { useEffect, useRef } from "react";

/**
 * The ambient background: a slow, synthetic pressure topography.
 *
 * It is the same picture the model reads, drawn as atmosphere rather than as a
 * chart: a peristaltic front descending through the oesophageal body, a
 * standing high-pressure band where the junction sits, and a soft bloom that
 * follows the pointer. `accent` tints the warm end of the ramp, so once a study
 * has been classified the whole page settles into that diagnosis's colour.
 *
 * Everything is one fragment shader over a full-screen triangle: no geometry, no
 * texture uploads, one draw call per frame. If WebGL is missing or the context
 * is lost, the element simply stays transparent and the CSS gradient behind it
 * carries the page.
 */

const VERTEX = `
attribute vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT = `
precision highp float;

uniform vec2  uResolution;
uniform float uTime;
uniform vec2  uPointer;     // 0..1, smoothed
uniform float uPointerGlow; // 0..1
uniform vec3  uAccent;
uniform float uIntensity;
uniform float uPattern;      // a fixed pattern (0..1 pick) for previews, random when < 0
uniform vec4  uClicks[4];    // x, y (0..1), seconds pressed (unused when < 0), seconds since release (< 0 while held)

// -- value noise + fbm ------------------------------------------------------

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}

float hash1(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i).x;
  float b = hash2(i + vec2(1.0, 0.0)).x;
  float c = hash2(i + vec2(0.0, 1.0)).x;
  float d = hash2(i + vec2(1.0, 1.0)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float total = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 3; octave++) {
    total += amplitude * noise(p);
    p *= 2.03;
    amplitude *= 0.5;
  }
  return total;
}

// The warp only needs a low-frequency displacement; two octaves are enough and
// the field is sampled three times per pixel, so this is where the cost is.
float fbm2(vec2 p) {
  return 0.5 * noise(p) + 0.25 * noise(p * 2.03);
}

// -- colour ramp ------------------------------------------------------------

vec3 ramp(float t, vec3 accent) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.925, 0.957, 0.976);   // clinical paper, faintly blue
  vec3 c1 = vec3(0.835, 0.910, 0.953);   // pale blue
  vec3 c2 = vec3(0.643, 0.808, 0.914);   // soft blue
  vec3 c3 = vec3(0.290, 0.612, 0.812);   // blue
  vec3 c4 = accent;                      // diagnosis tint
  vec3 c5 = vec3(0.976, 0.651, 0.290);   // amber
  vec3 c6 = vec3(0.925, 0.341, 0.341);   // red

  if (t < 0.22) return mix(c0, c1, smoothstep(0.00, 0.22, t));
  if (t < 0.42) return mix(c1, c2, smoothstep(0.22, 0.42, t));
  if (t < 0.60) return mix(c2, c3, smoothstep(0.42, 0.60, t));
  if (t < 0.76) return mix(c3, c4, smoothstep(0.60, 0.76, t));
  if (t < 0.90) return mix(c4, c5, smoothstep(0.76, 0.90, t));
  return mix(c5, c6, smoothstep(0.90, 1.00, t));
}

// -- field ------------------------------------------------------------------

float band(float y, float centre, float width) {
  return exp(-pow((y - centre) / width, 2.0));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vec2(uv.x * aspect, uv.y);

  float t = uTime * 0.055;

  // Domain warp: two fbm lookups displacing a third, which is what turns
  // regular noise into something that reads as fluid.
  vec2 warp = vec2(fbm2(p * 1.6 + vec2(0.0, t)), fbm2(p * 1.6 + vec2(4.3, -t * 0.8)));
  float texture0 = fbm(p * 2.4 + warp * 1.3 + vec2(t * 0.4, 0.0));

  // One swallow every ~14 s, each drawn as a different motility pattern chosen at random.
  float swallow = floor(uTime * 0.07);
  float cycle = fract(uTime * 0.07);
  float pick = uPattern >= 0.0 ? uPattern : hash1(swallow);
  float jitter = hash1(swallow + 17.0);

  float amp = 1.3;        // contraction vigor
  float width = 0.09;     // thickness of the front
  float endX = 0.86 + 0.12 * jitter;   // where the front reaches the junction: lower = faster, premature
  float gapAt = -1.0;     // position of a break along the body (0..1), none when < 0
  float gapWidth = 0.0;
  float pan = 0.0;        // pan-esophageal pressurization
  float junction = 0.0;   // extra pressure at a junction that does not relax

  if (pick < 0.50) {                       // normal peristalsis
  } else if (pick < 0.586) {                // hypercontractile (jackhammer)
    amp = 2.1; width = 0.13;
  } else if (pick < 0.671) {                // weak: faint, with a break
    amp = 0.6; gapAt = 0.30 + 0.35 * jitter; gapWidth = 0.10;
  } else if (pick < 0.743) {                // fragmented: a large break mid-body
    amp = 1.1; gapAt = 0.45 + 0.1 * jitter; gapWidth = 0.17;
  } else if (pick < 0.814) {                // premature: the front arrives early, almost vertical
    amp = 1.5; endX = 0.36 + 0.08 * jitter;
  } else if (pick < 0.871) {                // absent contractility
    amp = 0.0;
  } else if (pick < 0.943) {                // achalasia type II: the whole body pressurizes at once
    amp = 0.0; pan = 1.0 + 0.2 * jitter; junction = 0.35;
  } else {                                 // outflow obstruction: normal wave against a closed junction
    junction = 0.5;
  }

  // Peristalsis as on a real map: the contraction travels from top-left to bottom-right,
  // flowing downwards and to the right, leaving a tail that fades behind it.
  vec2 from = vec2(0.06 * aspect, 1.10);
  vec2 to = vec2(endX * aspect, -0.10);
  vec2 dir = normalize(to - from);
  vec2 q = p - from;
  float along = dot(q, dir);
  float across = dot(q, vec2(-dir.y, dir.x));
  float span = length(to - from);
  float behind = cycle * (span + 0.8) - along;   // distance behind the head
  // Soft on both sides: a gentle rise ahead of the head, a long fade behind it.
  float tail = exp(-pow(behind / (behind < 0.0 ? 0.22 : 0.7), 2.0));
  float wave = amp * exp(-pow(across / width, 2.0)) * tail * (0.6 + 0.4 * texture0);
  if (gapAt >= 0.0) wave *= 1.0 - exp(-pow((along / span - gapAt) / gapWidth, 2.0));

  // Pan-pressurization: a column spanning the body between the sphincters, sweeping with time.
  float column = exp(-pow((uv.x - mix(-0.15, 1.15, cycle)) / 0.12, 2.0))
               * smoothstep(0.10, 0.20, uv.y) * smoothstep(0.92, 0.82, uv.y);
  wave += pan * column * (0.8 + 0.2 * texture0);

  // Standing bands: the upper sphincter high, the junction low (higher still when it fails to relax).
  float sphincters = band(uv.y, 0.93, 0.035) * 0.42
                   + band(uv.y, 0.12, 0.05) * (0.55 + junction * sin(3.14159 * cycle));

  // Pointer bloom, corrected for aspect so it stays circular.
  vec2 pointer = vec2(uPointer.x * aspect, uPointer.y);
  float glow = exp(-pow(distance(p, pointer) / 0.34, 2.0)) * uPointerGlow;

  // Each click raises the pressure where it landed: a fast rise, then a slow release.
  float squeeze = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 c = uClicks[i];
    if (c.z < 0.0) continue;
    vec2 at = vec2(c.x * aspect, c.y);
    // Rises fast and builds while the button is held, then releases slowly once it is let go.
    float held = c.w < 0.0 ? c.z : c.z - c.w;
    float build = smoothstep(0.0, 0.18, c.z) * (0.75 + 0.25 * smoothstep(0.0, 2.0, held));
    float envelope = build * (c.w < 0.0 ? 1.0 : exp(-c.w / 0.7));
    float radius = 0.075 + 0.02 * min(held, 1.5);
    squeeze += exp(-pow(distance(p, at) / radius, 2.0)) * envelope * (0.8 + 0.2 * texture0);
  }

  float pressure = texture0 * 0.52 + wave * 0.66 + sphincters + glow * 0.5 + squeeze * 0.5;
  pressure *= uIntensity;

  vec3 colour = ramp(pressure, uAccent);

  // Vignette and a floor of pure void so the page's text always has contrast.
  float vignette = smoothstep(1.25, 0.28, length(uv - 0.5));
  colour = mix(vec3(0.925, 0.957, 0.976), colour, 0.35 + 0.65 * vignette);

  gl_FragColor = vec4(colour, 1.0);
}
`;

// A value inside each pattern's slice of the random pick in the shader.
const PATTERNS: Record<string, number> = {
  normal: 0.25, hiper: 0.54, fraca: 0.63, fragmentada: 0.71, prematura: 0.78, ausente: 0.84, acalasia: 0.91, obstrucao: 0.97,
};

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((character) => character + character)
          .join("")
      : value;
  const numeric = Number.parseInt(full, 16);
  if (!Number.isFinite(numeric) || full.length !== 6) return [0.376, 0.902, 0.784];
  return [((numeric >> 16) & 255) / 255, ((numeric >> 8) & 255) / 255, (numeric & 255) / 255];
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export interface TopographyFieldProps {
  /** Hex colour the warm end of the ramp is tinted with. */
  accent?: string;
  /** Overall brightness; drop it when content sits on top. */
  intensity?: number;
  className?: string;
}

export default function TopographyField({
  accent = "#0b7a75",
  intensity = 1,
  className = "",
}: TopographyFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Read by the render loop, which must not be torn down and rebuilt just
  // because the page changed colour.
  const accentRef = useRef(accent);
  const intensityRef = useRef(intensity);
  useEffect(() => {
    accentRef.current = accent;
    intensityRef.current = intensity;
  }, [accent, intensity]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl =
      (canvas.getContext("webgl", { antialias: false, alpha: false, depth: false }) as
        | WebGLRenderingContext
        | null) ??
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return;

    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    // One triangle that covers the clip volume, cheaper than a quad, and it
    // avoids the diagonal seam two triangles produce in derivative-heavy shaders.
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniforms = {
      resolution: gl.getUniformLocation(program, "uResolution"),
      time: gl.getUniformLocation(program, "uTime"),
      pointer: gl.getUniformLocation(program, "uPointer"),
      glow: gl.getUniformLocation(program, "uPointerGlow"),
      accent: gl.getUniformLocation(program, "uAccent"),
      intensity: gl.getUniformLocation(program, "uIntensity"),
      clicks: gl.getUniformLocation(program, "uClicks"),
      pattern: gl.getUniformLocation(program, "uPattern"),
    };
    // `?padrao=hiper` (or normal, fraca, fragmentada, prematura, ausente, acalasia, obstrucao) fixes the pattern.
    const pattern = PATTERNS[new URLSearchParams(window.location.search).get("padrao") ?? ""] ?? -1;
    // The last four clicks: x, y in the field's 0..1 space and the moment they happened.
    const clicks: { x: number; y: number; at: number; released: number | null }[] = [];
    const clickData = new Float32Array(16);

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const pointer = { x: 0.5, y: 0.5, targetX: 0.5, targetY: 0.5, glow: 0 };
    let width = 0;
    let height = 0;
    let frame = 0;
    let running = true;
    const started = performance.now();

    // The field is a smooth gradient, so it is drawn well below the display's
    // pixel grid and upscaled by the compositor: no visible difference, a third
    // of the fragments. On a machine that still cannot keep up, the first
    // second of frames halves it once more rather than shipping a stutter.
    let scale = 0.6;
    let sampled = 0;
    let sampleStart = 0;
    let degraded = false;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5) * scale;
      const nextWidth = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const nextHeight = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    };

    const measure = (now: number) => {
      if (degraded || reduced) return;
      if (sampleStart === 0) {
        sampleStart = now;
        return;
      }
      sampled += 1;
      const elapsed = now - sampleStart;
      if (elapsed < 1200) return;
      degraded = true;
      if (sampled / (elapsed / 1000) < 24) {
        scale = 0.38;
        width = height = 0;   // force the next resize() to rebuild the buffer
      }
    };

    const draw = (now: number) => {
      resize();
      // Ease the pointer so a fast flick does not snap the bloom across the page.
      pointer.x += (pointer.targetX - pointer.x) * 0.06;
      pointer.y += (pointer.targetY - pointer.y) * 0.06;
      const [r, g, b] = hexToRgb(accentRef.current);
      gl.uniform2f(uniforms.resolution, width, height);
      gl.uniform1f(uniforms.time, reduced ? 8 : (now - started) / 1000);
      gl.uniform2f(uniforms.pointer, pointer.x, pointer.y);
      gl.uniform1f(uniforms.glow, pointer.glow);
      gl.uniform3f(uniforms.accent, r, g, b);
      gl.uniform1f(uniforms.intensity, intensityRef.current);
      for (let i = 0; i < 4; i++) {
        const click = clicks[i];
        clickData.set(
          click
            ? [click.x, click.y, (now - click.at) / 1000, click.released === null ? -1 : (now - click.released) / 1000]
            : [0, 0, -1, 0],
          i * 4,
        );
      }
      gl.uniform4fv(uniforms.clicks, clickData);
      gl.uniform1f(uniforms.pattern, pattern);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const loop = (now: number) => {
      if (!running) return;
      measure(now);
      draw(now);
      frame = requestAnimationFrame(loop);
    };

    const onPointerMove = (event: PointerEvent) => {
      pointer.targetX = event.clientX / window.innerWidth;
      pointer.targetY = 1 - event.clientY / window.innerHeight;
      pointer.glow = 1;
      // A held press follows the pointer, keeping its pressure as it moves.
      const held = clicks.find((click) => click.released === null);
      if (held) {
        const box = canvas.getBoundingClientRect();
        held.x = (event.clientX - box.left) / Math.max(box.width, 1);
        held.y = 1 - (event.clientY - box.top) / Math.max(box.height, 1);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const inside =
        event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      // Links and buttons keep their own click; the field answers everywhere else on it.
      if (!inside || (event.target as Element | null)?.closest("a, button, input, label")) return;
      clicks.unshift({
        x: (event.clientX - box.left) / Math.max(box.width, 1),
        y: 1 - (event.clientY - box.top) / Math.max(box.height, 1),
        at: performance.now(),
        released: null,
      });
      clicks.length = Math.min(clicks.length, 4);
    };
    const onPointerUp = () => {
      for (const click of clicks) if (click.released === null) click.released = performance.now();
    };
    const onPointerLeave = () => {
      pointer.glow = 0;
    };
    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(frame);
      } else if (!running && !reduced) {
        running = true;
        frame = requestAnimationFrame(loop);
      }
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      running = false;
      cancelAnimationFrame(frame);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    document.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("webglcontextlost", onContextLost);

    if (reduced) {
      draw(performance.now());
    } else {
      frame = requestAnimationFrame(loop);
    }

    return () => {
      running = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="topography-field"
      className={`h-full w-full ${className}`}
    />
  );
}
