/* WealthWise Lazy-Loaded 3D Coin on Balance Card (Three.js) */
import * as THREE from "three";

export function mountBalanceCoin(container) {
  if (!container) return () => {};
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    return () => {};
  }

  const size = 54;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(size, size);
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 20);
  camera.position.z = 3.2;

  const ambient = new THREE.AmbientLight(0xffffff, 1.3);
  scene.add(ambient);
  const keyLight = new THREE.DirectionalLight(0x22d3ee, 2.2);
  keyLight.position.set(2.5, 3, 3);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x6366f1, 1.8);
  rimLight.position.set(-2.5, -2, 2);
  scene.add(rimLight);

  const group = new THREE.Group();
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.85,
    roughness: 0.22,
    emissive: 0x451a03,
    emissiveIntensity: 0.25,
  });
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.18, 36), coinMat);
  coin.rotation.x = Math.PI / 2;
  group.add(coin);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x818cf8,
    metalness: 0.75,
    roughness: 0.25,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 12, 36), ringMat);
  group.add(ring);

  scene.add(group);

  let pointerX = 0;
  let pointerY = 0;
  let rafId = null;

  const onMove = (e) => {
    const rect = container.closest(".card")?.getBoundingClientRect() || container.getBoundingClientRect();
    pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 1.1;
    pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 1.1;
  };
  const cardEl = container.closest(".card");
  if (cardEl) cardEl.addEventListener("mousemove", onMove);

  function animate() {
    if (!document.hidden) {
      group.rotation.y += 0.018;
      group.rotation.x += (pointerY * 0.5 - group.rotation.x) * 0.08;
      group.rotation.z += (-pointerX * 0.4 - group.rotation.z) * 0.08;
      renderer.render(scene, camera);
    }
    rafId = requestAnimationFrame(animate);
  }
  animate();

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    if (cardEl) cardEl.removeEventListener("mousemove", onMove);
    renderer.dispose();
  };
}
