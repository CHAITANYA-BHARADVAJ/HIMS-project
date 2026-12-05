import { useEffect, useRef, useState } from 'react';

interface WebGLAmbientCanvasProps {
  className?: string;
}

const VERTEX_SHADER = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  uniform float u_time;
  uniform vec2 u_resolution;
  uniform vec2 u_pointer;

  float wave(vec2 p, float t, float freq, float amp) {
    return sin(p.x * freq + t) * cos(p.y * (freq * 0.85) - t * 0.7) * amp;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution.xy;
    vec2 aspect = vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
    vec2 p = (uv - 0.5) * aspect;

    float dPointer = length(uv - u_pointer);
    float pointerGlow = exp(-dPointer * 3.4) * 0.42;

    float t = u_time * 0.28;
    float w1 = wave(p * 1.9, t, 2.4, 0.5);
    float w2 = wave(p * 3.1 + vec2(w1 * 0.4), -t * 0.9, 1.8, 0.5);
    float field = smoothstep(-0.6, 0.85, w1 + w2 * 0.65);

    vec3 baseObsidian = vec3(0.039, 0.043, 0.055);
    vec3 deepTeal = vec3(0.045, 0.34, 0.32);
    vec3 cyanAura = vec3(0.08, 0.68, 0.62);

    vec3 col = mix(baseObsidian, deepTeal, field * 0.52);
    col = mix(col, cyanAura, pow(field, 3.0) * 0.25 + pointerGlow * 0.35);

    // Subtle film vignette so foreground text maintains high WCAG contrast
    float vignette = smoothstep(1.25, 0.15, length(p));
    col *= mix(0.65, 1.0, vignette);

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Lightweight GPU fragment shader backdrop for obsidian clinical hero panels.
 * Falls back cleanly to animated CSS Aurora Mesh blobs when WebGL is unavailable or reduced-motion is set.
 */
export function WebGLAmbientCanvas({ className = '' }: WebGLAmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallbackMode, setFallbackMode] = useState(false);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setFallbackMode(true);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      powerPreference: 'low-power',
    });

    if (!gl) {
      setFallbackMode(true);
      return;
    }

    const compileShader = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      setFallbackMode(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setFallbackMode(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFallbackMode(true);
      return;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    const timeLoc = gl.getUniformLocation(program, 'u_time');
    const resLoc = gl.getUniformLocation(program, 'u_resolution');
    const ptrLoc = gl.getUniformLocation(program, 'u_pointer');

    let pointerX = 0.5;
    let pointerY = 0.4;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        pointerX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        pointerY = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    let rafId = 0;
    const start = performance.now();

    const render = (now: number) => {
      const elapsed = (now - start) / 1000;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(timeLoc, elapsed);
      gl.uniform2f(resLoc, canvas.width, canvas.height);
      gl.uniform2f(ptrLoc, pointerX, pointerY);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      ro.disconnect();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  if (fallbackMode) {
    return (
      <div
        aria-hidden="true"
        className={`absolute inset-0 overflow-hidden bg-[#0a0a0d] pointer-events-none ${className}`}
      >
        <div className="aurora-blob-a absolute -top-24 -left-24 w-96 h-96 rounded-full bg-teal-600/20 blur-3xl" />
        <div className="aurora-blob-b absolute bottom-0 -right-16 w-80 h-80 rounded-full bg-cyan-500/15 blur-3xl" />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`absolute inset-0 w-full h-full pointer-events-none ${className}`}
    />
  );
}
