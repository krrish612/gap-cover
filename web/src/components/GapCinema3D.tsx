'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { gsap, ScrollTrigger, reducedMotion, useGSAP } from '@/lib/motion';

type Scenario = 'calm' | 'shock';

const SCENARIOS: Record<Scenario, { label: string; gap: number }> = {
  calm: { label: 'Calm Open', gap: 0.5 },
  shock: { label: 'Gap Shock', gap: -8 },
};
const STRIKES = [-2, -5, -10] as const;

// Scene units. x is time, y is price, z is depth.
const REF = 180; // illustrative Friday price, as on the old chart
const X_MIN = -10;
const X_MAX = 10;
const BAR_L = -2.2;
const BAR_R = 2.2;
const BASE_Y = 0.7;
const PER_PCT = 0.2; // scene units of height per 1% of price
const SAMPLES = 220;
const BG = 0x07090e;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wave = (x: number) => 0.32 * Math.sin(x * 0.9 + 0.4) + 0.16 * Math.sin(x * 2.3) + 0.06 * Math.sin(x * 5.1);
const friday = (x: number) => wave(x) * (1 - smooth(-5.5, BAR_L, x));
const minus = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
const dollars = (n: number) => `$${n.toFixed(2)}`;

type Ribbon = { geo: THREE.BufferGeometry; pos: Float32Array; col: Float32Array };

function makeRibbon(halfWidth: number): Ribbon {
  const pos = new Float32Array(SAMPLES * 2 * 3);
  const col = new Float32Array(SAMPLES * 2 * 3);
  const index: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const x = X_MIN + ((X_MAX - X_MIN) * i) / (SAMPLES - 1);
    pos.set([x, 0, -halfWidth, x, 0, halfWidth], i * 6);
    if (i < SAMPLES - 1) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(index);
  return { geo, pos, col };
}

type LabelKey = 'fri' | 'bar' | 'mon' | 'pay' | 'strike';

/**
 * The hero scene: Friday's price ribbon runs into a 40 hour oracle blackout, then fractures across a
 * strike plane. Everything is a drawing of the two numbers the controls hold (gap and strike); no market
 * data is invented. Raw three, mounted client-side only.
 */
