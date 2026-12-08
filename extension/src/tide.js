// Tide Wallet shore: a live sea behind the top of the panel. ONE WebGL context, small canvas (0.75 CSS px per pixel).
// The water ebbs and flows with the wallet state: lock = low tide, unlock = flood, balance update = a wave,
// agents' daily line = water rises to the shore, touch = ripple. Without WebGL: a neat CSS background (class no-gl).
// The loop runs only while the panel is visible (visibilitychange), 15 fps at rest, 5 fps after 5 minutes without input.
// prefers-reduced-motion: one static "low water" frame, no loop and no springs.
// Idea: Shoreline foam lace and swash cycle, own principle from the landing sea (src/page.js), code rewritten and simplified
// Idea: Liquid glass drop buttons (refs/ref-liquid-glass.jpg), own principle: gradient highlight + inner shadow, no backdrop-filter
// own principle: the sea only reads state, it never carries text; foam never sits under small text (contrast stays AA)

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes; uniform float uS, uT, uLine, uWet, uAmp, uWave, uLevel, uCalm; uniform vec4 uRip[4];
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(h1(i),h1(i+vec2(1.,0.)),u.x), mix(h1(i+vec2(0.,1.)),h1(i+vec2(1.,1.)),u.x), u.y); }
float cyc(float x,float t){ return fract(t/9.+.03*sin(x*.013+1.)+.02*sin(x*.031+.4)); }
float swash(float c){ float k;
  if(c<.25){ k=c/.25; return 1.-(1.-k)*(1.-k); }
  if(c<.36) return 1.;
  if(c<.62){ k=(c-.36)/.26; return 1.-k*k*(3.-2.*k); }
  return 0.; }
