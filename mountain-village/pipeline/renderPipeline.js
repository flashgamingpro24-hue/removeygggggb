import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export function createRenderPipeline(renderer, scene, camera, waterY = 1412.0) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const w = renderer.domElement.clientWidth || window.innerWidth;
  const h = renderer.domElement.clientHeight || window.innerHeight;
  const planarRT = new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1));
  const mirrorCamera = camera.clone();

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.45, 0.35, 0.85);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  function renderPlanarReflection() {
    mirrorCamera.position.copy(camera.position);
    mirrorCamera.position.y = 2.0 * waterY - camera.position.y;
    mirrorCamera.rotation.x = -camera.rotation.x;
    mirrorCamera.rotation.y = camera.rotation.y;
    mirrorCamera.rotation.z = -camera.rotation.z;
    mirrorCamera.updateMatrixWorld();

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(planarRT);
    renderer.clear();
    renderer.render(scene, mirrorCamera);
    renderer.setRenderTarget(prevTarget);
    return planarRT.texture;
  }

  function render() {
    composer.render();
  }

  function resize(width, height) {
    renderer.setSize(width, height);
    composer.setSize(width, height);
    planarRT.setSize(Math.max(1, width >> 1), Math.max(1, height >> 1));
  }

  return { planarRT, renderPlanarReflection, render, resize };
}