export default function GapCinema3D({ heroRef }: { heroRef: React.RefObject<HTMLElement | null> }) {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef<Record<LabelKey, HTMLDivElement | null>>({ fri: null, bar: null, mon: null, pay: null, strike: null });
  const api = useRef<{ apply: (s: Scenario, k: number) => void } | null>(null);
  const [scenario, setScenario] = useState<Scenario>('shock');
  const [strike, setStrike] = useState<number>(-5);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useGSAP(
    () => {
      const box = host.current;
      if (!box) return;
      // Each mount owns a fresh canvas: a lost context can never be reused (React strict mode mounts twice).
      const canvas = document.createElement('canvas');
      canvas.className = 'absolute inset-0 h-full w-full';
      canvas.setAttribute('aria-hidden', 'true');
      box.prepend(canvas);

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
        if (!renderer.getContext()) throw new Error('no context');
      } catch {
        canvas.remove();
        setFailed(true);
        return;
      }
      const still = reducedMotion();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setClearColor(BG, 1);

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(BG, 0.052);
      const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);

      // ---- state the controls drive
      const S = { gap: SCENARIOS.calm.gap, strike: -5, hit: 0 };
      const C = { dolly: still ? 0 : 5.5, lift: still ? 0 : 2.4 };
      const SC = { p: 0 };
      let dirty = true;

      // ---- terrain: a wireframe field that rises under Friday's wave
      const terrainPts: number[] = [];
      const ground = (x: number, z: number) =>
        -2.35 + 0.3 * Math.sin(x * 0.35 + z * 0.5) * Math.cos(z * 0.4) + 0.9 * friday(x) * Math.exp(-(z * z) / 7);
      const NX = 70;
      const NZ = 26;
      const xs = (i: number) => -15 + (30 * i) / NX;
      const zs = (j: number) => -13 + (17 * j) / NZ;
      for (let j = 0; j <= NZ; j++)
        for (let i = 0; i < NX; i++) terrainPts.push(xs(i), ground(xs(i), zs(j)), zs(j), xs(i + 1), ground(xs(i + 1), zs(j)), zs(j));
      for (let i = 0; i <= NX; i++)
        for (let j = 0; j < NZ; j++) terrainPts.push(xs(i), ground(xs(i), zs(j)), zs(j), xs(i), ground(xs(i), zs(j + 1)), zs(j + 1));
      const terrainGeo = new THREE.BufferGeometry();
      terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(terrainPts, 3));
      const terrainMat = new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.2 });
      scene.add(new THREE.LineSegments(terrainGeo, terrainMat));

      // ---- the price ribbon, and a wider additive copy for glow
      const core = makeRibbon(0.26);
      const halo = makeRibbon(0.85);
      const coreMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
      const haloMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      scene.add(new THREE.Mesh(core.geo, coreMat), new THREE.Mesh(halo.geo, haloMat));
      const cPre = new THREE.Color(0xc4d7ff);
      const cDim = new THREE.Color(0x2c3850);
      const cUp = new THREE.Color(0x10b981);
      const cDown = new THREE.Color(0xf43f5e);
      const cCobalt = new THREE.Color(0x3b82f6);
      const cTmp = new THREE.Color();
      const cPost = new THREE.Color();

      // ---- the monolith: the 40 hour oracle blackout
      const monoGeo = new THREE.BoxGeometry(BAR_R - BAR_L, 5.4, 4.6);
      const monoMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color(0x3b82f6) } },
        vertexShader: `varying vec3 vN; varying vec3 vV;
          void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV;
          void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
            vec3 c = mix(vec3(0.02,0.035,0.07), uColor, f);
            gl_FragColor = vec4(c, 0.1 + f * 0.5); }`,
      });
      const mono = new THREE.Mesh(monoGeo, monoMat);
      mono.position.set((BAR_L + BAR_R) / 2, 0.45, 0);
      const edgeGeo = new THREE.EdgesGeometry(monoGeo);
      const edgeMat = new THREE.LineBasicMaterial({ color: 0x6ea0ff, transparent: true, opacity: 0.55 });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      edges.position.copy(mono.position);
      scene.add(mono, edges);

      // ---- the strike plane
      const planeGeo = new THREE.PlaneGeometry(X_MAX - BAR_R, 4.4);
      planeGeo.rotateX(-Math.PI / 2);
      const planeMat = new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const planeEdgeGeo = new THREE.EdgesGeometry(planeGeo);
      const planeEdgeMat = new THREE.LineBasicMaterial({ color: 0xff5d78, transparent: true, opacity: 0.9, fog: false });
      const planeGroup = new THREE.Group();
      planeGroup.add(new THREE.Mesh(planeGeo, planeMat), new THREE.LineSegments(planeEdgeGeo, planeEdgeMat));
      planeGroup.position.x = (BAR_R + X_MAX) / 2;
      scene.add(planeGroup);

      // ---- the pulse where the ribbon breaks
      const ringGeo = new THREE.RingGeometry(0.22, 0.3, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      scene.add(ring);

      // ---- drifting motes
      const MOTES = 420;
      const motePos = new Float32Array(MOTES * 3);
      for (let i = 0; i < MOTES; i++) motePos.set([(Math.random() - 0.5) * 26, -2 + Math.random() * 6.5, (Math.random() - 0.5) * 14], i * 3);
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
      const moteMat = new THREE.PointsMaterial({
        color: 0x9db8ff,
        size: 0.04,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const motes = new THREE.Points(moteGeo, moteMat);
      scene.add(motes);

      // ---- a soft light behind the scene that takes the colour of the outcome
      const glowCanvas = document.createElement('canvas');
      glowCanvas.width = glowCanvas.height = 128;
      const g2 = glowCanvas.getContext('2d');
      if (g2) {
        const grad = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g2.fillStyle = grad;
        g2.fillRect(0, 0, 128, 128);
      }
      const glowTex = new THREE.CanvasTexture(glowCanvas);
      const glowMat = new THREE.MeshBasicMaterial({
        map: glowTex,
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(26, 14), glowMat);
      glow.position.set(2, 0, -9);
      scene.add(glow);

      // ---- redraw everything that depends on gap, strike or hit
      const openY = () => BASE_Y + S.gap * PER_PCT;
      const rebuild = () => {
        const oy = openY();
        cPost.copy(cUp).lerp(cDown, S.hit);
        for (const r of [core, halo]) {
          for (let i = 0; i < SAMPLES; i++) {
            const x = r.pos[i * 6] ?? 0;
            let y: number;
            let k = 1;
            if (x < BAR_L) {
              y = BASE_Y + friday(x);
              cTmp.copy(cPre);
            } else if (x <= BAR_R) {
              y = BASE_Y;
              cTmp.copy(cDim);
              k = 0.8;
            } else {
              const t = smooth(0, 0.9, x - BAR_R);
              y = BASE_Y + (oy - BASE_Y) * t + 0.12 * Math.sin(x * 1.7) * smooth(0.4, 2, x - BAR_R);
              cTmp.copy(cDim).lerp(cPost, smooth(0, 0.7, x - BAR_R));
            }
            r.pos[i * 6 + 1] = y;
            r.pos[i * 6 + 4] = y;
            r.col.set([cTmp.r * k, cTmp.g * k, cTmp.b * k, cTmp.r * k, cTmp.g * k, cTmp.b * k], i * 6);
          }
          (r.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
          (r.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
        }
        planeGroup.position.y = BASE_Y + S.strike * PER_PCT;
        planeMat.opacity = 0.14 + 0.16 * S.hit;
        planeEdgeMat.opacity = 0.55 + 0.45 * S.hit;
        glowMat.color.copy(cPost).lerp(cCobalt, 0.5);
        ring.position.set(BAR_R + 0.35, oy, 0);
        ringMat.color.copy(cPost);
        dirty = true;
      };

      const text = () => {
        const l = labels.current;
        if (l.fri) l.fri.textContent = `FRI ${dollars(REF)}`;
        if (l.bar) l.bar.textContent = 'BLACKOUT · 40H';
        if (l.mon) l.mon.textContent = `MON ${dollars(REF * (1 + SCENARIOS[target.scenario].gap / 100))}`;
        if (l.strike) l.strike.textContent = `${minus(target.strike)}% STRIKE · ${dollars(REF * (1 + target.strike / 100))}`;
        if (l.pay) l.pay.textContent = 'YES PAYOUT';
      };

      let target = { scenario: 'shock' as Scenario, strike: -5 };
      const apply = (s: Scenario, k: number, instant = false) => {
        target = { scenario: s, strike: k };
        const gap = SCENARIOS[s].gap;
        const hit = gap <= k ? 1 : 0;
        const wasHit = S.hit > 0.5;
        text();
        if (instant || still) {
          S.gap = gap;
          S.strike = k;
          S.hit = hit;
          rebuild();
          return;
        }
        gsap.to(S, { gap, duration: 1.5, ease: 'power3.inOut', overwrite: 'auto', onUpdate: rebuild });
        gsap.to(S, { strike: k, duration: 0.9, ease: 'power3.inOut', overwrite: 'auto', onUpdate: rebuild });
        gsap.to(S, { hit, duration: 0.7, delay: 0.5, ease: 'power2.out', overwrite: 'auto', onUpdate: rebuild });
        if (hit && !wasHit) {
          gsap.fromTo(ring.scale, { x: 0.4, y: 0.4, z: 0.4 }, { x: 7, y: 7, z: 7, duration: 1.3, delay: 0.55, ease: 'power3.out', overwrite: true });
          gsap.fromTo(ringMat, { opacity: 0.95 }, { opacity: 0, duration: 1.3, delay: 0.55, ease: 'power2.out', overwrite: true });
        }
      };
      api.current = { apply: (s, k) => apply(s, k) };

      // ---- size and framing: the scene sits right of centre on wide screens, so the headline has the left
      const size = () => {
        const w = Math.max(1, box.clientWidth);
        const h = Math.max(1, box.clientHeight);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = camera.aspect < 0.9 ? 50 : camera.aspect < 1.5 ? 44 : 36;
        // Wide: the scene sits right of the headline. Narrow: it sits in the band below the copy.
        if (camera.aspect >= 1.2) camera.setViewOffset(w, h, -w * 0.13, 0, w, h);
        else if (camera.aspect < 0.9) camera.setViewOffset(w, h, 0, -h * 0.3, w, h);
        else camera.clearViewOffset();
        camera.updateProjectionMatrix();
        dirty = true;
      };

      // ---- camera and labels
      const m = { x: 0, y: 0, tx: 0, ty: 0 };
      const onMove = (e: PointerEvent) => {
        m.tx = (e.clientX / window.innerWidth - 0.5) * 2;
        m.ty = (e.clientY / window.innerHeight - 0.5) * 2;
      };
      const v = new THREE.Vector3();
      const place = (el: HTMLDivElement | null, x: number, y: number, z: number, show = 1) => {
        if (!el) return;
        v.set(x, y, z).project(camera);
        const px = (v.x * 0.5 + 0.5) * box.clientWidth;
        const py = (-v.y * 0.5 + 0.5) * box.clientHeight;
        // On a phone the tags would clip and crowd the copy, so the scene speaks alone.
        el.style.display = camera.aspect < 0.9 ? 'none' : '';
        el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -120%)`;
        el.style.opacity = String(show * Math.max(0, 1 - SC.p * 1.4));
      };
      let visible = true;
      const frame = (time: number) => {
        if (!visible && !dirty) return;
        const wide = camera.aspect >= 1.2;
        const baseZ = wide ? 18.5 : camera.aspect < 0.9 ? 27 : 22;
        if (!still) {
          m.x += (m.tx - m.x) * 0.045;
          m.y += (m.ty - m.y) * 0.045;
        }
        const idle = still ? 0 : Math.sin(time * 0.13);
        camera.position.set(0.4 + m.x * 1.1 + idle * 0.35, 1.9 + C.lift - m.y * 0.45 + SC.p * 1.7, baseZ + C.dolly - SC.p * 3.2);
        camera.lookAt(1, 0.1 - SC.p * 0.9, 0);
        motes.rotation.y = still ? 0 : time * 0.012;
        glow.lookAt(camera.position);
        const oy = openY();
        place(labels.current.fri, -4.6, BASE_Y + friday(-4.6) + 0.25, 0);
        place(labels.current.bar, 0, 3.15, 0);
        place(labels.current.mon, X_MAX - 3.4, oy - 0.45, 0);
        place(labels.current.strike, BAR_R + 2.6, planeGroup.position.y + 0.55, 1.9);
        place(labels.current.pay, X_MAX - 3.4, Math.min(oy, planeGroup.position.y) - 1.15, 0, S.hit);
        renderer.render(scene, camera);
        dirty = false;
      };

      const ro = new ResizeObserver(size);
      ro.observe(box);
      size();
      text();
      rebuild();
      if (!still) window.addEventListener('pointermove', onMove, { passive: true });
      gsap.ticker.add(frame);
      frame(0);

      // ---- the film: dolly in, then the gap lands; scroll tilts the scene away
      if (still) {
        apply('shock', -5, true);
        frame(0);
      } else {
        gsap.to(C, { dolly: 0, lift: 0, duration: 3.4, ease: 'power3.out', onUpdate: () => void (dirty = true) });
        gsap.delayedCall(1.7, () => apply('shock', -5));
        const trigger = heroRef.current;
        if (trigger) {
          gsap.to(SC, {
            p: 1,
            ease: 'none',
            onUpdate: () => void (dirty = true),
            scrollTrigger: { trigger, start: 'top top', end: 'bottom top', scrub: 0.6 },
          });
          ScrollTrigger.create({
            trigger,
            start: 'top bottom',
            end: 'bottom top',
            onToggle: (self) => {
              visible = self.isActive;
            },
          });
        }
        gsap.fromTo(box, { opacity: 0 }, { opacity: 1, duration: 1.2, ease: 'power2.out' });
      }

      return () => {
        gsap.ticker.remove(frame);
        window.removeEventListener('pointermove', onMove);
        ro.disconnect();
        api.current = null;
        gsap.killTweensOf([S, C, SC, ring.scale, ringMat]);
        scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          mesh.geometry?.dispose();
          const mat = mesh.material;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
          else mat?.dispose();
        });
        glowTex.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
      };
    },
    { scope: host, dependencies: [], revertOnUpdate: false },
  );

  // The pills drive the scene. The opening shot (calm, then the gap lands at -5%) runs on its own first.
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      return;
    }
    api.current?.apply(scenario, strike);
  }, [scenario, strike]);

  const pill = (on: boolean) =>
    `inline-flex min-h-[44px] items-center justify-center rounded-md border px-3 text-[13px] font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${
      on ? 'border-brand bg-brand text-brand-ink' : 'border-line-strong bg-bg/70 text-muted hover:border-ink/30 hover:text-ink'
    }`;
  const tag =
    'absolute left-0 top-0 whitespace-nowrap rounded-sm border border-line-strong bg-bg/75 px-2 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-ink opacity-0 will-change-transform';
  const ref = (key: LabelKey) => (el: HTMLDivElement | null) => {
    labels.current[key] = el;
  };

  return (
    <div
      ref={host}
      className="absolute inset-0 overflow-hidden"
      role="img"
      aria-label="Three dimensional scene: a price line runs into a forty hour oracle blackout, then drops across a strike plane."
    >
      {failed ? (
        <div
          data-fallback
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 60% 50% at 70% 45%, rgba(59,130,246,0.22), transparent 70%), radial-gradient(ellipse 40% 30% at 85% 70%, rgba(244,63,94,0.16), transparent 70%), #07090e',
          }}
        />
      ) : (
        <>
          <div className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
            <div ref={ref('fri')} className={tag} />
            <div ref={ref('bar')} className={`${tag} !text-brand`} />
            <div ref={ref('mon')} className={tag} />
            <div ref={ref('strike')} className={`${tag} !border-no/40 !text-no-ink`} />
            <div ref={ref('pay')} className={`${tag} !border-yes/40 !text-yes-ink`} />
          </div>
          <div className="absolute inset-x-4 bottom-24 z-20 md:bottom-5 flex flex-col gap-2 sm:inset-x-6 lg:inset-x-auto lg:right-8 lg:items-end">
            <div className="flex flex-wrap items-center gap-2 lg:justify-end" role="group" aria-label="Scenario, illustrative and not a forecast">
              {(Object.keys(SCENARIOS) as Scenario[]).map((k) => (
                <button key={k} type="button" aria-pressed={scenario === k} className={pill(scenario === k)} onClick={() => setScenario(k)}>
                  {SCENARIOS[k].label}
                  <span className="num ml-1.5 opacity-80">
                    {SCENARIOS[k].gap > 0 ? '+' : '−'}
                    {Math.abs(SCENARIOS[k].gap).toFixed(1)}%
                  </span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:justify-end" role="group" aria-label="Strike">
              {STRIKES.map((k) => (
                <button key={k} type="button" aria-pressed={strike === k} className={`${pill(strike === k)} num`} onClick={() => setStrike(k)}>
                  {minus(k)}%
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
