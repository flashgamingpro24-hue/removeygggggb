import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createMountainSurfaceMaterial } from './shaders/mountainPBR.js';
import { createRenderPipeline } from './pipeline/renderPipeline.js';

const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 2500);
camera.position.set(0, 1425, 45);

const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
sunLight.position.set(120, 220, 140);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
scene.add(sunLight);

const waterY = 1412.0;
const pipeline = createRenderPipeline(renderer, scene, camera, waterY);

const mountainMat = createMountainSurfaceMaterial({
  waterLevel: waterY,
  planarTex: pipeline.planarRT.texture
});

async function loadRoute() {
  try {
    const res = await fetch('./assets/route.geojson');
    if (!res.ok) return;
    const geo = await res.json();
    const coords = geo.features?.[0]?.geometry?.coordinates;
    if (!coords?.length) return;
    const [lon0, lat0, elev0 = 1433] = coords[0];

    const points = coords.map(([lon, lat, elev = elev0]) => {
      const x = (lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180);
      const z = (lat - lat0) * 110540;
      return new THREE.Vector3(x, elev, z);
    });

    const curve = new THREE.CatmullRomCurve3(points);
    const roadGeo = new THREE.TubeGeometry(curve, 180, 4.5, 8, false);
    const roadMesh = new THREE.Mesh(roadGeo, mountainMat);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);
  } catch (err) {
    console.warn('Route GeoJSON not loaded yet:', err);
  }
}

let vehicle = null;
const gltfLoader = new GLTFLoader();
gltfLoader.load(
  './assets/land_cruiser.glb',
  (gltf) => {
    vehicle = gltf.scene;
    vehicle.position.set(0, 1433, 0);

    vehicle.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;

      const m = child.material;
      child.material = createMountainSurfaceMaterial({
        baseColorMap: m?.map || null,
        normalMap: m?.normalMap || null,
        roughnessMap: m?.roughnessMap || null,
        aoMap: m?.aoMap || null,
        emissiveMap: m?.emissiveMap || null,
        waterLevel: waterY,
        planarTex: pipeline.planarRT.texture
      });
    });

    scene.add(vehicle);
  },
  undefined,
  (err) => console.warn('GLB not loaded yet:', err)
);

await loadRoute();

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const elapsed = clock.getElapsedTime();

  const planarTex = pipeline.renderPlanarReflection();

  scene.traverse((obj) => {
    if (obj.isMesh && obj.material?.uniforms) {
      const u = obj.material.uniforms;
      u.uTime.value = elapsed;
      u.uPlanarTex.value = planarTex;
      u.uPlanarMatrix.value.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    }
  });

  if (vehicle) {
    camera.lookAt(vehicle.position);
  }

  pipeline.render();
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  pipeline.resize(window.innerWidth, window.innerHeight);
});
