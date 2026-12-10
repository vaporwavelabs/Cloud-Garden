// Particle fluid core: Clavet-style double-density relaxation SPH (position based) with a spatial hash.
// Pure JS (no three.js) so it can be unit-tested in Node.  World space, gravity -Y.
// Colliders: an island described in island-local space by top/bottom heightmaps + edge distance field
// (moving rigid frame given per step), simple local obstacles (boxes / cylinders), and a cloud heightfield.

export class FluidSim {
  constructor(max = 3000, opts = {}) {
    this.max = max;
    this.h = opts.h ?? 0.1;                 // interaction radius
    this.spacing = opts.spacing ?? 0.045;   // rest spacing
    this.rho0 = opts.rho0 ?? 2.2;
    this.kP = opts.kP ?? 0.15; this.kN = opts.kN ?? 0.8; this.kCoh = opts.kCoh ?? 0.25;   // pressure / near pressure / cohesion
    this.visc = opts.visc ?? 0.06;          // XSPH velocity smoothing
    this.radius = opts.radius ?? 0.022;     // collision radius
    this.maxSpeed = 14;
    this.g = -9.82;
    const F = n => new Float32Array(n);
    this.px = F(max); this.py = F(max); this.pz = F(max);
    this.ox = F(max); this.oy = F(max); this.oz = F(max);
    this.vx = F(max); this.vy = F(max); this.vz = F(max);
    this.dx = F(max); this.dy = F(max); this.dz = F(max);
    this.rho = F(max); this.rhoN = F(max); this.foam = F(max); this.life = F(max); this.age = F(max); this.cloudT = F(max); this.dwell = F(max);
    this.state = new Uint8Array(max);       // 0 dead, 1 live, 2 sinking into cloud
    this.contact = new Uint8Array(max);     // 1 island, 2 cloud
    this.active = new Int32Array(max); this.nActive = 0;
    this.TABLE = 1 << 14; this.cellStart = new Int32Array(this.TABLE + 1); this.cellIdx = new Int32Array(max); this.cellOf = new Int32Array(max);
    this.maxPairs = max * 48; this.pi = new Int32Array(this.maxPairs); this.pj = new Int32Array(this.maxPairs); this.pq = F(this.maxPairs);
    this.pnx = F(this.maxPairs); this.pny = F(this.maxPairs); this.pnz = F(this.maxPairs); this.nPairs = 0;
    this.island = null; this.pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
    this.cloudHeight = null;               // (x,z) => {y, owner}
    this.wind = { x: 0, z: 0 }; this.windK = 0.5;   // wind velocity (m/s) the spray is dragged toward
    this.events = { cloudImpacts: [], islandContacts: 0, cloudContacts: 0, recycled: 0, emitted: 0 };
    this.free = []; for (let i = max - 1; i >= 0; i--) this.free.push(i);
    this.cap = max; this.dwellMin = 6; this.dwellMax = 11;   // live cap (quality), seconds water lingers on a cloud before soaking in
  }
  get liveCount() { return this.max - this.free.length; }
  spawn(x, y, z, vx, vy, vz) {
    if (this.free.length === 0 || this.liveCount >= this.cap) return -1;
    const i = this.free.pop();
    this.px[i] = this.ox[i] = x; this.py[i] = this.oy[i] = y; this.pz[i] = this.oz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.state[i] = 1; this.age[i] = 0; this.cloudT[i] = 0; this.foam[i] = 0; this.life[i] = 1;
    this.dwell[i] = this.dwellMin + Math.random() * (this.dwellMax - this.dwellMin); this.events.emitted++; return i;
  }
  kill(i) { if (this.state[i] === 0) return; this.state[i] = 0; this.py[i] = this.oy[i] = -1e4; this.vx[i] = this.vy[i] = this.vz[i] = 0; this.px[i] = this.ox[i]; this.pz[i] = this.oz[i]; this.free.push(i); this.events.recycled++; }
  killAll() { for (let i = 0; i < this.max; i++) if (this.state[i]) this.kill(i); }
  setCap(n) { this.cap = Math.min(n, this.max); let live = this.liveCount; for (let i = 0; i < this.max && live > this.cap; i++) if (this.state[i]) { this.kill(i); live--; } }

