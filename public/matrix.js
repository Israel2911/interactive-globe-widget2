/* Program matrix (preview: add ?mx to the address). Sunny's design, 18 Dec 2026.
   - Click a partner country (its outline or its cube): that country's program cubes lift out of the globe and line up
     in a neat grid in front of the earth.
   - Click a cube: it grows and comes forward; the other cubes slide aside and up to make room. Click it again to fold it back.
     Signed in: the university card opens with its program page and Apply. Signed out: the card shows the university
     and its programs only, with Apply and the university's link switched off until they sign in.
   - "Back to globe" (or a click on empty space) sends the cubes back.
   - Study match: while the globe turns to the top match, that country's outline blinks green along with its cubes. */
(function () {
  var q; try { q = new URLSearchParams(location.search); } catch (e) { return; }
  if (!q.has('mx') && !q.has('preview')) return; // ?preview turns on all the previews together
  document.documentElement.classList.add('mx');

  var M = null, tiles = [], expanded = -1, openCountry = null, saved = null, downAt = null;
  var GROUPS = function () {
    return { Europe: europeSubCubes, Thailand: newThailandSubCubes, Canada: canadaSubCubes, UK: ukSubCubes,
             USA: usaSubCubes, India: indiaSubCubes, Singapore: singaporeSubCubes, Malaysia: malaysiaSubCubes };
  };
  var tween = function (obj, to, ms) {
    if (typeof TWEEN === 'undefined') { Object.assign(obj, to); return; }
    new TWEEN.Tween(obj).to(to, ms || 600).easing(TWEEN.Easing.Cubic.InOut).start();
  };

  // ---- layout -------------------------------------------------------------------------------------------
  function frame() {
    // the visible width and height at the matrix's distance from the camera
    var d = camera.position.distanceTo(M.position);
    var h = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    h /= (camera.zoom || 1);
    return { w: h * camera.aspect, h: h };
  }
  function layout(ms) {
    var n = tiles.length; if (!n) return;
    var f = frame(), wide = innerWidth >= 900;
    var side = Math.min(f.h * 0.34, f.w * (wide ? 0.3 : 0.62));       // the cube's size on screen
    var gap = side / 3, tile = gap * 0.82;
    var offY = -f.h * 0.07, open = expanded >= 0;
    // the cube sits in the middle; when a cube is opened it moves aside to make room
    var cx = open ? (wide ? f.w * 0.06 : 0) : 0, cy = open ? (wide ? offY : offY + f.h * 0.2) : offY;
    var bd = M.getObjectByName('mx-backdrop');
    if (bd) { var bs = side * (open && wide ? 2.6 : 1.5); tween(bd.scale, { x: bs, y: bs, z: 1 }, ms); tween(bd.position, { x: open && wide ? -side * 0.45 : 0, y: offY + (open && !wide ? f.h * 0.05 : 0), z: -side * 1.2 }, ms); }
    var turn = new THREE.Euler(0.12, open ? -0.3 : -0.16, 0, 'YXZ');  // nearly straight, a very mild worm's-eye view  // tilted and turned so the depth shows
    var q = new THREE.Quaternion().setFromEuler(turn);
    var k = 0;
    tiles.forEach(function (t, i) {
      if (i === expanded) return;
      // slot order: front face (z = +1) first, then middle, then back
      var FACE = [4, 3, 5, 1, 7, 0, 2, 6, 8]; // fill each face from the middle out
      var slot = k++, layer = Math.floor(slot / 9), cell = FACE[slot % 9], r = Math.floor(cell / 3), c = cell % 3;
      var p = new THREE.Vector3((c - 1) * gap, (1 - r) * gap, (1 - layer) * gap).applyQuaternion(q);
      tween(t.mesh.position, { x: p.x + cx, y: p.y + cy, z: p.z }, ms);
      tween(t.mesh.quaternion, { x: q.x, y: q.y, z: q.z, w: q.w }, ms);
      var sc = (t.prog ? tile : tile * 0.9) / vortexCubeSize; tween(t.mesh.scale, { x: sc, y: sc, z: sc }, ms);
    });
    if (open) {
      // the opened cube comes out to the front, large and facing the student
      var t0 = tiles[expanded], big = side * 0.62;
      var ex = wide ? cx - side * 1.05 : 0, ey = wide ? offY : offY - f.h * 0.12;
      tween(t0.mesh.position, { x: ex, y: ey, z: side * 0.9 }, ms);
      tween(t0.mesh.quaternion, { x: 0, y: 0, z: 0, w: 1 }, ms);
      var sb = big / vortexCubeSize; tween(t0.mesh.scale, { x: sb, y: sb, z: sb }, ms);
    }
  }

  // ---- open / close -------------------------------------------------------------------------------------
  function openMatrix(country) {
    var all27 = (GROUPS()[country] || []).filter(Boolean);
    var isProg = function (c) { return c.userData && c.userData.university && c.userData.university !== 'Unassigned'; };
    if (!all27.some(isProg)) return false;
    var lit = window.__mxMatched || [];
    var rank = function (c) { return !isProg(c) ? 2 : (lit.indexOf(String(c.userData.university).trim().toLowerCase()) > -1 ? 0 : 1); };
    var src = all27.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return rank(a.c) - rank(b.c) || a.i - b.i; }).map(function (x) { return x.c; });
    if (M) closeMatrix(true);
    try { closeAllExploded(); } catch (e) {}
    try { var cp = document.getElementById('country-panel'); if (cp) cp.hidden = true; } catch (e) {}
    openCountry = country;
    saved = { rotate: controls.enableRotate, auto: controls.autoRotate };
    controls.enableRotate = false; controls.autoRotate = false;
    M = new THREE.Group(); M.name = 'program-matrix';
    // a fixed distance in front of the viewer, so it is always in sight wherever they have zoomed to
    var fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    var gap = Math.min(1.3, Math.max(0.35, camera.position.distanceTo(controls.target) - GLOBE_RADIUS - 0.15));
    M.position.copy(camera.position.clone().add(fwd.multiplyScalar(gap)));
    M.quaternion.copy(camera.quaternion);
    scene.add(M);
    var cube = neuralCubeMap[country]; if (cube) cube.visible = false;
    // a dark glass backing behind the cube so the neon arcs and lights don't wash out the program names
    var bd = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x050a14, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
    bd.name = 'mx-backdrop'; bd.renderOrder = 999; M.add(bd); tween(bd.material, { opacity: 0.72 }, 700); // drawn over the globe, under the cube
    var inv = new THREE.Matrix4().copy(M.matrixWorld).invert();
    M.updateMatrixWorld(true); inv.copy(M.matrixWorld).invert();
    tiles = src.map(function (c) {
      var m = c.clone(); m.material = c.material;
      if (!isProg(c)) { // empty slots show as glass with lit edges, so the whole Rubik's cube keeps its shape
        m.material = new THREE.MeshBasicMaterial({ color: 0x1b4f72, transparent: true, opacity: 0.35, depthWrite: false });
        m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0x5ee7ff, transparent: true, opacity: 0.75 })));
      } m.userData = Object.assign({}, c.userData, { inMatrix: true });
      var wp = new THREE.Vector3(); c.getWorldPosition(wp);
      m.position.copy(wp.applyMatrix4(inv));
      var ws = new THREE.Vector3(); c.getWorldScale(ws); m.scale.copy(ws);
      m.quaternion.identity();
      m.renderOrder = 1000; m.traverse(function (o) { o.renderOrder = 1000; });
      M.add(m);
      return { mesh: m, data: c.userData, src: c, prog: isProg(c) };
    });
    expanded = -1;
    document.getElementById('mx-bar').hidden = false;
    document.getElementById('mx-title').textContent = (typeof PARTNER_LABEL !== 'undefined' && PARTNER_LABEL[country]) || country;
    layout(900);
    return true;
  }
  function closeMatrix(instant) {
    if (!M) return;
    var group = M, country = openCountry;
    M = null; openCountry = null; expanded = -1;
    try { hideInfoPanel(); } catch (e) {}
    document.getElementById('mx-bar').hidden = true;
    var done = function () { scene.remove(group); var cube = neuralCubeMap[country]; if (cube) cube.visible = true; };
    if (instant || typeof TWEEN === 'undefined') done();
    else {
      group.updateMatrixWorld(true);
      var inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
      tiles.forEach(function (t) {
        var wp = new THREE.Vector3(); t.src.getWorldPosition(wp); wp.applyMatrix4(inv);
        tween(t.mesh.position, { x: wp.x, y: wp.y, z: wp.z }, 700);
        var ws = new THREE.Vector3(); t.src.getWorldScale(ws); tween(t.mesh.scale, { x: ws.x, y: ws.y, z: ws.z }, 700);
      });
      setTimeout(done, 720);
    }
    tiles = [];
    if (saved) { controls.enableRotate = saved.rotate; controls.autoRotate = saved.auto; saved = null; }
  }

  // ---- the university card --------------------------------------------------------------------------------
  function showCard(data) {
    showInfoPanel(data);
    var signedIn = !!(authStatus && authStatus.isAuthenticated);
    var box = document.getElementById('infoPanelSubcards'); if (!box) return;
    if (!signedIn) {
      // Preview only: programs and logo, no links until they sign in
      box.querySelectorAll('button').forEach(function (b) { b.disabled = true; b.removeAttribute('onclick'); b.title = 'Sign in to unlock'; });
      var main = document.getElementById('infoPanelMainCard');
      if (main && !main.querySelector('.mx-signin')) {
        var s = document.createElement('button'); s.className = 'partner-cta apply mx-signin'; s.textContent = '🔒 Sign in to see links and apply';
        s.onclick = function () { try { goToLogin(); } catch (e) {} };
        (main.querySelector('.main-card-actions') || main).appendChild(s);
      }
    }
  }
  function clickTile(i) {
    if (i === expanded) { expanded = -1; try { hideInfoPanel(); } catch (e) {} layout(650); return; }
    expanded = i; layout(650);
    setTimeout(function () { if (M && expanded === i) showCard(tiles[i].data); }, 420);
  }

  // ---- input: while the matrix is open it takes the clicks; otherwise a partner country opens it ---------
  var rc = new THREE.Raycaster(), v2 = new THREE.Vector2();
  function hit(ev, objs) {
    var r = renderer.domElement.getBoundingClientRect();
    v2.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    rc.setFromCamera(v2, camera);
    return rc.intersectObjects(objs, true);
  }
  function onCanvas(ev) { return renderer && ev.target === renderer.domElement; }
  addEventListener('pointerdown', function (ev) { if (onCanvas(ev)) downAt = { x: ev.clientX, y: ev.clientY }; }, true);
  ['mousedown', 'mouseup', 'click'].forEach(function (type) {
    addEventListener(type, function (ev) { if (M && onCanvas(ev)) ev.stopImmediatePropagation(); }, true);
  });
  addEventListener('pointerup', function (ev) {
    if (!onCanvas(ev) || !downAt) return;
    var moved = Math.abs(ev.clientX - downAt.x) > 8 || Math.abs(ev.clientY - downAt.y) > 8; downAt = null;
    if (M) {
      ev.stopImmediatePropagation();
      if (moved) return;
      var h = hit(ev, tiles.map(function (t) { return t.mesh; }));
      if (h.length) {
        // look past the glass slots to the first program cube under the pointer
        var idx = -1;
        for (var j = 0; j < h.length && idx < 0; j++) {
          var o = h[j].object;
          var k2 = tiles.findIndex(function (t) { return t.mesh === o || t.mesh === o.parent; });
          if (k2 > -1 && tiles[k2].prog) idx = k2;
        }
        if (idx > -1) clickTile(idx);
      }
      else closeMatrix(false);
      return;
    }
    if (moved) return;
    // Only Find my study match opens the cube outside the globe: the student clicks the blinking country on the map.
    // Everything else (the cubes inside the globe) keeps its normal behaviour.
    var country = null, act = window.__mxActiveCountry;
    if (act) {
      try { var s2 = shapeAtPointer(ev.clientX, ev.clientY); if (s2 && s2.info && s2.info.key === act) country = act; } catch (e) {}
    }
    if (country && openMatrix(country)) ev.stopImmediatePropagation();
  }, true);
  addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && M) closeMatrix(false); });
  // Signed in while a cube is open (on the Wix page the sign-in happens in place): refresh the card so its links unlock,
  // with the cube and the student's matches still where they were.
  addEventListener('message', function (ev) {
    if (!ev.data || ev.data.type !== 'SSO_TOKEN') return;
    var tries = 0, wait = setInterval(function () {
      if (++tries > 20) { clearInterval(wait); return; }
      if (authStatus && authStatus.isAuthenticated) { clearInterval(wait); if (M && expanded >= 0) showCard(tiles[expanded].data); }
    }, 500);
  });
  addEventListener('resize', function () { if (M) layout(0); });

  // ---- study match: blink the country outline with its cubes --------------------------------------------
  var blinkTimer = null, glowing = [];
  function stopGlow() {
    clearInterval(blinkTimer);
    glowing.forEach(function (g) { g.s.fillMat.color.copy(g.fill); g.s.line.material.color.copy(g.line); setShapeState(g.s, false); });
    glowing = [];
  }
  window.__mxBlinkCountry = function (country, names) {
    window.__mxMatched = (names || []).map(function (x) { return String(x).trim().toLowerCase(); });
    window.__mxActiveCountry = country;
    stopGlow();
    var shapes = (typeof shapeRegistry !== 'undefined' ? shapeRegistry : []).filter(function (s) { return s.info && s.info.key === country; });
    if (!shapes.length) return;
    // the whole country lights up green (not just its outline) and pulses until the student opens it or starts again
    glowing = shapes.map(function (s) { return { s: s, fill: s.fillMat.color.clone(), line: s.line.material.color.clone() }; });
    shapes.forEach(function (s) { s.fillMat.color.set(0x39ff14); s.line.material.color.set(0x39ff14); });
    var on = true;
    blinkTimer = setInterval(function () {
      if (window.__mxActiveCountry !== country) { stopGlow(); return; }
      shapes.forEach(function (s) { s.fillMat.opacity = on ? 0.65 : 0.25; s.line.material.opacity = 1; });
      on = !on;
    }, 450);
  };
  window.__mxOpen = openMatrix;

  // ---- bar ----------------------------------------------------------------------------------------------
  var bar = document.createElement('div'); bar.id = 'mx-bar'; bar.hidden = true;
  bar.innerHTML = '<span id="mx-title"></span><span class="mx-hint">Tap a cube to open it</span><button type="button" class="mx-z" id="mx-zout" aria-label="Smaller">−</button><button type="button" class="mx-z" id="mx-zin" aria-label="Larger">+</button><button type="button" id="mx-close">✕ Back to globe</button>';
  var openBtn = document.createElement('button'); openBtn.id = 'mx-open'; openBtn.type = 'button'; openBtn.hidden = true;
  openBtn.textContent = '🟢 Open my matches';
  openBtn.onclick = function () { if (window.__mxActiveCountry) openMatrix(window.__mxActiveCountry); };
  setInterval(function () { openBtn.hidden = !(window.__mxActiveCountry && !M); }, 400);
  var mount = function () { document.body.appendChild(bar); document.body.appendChild(openBtn); document.getElementById('mx-close').onclick = function () { closeMatrix(false); };
    var zoom = function (k) { if (!M) return; var z = Math.max(0.6, Math.min(2.2, M.scale.x * k)); tween(M.scale, { x: z, y: z, z: z }, 250); };
    document.getElementById('mx-zin').onclick = function () { zoom(1.2); };
    document.getElementById('mx-zout').onclick = function () { zoom(1 / 1.2); }; };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
