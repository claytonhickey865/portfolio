/* ─── Navbar ──────────────────────────────────────────────── */
const hamburger = document.querySelector('.hamburger');
const navLinks  = document.querySelector('.navbar-links');
if (hamburger && navLinks) {
  hamburger.addEventListener('click', () => navLinks.classList.toggle('open'));
}

// Active link highlighting
document.querySelectorAll('.navbar-links a').forEach(a => {
  if (a.href === window.location.href) a.classList.add('active');
});

/* ─── CAD Generator ───────────────────────────────────────── */
if (document.getElementById('cad-canvas')) {
  initCADViewer();
}

function initCADViewer() {
  const THREE = window.THREE;
  let scene, camera, renderer, mesh, isDragging = false;
  let prevMouse = { x: 0, y: 0 };
  let rotX = 0.4, rotY = 0.6;

  const canvas      = document.getElementById('cad-canvas');
  const placeholder = document.getElementById('cad-placeholder');
  const statusEl    = document.getElementById('cad-status');
  const promptEl    = document.getElementById('cad-prompt');
  const generateBtn = document.getElementById('cad-generate');
  const downloadBtn = document.getElementById('cad-download');
  const resetBtn    = document.getElementById('cad-reset-view');

  // ── Three.js setup ──
  scene    = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0a0a);

  camera   = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
  camera.position.set(0, 2, 6);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(canvas.clientWidth, canvas.clientHeight);

  // Lights
  const ambient = new THREE.AmbientLight(0xffffff, 0.4);
  scene.add(ambient);
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(5, 10, 7);
  scene.add(dirLight);
  const rimLight = new THREE.DirectionalLight(0xFF8200, 0.3);
  rimLight.position.set(-5, -2, -5);
  scene.add(rimLight);

  // Grid helper
  const grid = new THREE.GridHelper(10, 20, 0x2a2a2a, 0x1a1a1a);
  scene.add(grid);

  function animate() {
    requestAnimationFrame(animate);
    renderer.render(scene, camera);
  }
  animate();

  // ── Resize ──
  const resizeObserver = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  resizeObserver.observe(canvas);

  // ── Mouse orbit ──
  canvas.addEventListener('mousedown', e => { isDragging = true; prevMouse = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('mouseup', () => { isDragging = false; });
  window.addEventListener('mousemove', e => {
    if (!isDragging || !mesh) return;
    const dx = e.clientX - prevMouse.x;
    const dy = e.clientY - prevMouse.y;
    rotY += dx * 0.01;
    rotX += dy * 0.01;
    mesh.rotation.y = rotY;
    mesh.rotation.x = rotX;
    prevMouse = { x: e.clientX, y: e.clientY };
  });

  // Touch orbit
  let lastTouch = null;
  canvas.addEventListener('touchstart', e => { lastTouch = e.touches[0]; });
  canvas.addEventListener('touchmove', e => {
    if (!mesh || !lastTouch) return;
    const t = e.touches[0];
    rotY += (t.clientX - lastTouch.clientX) * 0.01;
    rotX += (t.clientY - lastTouch.clientY) * 0.01;
    mesh.rotation.y = rotY;
    mesh.rotation.x = rotX;
    lastTouch = t;
  });

  // Scroll to zoom
  canvas.addEventListener('wheel', e => {
    camera.position.z = Math.max(2, Math.min(20, camera.position.z + e.deltaY * 0.01));
  });

  // Reset view
  if (resetBtn) resetBtn.addEventListener('click', () => {
    if (!mesh) return;
    rotX = 0.4; rotY = 0.6;
    mesh.rotation.x = rotX;
    mesh.rotation.y = rotY;
    camera.position.set(0, 2, 6);
    camera.lookAt(0, 0, 0);
  });

  // ── Parse geometry from Claude response ──
  function buildGeometry(desc) {
    const d = desc.toLowerCase();

    if (d.includes('sphere') || d.includes('ball'))
      return new THREE.SphereGeometry(1.2, 32, 32);

    if (d.includes('cylinder') || d.includes('tube') || d.includes('pipe'))
      return new THREE.CylinderGeometry(0.8, 0.8, 2.5, 32);

    if (d.includes('cone'))
      return new THREE.ConeGeometry(1, 2.5, 32);

    if (d.includes('torus') || d.includes('ring') || d.includes('donut'))
      return new THREE.TorusGeometry(1, 0.4, 16, 64);

    if (d.includes('bracket') || d.includes('l-shape')) {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.lineTo(2, 0); shape.lineTo(2, 0.4);
      shape.lineTo(0.4, 0.4); shape.lineTo(0.4, 2); shape.lineTo(0, 2); shape.lineTo(0, 0);
      return new THREE.ExtrudeGeometry(shape, { depth: 0.8, bevelEnabled: false });
    }

    if (d.includes('plate') || d.includes('flat') || d.includes('sheet'))
      return new THREE.BoxGeometry(3, 0.15, 2);

    if (d.includes('shaft') || d.includes('rod') || d.includes('bar'))
      return new THREE.CylinderGeometry(0.25, 0.25, 4, 16);

    if (d.includes('gear')) {
      // Approximate gear with a cylinder + teeth suggestion
      const group = new THREE.Group();
      group.add(new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.4, 32)));
      for (let i = 0; i < 12; i++) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.4, 0.35));
        const angle = (i / 12) * Math.PI * 2;
        tooth.position.set(Math.cos(angle) * 1.35, 0, Math.sin(angle) * 1.35);
        tooth.rotation.y = angle;
        group.add(tooth);
      }
      return group;
    }

    // Default: box/cube
    return new THREE.BoxGeometry(2, 2, 2);
  }

  // ── Generate ──
  generateBtn.addEventListener('click', async () => {
    const prompt = promptEl.value.trim();
    if (!prompt) { setStatus('Enter a description first.'); return; }

    setStatus('Generating model...');
    generateBtn.disabled = true;

    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 1000,
          messages: [{
            role: 'user',
            content: `You are a CAD geometry assistant. The user wants to generate a 3D model of: "${prompt}".
Respond with ONLY a short JSON object (no markdown, no explanation) with these fields:
- "shape": one of [box, sphere, cylinder, cone, torus, bracket, plate, shaft, gear, custom]
- "description": a single sentence describing the shape for a Three.js renderer
- "color": a hex color string that fits the object (e.g. "#888888" for metal, "#cc8844" for wood)
- "label": a short display name for this model

Example: {"shape":"bracket","description":"An L-shaped steel bracket with two flanges","color":"#7a8a9a","label":"Steel Bracket"}`
          }]
        })
      });

      const data = await response.json();
      const raw  = data.content.map(b => b.text || '').join('');
      const clean = raw.replace(/```json|```/g, '').trim();
      const result = JSON.parse(clean);

      // Remove old mesh
      if (mesh) {
        if (mesh.isGroup) { mesh.children.forEach(c => scene.remove(c)); }
        scene.remove(mesh);
      }

      // Build new geometry
      const geomOrGroup = buildGeometry(result.description + ' ' + result.shape);
      const mat = new THREE.MeshPhongMaterial({
        color: new THREE.Color(result.color || '#888888'),
        shininess: 60,
        specular: new THREE.Color(0x333333)
      });

      if (geomOrGroup instanceof THREE.BufferGeometry) {
        mesh = new THREE.Mesh(geomOrGroup, mat);
      } else {
        // It's a Group
        mesh = geomOrGroup;
        mesh.children.forEach(c => { if (c.material === undefined) c.material = mat; else c.material = mat; });
      }

      rotX = 0.4; rotY = 0.6;
      mesh.rotation.x = rotX;
      mesh.rotation.y = rotY;
      scene.add(mesh);

      // Show canvas, hide placeholder
      if (placeholder) placeholder.style.display = 'none';
      canvas.style.display = 'block';

      // Store geometry ref for download
      canvas._currentMesh = mesh;
      canvas._currentLabel = result.label || 'model';

      setStatus(`Showing: ${result.label} — drag to rotate, scroll to zoom`);
      if (downloadBtn) downloadBtn.style.display = 'inline-flex';

    } catch (err) {
      setStatus('Generation failed. Check your API key or try again.');
      console.error(err);
    }

    generateBtn.disabled = false;
  });

  // ── Download as OBJ ──
  if (downloadBtn) {
    downloadBtn.style.display = 'none';
    downloadBtn.addEventListener('click', () => {
      if (!mesh) return;
      const obj = exportOBJ(mesh);
      const blob = new Blob([obj], { type: 'text/plain' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = (canvas._currentLabel || 'model').replace(/\s+/g, '_') + '.obj';
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  function setStatus(msg) { if (statusEl) statusEl.textContent = msg; }

  // ── Simple OBJ exporter ──
  function exportOBJ(object) {
    let out = '# Generated by Clayton Hickey Portfolio CAD Tool\n\n';
    let vOffset = 1;

    object.traverse(child => {
      if (!child.isMesh) return;
      const geo = child.geometry.clone();
      geo.applyMatrix4(child.matrixWorld);
      const pos = geo.attributes.position;

      for (let i = 0; i < pos.count; i++) {
        out += `v ${pos.getX(i).toFixed(4)} ${pos.getY(i).toFixed(4)} ${pos.getZ(i).toFixed(4)}\n`;
      }

      if (geo.index) {
        const idx = geo.index.array;
        for (let i = 0; i < idx.length; i += 3) {
          out += `f ${idx[i]+vOffset} ${idx[i+1]+vOffset} ${idx[i+2]+vOffset}\n`;
        }
      } else {
        for (let i = 0; i < pos.count; i += 3) {
          out += `f ${i+vOffset} ${i+1+vOffset} ${i+2+vOffset}\n`;
        }
      }

      vOffset += pos.count;
    });

    return out;
  }
}