  // ---- island frame helpers (quaternion rotate)
  toLocal(x, y, z, out) { const p = this.pose; x -= p.x; y -= p.y; z -= p.z; rotq(x, y, z, -p.qx, -p.qy, -p.qz, p.qw, out); }
  toWorld(x, y, z, out) { const p = this.pose; rotq(x, y, z, p.qx, p.qy, p.qz, p.qw, out); out[0] += p.x; out[1] += p.y; out[2] += p.z; }
  surfVel(x, y, z, out) { const p = this.pose, rx = x - p.x, ry = y - p.y, rz = z - p.z;
    out[0] = p.vx + p.wy * rz - p.wz * ry; out[1] = p.vy + p.wz * rx - p.wx * rz; out[2] = p.vz + p.wx * ry - p.wy * rx; }

  step(dt) {
    const { px, py, pz, ox, oy, oz, vx, vy, vz, state } = this;
    // active list
    let n = 0; for (let i = 0; i < this.max; i++) if (state[i]) this.active[n++] = i; this.nActive = n;
    const A = this.active, g = this.g * dt, vmax = this.maxSpeed;
    for (let k = 0; k < n; k++) { const i = A[k];
      if (state[i] === 2) { vx[i] *= 0.9; vz[i] *= 0.9; vy[i] = -0.12; }
      else { vy[i] += g; if (!this.contact[i]) { const a = this.windK * dt * (0.25 + 0.75 * this.foam[i]); vx[i] += (this.wind.x - vx[i]) * a; vz[i] += (this.wind.z - vz[i]) * a; } }   // wind drag on airborne water / spray
      const s = Math.hypot(vx[i], vy[i], vz[i]); if (s > vmax) { const f = vmax / s; vx[i] *= f; vy[i] *= f; vz[i] *= f; }
      ox[i] = px[i]; oy[i] = py[i]; oz[i] = pz[i];
      px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
      this.age[i] += dt;
    }
    this.buildPairs();
    this.relax();
    this.collide(dt);
    const inv = 1 / dt;
    for (let k = 0; k < n; k++) { const i = A[k]; if (!state[i]) continue; vx[i] = (px[i] - ox[i]) * inv; vy[i] = (py[i] - oy[i]) * inv; vz[i] = (pz[i] - oz[i]) * inv; }
    this.viscosity();
    // foam: fast or isolated particles
    for (let k = 0; k < n; k++) { const i = A[k]; const s = Math.hypot(vx[i], vy[i], vz[i]);
      const f = Math.min(1, Math.max(0, (s - 4.0) / 4) + Math.max(0, (0.35 - this.rho[i]) * 1.5));
      this.foam[i] += (f - this.foam[i]) * Math.min(1, dt * 10); }
  }
  hash(ix, iy, iz) { return (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (this.TABLE - 1); }
  buildPairs() {
    const { px, py, pz, active: A, nActive: n, cellStart, cellIdx, cellOf, h } = this, inv = 1 / h, T = this.TABLE;
    cellStart.fill(0);
    for (let k = 0; k < n; k++) { const i = A[k]; const c = this.hash(Math.floor(px[i] * inv), Math.floor(py[i] * inv), Math.floor(pz[i] * inv)); cellOf[i] = c; cellStart[c + 1]++; }
    for (let c = 0; c < T; c++) cellStart[c + 1] += cellStart[c];
    const fill = this._fill || (this._fill = new Int32Array(T)); fill.set(cellStart.subarray(0, T));
    for (let k = 0; k < n; k++) { const i = A[k]; cellIdx[fill[cellOf[i]]++] = i; }
    const h2 = h * h, cells = this._cells || (this._cells = new Int32Array(27)); let np = 0; const MP = this.maxPairs;
    const rho = this.rho, rhoN = this.rhoN;
    for (let k = 0; k < n; k++) { const i = A[k]; rho[i] = 0; rhoN[i] = 0; }
    for (let k = 0; k < n; k++) { const i = A[k]; const xi = px[i], yi = py[i], zi = pz[i];
      const cx = Math.floor(xi * inv), cy = Math.floor(yi * inv), cz = Math.floor(zi * inv); let nc = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const hc = this.hash(cx + a, cy + b, cz + c);
        let dup = false; for (let t = 0; t < nc; t++) if (cells[t] === hc) { dup = true; break; } if (!dup) cells[nc++] = hc; }
      for (let t = 0; t < nc; t++) { const hc = cells[t]; for (let e = cellStart[hc], end = cellStart[hc + 1]; e < end; e++) { const j = cellIdx[e]; if (j <= i) continue;
        const dx = px[j] - xi, dy = py[j] - yi, dz = pz[j] - zi, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= h2) continue;
        if (np >= MP) continue; const d = Math.sqrt(d2) || 1e-6, q = d / h; const w = 1 - q, w2 = w * w;
        rho[i] += w2; rho[j] += w2; rhoN[i] += w2 * w; rhoN[j] += w2 * w;
        this.pi[np] = i; this.pj[np] = j; this.pq[np] = q; this.pnx[np] = dx / d; this.pny[np] = dy / d; this.pnz[np] = dz / d; np++; } } }
    this.nPairs = np;
  }
  relax() {
    const { px, py, pz, dx, dy, dz, rho, rhoN, active: A, nActive: n, h, kP, kN, rho0, kCoh } = this;
    for (let k = 0; k < n; k++) { const i = A[k]; dx[i] = dy[i] = dz[i] = 0; }
    const s = 0.5 * h;
    for (let p = 0; p < this.nPairs; p++) { const i = this.pi[p], j = this.pj[p], q = this.pq[p], w = 1 - q;
      let Pi = rho[i] - rho0, Pj = rho[j] - rho0; if (Pi < 0) Pi *= kCoh; if (Pj < 0) Pj *= kCoh;   // weak cohesion when under-dense
      const P = (Pi + Pj) * 0.5, PN = (rhoN[i] + rhoN[j]) * 0.5;
      let D = s * (kP * P * w + kN * PN * w * w); if (D > 0.3 * h) D = 0.3 * h; else if (D < -0.05 * h) D = -0.05 * h;
      const ddx = D * this.pnx[p], ddy = D * this.pny[p], ddz = D * this.pnz[p];
      dx[i] -= ddx; dy[i] -= ddy; dz[i] -= ddz; dx[j] += ddx; dy[j] += ddy; dz[j] += ddz; }
    const lim = 0.5 * this.spacing;
    for (let k = 0; k < n; k++) { const i = A[k]; if (this.state[i] === 2) continue; let ax = dx[i], ay = dy[i], az = dz[i]; const l = Math.hypot(ax, ay, az);
      if (l > lim) { const f = lim / l; ax *= f; ay *= f; az *= f; } px[i] += ax; py[i] += ay; pz[i] += az; }
  }
  viscosity() {
    const { vx, vy, vz, dx, dy, dz, active: A, nActive: n, visc } = this;
    const ws = this.foam; const wsum = this._ws || (this._ws = new Float32Array(this.max));
    for (let k = 0; k < n; k++) { const i = A[k]; dx[i] = dy[i] = dz[i] = 0; wsum[i] = 0; }
    for (let p = 0; p < this.nPairs; p++) { const i = this.pi[p], j = this.pj[p], w = (1 - this.pq[p]); if (!this.state[i] || !this.state[j]) continue;
      const ux = (vx[j] - vx[i]) * w, uy = (vy[j] - vy[i]) * w, uz = (vz[j] - vz[i]) * w;
      dx[i] += ux; dy[i] += uy; dz[i] += uz; dx[j] -= ux; dy[j] -= uy; dz[j] -= uz; wsum[i] += w; wsum[j] += w; }
    for (let k = 0; k < n; k++) { const i = A[k]; const f = visc / Math.max(1, wsum[i] * visc * 2); vx[i] += dx[i] * f; vy[i] += dy[i] * f; vz[i] += dz[i] * f; }
  }
  collide(dt) {
    const { px, py, pz, ox, oy, oz, state, active: A, nActive: n, radius: r } = this, L = this._l || (this._l = [0, 0, 0]), W = this._w || (this._w = [0, 0, 0]), S = this._s || (this._s = [0, 0, 0]);
    const isl = this.island, ch = this.cloudHeight;
    for (let k = 0; k < n; k++) { const i = A[k]; this.contact[i] = 0; if (state[i] === 0) continue;
      // ---- island (local frame)
      if (isl && state[i] === 1) {
        this.toLocal(px[i], py[i], pz[i], L); const hit = isl.collide(L, r);
        if (hit) { this.toWorld(L[0], L[1], L[2], W);
          // friction: blend tangential motion toward the surface velocity (water is dragged along by a spinning island)
          this.surfVel(W[0], W[1], W[2], S); const f = isl.friction;
          const mvx = W[0] - ox[i], mvy = W[1] - oy[i], mvz = W[2] - oz[i];     // this step's displacement
          const sx = S[0] * dt, sy = S[1] * dt, sz = S[2] * dt;
          px[i] = W[0] + (sx - mvx) * f * (hit === 1 ? 1 : 0.5); py[i] = W[1]; pz[i] = W[2] + (sz - mvz) * f * (hit === 1 ? 1 : 0.5);
          if (hit === 1) {   // inelastic on the grass: drop the into/out-of-surface part of the motion (relative to the moving surface)
            const N = isl.n; rotq(N[0], N[1], N[2], this.pose.qx, this.pose.qy, this.pose.qz, this.pose.qw, S);
            const rx = (px[i] - ox[i]) - sx, ry = (py[i] - oy[i]) - sy, rz = (pz[i] - oz[i]) - sz, rn = rx * S[0] + ry * S[1] + rz * S[2];
            ox[i] += rn * S[0]; oy[i] += rn * S[1]; oz[i] += rn * S[2]; }
          this.contact[i] = 1; this.events.islandContacts++;
          if (this.age[i] > 7 && this.cloudT[i] === 0) state[i] = 2; }   // puddles soak into the grass
      }
      // ---- clouds
      if (ch) { const c = ch(px[i], pz[i]);
        if (state[i] === 1 && py[i] < c.y + r) {
          const vyi = (py[i] - oy[i]) / dt;
          if (this.cloudT[i] === 0) { this.cloudT[i] = 1e-4; if (vyi < -1.0) this.events.cloudImpacts.push(px[i], c.y, pz[i], -vyi, c.owner); }
          py[i] = c.y + r; oy[i] = Math.max(oy[i], py[i] - 0.004); const f = 0.12; px[i] -= (px[i] - ox[i]) * f; pz[i] -= (pz[i] - oz[i]) * f; this.contact[i] = 2; this.events.cloudContacts++; }
        if (this.cloudT[i] > 0) { this.cloudT[i] += dt; if (state[i] === 1 && this.cloudT[i] > this.dwell[i]) state[i] = 2; }
        if (state[i] === 2 && this.cloudT[i] === 0) { this.life[i] = Math.max(0, this.life[i] - dt * 1.2); if (this.life[i] <= 0) { this.kill(i); continue; } }
        if (state[i] === 2 && this.cloudT[i] > 0) { this.life[i] = Math.max(0, this.life[i] - dt * 1.2); if (py[i] < c.y - 0.12 || this.life[i] <= 0) { this.kill(i); continue; } }
      }
      if (py[i] < -25 || this.age[i] > 30) this.kill(i);
    }
  }
}
function rotq(x, y, z, qx, qy, qz, qw, out) {   // v' = q v q*
  const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
  out[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy; out[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz; out[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
}

// Island collider in island-local space: top/bottom heightmaps over XZ, edge distance field, plus obstacles.
export class IslandCollider {
  constructor({ x0, z0, cs, nx, nz, top, bot, valid }) {
    Object.assign(this, { x0, z0, cs, nx, nz, top, bot, valid }); this.n = [0, 1, 0]; this.friction = 0.12; this.obstacles = [];
    // chamfer distance-to-edge inside the footprint (world units)
    const N = nx * nz, d = new Float32Array(N).fill(1e9);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const k = i * nz + j; if (!valid[k]) d[k] = 0; else if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1) d[k] = cs * 0.5; }
    const pass = (i, j, di, dj, w) => { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) return; const k = i * nz + j, kk = ii * nz + jj; if (d[kk] + w < d[k]) d[k] = d[kk] + w; };
    const a = cs, b = cs * Math.SQRT2;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { pass(i, j, -1, 0, a); pass(i, j, 0, -1, a); pass(i, j, -1, -1, b); pass(i, j, -1, 1, b); }
    for (let i = nx - 1; i >= 0; i--) for (let j = nz - 1; j >= 0; j--) { pass(i, j, 1, 0, a); pass(i, j, 0, 1, a); pass(i, j, 1, 1, b); pass(i, j, 1, -1, b); }
    this.edge = d;
  }
  cell(x, z) { const i = Math.floor((x - this.x0) / this.cs), j = Math.floor((z - this.z0) / this.cs); if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -1; return i * this.nz + j; }
  topAt(x, z) {   // bilinear top height (only for valid cells)
    const fx = (x - this.x0) / this.cs - 0.5, fz = (z - this.z0) / this.cs - 0.5; let i = Math.floor(fx), j = Math.floor(fz); const tx = fx - i, tz = fz - j;
    const g = (ii, jj) => { ii = Math.max(0, Math.min(this.nx - 1, ii)); jj = Math.max(0, Math.min(this.nz - 1, jj)); const k = ii * this.nz + jj; return this.valid[k] ? this.top[k] : NaN; };
    const a = g(i, j), b = g(i + 1, j), c = g(i, j + 1), d = g(i + 1, j + 1); const c0 = this.top[this.cell(x, z)];
    const f = v => (isNaN(v) ? c0 : v); return (f(a) * (1 - tx) + f(b) * tx) * (1 - tz) + (f(c) * (1 - tx) + f(d) * tx) * tz;
  }
  // returns 0 no hit, 1 top surface, 2 side/bottom/obstacle; modifies L in place
  collide(L, r) {
    let x = L[0], y = L[1], z = L[2], res = 0;
    for (const o of this.obstacles) {   // obstacles first (house, trunk)
      if (y < o.y0 || y > o.y1) continue;
      if (o.type === 'cyl') { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); if (d < o.r + r) { const s = (o.r + r) / (d || 1e-6); x = o.x + dx * s; z = o.z + dz * s; res = 2; } }
      else { const c = o.c, s = o.s, lx = (x - o.x) * c + (z - o.z) * s, lz = -(x - o.x) * s + (z - o.z) * c; const hx = o.hx + r, hz = o.hz + r;
        if (Math.abs(lx) < hx && Math.abs(lz) < hz) { let nx = lx, nz = lz; if (hx - Math.abs(lx) < hz - Math.abs(lz)) nx = Math.sign(lx) * hx; else nz = Math.sign(lz) * hz;
          x = o.x + nx * c - nz * s; z = o.z + nx * s + nz * c; res = 2; } }
    }
    const k = this.cell(x, z);
    if (k >= 0 && this.valid[k]) { const top = this.topAt(x, z) + r, bot = this.bot[k] - r;
      if (y < top && y > bot) { const dTop = top - y, dBot = y - bot, dSide = this.edge[k] + r;
        if (dTop <= dBot && dTop <= dSide * 1.5) {   // push out along the heightmap normal so channel banks act as walls
          const e = this.cs; const gx = (this.topAt(x + e, z) - this.topAt(x - e, z)) / (2 * e), gz = (this.topAt(x, z + e) - this.topAt(x, z - e)) / (2 * e);
          const il = 1 / Math.sqrt(1 + gx * gx + gz * gz), nx = -gx * il, ny = il, nz = -gz * il; const d = dTop * ny;
          x += nx * d; y += ny * d; z += nz * d; this.n[0] = nx; this.n[1] = ny; this.n[2] = nz; res = 1; }
        else if (dBot < dSide) { y = bot; res = 2; }
        else { const i = Math.floor((x - this.x0) / this.cs), j = Math.floor((z - this.z0) / this.cs), e = (ii, jj) => this.edge[Math.max(0, Math.min(this.nx - 1, ii)) * this.nz + Math.max(0, Math.min(this.nz - 1, jj))];
          let gx = e(i + 1, j) - e(i - 1, j), gz = e(i, j + 1) - e(i, j - 1); const gl = Math.hypot(gx, gz) || 1; x -= gx / gl * dSide; z -= gz / gl * dSide; res = 2; } } }
    L[0] = x; L[1] = y; L[2] = z; return res;
  }
}