void main(){
  vec2 P=gl_FragCoord.xy/uS; float x=P.x, y=uRes.y-P.y, t=uT;
  float c=cyc(x,t), f=swash(c);
  float up=max(smoothstep(0.,.03,c)*(1.-smoothstep(.22,.3,c)), clamp(uWave,0.,1.));
  float e=uLine+uAmp*f+(5.*sin(x*.021+.5)+3.*sin(x*.057+1.3))*(1.-.6*uCalm)+uWave*46.*(.6+.4*sin(x*.017+2.))+uLevel*26.*(1.-.8*uCalm);
  float d=e-y, ring=0.;
  for(int k=0;k<4;k++){ vec4 r=uRip[k]; if(r.w>0.){ float a=max(t-r.z,0.); float dist=length(P*vec2(1.,1.)-vec2(r.x,uRes.y-r.y));
    float fr=3.+88.*(1.-exp(-1.4*a)); float life=(1.-smoothstep(1.3,2.3,a))*exp(-.9*a)*r.w; ring+=life*exp(-pow((dist-fr)/3.5,2.)); } }
  float mott=vn(vec2(x,y)*.5)*.6+vn(vec2(x,y)*1.7)*.4;
  vec3 col; float al;
  if(d>-1.5){
    vec2 q=vec2(x,y);
    float n1=vn(q*vec2(.018,.026)+vec2(t*.03,-t*.022)), n2=vn(q*vec2(.05,.07)+vec2(-t*.05,t*.04));
    col=mix(vec3(.02,.075,.10),vec3(.05,.19,.24),n1*.6+n2*.4);
    col+=vec3(.008,.03,.04)*smoothstep(.55,1.,sin(x*.012+t*.1+n1*3.+y*.004))*(1.-exp(-max(d,0.)/90.));
    float sh=exp(-max(d,0.)/55.);
    col+=vec3(.02,.09,.11)*sh*(.5+.5*n2);
    float rd=sin((x*.55+y*.9)/14.-t*.9+n1*5.);
    col+=vec3(0.,.016,.02)*smoothstep(.7,1.,rd)*(.35+sh);
    float sp=smoothstep(.96,1.,vn(q*.22+vec2(t*.3,0.)))*sh; col+=vec3(.12,.2,.23)*sp*(1.-uCalm*.5);
    float fw=mix(2.5,6.,up);
    float band=exp(-pow((d-fw*.6)/fw,2.));
    float lf=smoothstep(.3,.62,vn(vec2(x*.05,y*.09)+t*.2)*.6+vn(vec2(x*.14,y*.22)-t*.15)*.4)*.85+.15;
    float ln=vn(vec2(x*.05,y*.065)+vec2(t*.25,0.))*.65+vn(vec2(x*.13,y*.16)-t*.2)*.35;
    float lace=1.-smoothstep(.012,.05,abs(ln-.5));
    float bore=exp(-pow((d-22.)/14.,2.))*up*smoothstep(.45,.8,vn(vec2(x*.08,y*.3)+t*.3));
    float foam=clamp(band*lf*(.7+.3*up)+lace*exp(-max(d,0.)/16.)*(.5+.6*up)+bore*.35,0.,1.)*(1.-.45*uCalm);
    col=mix(col,vec3(.91,.94,.96),foam);
    col+=ring*vec3(.18,.3,.34);
    al=1.;
  } else { col=vec3(0.); al=0.; }
  float s=y-e;
  if(s>-1.5){
    float len=34.+max(uWet-uLine,0.);
    float a=1.-smoothstep(0.,len,s);
    float film=exp(-max(s,0.)/10.);
    vec3 sand=vec3(.045,.06,.068)*(.85+.3*mott)+film*vec3(.04,.085,.095)*(.5+.5*vn(vec2(x*.08,y*.2)+t*.1));
    float ln2=vn(vec2(x*.05,y*.065)+vec2(t*.25,3.))*.65+vn(vec2(x*.13,y*.16)-t*.2)*.35;
    float rem=(1.-smoothstep(.012,.05,abs(ln2-.5)))*exp(-max(s,0.)/9.)*(1.-up*.6)*(1.-.5*uCalm);
    sand=mix(sand,vec3(.86,.9,.92),clamp(rem*.55,0.,1.));
    sand+=ring*vec3(.1,.16,.18)*(1.-smoothstep(0.,len,s));
    float w=smoothstep(-1.5,1.5,d);
    col=mix(sand,col,w); al=mix(a*.94,1.,w);
  }
  col+=(h1(gl_FragCoord.xy+fract(t)*91.)-.5)*.012;
  gl_FragColor=vec4(col*al,al);
}`;
const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

export function initSea(host) {
  let FORCE = ''; try { FORCE = new URLSearchParams(location.search).get('sea') || ''; } catch (e) { /* */ }   // ?sea=gl / ?sea=css: for checks only
  const root = document.documentElement, cv = document.getElementById('tm-sea'), css = document.getElementById('tm-sea-css');
  if (!cv || !host) return;
  const mqReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = !!(mqReduced && mqReduced.matches), gl = null, prog = null, U = {}, ok = false;
  const S = { mode: 'shore', L: 64, target: 64, wet: 64, wave: 0, level: 0, levelT: 0, k: 3, amp: 20, calm: 0, ripples: [], lineHome: 260, lineCalm: 66, lineShore: 64, dipUntil: 0, st: 0, ty: 0, last: 0, lastInput: 0, timer: 0, t0: 0, total: null, W: 0, H: 0 };
  const stats = { frames: 0, cpuMs: 0, start: 0 };
  const rip = new Float32Array(16);
  const now = () => performance.now();
  S.lastInput = now(); S.t0 = now();

  function fail() {
    ok = false; stop(); if (gl) { try { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* */ } gl = null; } root.classList.add('no-gl'); if (cv) cv.hidden = true; if (css) css.hidden = false; setCss();
  }
  function setCss() { if (css) { css.style.setProperty('--tm-line', Math.round(S.target + S.levelT * 14) + 'px'); } }
  function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  function initGL() {
    try {
      if (FORCE === 'css') throw new Error('css forced');
      gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: FORCE !== 'gl' });   // software GL (SwiftShader, llvmpipe) = no real GPU: use the CSS background
      if (!gl) throw new Error('no webgl');
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      ['uRes', 'uS', 'uT', 'uLine', 'uWet', 'uAmp', 'uWave', 'uLevel', 'uCalm', 'uRip'].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.useProgram(prog); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
      ok = true; root.classList.add('gl-on'); if (css) css.hidden = true; cv.hidden = false;
    } catch (e) { gl = null; fail(); }
  }
  cv.addEventListener('webglcontextlost', ev => { ev.preventDefault(); stop(); fail(); });

  const SCALE = 0.75;
  // The canvas height follows the waterline: a banner on top (e.g. "Save your recovery phrase") pushes the balance down,
  // and the water with foam must go lower, behind the buttons, not end in a straight line at the canvas edge.
  const SEA_BELOW = 150;                                                         // foam + swash + margin under the waterline
  function needH() {
    const base = Math.round(Math.min(400, Math.max(320, (window.innerHeight || 700) * 0.5)));
    const line = Math.max(S.lineHome, S.lineShore, S.lineCalm) + SEA_BELOW;
    return Math.round(Math.min(Math.max(base, line), Math.max(base, (window.innerHeight || 700) + 40)));
  }
  function setSize(W, H) {
    S.W = W; S.H = H; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    if (css) css.style.height = H + 'px';
    cv.width = Math.round(W * SCALE); cv.height = Math.round(H * SCALE);
    if (gl) gl.viewport(0, 0, cv.width, cv.height);
  }
  function fitH() {                                                              // grow/shrink only on a noticeable difference: no jitter on every mutation
    const H = needH(); if (Math.abs(H - S.H) < 8) return false;
    setSize(S.W, H); if (ok && reduced) draw(RMT); return true;
  }
  function resize() {
    setSize(Math.max(280, window.innerWidth || 400), needH());
    readDom(true);
  }

  // ---- read the wallet state from the DOM (wallet.js knows nothing about the sea) ----
  function readDom(force) {
    const win = host.querySelector('.tw-win');
    let mode = S.mode;
    if (win) {
      if (win.classList.contains('is-locked')) mode = 'shore';
      else if (win.querySelector('.tw-bal')) mode = 'home'; else mode = 'calm';
    }
    const body = win && win.querySelector('.tw-body'), top = win && win.querySelector('.tw-top');
    const tb = top && !top.hidden ? top.getBoundingClientRect().bottom : 0;
    S.lineCalm = Math.max(40, tb || 62) + 2;
    if (win && mode === 'home') { const bal = win.querySelector('.tw-bal'), r = bal.getBoundingClientRect(); S.lineHome = Math.max(150, r.bottom + (body ? body.scrollTop : 0) + 14); }
    const se = win && mode === 'shore' ? win.querySelector('.tm-shore .tm-sub') : null;
    S.lineShore = se ? Math.max(120, se.getBoundingClientRect().bottom + 22) : 64;
    const g = win && win.querySelector('.tw-body .tw-gauge'), mx = g ? Number(g.getAttribute('aria-valuemax')) : 0;
    S.levelT = g && mx > 0 ? Math.max(0, Math.min(1, Number(g.getAttribute('aria-valuenow')) / mx)) : 0;
    const tot = win && win.querySelector('[data-tw=total]'), tt = tot ? tot.textContent : null;
    if (tt != null && S.total != null && tt !== S.total && tt.indexOf('•') < 0 && S.total.indexOf('•') < 0) surge(0.8);
    S.total = tt;
    if (mode !== S.mode || force) {
      const prev = S.mode; S.mode = mode;
      if (prev === 'shore' && mode !== 'shore') { surge(1.3); S.k = 3.2; }          // unlock: flood
      else if (mode === 'shore') { S.k = 1.3; if (prev !== 'shore' && !reduced) S.dipUntil = now() + 3000; }   // lock: water recedes, then slowly returns
      else { S.k = 3; if (prev === 'calm' && mode === 'home') surge(0.5); }
      S.lastInput = now();
    }
    if (S.W) fitH();
    S.target = mode === 'shore' ? S.lineShore : mode === 'home' ? S.lineHome : S.lineCalm;
    S.calm = mode === 'calm' ? 1 : 0; S.amp = mode === 'shore' ? (se ? 22 : 20) : mode === 'home' ? 12 : 5;
    setCss(); applyScroll();
    if (reduced) { S.L = S.wet = S.target; S.level = S.levelT; S.wave = 0; draw(RMT); } else wake();
  }
  function surge(v) { if (reduced) return; S.wave = Math.min(1.5, Math.max(S.wave, v)); wake(); }
  function applyScroll() {
    S.ty = S.mode === 'home' ? -Math.min(S.st, Math.max(0, S.lineHome - S.lineCalm)) : 0;
    cv.style.transform = 'translate3d(0,' + S.ty.toFixed(1) + 'px,0)';
    if (css) css.style.transform = cv.style.transform;
  }

  // ---- drawing ----
  const RMT = 6.75;                                                              // "low water" frame for reduced-motion
  function draw(t) {
    if (!ok) return;
    const c0 = now();
    gl.uniform2f(U.uRes, S.W, S.H); gl.uniform1f(U.uS, SCALE); gl.uniform1f(U.uT, t);
    gl.uniform1f(U.uLine, S.L); gl.uniform1f(U.uWet, S.wet); gl.uniform1f(U.uAmp, S.amp); gl.uniform1f(U.uWave, reduced ? 0 : S.wave); gl.uniform1f(U.uLevel, S.level); gl.uniform1f(U.uCalm, S.calm);
    const tt = t;
    for (let i = 0; i < 4; i++) { const r = S.ripples[i]; rip[i * 4] = r ? r.x : 0; rip[i * 4 + 1] = r ? r.y : 0; rip[i * 4 + 2] = r ? r.t : 0; rip[i * 4 + 3] = r && tt - r.t < 2.4 ? r.a : 0; }
    gl.uniform4fv(U.uRip, rip);
    gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    stats.frames++; stats.cpuMs += now() - c0;
  }
  function frame() {
    S.timer = 0;
    if (document.hidden || !ok || reduced) return;
    const n = now(), dt = Math.min(0.25, (n - (S.last || n)) / 1000); S.last = n;
    if (S.dipUntil && n >= S.dipUntil) { S.dipUntil = 0; S.k = 0.5; }
    const tg = S.dipUntil ? Math.min(S.target, 70) : S.target;
    const kk = 1 - Math.exp(-dt * S.k), kw = 1 - Math.exp(-dt * 0.5);
    S.L += (tg - S.L) * kk; S.wet += (S.L - S.wet) * kw;
    if (S.wet < S.L) S.wet = S.L;                                                // wet sand stays where the water left
    S.level += (S.levelT - S.level) * (1 - Math.exp(-dt * 1.4));
    S.wave *= Math.exp(-dt / 1.6); if (S.wave < 0.01) S.wave = 0;
    const t = (n - S.t0) / 1000 + 4.2;
    S.ripples = S.ripples.filter(r => t - r.t < 2.4);
    draw(t);
    const moving = S.dipUntil || Math.abs(S.target - S.L) > 0.4 || S.wave > 0.01 || S.ripples.length || Math.abs(S.levelT - S.level) > 0.004 || S.wet - S.L > 0.6;
    const idle = n - S.lastInput > 300000;
    S.timer = setTimeout(frame, moving ? (S.slow ? 50 : 33) : idle ? 200 : (S.slow ? 100 : 66));
  }
  function wake() { if (reduced || !ok || document.hidden || S.timer) return; S.last = now(); S.timer = setTimeout(frame, 0); }
  function stop() { clearTimeout(S.timer); S.timer = 0; }

  // ---- events ----
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else { S.lastInput = now(); wake(); } });
  const bump = () => { S.lastInput = now(); if (!S.timer) wake(); };
  document.addEventListener('pointerdown', e => {
    bump(); if (reduced || !ok) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (y > 0 && y < S.L + 60) { S.ripples.push({ x, y, t: (now() - S.t0) / 1000 + 4.2, a: 1 }); if (S.ripples.length > 4) S.ripples.shift(); }
  }, true);
  document.addEventListener('keydown', bump, true);
  document.addEventListener('tw:surge', e => { bump(); surge(Math.min(1.2, Math.max(0.4, Number(e && e.detail && e.detail.v) || 0.8))); });   // payment confirmed: a wave across the sea (wallet.js)
  document.addEventListener('input', e => {                                         // password typing: ripple at the waterline
    bump(); if (reduced || !ok || !(e.target && e.target.closest && e.target.closest('.tm-onb, .tw-pin'))) return;
    S.ripples.push({ x: S.W * (0.18 + 0.64 * Math.random()), y: Math.max(20, S.L - 6), t: (now() - S.t0) / 1000 + 4.2, a: 0.8 }); if (S.ripples.length > 4) S.ripples.shift();
  }, true);
  document.addEventListener('scroll', e => { const t = e.target; if (t && t.classList && t.classList.contains('tw-body')) { S.st = t.scrollTop; applyScroll(); } }, true);
  let rt = 0; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 120); });
  let mt = 0;
  new MutationObserver(() => { if (mt) return; mt = requestAnimationFrame(() => { mt = 0; readDom(false); }); }).observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-valuenow', 'hidden'], characterData: true });
  if (mqReduced) mqReduced.addEventListener('change', () => { reduced = mqReduced.matches; if (reduced) { stop(); readDom(true); } else { wake(); } });

  function benchFn(n, nrip) { if (!ok) return 0; stop(); const save = S.ripples; S.ripples = []; for (let i = 0; i < (nrip || 0); i++) S.ripples.push({ x: 80 + i * 60, y: 120, t: 9.9, a: 1 }); draw(10); gl.finish();   // warm-up: the first draw compiles the shader inside the driver
  const t0 = now(); for (let i = 0; i < n; i++) { draw(10 + i * 0.033); gl.finish(); } const ms = (now() - t0) / n; S.ripples = save; wake(); return ms; }
  initGL(); resize();
  if (ok && !reduced) { const ms = benchFn(4, 2); S.slow = ms > 5; if (ms > 16) fail(); }   // weak GPU: half rate or CSS background
  if (!reduced && ok) { S.L = S.wet = 20; wake(); }                                  // first frame: water comes in from the top to the shore
  Object.defineProperty(window, '__tmSea', { value: { stats: () => ({ frames: stats.frames, cpuMs: stats.cpuMs, mode: S.mode, line: S.L, gl: ok, reduced, W: cv.width, H: cv.height }), surge, readDom, bench: benchFn }, configurable: true });
}
