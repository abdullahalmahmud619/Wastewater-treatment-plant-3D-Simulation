(() => {
  'use strict';

  /* =====================================================================
     Helpers
  ===================================================================== */
  const $  = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const rand  = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mixRgb  = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  /* =====================================================================
     Geometry (logical canvas units)
  ===================================================================== */
  const W = 1240, H = 440;
  const TANK_TOP = 112, TANK_BOT = 272;
  const LANE_TOP = 128, LANE_BOT = 256, LANE_MID = 192;
  const BIN_TOP = 272, BIN_BOT = 334;
  const STAGE_X0 = 70, STAGE_W = 148, GAP = 10;
  const BASE_SPEED = 110;                 // px per simulated second
  const INK = '#12303a';
  const FONT = '"Segoe UI", system-ui, sans-serif';

  /* =====================================================================
     Pollutant types
  ===================================================================== */
  const TYPES = {
    debris:   { label: 'Coarse debris',        color: '#8a5a2b', r: 4.2, bias:  0.1 },
    grit:     { label: 'Grit',                 color: '#5d6469', r: 2.4, bias:  1.0 },
    oil:      { label: 'Oil and grease',       color: '#e0a21a', r: 3.6, bias: -1.0 },
    colloid:  { label: 'Colloids (turbidity)', color: '#e8d9a8', r: 1.8, bias:  0.0 },
    organic:  { label: 'Organic matter (BOD)', color: '#4f8a3c', r: 2.5, bias:  0.1 },
    pathogen: { label: 'Pathogens',            color: '#c2304a', r: 1.9, bias:  0.0 }
  };
  const TYPE_KEYS = Object.keys(TYPES);
  const OVERALL_WEIGHT = { debris: 1, grit: 1, oil: 1, colloid: 1, organic: 1.5, pathogen: 1.5 };
  const SLUDGE_WEIGHT  = { debris: 3, grit: 1.2, oil: 0.8, colloid: 0.5, organic: 0.6, pathogen: 0.2 };

  /* =====================================================================
     Stage descriptions (from the lecture slides, plus a note on what the
     simulation does)
  ===================================================================== */
  const INFO = [
    {
      title: 'Screening', tag: 'Primary treatment · physical',
      body: [
        '<p>Raw sewage passes through bar screens that catch dead animals, tree branches, logs of wood, rags and other coarse floating material.</p>',
        '<ul><li>Automatic bar screen cleaners lift the large solids out</li><li>The collected material goes into dumpsters and later to landfill</li></ul>',
        '<p class="sim">In the simulation: coarse debris sticks to the bar rack. Other particles pass straight through.</p>'
      ]
    },
    {
      title: 'Grit chamber', tag: 'Primary treatment · physical',
      body: [
        '<p>Grit is sand, ash, eggshell and similar material with a diameter less than 0.2 mm. The tank reduces the velocity of the effluent so that heavy particles fall to the bottom.</p>',
        '<ul><li>Grit is mostly inorganic solids</li><li>An auger pump separates the water from the grit; the grit goes to landfill</li><li>Two complete grit removal systems are rotated for equal hours</li></ul>',
        '<p class="sim">In the simulation: flow slows down here and most grit sinks into the hopper.</p>'
      ]
    },
    {
      title: 'Flotation (skimming tank)', tag: 'Primary treatment · physical',
      body: [
        '<p>Fats, waxes, fatty acid, soap, minerals and vegetable oil are together called oil and grease. They are lighter than water, so they separate by flotation.</p>',
        '<p>Air bubbles are passed in at the bottom of the tank. Floating matter rises, stays on the surface and is skimmed off easily.</p>',
        '<p class="sim">In the simulation: oil and grease rises to the surface and builds a scum layer that the skimmer removes.</p>'
      ]
    },
    {
      title: 'Sedimentation with coagulation and flocculation', tag: 'Primary treatment · chemical',
      body: [
        '<p>Water rests or moves very slowly so heavier particles settle by gravity. This is also called clarification. Settling depends on the velocity of flow, the size, shape and specific gravity of the particles, and the viscosity of the liquid.</p>',
        '<p>Colloids (finer than 0.0001 mm) carry electric charges and will not settle on their own. A coagulant such as alum destabilises them, they form micro-flocs and then bulky flocs that settle.</p>',
        '<ul><li>Factors that promote coagulation-flocculation: velocity gradient, time and pH</li><li>Sedimentation reduces the heavy sediment load before further treatment</li></ul>',
        '<p class="sim">In the simulation: raise the alum dose and more colloids grow into flocs and sink. A longer settling time also helps. At very high doses colloid removal drops again (over-dosing). That last effect is a teaching simplification, not from the slides.</p>'
      ]
    },
    {
      title: 'Biological treatment', tag: 'Secondary treatment · aerobic or anaerobic',
      body: [
        '<p>Microorganisms such as bacteria and fungi decompose the remaining organic waste and convert it into simpler, stable forms by oxidation and nitrification.</p>',
        '<ul><li>Aerobic: activated sludge process, trickling filter, waste stabilization pond</li><li>Anaerobic: anaerobic baffled reactor (ABR), anaerobic filter, up-flow anaerobic sludge blanket (UASB)</li></ul>',
        '<p class="sim">In the simulation: aerobic mode removes more organic matter and shows air bubbles. Anaerobic mode removes less, keeps a sludge blanket at the bottom and collects biogas under a dome. The percentages are teaching values.</p>'
      ]
    },
    {
      title: 'Fine filtration', tag: 'Tertiary treatment',
      body: [
        '<p>Filtration removes colloidal and suspended matter left after sedimentation and reduces the bacterial load. Water passes through a thick layer of sand or porous material that retains impurities on its surface and in its pores.</p>',
        '<ul><li>The apparatus is the filter; the porous material is the filtering medium</li><li>Types: single flow closed pressure, horizontal flow pressure, dual media, upflow sand, mechanical</li></ul>',
        '<p class="note">The slides list filtration under primary chemical treatment, but the flow diagram shows fine filtration in the tertiary step. The simulation follows the diagram.</p>',
        '<p class="sim">In the simulation: fine particles are trapped in the sand bed.</p>'
      ]
    },
    {
      title: 'Disinfection (polishing)', tag: 'Final polishing step',
      body: [
        '<p>The last box in the flow diagram. Disinfection polishes the effluent before it is discharged to the water body.</p>',
        '<p class="sim">In the simulation: UV lamps (or chlorine in a real plant) kill almost all remaining pathogens. Nothing else is removed here.</p>'
      ]
    }
  ];

  /* =====================================================================
     State
  ===================================================================== */
  const S = {
    running: true,
    speed: 1,
    flow: 1,
    alum: 30,
    settle: 2,
    mode: 'aerobic',
    mix: { debris: 3, grit: 3, oil: 2, colloid: 5, organic: 8, pathogen: 4 }
  };

  const stages = [
    { id: 'screen', name: 'Screening',     tag: 'physical',   speed: 1.0,  hopper: true  },
    { id: 'grit',   name: 'Grit chamber',  tag: 'physical',   speed: 0.5,  hopper: true  },
    { id: 'flot',   name: 'Flotation',     tag: 'physical',   speed: 0.5,  hopper: false },
    { id: 'sed',    name: 'Sedimentation', tag: 'chemical',   speed: 0.35, hopper: true  },
    { id: 'bio',    name: 'Biological',    tag: 'aerobic',    speed: 0.4,  hopper: true  },
    { id: 'filter', name: 'Filtration',    tag: 'sand bed',   speed: 0.6,  hopper: false },
    { id: 'disinf', name: 'Disinfection',  tag: 'UV / chlorine', speed: 0.6, hopper: false }
  ];
  stages.forEach((s, i) => {
    s.x0 = STAGE_X0 + i * (STAGE_W + GAP);
    s.x1 = s.x0 + STAGE_W;
    s.enabled = true;
    s.removed = {};
    s.sludge = 0;
    s.scum = 0;
    s.pumping = false;
  });
  const LAST_X1 = stages[stages.length - 1].x1;

  const GROUPS = [
    { label: 'Primary treatment', sub: 'Physical, then chemical', from: 0, to: 3, color: '#2d5f73' },
    { label: 'Secondary',         sub: 'Biological',              from: 4, to: 4, color: '#2f7a5c' },
    { label: 'Tertiary',          sub: 'Advanced',                from: 5, to: 5, color: '#46689c' },
    { label: 'Polishing',         sub: 'Disinfection',            from: 6, to: 6, color: '#69589f' }
  ];

  const WATER = ['#8b7a58', '#8d7f5f', '#928a6a', '#8da28c', '#6fa595', '#6cb4c6', '#86d3e3'].map(hex2rgb);
  const DIRTY = hex2rgb('#8b7a58');
  const CLEAR = hex2rgb('#a6e3f0');

  let parts = [];
  let puffs = [];
  const stats = {};
  let sludgeTreated = 0;
  let quality = 0;
  let selected = 3;
  let T = 0, spawnAcc = 0;

  /* =====================================================================
     Treatment efficiencies (probability that a particle is removed when
     it enters a stage)
  ===================================================================== */
  function efficiency(id, type) {
    switch (id) {
      case 'screen':
        return type === 'debris' ? 0.97 : 0;

      case 'grit':
        if (type === 'grit') return 0.92;
        if (type === 'debris') return 0.5;
        return 0;

      case 'flot':
        return type === 'oil' ? 0.88 : 0;

      case 'sed': {
        const f = Math.min(1, 0.7 + 0.15 * S.settle);
        if (type === 'grit') return 0.85 * f;
        if (type === 'debris') return 0.5;
        if (type === 'organic') return 0.2 + 0.075 * S.settle;
        if (type === 'oil') return 0.3 * f;
        if (type === 'pathogen') return 0.15 * f;
        if (type === 'colloid') {
          const coag = 0.55 * (1 - Math.exp(-S.alum / 30));
          const over = S.alum > 80 ? 0.15 * (S.alum - 80) / 20 : 0;
          return clamp(0.08 + coag - over, 0.02, 0.9) * f;
        }
        return 0;
      }

      case 'bio': {
        const aer = S.mode === 'aerobic';
        if (type === 'organic')  return aer ? 0.92 : 0.72;
        if (type === 'pathogen') return aer ? 0.40 : 0.30;
        if (type === 'colloid')  return aer ? 0.20 : 0.15;
        return 0;
      }

      case 'filter':
        if (type === 'grit' || type === 'debris') return 0.9;
        if (type === 'colloid') return 0.85;
        if (type === 'organic') return 0.4;
        if (type === 'pathogen') return 0.5;
        if (type === 'oil') return 0.5;
        return 0;

      case 'disinf':
        return type === 'pathogen' ? 0.995 : 0;
    }
    return 0;
  }

  // How a removed particle is animated
  function kindFor(id, type) {
    switch (id) {
      case 'screen': return 'stick';
      case 'flot':   return 'float';
      case 'sed':    return type === 'colloid' ? 'floc' : (type === 'oil' ? 'float' : 'sink');
      case 'bio':    return type === 'organic' ? 'digest' : 'sink';
      case 'disinf': return 'kill';
      default:       return 'sink';
    }
  }

  /* =====================================================================
     Particles
  ===================================================================== */
  function pickType() {
    let total = 0;
    for (const k of TYPE_KEYS) total += S.mix[k];
    if (total <= 0) return null;
    let r = Math.random() * total;
    for (const k of TYPE_KEYS) {
      r -= S.mix[k];
      if (r <= 0) return k;
    }
    return TYPE_KEYS[0];
  }

  function spawn() {
    const type = pickType();
    if (!type) return;
    const info = TYPES[type];
    parts.push({
      type, x: -10, y: LANE_MID, yo: rand(0.1, 0.9),
      r: info.r, r0: info.r, alpha: 1, age: 0,
      phase: rand(0, 6.28), sf: rand(0.9, 1.1),
      state: 'flow', stage: -1, kind: '', t: 0, rest: 0, vy: 0, dx: 0, ty: 0, dead: false
    });
    stats[type].in++;
  }

  function laneHeight(x) {
    const full = LANE_BOT - LANE_TOP, pipe = 30;
    if (x < STAGE_X0) return pipe + (full - pipe) * clamp((x + 10) / (STAGE_X0 + 10), 0, 1);
    if (x > LAST_X1)  return full - (full - pipe) * clamp((x - LAST_X1) / (W - LAST_X1), 0, 1);
    return full;
  }

  function zoneSpeed(x) {
    for (const s of stages) if (x >= s.x0 && x < s.x1) return s.speed;
    return 1;
  }
  function inTank(x) { return x >= STAGE_X0 && x < LAST_X1; }

  function updateFlow(p, dt) {
    p.x += BASE_SPEED * S.flow * zoneSpeed(p.x) * dt * p.sf;
    if (inTank(p.x)) p.yo = clamp(p.yo + TYPES[p.type].bias * dt * 0.12, 0.02, 0.98);
    p.y = LANE_MID + (p.yo - 0.5) * laneHeight(p.x) + Math.sin(p.age * 2 + p.phase) * 2.5;

    const next = p.stage + 1;
    if (next < stages.length && p.x >= stages[next].x0 + 6) {
      p.stage = next;
      enterStage(p, next);
    }
    if (p.x > W + 10) { stats[p.type].out++; p.dead = true; }
  }

  function enterStage(p, i) {
    const s = stages[i];
    if (!s.enabled) return;
    if (Math.random() >= efficiency(s.id, p.type)) return;

    p.state = 'removing';
    p.kind = kindFor(s.id, p.type);
    p.t = 0; p.rest = 0; p.vy = 0;
    p.dx = rand(-10, 10);
    if (p.kind === 'sink')  p.ty = s.id === 'filter' ? TANK_BOT - 30 + rand(0, 22) : BIN_TOP + 8 + rand(0, 40);
    if (p.kind === 'float') p.ty = TANK_TOP + 7 + rand(0, 6);

    s.removed[p.type] = (s.removed[p.type] || 0) + 1;
    stats[p.type].removed++;
  }

  function puff(x, y, aerobic) {
    puffs.push({ x, y, vy: -28, life: 1.6, max: 1.6, r: aerobic ? 2 : 2.6, color: aerobic ? '#d6e0e4' : '#e6c34a' });
  }

  function finish(p) {
    const s = stages[p.stage];
    if (p.kind === 'float') {
      s.scum = Math.min(60, s.scum + SLUDGE_WEIGHT[p.type]);
    } else if (p.kind === 'digest') {
      puff(p.x, p.y, S.mode === 'aerobic');
      if (Math.random() < (S.mode === 'aerobic' ? 0.3 : 0.12)) s.sludge += 0.8;
    } else if (p.kind !== 'kill') {
      s.sludge += SLUDGE_WEIGHT[p.type];
    }
    p.dead = true;
  }

  function updateRemoving(p, dt) {
    const s = stages[p.stage];
    const cx = (s.x0 + s.x1) / 2;
    p.t += dt;

    switch (p.kind) {
      case 'stick':
        p.x += (cx + 4 - p.x) * Math.min(1, dt * 8);
        if (p.t > 1.5) p.alpha -= dt * 2.5;
        if (p.alpha <= 0) finish(p);
        break;

      case 'floc':
        p.r = p.r0 + (4.2 - p.r0) * Math.min(1, p.t / 0.9);
        if (p.t >= 0.9) {
          p.kind = 'sink'; p.t = 0; p.rest = 0; p.vy = 0; p.flocked = true;
          p.ty = BIN_TOP + 8 + rand(0, 40);
        }
        break;

      case 'sink':
        p.vy = Math.min(p.vy + 70 * dt, 90);
        if (p.y < p.ty) p.y = Math.min(p.ty, p.y + p.vy * dt);
        if (p.y > TANK_BOT && s.hopper) p.x += (cx + p.dx - p.x) * Math.min(1, dt * 3);
        if (p.y >= p.ty) {
          p.rest += dt;
          if (p.rest > 0.8) p.alpha -= dt * 2;
          if (p.alpha <= 0) finish(p);
        }
        break;

      case 'float':
        p.vy = Math.max(p.vy - 50 * dt, -70);
        p.y = Math.max(p.ty, p.y + p.vy * dt);
        if (p.y <= p.ty) {
          p.rest += dt;
          if (p.rest > 1.0) p.alpha -= dt * 2;
          if (p.alpha <= 0) finish(p);
        }
        break;

      case 'digest':
        p.r = Math.max(0.1, p.r0 * (1 - p.t / 1.4));
        if (Math.random() < dt * 1.5) puff(p.x, p.y, S.mode === 'aerobic');
        if (p.t >= 1.4) finish(p);
        break;

      case 'kill':
        p.r = p.r0 * (1 + p.t * 4);
        p.alpha = 1 - p.t / 0.6;
        if (p.t >= 0.6) finish(p);
        break;
    }
  }

  /* =====================================================================
     Simulation step
  ===================================================================== */
  function step(dt) {
    T += dt;

    // inflow
    if (parts.length < 700) {
      spawnAcc += dt * 9 * S.flow;
      while (spawnAcc >= 1) { spawnAcc -= 1; spawn(); }
    }

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.state === 'flow') updateFlow(p, dt); else updateRemoving(p, dt);
      if (p.dead) parts.splice(i, 1);
    }

    for (let i = puffs.length - 1; i >= 0; i--) {
      const f = puffs[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0 || f.y < TANK_TOP) puffs.splice(i, 1);
    }

    for (const s of stages) {
      // skimmer removes scum slowly
      s.scum = Math.max(0, s.scum - dt * 0.6);

      const level = 1 - Math.exp(-s.sludge / 50);
      if (s.id === 'sed' || s.id === 'bio') {
        if (!s.pumping && level > 0.72) s.pumping = true;
        if (s.pumping) {
          const amt = Math.min(s.sludge, dt * 9);
          s.sludge -= amt;
          sludgeTreated += amt;
          if (1 - Math.exp(-s.sludge / 50) < 0.3) s.pumping = false;
        }
      } else {
        s.sludge = Math.min(s.sludge, 150);   // dumpsters and filter bed are emptied elsewhere
      }
    }
  }

  /* =====================================================================
     Drawing
  ===================================================================== */
  const canvas = $('#plant');
  const ctx = canvas.getContext('2d');

  function fitCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function waterColor(i) { return WATER[i]; }

  function hopperPath(s) {
    const cx = (s.x0 + s.x1) / 2;
    ctx.beginPath();
    ctx.moveTo(s.x0 + 8, BIN_TOP);
    ctx.lineTo(s.x1 - 8, BIN_TOP);
    ctx.lineTo(cx + 22, BIN_BOT);
    ctx.lineTo(cx - 22, BIN_BOT);
    ctx.closePath();
  }

  function bubbles(s, n, color, speed) {
    const w = s.x1 - s.x0 - 16, h = TANK_BOT - TANK_TOP - 8;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    for (let k = 0; k < n; k++) {
      const prog = (T * speed + k * 0.137) % 1;
      const bx = s.x0 + 8 + ((k * 53.7) % w) + Math.sin(T * 2 + k) * 2;
      const by = TANK_BOT - 4 - prog * h;
      ctx.beginPath();
      ctx.arc(bx, by, 1.4 + (k % 3) * 0.7, 0, 6.283);
      ctx.stroke();
    }
  }

  function decor(s, i) {
    const cx = (s.x0 + s.x1) / 2;
    switch (s.id) {
      case 'screen': {
        ctx.strokeStyle = '#3d4a50';
        ctx.lineWidth = 2;
        for (let k = 0; k < 7; k++) {
          const x = cx - 10 + k * 4;
          ctx.beginPath();
          ctx.moveTo(x, TANK_TOP + 2);
          ctx.lineTo(x + 14, TANK_BOT - 2);
          ctx.stroke();
        }
        break;
      }
      case 'flot':
        bubbles(s, 18, 'rgba(255,255,255,.7)', 0.5);
        break;
      case 'sed': {
        const sx = s.x0 + 14 + (Math.sin(T * 0.3) * 0.5 + 0.5) * (s.x1 - s.x0 - 28);
        ctx.fillStyle = '#3d4a50';
        ctx.beginPath();
        ctx.moveTo(sx - 6, TANK_BOT);
        ctx.lineTo(sx + 6, TANK_BOT);
        ctx.lineTo(sx, TANK_BOT - 12);
        ctx.fill();
        break;
      }
      case 'bio':
        if (S.mode === 'aerobic') {
          bubbles(s, 26, 'rgba(255,255,255,.75)', 0.45);
          ctx.fillStyle = '#3d4a50';
          for (let x = s.x0 + 14; x < s.x1 - 10; x += 14) ctx.fillRect(x, TANK_BOT - 3, 6, 3);
        } else {
          ctx.fillStyle = 'rgba(92,62,36,.55)';              // sludge blanket
          ctx.fillRect(s.x0, TANK_BOT - 34, s.x1 - s.x0, 34);
          bubbles(s, 14, 'rgba(230,195,74,.95)', 0.3);
          ctx.fillStyle = 'rgba(230,195,74,.28)';            // biogas dome
          ctx.fillRect(s.x0, TANK_TOP, s.x1 - s.x0, 14);
          ctx.fillStyle = '#3d4a50';
          ctx.font = `600 10px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.fillText('biogas', cx, TANK_TOP + 11);
        }
        break;
      case 'filter': {
        const bedTop = TANK_BOT - 34;
        ctx.fillStyle = '#d8c89a';
        ctx.fillRect(s.x0, bedTop, s.x1 - s.x0, 20);
        ctx.fillStyle = '#9a9a96';
        ctx.fillRect(s.x0, bedTop + 20, s.x1 - s.x0, 14);
        ctx.fillStyle = 'rgba(0,0,0,.18)';
        for (let k = 0; k < 40; k++) {
          const x = s.x0 + ((k * 37.1) % (s.x1 - s.x0));
          const y = bedTop + 3 + ((k * 13.7) % 28);
          ctx.fillRect(x, y, 2, 2);
        }
        break;
      }
      case 'disinf': {
        for (const y of [150, 232]) {
          const glow = 0.55 + 0.25 * Math.sin(T * 6 + y);
          ctx.fillStyle = `rgba(150,110,255,${glow * 0.28})`;
          ctx.fillRect(s.x0 + 10, y - 7, s.x1 - s.x0 - 20, 14);
          ctx.fillStyle = `rgba(190,160,255,${glow})`;
          ctx.fillRect(s.x0 + 10, y - 2, s.x1 - s.x0 - 20, 4);
        }
        break;
      }
    }
  }

  function drawStage(s, i) {
    const w = s.x1 - s.x0;
    const cx = (s.x0 + s.x1) / 2;

    // water
    ctx.fillStyle = rgb(waterColor(i), 0.92);
    ctx.fillRect(s.x0, TANK_TOP, w, TANK_BOT - TANK_TOP);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.fillRect(s.x0, TANK_TOP, w, 3);

    decor(s, i);

    // scum layer on the surface
    if (s.scum > 0.3 && (s.id === 'flot' || s.id === 'sed')) {
      ctx.fillStyle = 'rgba(214,150,24,.85)';
      ctx.fillRect(s.x0, TANK_TOP, w, Math.min(9, 1.5 + s.scum * 0.22));
    }

    // sludge hopper
    if (s.hopper) {
      hopperPath(s);
      ctx.fillStyle = '#e9eef0';
      ctx.fill();
      const level = 1 - Math.exp(-s.sludge / 50);
      ctx.save();
      hopperPath(s);
      ctx.clip();
      ctx.fillStyle = '#7a5a3f';
      const lh = level * (BIN_BOT - BIN_TOP);
      ctx.fillRect(s.x0, BIN_BOT - lh, w, lh + 2);
      ctx.restore();
      hopperPath(s);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // floor, with the opening above the hopper
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (s.hopper) {
      ctx.moveTo(s.x0, TANK_BOT); ctx.lineTo(s.x0 + 8, TANK_BOT);
      ctx.moveTo(s.x1 - 8, TANK_BOT); ctx.lineTo(s.x1, TANK_BOT);
    } else {
      ctx.moveTo(s.x0, TANK_BOT); ctx.lineTo(s.x1, TANK_BOT);
    }
    // partitions with a wide opening in the middle
    ctx.moveTo(s.x0, TANK_TOP - 4); ctx.lineTo(s.x0, TANK_TOP + 22);
    ctx.moveTo(s.x0, TANK_BOT - 22); ctx.lineTo(s.x0, TANK_BOT);
    ctx.moveTo(s.x1, TANK_TOP - 4); ctx.lineTo(s.x1, TANK_TOP + 22);
    ctx.moveTo(s.x1, TANK_BOT - 22); ctx.lineTo(s.x1, TANK_BOT);
    ctx.stroke();

    // pumping pipe from sludge hoppers to the sludge treatment box
    if (s.id === 'sed' || s.id === 'bio') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, BIN_BOT);
      ctx.lineTo(cx, 372);
      ctx.stroke();
      if (s.pumping) {
        ctx.strokeStyle = '#d8b484';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 6]);
        ctx.lineDashOffset = -T * 40;
        ctx.beginPath();
        ctx.moveTo(cx, BIN_BOT);
        ctx.lineTo(cx, 372);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // labels
    const removedTotal = Object.values(s.removed).reduce((a, b) => a + b, 0);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(s.name, cx, 80);
    ctx.fillStyle = '#5a7480';
    ctx.font = `12px ${FONT}`;
    ctx.fillText(s.id === 'bio' ? S.mode : s.tag, cx, 94);
    ctx.fillStyle = '#17566a';
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText(`${removedTotal} removed`, cx, 107);

    // bypass overlay
    if (!s.enabled) {
      ctx.fillStyle = 'rgba(230,237,239,.82)';
      ctx.fillRect(s.x0, TANK_TOP, w, TANK_BOT - TANK_TOP);
      ctx.fillStyle = '#5a7480';
      ctx.font = `600 13px ${FONT}`;
      ctx.fillText('bypassed', cx, LANE_MID + 4);
    }

    // selection outline
    if (i === selected) {
      ctx.strokeStyle = '#f0b429';
      ctx.lineWidth = 3;
      ctx.strokeRect(s.x0 - 2, 72, w + 4, (s.hopper ? BIN_BOT : TANK_BOT) - 72 + 4);
    }
  }

  function drawHeaders() {
    for (const g of GROUPS) {
      const x0 = stages[g.from].x0, x1 = stages[g.to].x1;
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x0, 12, x1 - x0, 44, 6) : ctx.rect(x0, 12, x1 - x0, 44);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = `600 14px ${FONT}`;
      ctx.fillText(g.label, (x0 + x1) / 2, 31);
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.font = `12px ${FONT}`;
      ctx.fillText(g.sub, (x0 + x1) / 2, 47);
    }
  }

  function drawPipes() {
    // inlet
    ctx.fillStyle = rgb(DIRTY, 0.95);
    ctx.fillRect(0, 177, STAGE_X0, 30);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 177); ctx.lineTo(STAGE_X0, 177);
    ctx.moveTo(0, 207); ctx.lineTo(STAGE_X0, 207);
    ctx.stroke();

    // outlet colour follows overall removal
    const oc = mixRgb(DIRTY, CLEAR, clamp(quality, 0, 1));
    ctx.fillStyle = rgb(oc, 0.95);
    ctx.fillRect(LAST_X1, 177, W - LAST_X1, 30);
    ctx.beginPath();
    ctx.moveTo(LAST_X1, 177); ctx.lineTo(W, 177);
    ctx.moveTo(LAST_X1, 207); ctx.lineTo(W, 207);
    ctx.stroke();

    ctx.fillStyle = '#5a7480';
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('Raw', 6, 160);
    ctx.fillText('effluent', 6, 172);
    ctx.textAlign = 'right';
    ctx.fillText('Treated', W - 6, 160);
    ctx.fillText('effluent', W - 6, 172);
  }

  function drawSludgeBox() {
    const a = stages[3], b = stages[4];
    const x0 = (a.x0 + a.x1) / 2 - 20, x1 = (b.x0 + b.x1) / 2 + 20;
    ctx.fillStyle = '#e4d6c6';
    ctx.fillRect(x0, 372, x1 - x0, 50);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, 372, x1 - x0, 50);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('Sludge treatment', (x0 + x1) / 2, 393);
    ctx.fillStyle = '#5a7480';
    ctx.font = `12px ${FONT}`;
    ctx.fillText(`${Math.round(sludgeTreated)} units received`, (x0 + x1) / 2, 410);
  }

  function drawParticle(p) {
    const info = TYPES[p.type];
    ctx.globalAlpha = clamp(p.alpha, 0, 1);

    if (p.kind === 'kill') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 6.283);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#7b5cd6';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }

    let color = info.color;
    if (p.flocked || p.kind === 'floc') color = '#a8946a';

    if (p.type === 'debris') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase);
      ctx.fillStyle = color;
      ctx.fillRect(-p.r * 1.2, -p.r * 0.7, p.r * 2.4, p.r * 1.4);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 6.283);
      ctx.fillStyle = color;
      ctx.fill();
      if (p.type === 'colloid' || p.flocked || p.kind === 'floc') {
        ctx.strokeStyle = 'rgba(60,45,20,.55)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      if (p.type === 'oil') {
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.beginPath();
        ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.35, 0, 6.283);
        ctx.fill();
      }
      if (p.type === 'pathogen') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawPuffs() {
    for (const f of puffs) {
      ctx.globalAlpha = clamp(f.life / f.max, 0, 1) * 0.9;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.283);
      ctx.fillStyle = f.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawHeaders();
    drawPipes();
    stages.forEach(drawStage);
    drawSludgeBox();
    for (const p of parts) drawParticle(p);
    drawPuffs();
  }

  /* =====================================================================
     UI: stage info, results, controls
  ===================================================================== */
  const tabsEl = $('#stage-tabs');
  const rowsEl = $('#rows');
  const rowRefs = {};

  function buildLegend() {
    $('#legend').innerHTML = TYPE_KEYS.map(k =>
      `<li><i style="background:${TYPES[k].color}"></i>${TYPES[k].label}</li>`).join('');
  }

  function buildTabs() {
    tabsEl.innerHTML = '';
    stages.forEach((s, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = s.name;
      b.addEventListener('click', () => selectStage(i));
      tabsEl.appendChild(b);
    });
  }

  function buildRows() {
    rowsEl.innerHTML = '';
    TYPE_KEYS.forEach(k => {
      const d = document.createElement('div');
      d.className = 'row';
      d.innerHTML =
        `<div class="head"><span><i class="dot" style="background:${TYPES[k].color}"></i>${TYPES[k].label}</span><span>–</span></div>` +
        `<div class="track"><div class="bar"></div></div>` +
        `<div class="count">0 in · 0 out</div>`;
      rowsEl.appendChild(d);
      rowRefs[k] = { pct: $('.head span:last-child', d), bar: $('.bar', d), count: $('.count', d) };
    });
  }

  function selectStage(i) {
    selected = i;
    const info = INFO[i];
    $('#info-title').textContent = info.title;
    $('#info-tag').textContent = info.tag;
    $('#info-body').innerHTML = info.body.join('');
    $$('button', tabsEl).forEach((b, k) => b.setAttribute('aria-pressed', k === i ? 'true' : 'false'));
    updateRemovedList();
  }

  function updateRemovedList() {
    const s = stages[selected];
    const items = TYPE_KEYS.map(k =>
      `<li><span>${TYPES[k].label}</span><span>${s.removed[k] || 0}</span></li>`);
    $('#info-removed').innerHTML = items.join('');
  }

  function updateUI() {
    let wSum = 0, wRem = 0;
    for (const k of TYPE_KEYS) {
      const st = stats[k];
      const done = st.removed + st.out;
      const pct = done ? (st.removed / done) * 100 : null;
      rowRefs[k].pct.textContent = pct === null ? '–' : pct.toFixed(0) + '%';
      rowRefs[k].bar.style.width = (pct === null ? 0 : pct) + '%';
      rowRefs[k].count.textContent = `${st.in} in · ${st.out} discharged`;
      wSum += OVERALL_WEIGHT[k] * done;
      wRem += OVERALL_WEIGHT[k] * st.removed;
    }
    const overall = wSum ? (wRem / wSum) * 100 : null;
    quality = overall === null ? 0 : overall / 100;
    $('#overall').textContent = overall === null ? '–' : overall.toFixed(0) + '%';
    $('#sludge-line').textContent = `Sludge sent to treatment: ${Math.round(sludgeTreated)} units.`;
    updateRemovedList();
  }

  function resetSim() {
    parts = [];
    puffs = [];
    sludgeTreated = 0;
    spawnAcc = 0;
    TYPE_KEYS.forEach(k => { stats[k] = { in: 0, removed: 0, out: 0 }; });
    stages.forEach(s => { s.removed = {}; s.sludge = 0; s.scum = 0; s.pumping = false; });
    updateUI();
  }

  /* ----- controls ----- */
  function setPath(path, value) {
    const keys = path.split('.');
    let o = S;
    while (keys.length > 1) o = o[keys.shift()];
    o[keys[0]] = value;
  }

  function bindControls() {
    $$('input[type="range"][data-bind]').forEach(el => {
      const apply = () => {
        setPath(el.dataset.bind, parseFloat(el.value));
        const out = $('output', el.parentElement);
        if (out) out.textContent = el.value + (el.dataset.unit || '');
      };
      el.addEventListener('input', apply);
      apply();
    });

    $$('input[name="mode"]').forEach(el =>
      el.addEventListener('change', () => { if (el.checked) S.mode = el.value; }));

    $$('input[data-stage]').forEach(el =>
      el.addEventListener('change', () => { stages[+el.dataset.stage].enabled = el.checked; }));

    const presets = {
      domestic: { 'mix.debris': 3, 'mix.grit': 3, 'mix.oil': 2, 'mix.colloid': 5, 'mix.organic': 8, 'mix.pathogen': 4 },
      oily:     { 'mix.debris': 2, 'mix.grit': 2, 'mix.oil': 9, 'mix.colloid': 4, 'mix.organic': 5, 'mix.pathogen': 1 },
      muddy:    { 'mix.debris': 4, 'mix.grit': 7, 'mix.oil': 1, 'mix.colloid': 9, 'mix.organic': 3, 'mix.pathogen': 2 }
    };
    $$('button[data-preset]').forEach(btn =>
      btn.addEventListener('click', () => {
        const preset = presets[btn.dataset.preset];
        for (const key in preset) {
          const el = $(`input[data-bind="${key}"]`);
          el.value = preset[key];
          el.dispatchEvent(new Event('input'));
        }
        resetSim();
      }));

    const runBtn = $('#btn-run');
    const syncRun = () => { runBtn.textContent = S.running ? 'Pause' : 'Run'; };
    runBtn.addEventListener('click', () => { S.running = !S.running; syncRun(); });
    $('#btn-reset').addEventListener('click', resetSim);
    syncRun();

    canvas.addEventListener('click', e => {
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (W / rect.width);
      const y = (e.clientY - rect.top) * (H / rect.height);
      if (y < 60 || y > BIN_BOT) return;
      const i = stages.findIndex(s => x >= s.x0 && x <= s.x1);
      if (i >= 0) selectStage(i);
    });
  }

  /* =====================================================================
     Main loop
  ===================================================================== */
  let last = performance.now();
  let uiAcc = 0;

  function frame(now) {
    const real = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (S.running) {
      let rem = real * S.speed;
      while (rem > 0) {
        const d = Math.min(0.05, rem);
        step(d);
        rem -= d;
      }
    }
    draw();

    uiAcc += real;
    if (uiAcc > 0.25) { uiAcc = 0; updateUI(); }
    requestAnimationFrame(frame);
  }

  /* =====================================================================
     Start
  ===================================================================== */
  fitCanvas();
  buildLegend();
  buildTabs();
  buildRows();
  bindControls();
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    S.running = false;
    $('#btn-run').textContent = 'Run';
  }
  resetSim();
  selectStage(selected);
  requestAnimationFrame(frame);
})();