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
  if (!q.has('mx')) return;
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
    return { w: h * camera.aspect, h: h };
  }
  function layout(ms) {
    var n = tiles.length; if (!n) return;
    var f = frame();
    var wide = innerWidth >= 900;
    var usableW = f.w * (wide ? 0.46 : 0.86), usableH = f.h * 0.42;
    // keep clear of Unlock Scroll at the top; when a cube is open on a wide screen, sit left of the university card
    var offY = -f.h * 0.07, offX = (expanded >= 0 && wide) ? -f.w * 0.14 : 0;
    if (expanded < 0) {
      var cols = Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * (usableW / usableH)))));
      var rows = Math.ceil(n / cols);
      var cell = Math.min(usableW / cols, usableH / rows);
      tiles.forEach(function (t, i) {
        var r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, n - r * cols);
        var x = (c - (inRow - 1) / 2) * cell, y = ((rows - 1) / 2 - r) * cell;
        tween(t.mesh.position, { x: x + offX, y: y + offY, z: 0 }, ms);
        var s = (cell * 0.74) / vortexCubeSize; tween(t.mesh.scale, { x: s, y: s, z: s }, ms);
      });
    } else {
      // the opened cube comes forward in the middle; the others make room in a row above and down the sides
      var big = Math.min(usableW, usableH) * 0.62;
      var others = tiles.filter(function (t, i) { return i !== expanded; });
      var small = Math.min(big * 0.42, usableW / Math.max(4, Math.ceil(others.length / 2) + 1));
      var t0 = tiles[expanded];
      tween(t0.mesh.position, { x: offX, y: offY - small * 0.35, z: big * 0.35 }, ms);
      var sb = big / vortexCubeSize; tween(t0.mesh.scale, { x: sb, y: sb, z: sb }, ms);
      var topCount = Math.min(others.length, Math.max(3, Math.floor((big + 2 * small) / small)));
      others.forEach(function (t, k) {
        var x, y;
        if (k < topCount) { x = (k - (topCount - 1) / 2) * small * 1.15; y = big / 2 + small * 0.9; }
        else { var j = k - topCount, side = j % 2 ? 1 : -1, lvl = Math.floor(j / 2);
               x = side * (big / 2 + small * 1.0); y = big / 2 - small * 0.4 - lvl * small * 1.15; }
        tween(t.mesh.position, { x: x + offX, y: y + offY, z: -small * 0.2 }, ms);
        var s = (small * 0.8) / vortexCubeSize; tween(t.mesh.scale, { x: s, y: s, z: s }, ms);
      });
    }
  }

  // ---- open / close -------------------------------------------------------------------------------------
  function openMatrix(country) {
    var src = (GROUPS()[country] || []).filter(function (c) { return c && c.userData && c.userData.university && c.userData.university !== 'Unassigned'; });
    if (!src.length) return false;
    if (M) closeMatrix(true);
    try { closeAllExploded(); } catch (e) {}
    try { var cp = document.getElementById('country-panel'); if (cp) cp.hidden = true; } catch (e) {}
    openCountry = country;
    saved = { rotate: controls.enableRotate, auto: controls.autoRotate };
    controls.enableRotate = false; controls.autoRotate = false;
    M = new THREE.Group(); M.name = 'program-matrix';
    var t = controls.target.clone(), dir = camera.position.clone().sub(t).normalize();
    M.position.copy(t.clone().add(dir.multiplyScalar(GLOBE_RADIUS * 1.32)));
    M.quaternion.copy(camera.quaternion);
    scene.add(M);
    var cube = neuralCubeMap[country]; if (cube) cube.visible = false;
    var inv = new THREE.Matrix4().copy(M.matrixWorld).invert();
    M.updateMatrixWorld(true); inv.copy(M.matrixWorld).invert();
    tiles = src.map(function (c) {
      var m = c.clone(); m.material = c.material; m.userData = Object.assign({}, c.userData, { inMatrix: true });
      var wp = new THREE.Vector3(); c.getWorldPosition(wp);
      m.position.copy(wp.applyMatrix4(inv));
      var ws = new THREE.Vector3(); c.getWorldScale(ws); m.scale.copy(ws);
      m.quaternion.identity();
      M.add(m);
      return { mesh: m, data: c.userData, src: c };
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
      if (h.length) { var idx = tiles.findIndex(function (t) { return t.mesh === h[0].object || t.mesh === h[0].object.parent; }); if (idx > -1) clickTile(idx); }
      else closeMatrix(false);
      return;
    }
    if (moved) return;
    // a partner country: its cube on the globe, or its outline on the map
    var country = null;
    try {
      var hb = hit(ev, Object.values(countryBlocks));
      if (hb.length) { var o = hb[0].object; while (o && !(o.userData && o.userData.countryName)) o = o.parent; if (o) country = o.userData.countryName; }
      if (!country && typeof shapeAtPointer === 'function') { var s = shapeAtPointer(ev.clientX, ev.clientY); if (s && s.info && s.info.key && GROUPS()[s.info.key]) country = s.info.key; }
    } catch (e) {}
    if (country && openMatrix(country)) ev.stopImmediatePropagation();
  }, true);
  addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && M) closeMatrix(false); });
  addEventListener('resize', function () { if (M) layout(0); });

  // ---- study match: blink the country outline with its cubes --------------------------------------------
  var blinkTimer = null;
  window.__mxBlinkCountry = function (country) {
    clearInterval(blinkTimer);
    var shapes = (typeof shapeRegistry !== 'undefined' ? shapeRegistry : []).filter(function (s) { return s.info && s.info.key === country; });
    if (!shapes.length) return;
    var on = true, n = 0;
    shapes.forEach(function (s) { s.line.material.color.set(0x39ff14); });
    blinkTimer = setInterval(function () {
      shapes.forEach(function (s) { setShapeState(s, on); });
      on = !on; if (++n > 40) { clearInterval(blinkTimer); shapes.forEach(function (s) { setShapeState(s, true); }); }
    }, 450);
  };
  window.__mxOpen = openMatrix;

  // ---- bar ----------------------------------------------------------------------------------------------
  var bar = document.createElement('div'); bar.id = 'mx-bar'; bar.hidden = true;
  bar.innerHTML = '<span id="mx-title"></span><span class="mx-hint">Tap a cube to open it</span><button type="button" id="mx-close">✕ Back to globe</button>';
  var mount = function () { document.body.appendChild(bar); document.getElementById('mx-close').onclick = function () { closeMatrix(false); }; };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
