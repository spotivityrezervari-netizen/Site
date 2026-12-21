/* "Firul Spotivity" (14.12.2026, owner-approved handoff "Predare design Firul Spotivity"):
 * the S curve of the line logo continues as a thin thread from the hero logo, past a ring at
 * every sport section, to the small logo in the footer, drawn while scrolling; behind the page
 * one line-art ball per sport rolls in 3D. Decoration only: aria-hidden, no focus, no pointer.
 * Runs only on the full homepage (all five sport sections visible); sport, city and base pages
 * share the template and stay without it. Geometry is the handoff's reference code. */
(() => {
    const shell = document.querySelector('.home-shell');
    const thread = document.getElementById('fir-thread');
    const balls = document.getElementById('fir-balls');
    const logo = document.getElementById('fir-logo');
    const end = document.getElementById('fir-end');
    if (!shell || !thread || !balls || !logo || !end) return;
    const line = document.getElementById('fir-line');
    const comet = document.getElementById('fir-comet');
    const gradient = document.getElementById('fir-gradient');
    const main = document.getElementById('home-main');
    const hero = document.querySelector('.home-welcome');
    const sections = [...document.querySelectorAll('.home-sport-hero')];
    const nodes = sections.map(section => section.querySelector('.fir-node'));
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let len = 0, on = false;

    const visible = el => !!el && el.getClientRects().length > 0 && el.offsetHeight > 0;
    // The full homepage: main shown and every sport section shown (sport pages show one).
    const isHome = () => visible(main) && visible(hero) && sections.length === 5 && sections.every(visible) && nodes.every(Boolean);
    const box = el => {
        const r = el.getBoundingClientRect(), f = shell.getBoundingClientRect();
        return { x: r.left - f.left, y: r.top - f.top, w: r.width, h: r.height };
    };

    // ---- the thread -------------------------------------------------------------------
    let narrow = false, edge = false, lane = 0;
    function draw() {
        const W = shell.clientWidth;
        // Left lane: just outside the widest content of the sport sections (photo or court row).
        let left = W;
        for (const section of sections) {
            for (const part of section.querySelectorAll('.home-hero-art, .home-courts-strip')) {
                if (visible(part)) left = Math.min(left, box(part).x);
            }
        }
        // Wide margin: the lane 36px left of the content. Phones keep a 56px lane on the left
        // (css/home-thread.css): smaller rings, 26px from the photos. With no room at all
        // (a tablet layout), the thread runs along the right edge.
        narrow = left < 76;
        edge = left < 40;
        shell.classList.toggle('fir-narrow', narrow);
        lane = edge ? W - 8 : left - (narrow ? 26 : 36);
        for (let i = 0; i < sections.length; i++) {
            const title = sections[i].querySelector('h2') || sections[i];
            const s = box(sections[i]), t = box(title);
            nodes[i].style.left = `${lane - s.x}px`;
            nodes[i].style.top = `${t.y + t.h / 2 - s.y}px`;
        }
        const g = box(logo), h = box(hero), e = box(end);
        const corner = g.y + g.h < h.y + h.h * .5 && g.x > W * .5; // the logo sits in the hero's top-right corner
        // The S of the logo ends at (-12, 94.2) and starts at (-4, -94.9) in its 200-unit box:
        // the thread leaves from its bottom end and enters the footer logo at its top end.
        const sx = g.x + g.w * .44, sy = g.y + g.h * .975;
        const pts = nodes.map(node => { const k = box(node); return { x: k.x + k.w / 2, y: k.y + k.h / 2 }; });
        const gap = Math.max(sy + 34, h.y + h.h - 30);
        const r = Math.min(40, Math.max(10, (gap - sy) * .5));
        const ed = W - 8;
        let d;
        if (corner) {
            // Out of the corner to the right edge first, so the thread never crosses the gallery.
            d = `M${sx},${sy} C${sx},${sy + 24} ${ed},${sy + 10} ${ed},${sy + 44}`;
            if (edge) d += ` L${pts[0].x},${pts[0].y}`;
            else d += ` L${ed},${gap - r} C${ed},${gap} ${ed},${gap} ${ed - r},${gap} L${pts[0].x + r},${gap} C${pts[0].x},${gap} ${pts[0].x},${gap} ${pts[0].x},${pts[0].y}`;
        } else {
            d = `M${sx},${sy} C${sx},${gap} ${sx},${gap} ${sx - r},${gap} L${pts[0].x + r},${gap} C${pts[0].x},${gap} ${pts[0].x},${gap} ${pts[0].x},${pts[0].y}`;
        }
        for (let i = 1; i < pts.length; i++) d += ` L${pts[i].x},${pts[i].y}`;
        const l = pts[pts.length - 1], ex = e.x + e.w * .48, ey = e.y + e.h * .025, my = ey - 46;
        const turn = ex > l.x ? 40 : -40;
        d += ` L${l.x},${my - 40} C${l.x},${my} ${l.x},${my} ${l.x + turn},${my} L${ex - turn},${my} C${ex},${my} ${ex},${my} ${ex},${ey}`;
        line.setAttribute('d', d);
        gradient.setAttribute('y2', String(shell.offsetHeight));
        len = line.getTotalLength();
        line.style.strokeDasharray = String(len);
        // Where each ring sits along the thread (the path runs through every ring's centre), so a
        // ring lights exactly when the tip gets there (owner, 21.12: „bulina să se coloreze doar când
        // ajung efectiv cu linia acolo, nu înainte”). Searched forward from the previous ring.
        nodeAt = [];
        let from = 0;
        for (const p of pts) {
            let best = from, bestD = Infinity;
            for (let at = from; at <= len; at += 3) {
                const q = line.getPointAtLength(at), dist = Math.hypot(q.x - p.x, q.y - p.y);
                if (dist < bestD) { bestD = dist; best = at; }
                if (dist < 1) break;
            }
            nodeAt.push(best); from = best;
        }
        // Phones and tablets: the lowest point reached so far, every 6px along the path, so the
        // tip can follow the screen instead of running ahead of it (owner, 14.12: on the phone
        // the line ran out of sight; "măcar să se vadă vârful cum coboară").
        samples = [];
        if (narrow) {
            let low = -Infinity;
            for (let at = 0; at <= len; at += 6) { low = Math.max(low, line.getPointAtLength(at).y); samples.push([at, low]); }
            samples.push([len, Math.max(low, line.getPointAtLength(len).y)]);
        }
        progress();
    }
    let samples = [];
    let nodeAt = [];
    // Length of path drawn when the tip has come down to y (shell coordinates).
    function reachAt(y) {
        let lo = 0, hi = samples.length - 1;
        if (y >= samples[hi][1]) return len;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (samples[mid][1] >= y) hi = mid; else lo = mid + 1; }
        return samples[lo][0];
    }
    function progress() {
        if (!on) return;
        const f = shell.getBoundingClientRect(), vh = innerHeight;
        // Wide screens: drawn by scroll share (unchanged). Phones and tablets: the tip stays at
        // 60% of the screen height, coming down exactly as fast as the page scrolls.
        // Over the last 40% of a screen of scrolling the tip line moves from 60% down to the
        // bottom of the screen, so the thread always reaches the footer logo.
        const left = document.documentElement.scrollHeight - scrollY - vh;
        const tipAt = vh * (.6 + .4 * Math.min(1, Math.max(0, 1 - left / (vh * .4))));
        const t = still ? 1 : samples.length
            ? (left <= 1 ? 1 : reachAt(tipAt - f.top) / len)
            : Math.min(1, Math.max(0, (vh * .72 - f.top) / (f.height - vh * .25)));
        line.style.strokeDashoffset = String(len * (1 - t));
        if (len && t > 0 && t < .995) {
            const q = line.getPointAtLength(len * t);
            comet.setAttribute('transform', `translate(${q.x},${q.y})`);
            comet.setAttribute('opacity', '1');
        } else comet.setAttribute('opacity', '0');
        // A ring lights when the drawn thread reaches it, not before.
        const drawn = len * t;
        nodes.forEach((node, i) => node.classList.toggle('lit', still || (nodeAt.length === nodes.length && drawn >= nodeAt[i] - 1)));
    }

    // ---- the rolling balls ------------------------------------------------------------
    const NS = 'http://www.w3.org/2000/svg';
    const nrm = p => { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; };
    const arc = (a, b, n) => { const o = []; for (let i = 0; i <= n; i++) { const s = i / n; o.push(nrm([a[0] * (1 - s) + b[0] * s, a[1] * (1 - s) + b[1] * s, a[2] * (1 - s) + b[2] * s])); } return o; };
    const ring = (f, n = 120) => { const o = []; for (let i = 0; i <= n; i++) o.push(f(i / n * Math.PI * 2)); return o; };
    const geo = {};
    { // football: truncated icosahedron (pentagons from the icosahedron vertices)
        const P = (1 + Math.sqrt(5)) / 2, V = [];
        for (const a of [-1, 1]) for (const b of [-1, 1]) V.push([0, a, b * P], [a, b * P, 0], [b * P, 0, a]);
        const T = (v, w) => nrm([v[0] + (w[0] - v[0]) / 3, v[1] + (w[1] - v[1]) / 3, v[2] + (w[2] - v[2]) / 3]);
        const L = [], F = [];
        V.forEach((v, i) => {
            const n = V.filter(w => w !== v && Math.abs(Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]) - 2) < 1e-6);
            const c = nrm(v);
            const r0 = nrm(n[0].map((x, k) => x - c[k] * (n[0][0] * c[0] + n[0][1] * c[1] + n[0][2] * c[2])));
            const cr = [c[1] * r0[2] - c[2] * r0[1], c[2] * r0[0] - c[0] * r0[2], c[0] * r0[1] - c[1] * r0[0]];
            const o = n.map(w => [Math.atan2(w[0] * cr[0] + w[1] * cr[1] + w[2] * cr[2], w[0] * r0[0] + w[1] * r0[1] + w[2] * r0[2]), w]).sort((x, y) => x[0] - y[0]).map(e => e[1]);
            const pv = o.map(w => T(v, w)), rg = [];
            for (let k = 0; k < 5; k++) rg.push(...arc(pv[k], pv[(k + 1) % 5], 6));
            L.push(rg); F.push(rg);
            for (const w of o) if (V.indexOf(w) > i) L.push(arc(T(v, w), T(w, v), 8));
        });
        geo.foot = { lines: L, fill: F };
    }
    { const c = Math.cos(.92), s = Math.sin(.92); geo.bball = { lines: [ring(t => [Math.cos(t), Math.sin(t), 0]), ring(t => [0, Math.cos(t), Math.sin(t)]), ring(t => [c, s * Math.cos(t), s * Math.sin(t)]), ring(t => [-c, s * Math.cos(t), s * Math.sin(t)])] }; }
    { const sm = (a, b) => ring(t => nrm([a * Math.cos(t) + b * Math.cos(3 * t), a * Math.sin(t) - b * Math.sin(3 * t), 2 * Math.sqrt(a * b) * Math.sin(2 * t)]), 240); geo.tennis = { lines: [sm(.7, .3), sm(.745, .255)] }; }
    {
        const L = [];
        for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const sg of [1, -1]) for (const u of [-1, -1 / 3, 1 / 3, 1]) {
            const l = [];
            for (let i = 0; i <= 20; i++) { const p = [0, 0, 0]; p[a] = sg; p[b] = u; p[c] = -1 + i / 10; l.push(nrm(p)); }
            if (Math.abs(u) === 1) l.h = 1;
            L.push(l);
        }
        geo.volley = { lines: L };
    }
    const rx = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; };
    const ry = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; };
    const rz = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; };
    const pose = { foot: p => rx(p, .5536), bball: p => rz(ry(rx(p, Math.PI / 2), .32), -.55), tennis: p => rz(ry(p, -Math.PI / 2), .5), volley: p => ry(p, -Math.PI / 2) };
    function makeBall(kind) {
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', '-100 -100 200 200');
        svg.setAttribute('class', `fir-ball k-${kind}`);
        svg.setAttribute('focusable', 'false');
        svg.innerHTML = '<circle r="95" class="disc"/><path class="bf"/><g mask="url(#fir-depth)"><path class="b3"/><path class="b2"/><path class="b1"/><path class="h3"/><path class="h2"/><path class="h1"/></g><circle r="95" class="shade"/><circle r="95" class="rim"/><path class="hl" d="M-83,-36 A90.5,90.5 0 0 1 -36,-83"/>';
        balls.appendChild(svg);
        return { el: svg, kind, fill: svg.querySelector('.bf'), paths: ['.b1', '.b2', '.b3', '.h1', '.h2', '.h3'].map(s => svg.querySelector(s)) };
    }
    function drawBall(ball, roll, tilt) {
        const g = geo[ball.kind], B0 = pose[ball.kind];
        const R = p => rz(rx(rz(B0(p), -tilt), roll), tilt);
        const d = ['', '', '', '', '', ''];
        let df = '';
        const bin = z => z > -.02 ? 0 : 2; // front lines in b1/h1, far side in b3/h3
        for (const l of g.lines) {
            const o3 = l.h ? 3 : 0;
            let prev = null, pb = -1;
            for (const p0 of l) {
                const p = R(p0), xy = `${(p[0] * 95).toFixed(1)},${(p[1] * 95).toFixed(1)}`, b = bin(p[2]) + o3;
                if (prev && b === pb) d[b] += `L${xy}`;
                else if (prev) d[b] += `M${prev}L${xy}`;
                else d[b] += `M${xy}`;
                prev = xy; pb = b;
            }
        }
        if (g.fill) for (const r of g.fill) {
            const q = r.map(R);
            if (q.every(p => p[2] > .15)) df += `M${q.map(p => `${(p[0] * 95).toFixed(1)},${(p[1] * 95).toFixed(1)}`).join('L')}Z`;
        }
        ball.paths.forEach((path, i) => path.setAttribute('d', d[i]));
        ball.fill.setAttribute('d', df);
    }
    // Order: football, basketball, tennis, volleyball, football again at foot tennis.
    const kinds = ['foot', 'bball', 'tennis', 'volley', 'foot'];
    let rolling = [];
    function buildBalls() {
        if (rolling.length) return;
        rolling = sections.map((section, i) => {
            const right = i % 2 === 0;
            return { ball: makeBall(kinds[i] || 'foot'), section, right, spin: right ? 1 : -1, tilt: right ? .45 : -.45 };
        });
        for (const w of rolling) drawBall(w.ball, 0, w.tilt);
    }
    function placeBalls() {
        const W = shell.clientWidth;
        for (const w of rolling) {
            const size = w.ball.el.getBoundingClientRect().width || 1;
            const s = box(w.section);
            w.ball.el.style.left = `${w.right ? W - size * .58 : -size * .42}px`;
            w.ball.el.style.top = `${s.y + s.h * .12}px`;
        }
    }
    // Smooth rolling (owner, 14.12: "se vede puțin sacadat"). A mouse wheel scrolls in ~100px
    // steps; tied straight to the scroll, each ball jumped a step at a time. Now every ball
    // eases toward its scroll target (time constant TAU, frame-rate independent), so the steps
    // blend into one continuous roll. One requestAnimationFrame loop runs only while a ball is
    // still moving. Each frame reads every position first and writes after (no forced layout
    // between balls), and only balls on or near the screen are redrawn.
    const TAU = 110; // ms
    let looping = false, lastFrame = 0;
    function target(w, vh) {
        const r = w.section.getBoundingClientRect(), b = w.ball.el.getBoundingClientRect();
        // near: the ball itself (with its offset) is on screen or within 40px of it
        return { p: still ? 0 : r.top + r.height / 2 - vh / 2, near: b.bottom > -40 && b.top < vh + 40 };
    }
    function paint(w) {
        w.ball.el.style.transform = `translate3d(0,${(w.cur * .1).toFixed(2)}px,0)`;
        drawBall(w.ball, w.cur * .0045 * w.spin, w.tilt);
        w.shown = w.cur;
    }
    function frame(now) {
        const dt = Math.min(64, now - (lastFrame || now - 16));
        lastFrame = now;
        const vh = innerHeight, k = 1 - Math.exp(-dt / TAU);
        const goals = rolling.map(w => target(w, vh)); // reads
        let moving = false;
        rolling.forEach((w, i) => { // writes
            const g = goals[i];
            if (w.cur === undefined || !g.near) w.cur = g.p; // off screen: jump, nothing to see
            else w.cur += (g.p - w.cur) * k;
            if (Math.abs(g.p - w.cur) < .3) w.cur = g.p;
            else moving = true;
            if (g.near && w.cur !== w.shown) paint(w);
        });
        if (moving && on) requestAnimationFrame(frame);
        else { looping = false; lastFrame = 0; }
    }
    function roll() {
        if (looping || !on) return;
        looping = true;
        requestAnimationFrame(frame);
    }

    // ---- the hero logo on wide screens ---------------------------------------------------
    // Centred on the gallery card's height, standing out to its right, 12px from the edge.
    const wideLogo = matchMedia('(min-width: 1440px)');
    const card = document.querySelector('.welcome-photo-frame');
    function placeLogo() {
        // Custom properties, used only by the wide-screen CSS rule: a value left over from a
        // wider window can never move the logo on a narrower one.
        if (!wideLogo.matches || !card || !visible(main) || !visible(card)) { logo.style.removeProperty('--fir-x'); logo.style.removeProperty('--fir-y'); return; }
        const m = main.getBoundingClientRect(), c = card.getBoundingClientRect();
        const size = logo.getBoundingClientRect().width;
        const left = Math.min(c.right - size / 2, document.documentElement.clientWidth - 12 - size);
        logo.style.setProperty('--fir-x', `${left - m.left}px`);
        logo.style.setProperty('--fir-y', `${c.top + c.height / 2 - m.top}px`);
    }

    // ---- life cycle -------------------------------------------------------------------
    function refresh() {
        placeLogo();
        on = isHome();
        shell.classList.toggle('fir-on', on);
        if (!on) return;
        buildBalls();
        draw();
        placeBalls();
        roll();
    }
    new ResizeObserver(refresh).observe(shell);
    for (const img of shell.querySelectorAll('img')) if (!img.complete) img.addEventListener('load', refresh, { once: true });
    addEventListener('scroll', () => { progress(); roll(); }, { passive: true });
    addEventListener('resize', refresh);
    refresh();
})();
