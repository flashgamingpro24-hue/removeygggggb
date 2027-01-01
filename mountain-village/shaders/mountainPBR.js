import * as THREE from 'three';

export const NOISE_GLSL = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * noise2D(p);
    p = rot * p * 2.03;
    a *= 0.5;
  }
  return v;
}
`;

export function createMountainSurfaceMaterial(options = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uSkyTop: { value: new THREE.Color(0x3b6ea5) },
      uSkyHorizon: { value: new THREE.Color(0xd8cbb8) },
      uBaseColorMap: { value: options.baseColorMap || null },
      uHasBaseMap: { value: options.baseColorMap ? 1 : 0 },
      uNormalMap: { value: options.normalMap || null },
      uHasNormalMap: { value: options.normalMap ? 1 : 0 },
      uRoughnessMap: { value: options.roughnessMap || null },
      uHasRoughnessMap: { value: options.roughnessMap ? 1 : 0 },
      uAOMap: { value: options.aoMap || null },
      uHasAOMap: { value: options.aoMap ? 1 : 0 },
      uEmissiveMap: { value: options.emissiveMap || null },
      uHasEmissiveMap: { value: options.emissiveMap ? 1 : 0 },
      uPlanarTex: { value: options.planarTex || null },
      uPlanarMatrix: { value: new THREE.Matrix4() },
      uWaterLevel: { value: options.waterLevel ?? -9999.0 },
      uShadowMap: { value: options.shadowMap || null },
      uShadowMatrix: { value: new THREE.Matrix4() },
      uShadowTexel: { value: new THREE.Vector2(1 / 2048, 1 / 2048) },
      uSSSColor: { value: new THREE.Color(0x9be15d) },
      uSSSStrength: { value: 0.35 },
      uRimColor: { value: new THREE.Color(0xffe6b8) },
      uRimPower: { value: 3.2 },
      uFogDensity: { value: 0.0022 },
      uFogHeightFalloff: { value: 0.045 },
      uFogBaseHeight: { value: 1414.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying vec4 vShadowCoord;
      varying vec4 vPlanarCoord;

      uniform mat4 uShadowMatrix;
      uniform mat4 uPlanarMatrix;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vShadowCoord = uShadowMatrix * worldPosition;
        vPlanarCoord = uPlanarMatrix * worldPosition;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying vec4 vShadowCoord;
      varying vec4 vPlanarCoord;

      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;

      uniform sampler2D uBaseColorMap;
      uniform int uHasBaseMap;
      uniform sampler2D uNormalMap;
      uniform int uHasNormalMap;
      uniform sampler2D uRoughnessMap;
      uniform int uHasRoughnessMap;
      uniform sampler2D uAOMap;
      uniform int uHasAOMap;
      uniform sampler2D uEmissiveMap;
      uniform int uHasEmissiveMap;

      uniform sampler2D uPlanarTex;
      uniform float uWaterLevel;

      uniform sampler2D uShadowMap;
      uniform vec2 uShadowTexel;

      uniform vec3 uSSSColor;
      uniform float uSSSStrength;
      uniform vec3 uRimColor;
      uniform float uRimPower;

      uniform float uFogDensity;
      uniform float uFogHeightFalloff;
      uniform float uFogBaseHeight;

      ${NOISE_GLSL}

      mat3 computeTBN(vec3 N, vec3 p, vec2 uv) {
        vec3 dp1 = dFdx(p);
        vec3 dp2 = dFdy(p);
        vec2 duv1 = dFdx(uv);
        vec2 duv2 = dFdy(uv);
        vec3 dp2perp = cross(dp2, N);
        vec3 dp1perp = cross(N, dp1);
        vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
        vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
        float invMax = inversesqrt(max(dot(T, T), dot(B, B)));
        return mat3(T * invMax, B * invMax, N);
      }

      float causticsPattern(vec2 uv, float t) {
        vec2 p = uv * 6.0;
        float c1 = fbm(p + vec2(t * 0.35, -t * 0.25));
        float c2 = fbm(p * 1.45 - vec2(t * 0.22, t * 0.31));
        float ridge = 1.0 - abs(c1 - c2) * 3.2;
        return pow(clamp(ridge, 0.0, 1.0), 4.0);
      }

      float sampleSoftShadow(vec4 sc, vec3 N, vec3 L) {
        vec3 proj = sc.xyz / max(sc.w, 1e-5);
        proj = proj * 0.5 + 0.5;
        if (proj.z > 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0) {
          return 1.0;
        }
        float bias = max(0.0018 * (1.0 - dot(N, L)), 0.0005);
        float sum = 0.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 offset = vec2(float(x), float(y)) * uShadowTexel * 1.5;
            float depth = texture2D(uShadowMap, proj.xy + offset).r;
            sum += (proj.z - bias) > depth ? 0.0 : 1.0;
          }
        }
        return sum / 9.0;
      }

      vec3 applyVolumetricFog(vec3 color, vec3 camPos, vec3 worldPos, vec3 sunDir) {
        vec3 ray = worldPos - camPos;
        float dist = length(ray);
        vec3 dir = ray / max(dist, 1e-5);

        float fogAcc = 0.0;
        float stepLen = dist / 8.0;
        for (int i = 0; i < 8; i++) {
          float t = (float(i) + 0.5) * stepLen;
          vec3 p = camPos + dir * t;
          float hFactor = exp(-max(p.y - uFogBaseHeight, 0.0) * uFogHeightFalloff);
          float n = fbm(p.xz * 0.015 + vec2(uTime * 0.02, -uTime * 0.015));
          fogAcc += hFactor * mix(0.65, 1.35, n) * stepLen * uFogDensity;
        }
        float transmittance = exp(-fogAcc);

        float cosTheta = max(dot(dir, sunDir), 0.0);
        float mie = pow(cosTheta, 8.0) * 0.45;
        vec3 fogColor = mix(uSkyHorizon, uSkyTop, clamp(dir.y * 0.5 + 0.5, 0.0, 1.0)) + uSunColor * mie;

        return mix(fogColor, color, transmittance);
      }

      void main() {
        float procNoise = fbm(vWorldPos.xz * 0.08);
        vec3 albedo = mix(vec3(0.32, 0.29, 0.25), vec3(0.48, 0.44, 0.37), procNoise);
        if (uHasBaseMap == 1) {
          albedo = mix(albedo, texture2D(uBaseColorMap, vUv).rgb, 0.85);
        }

        vec3 N = normalize(vWorldNormal);
        mat3 TBN = computeTBN(N, vWorldPos, vUv);
        if (uHasNormalMap == 1) {
          vec3 mapN = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
          N = normalize(TBN * mapN);
        }
        float nX = fbm(vWorldPos.xz * 0.35 + vec2(0.1, 0.0)) - procNoise;
        float nZ = fbm(vWorldPos.xz * 0.35 + vec2(0.0, 0.1)) - procNoise;
        N = normalize(N + vec3(nX, 0.0, nZ) * 0.25);

        float roughness = clamp(0.55 + (procNoise - 0.5) * 0.35, 0.08, 0.96);
        if (uHasRoughnessMap == 1) {
          roughness = texture2D(uRoughnessMap, vUv).g;
        }
        float ao = clamp(0.65 + procNoise * 0.35, 0.0, 1.0);
        if (uHasAOMap == 1) {
          ao *= texture2D(uAOMap, vUv).r;
        }

        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 H = normalize(L + V);

        float NdotL = max(dot(N, L), 0.0);
        float shadow = sampleSoftShadow(vShadowCoord, N, L);

        float wrap = max((dot(N, L) + 0.5) / 1.5, 0.0);
        float backLight = pow(clamp(dot(V, -L + N * 0.6), 0.0, 1.0), 3.0);
        vec3 sss = uSSSColor * (wrap * 0.4 + backLight) * uSSSStrength;

        float shininess = mix(128.0, 8.0, roughness);
        float spec = pow(max(dot(N, H), 0.0), shininess) * (1.0 - roughness * 0.7);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), uRimPower);
        vec3 rim = uRimColor * fresnel * 0.35;

        vec3 color = albedo * ao * (uSunColor * NdotL * shadow + uSkyHorizon * 0.22);
        color += uSunColor * spec * shadow * 0.5;
        color += sss * (0.35 + 0.65 * shadow);
        color += rim;

        if (vWorldPos.y < uWaterLevel) {
          float caustics = causticsPattern(vWorldPos.xz * 0.12 + N.xz * 0.2, uTime);
          color += uSunColor * caustics * 0.55;
        }

        vec2 pUv = vPlanarCoord.xy / max(vPlanarCoord.w, 1e-5);
        if (pUv.x > 0.0 && pUv.x < 1.0 && pUv.y > 0.0 && pUv.y < 1.0) {
          vec3 refl = texture2D(uPlanarTex, pUv + N.xz * 0.03).rgb;
          float reflMix = clamp(fresnel * 0.85, 0.0, 0.75);
          color = mix(color, refl, reflMix);
        }

        if (uHasEmissiveMap == 1) {
          color += texture2D(uEmissiveMap, vUv).rgb * 2.2;
        }

        color = applyVolumetricFog(color, cameraPosition, vWorldPos, L);

        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
}
