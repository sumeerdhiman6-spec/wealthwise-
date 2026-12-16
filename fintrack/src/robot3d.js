/* WealthWise Interactive 3D AI Robot Companion (Three.js) — reacts to cursor, buttons & AI chat */
import * as THREE from "three";

const MOOD_COLORS = {
  idle: 0x22d3ee,
  curious: 0x38bdf8,
  thinking: 0x818cf8,
  listening: 0xf43f5e,
  speaking: 0x10b981,
  happy: 0x10b981,
  alert: 0xf43f5e,
  needs_key: 0xf59e0b,
};

export function mountAiRobot(container, { reducedMotion = false } = {}) {
  if (!container) {
    return { setMood() {}, react() {}, setPointerTarget() {}, destroy() {} };
  }

  let currentMood = "idle";
  let reactionType = null;
  let reactionUntil = 0;
  let pointerX = 0;
  let pointerY = 0;
  let rafId = null;

  function renderFallback(label = "AI") {
    container.innerHTML = `<div class="robot-fallback" data-mood="${currentMood}" aria-hidden="true"><span>${label}</span></div>`;
  }

  if (reducedMotion) {
    renderFallback("AI");
    return {
      setMood(mood = "idle") {
        currentMood = MOOD_COLORS[mood] ? mood : "idle";
        const fb = container.querySelector(".robot-fallback");
        if (fb) fb.dataset.mood = currentMood;
      },
      react() {},
      setPointerTarget() {},
      destroy() {},
    };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  } catch {
    renderFallback("AI");
    return { setMood() {}, react() {}, setPointerTarget() {}, destroy() {} };
  }

  const size = container.clientWidth || 72;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(size, size);
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
  camera.position.set(0, 0.15, 4.4);

  const ambient = new THREE.AmbientLight(0xffffff, 1.25);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0x22d3ee, 2.2);
  keyLight.position.set(2.5, 3.5, 3.5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x6366f1, 1.9);
  rimLight.position.set(-3, -1.5, 2.5);
  scene.add(rimLight);

  const root = new THREE.Group();
  scene.add(root);

  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.72,
    roughness: 0.28,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.8,
    roughness: 0.24,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x07090e,
    metalness: 0.35,
    roughness: 0.14,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: MOOD_COLORS.idle,
    emissive: MOOD_COLORS.idle,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });

  /* Torso & glowing chest core */
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = -0.58;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.76, 20), shellMat);
  bodyGroup.add(torso);

  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.038, 10, 24), glowMat);
  coreRing.position.set(0, 0.06, 0.42);
  bodyGroup.add(coreRing);

  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), glowMat);
  coreGem.position.set(0, 0.06, 0.44);
  bodyGroup.add(coreGem);

  /* Articulated floating arms */
  const armGeo = new THREE.CapsuleGeometry(0.1, 0.34, 6, 12);
  const leftArm = new THREE.Mesh(armGeo, trimMat);
  leftArm.position.set(-0.62, 0.02, 0.04);
  leftArm.rotation.z = 0.22;
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, trimMat);
  rightArm.position.set(0.62, 0.02, 0.04);
  rightArm.rotation.z = -0.22;
  bodyGroup.add(rightArm);

  root.add(bodyGroup);

  /* Head, glossy visor, cursor-tracking eyes & antenna */
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.34;

  const headShell = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.84, 0.82), shellMat);
  headGroup.add(headShell);

  const earGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.14, 16);
  const leftEar = new THREE.Mesh(earGeo, trimMat);
  leftEar.rotation.z = Math.PI / 2;
  leftEar.position.set(-0.6, 0, 0);
  headGroup.add(leftEar);

  const rightEar = new THREE.Mesh(earGeo, trimMat);
  rightEar.rotation.z = Math.PI / 2;
  rightEar.position.set(0.6, 0, 0);
  headGroup.add(rightEar);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.52, 0.12), visorMat);
  visor.position.set(0, 0, 0.39);
  headGroup.add(visor);

  const eyeGroup = new THREE.Group();
  eyeGroup.position.set(0, 0.04, 0.46);
  const eyeGeo = new THREE.SphereGeometry(0.105, 14, 14);
  const leftEye = new THREE.Mesh(eyeGeo, glowMat);
  leftEye.position.set(-0.22, 0, 0);
  const rightEye = new THREE.Mesh(eyeGeo, glowMat);
  rightEye.position.set(0.22, 0, 0);
  eyeGroup.add(leftEye, rightEye);

  const mouthBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.03), glowMat);
  mouthBar.position.set(0, -0.17, 0);
  eyeGroup.add(mouthBar);
  headGroup.add(eyeGroup);

  /* Antenna */
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.28, 10), trimMat);
  stem.position.set(0, 0.55, 0);
  headGroup.add(stem);

  const antennaOrb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 14), glowMat);
  antennaOrb.position.set(0, 0.72, 0);
  headGroup.add(antennaOrb);

  root.add(headGroup);

  const onPointerMove = (e) => {
    const rect = container.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = (e.clientX - cx) / Math.max(window.innerWidth * 0.45, 240);
    const dy = (e.clientY - cy) / Math.max(window.innerHeight * 0.45, 240);
    pointerX = Math.max(-1, Math.min(1, dx));
    pointerY = Math.max(-1, Math.min(1, dy));
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });

  const targetColor = new THREE.Color(MOOD_COLORS.idle);
  let startTs = performance.now();

  function applyMoodColor(mood) {
    targetColor.setHex(MOOD_COLORS[mood] || MOOD_COLORS.idle);
  }

  function animate(now) {
    if (!document.hidden) {
      const t = (now - startTs) / 1000;
      const activeReaction = now < reactionUntil ? reactionType : null;

      glowMat.color.lerp(targetColor, 0.14);
      glowMat.emissive.lerp(targetColor, 0.14);

      /* Idle levitation + reaction bounce */
      let floatY = Math.sin(t * 2.2) * 0.06;
      let targetHeadRotY = pointerX * 0.48;
      let targetHeadRotX = pointerY * 0.34;
      let targetHeadRotZ = 0;
      let targetBodyRotY = pointerX * 0.18;
      let leftArmZ = 0.22 + Math.sin(t * 2.2) * 0.06;
      let rightArmZ = -0.22 - Math.sin(t * 2.2) * 0.06;
      let eyeScaleY = 1;
      let mouthScaleX = 1;

      /* Periodic blink */
      const blinkCycle = t % 3.9;
      if (blinkCycle > 3.76 && currentMood !== "listening") eyeScaleY = 0.14;

      if (currentMood === "thinking") {
        targetHeadRotZ = Math.sin(t * 5) * 0.1;
        coreGem.rotation.y += 0.12;
        glowMat.emissiveIntensity = 1.2 + Math.sin(t * 9) * 0.45;
      } else if (currentMood === "listening") {
        floatY += Math.abs(Math.sin(t * 7)) * 0.08;
        mouthScaleX = 1.3 + Math.sin(t * 14) * 0.55;
        glowMat.emissiveIntensity = 1.45 + Math.sin(t * 10) * 0.5;
      } else if (currentMood === "speaking") {
        mouthScaleX = 0.9 + Math.abs(Math.sin(t * 16)) * 0.85;
        targetHeadRotX += Math.sin(t * 8) * 0.07;
        glowMat.emissiveIntensity = 1.5;
      } else {
        coreGem.rotation.y += 0.03;
        glowMat.emissiveIntensity = 1.25 + Math.sin(t * 3) * 0.2;
      }

      if (activeReaction === "celebrate") {
        const p = 1 - (reactionUntil - now) / 950;
        floatY += Math.sin(p * Math.PI * 2) * 0.16;
        targetBodyRotY += p * Math.PI * 2;
        leftArmZ = 2.4 + Math.sin(t * 16) * 0.25;
        rightArmZ = -2.4 - Math.sin(t * 16) * 0.25;
      } else if (activeReaction === "wave") {
        rightArmZ = -2.3 + Math.sin(t * 18) * 0.42;
        targetHeadRotZ = -0.1;
      } else if (activeReaction === "expense") {
        targetHeadRotX += 0.26;
      } else if (activeReaction === "alert") {
        targetHeadRotY += Math.sin(t * 26) * 0.35;
      } else if (activeReaction === "perk" || activeReaction === "scan") {
        floatY += 0.07;
        targetHeadRotX -= 0.1;
        rightArmZ = -0.7;
      }

      root.position.y += (floatY - root.position.y) * 0.14;
      bodyGroup.rotation.y += (targetBodyRotY - bodyGroup.rotation.y) * 0.12;
      headGroup.rotation.y += (targetHeadRotY - headGroup.rotation.y) * 0.16;
      headGroup.rotation.x += (targetHeadRotX - headGroup.rotation.x) * 0.16;
      headGroup.rotation.z += (targetHeadRotZ - headGroup.rotation.z) * 0.16;

      eyeGroup.position.x += (pointerX * 0.065 - eyeGroup.position.x) * 0.2;
      eyeGroup.position.y += (0.04 - pointerY * 0.045 - eyeGroup.position.y) * 0.2;
      leftEye.scale.y += (eyeScaleY - leftEye.scale.y) * 0.35;
      rightEye.scale.y = leftEye.scale.y;
      mouthBar.scale.x += (mouthScaleX - mouthBar.scale.x) * 0.25;

      leftArm.rotation.z += (leftArmZ - leftArm.rotation.z) * 0.18;
      rightArm.rotation.z += (rightArmZ - rightArm.rotation.z) * 0.18;

      renderer.render(scene, camera);
    }
    rafId = requestAnimationFrame(animate);
  }
  rafId = requestAnimationFrame(animate);

  return {
    setMood(mood = "idle") {
      currentMood = MOOD_COLORS[mood] ? mood : "idle";
      applyMoodColor(currentMood);
    },
    react(type = "wave", durationMs = 700) {
      reactionType = type;
      reactionUntil = performance.now() + durationMs;
      if (type === "celebrate") applyMoodColor("happy");
      else if (type === "alert" || type === "expense") applyMoodColor("alert");
      else if (type === "scan" || type === "perk") applyMoodColor("curious");
      else applyMoodColor(currentMood);
      setTimeout(() => {
        if (performance.now() >= reactionUntil) applyMoodColor(currentMood);
      }, durationMs + 40);
    },
    setPointerTarget(xNorm, yNorm) {
      pointerX = Math.max(-1, Math.min(1, xNorm));
      pointerY = Math.max(-1, Math.min(1, yNorm));
    },
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      renderer.dispose();
    },
  };
}
