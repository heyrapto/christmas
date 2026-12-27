'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

interface VelvetCurtainsProps {
  /** 0 = fully closed covering the screen, 1 = parted off the edges */
  openProgressRef: React.MutableRefObject<number>;
  /** Subtle horizontal nudge when the penguin tugs/brushes the curtain seam */
  tugStrengthRef: React.MutableRefObject<number>;
  /** Plane subdivision [widthSegments, heightSegments] scaled by device quality */
  segments?: [number, number];
}

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpen;
  uniform float uSide; // -1.0 = left curtain, 1.0 = right curtain
  uniform float uWidth;
  uniform float uHeight;
  uniform float uTug;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying float vFold;

  void main() {
    vUv = uv;

    // Inner edge is uv.x = 1.0 for left curtain, uv.x = 0.0 for right curtain
    float innerFactor = uSide < 0.0 ? uv.x : (1.0 - uv.x);
    float outerFactor = 1.0 - innerFactor;

    // As the curtain opens, pleats compress and become deeper; smooth out right at inner seam to avoid overlap clipping
    float seamDamp = 1.0 - smoothstep(0.93, 1.0, innerFactor) * (1.0 - smoothstep(0.0, 0.2, uOpen));
    float foldFreq = mix(20.0, 32.0, uOpen);
    float foldAmp = mix(0.068, 0.115, uOpen) * (0.4 + 0.6 * (1.0 - uv.y)) * seamDamp;
    float primaryWave = sin(uv.x * foldFreq + uSide * 1.4);
    float secondaryWave = 0.35 * sin(uv.x * foldFreq * 2.1 - uv.y * 2.4);
    float fold = primaryWave + secondaryWave;
    vFold = fold;

    vec3 pos = position;

    // Compress curtain width toward the outer anchor and slide outward off-screen as it parts
    float openEase = clamp(uOpen, 0.0, 1.0);
    float compressedSpan = mix(1.0, 0.26, openEase);
    float outerX = uSide * uWidth * 0.5;
    float localFromOuter = pos.x - outerX;
    pos.x = outerX + localFromOuter * compressedSpan + uSide * openEase * uWidth * 0.36;

    // Bottom edge lags slightly behind top rod for natural heavy velvet drag
    float verticalDrop = 1.0 - uv.y;
    float lagCurve = sin(openEase * 3.14159265) * pow(verticalDrop, 1.35);
    pos.x -= uSide * lagCurve * uWidth * 0.12;

    // Playful penguin tug near the lower inner seam
    float tugZone = exp(-pow((uv.y - 0.22) * 3.2, 2.0)) * pow(innerFactor, 1.8);
    pos.x += uSide * uTug * tugZone * 0.22;
    pos.z += uTug * tugZone * 0.16;

    // Gentle ambient fabric breathing sway
    float breeze = sin(uTime * 1.15 + uv.x * 5.0 - uv.y * 2.2) * 0.014 * verticalDrop;
    float pullRipple = sin(uTime * 5.0 - uv.y * 6.0) * sin(openEase * 3.14159) * 0.025 * verticalDrop;
    pos.z += fold * foldAmp + breeze + pullRipple;

    // Approximate analytical normal perturbation from fold gradient for crisp velvet shading
    float dfdx = cos(uv.x * foldFreq + uSide * 1.4) * foldFreq * foldAmp / max(0.05, uWidth * compressedSpan);
    vec3 localNormal = normalize(vec3(-dfdx * 0.38, 0.04 * verticalDrop, 1.0));

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * localNormal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uSide;
  uniform float uOpen;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying float vFold;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(vViewDir);

    // Rich dark burgundy / chocolate-velvet palette
    vec3 deepShadow = vec3(0.048, 0.012, 0.016);
    vec3 burgundyBase = vec3(0.20, 0.040, 0.052);
    vec3 warmVelvet = vec3(0.34, 0.082, 0.085);
    vec3 goldSheen = vec3(0.82, 0.60, 0.32);

    // Dual warm stage lights grazing the folds
    vec3 lightDirA = normalize(vec3(-0.35, 0.65, 0.85));
    vec3 lightDirB = normalize(vec3(0.45, 0.25, 0.88));
    float diffA = max(dot(N, lightDirA), 0.0);
    float diffB = max(dot(N, lightDirB), 0.0);

    // Velvet sheen: micro-fibers scatter light strongly at grazing angles
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float velvetRim = pow(1.0 - ndotv, 2.5);

    // Fold ambient occlusion in deep troughs
    float foldAO = smoothstep(-1.15, 1.15, vFold);
    vec3 baseColor = mix(deepShadow, burgundyBase, 0.26 + 0.74 * foldAO);
    baseColor = mix(baseColor, warmVelvet, diffA * 0.58 + diffB * 0.34);

    // Subtle warm golden velvet sheen on raised pleats & grazing edges
    vec3 sheenColor = mix(warmVelvet * 1.4, goldSheen, 0.24);
    vec3 color = baseColor + sheenColor * velvetRim * (0.34 + 0.56 * foldAO);

    // Top valance shadow & outer framing vignette
    float topShadow = smoothstep(1.0, 0.70, vUv.y);
    float bottomShadow = smoothstep(0.0, 0.18, vUv.y);
    color *= mix(0.42, 1.0, topShadow) * mix(0.68, 1.0, bottomShadow);

    float innerFactor = uSide < 0.0 ? vUv.x : (1.0 - vUv.x);
    // Delicate antique-gold braided cord along the inner curtain edge
    float trimMask = smoothstep(0.992, 0.9985, innerFactor);
    float trimWeave = 0.88 + 0.12 * sin(vUv.y * 260.0);
    color = mix(color, goldSheen * 0.65 * trimWeave, trimMask * 0.85);

    // Subtle warm glow leaking through the center seam right as it begins parting
    float seamGlow = smoothstep(0.86, 1.0, innerFactor) * smoothstep(0.01, 0.22, uOpen) * (1.0 - smoothstep(0.35, 0.8, uOpen));
    color += vec3(0.95, 0.68, 0.34) * seamGlow * 0.24;

    // Subtle fine velvet grain
    float grain = fract(sin(dot(vUv * vec2(420.0, 620.0), vec2(12.9898, 78.233))) * 43758.5453);
    color += (grain - 0.5) * 0.012;

    float alpha = 1.0 - smoothstep(0.92, 1.0, uOpen);
    gl_FragColor = vec4(color, alpha);
  }
`;

/**
 * Pair of 3D dark burgundy velvet curtains aligned cleanly across the camera frustum.
 * Parts smoothly to reveal the Christmas stage behind them.
 */
export function VelvetCurtains({
  openProgressRef,
  tugStrengthRef,
  segments = [56, 40],
}: VelvetCurtainsProps) {
  const groupRef = useRef<THREE.Group>(null);
  const { camera, size } = useThree();

  const curtainDist = 1.85;

  // Compute exact frustum size at curtainDist so curtains cover 100% of any screen size
  const { panelWidth, panelHeight } = useMemo(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const fovRad = THREE.MathUtils.degToRad(persp.fov || 42);
    const aspect = size.width / Math.max(1, size.height);
    const frustumH = 2 * curtainDist * Math.tan(fovRad * 0.5);
    const frustumW = frustumH * aspect;
    // Slight horizontal overlap at center + extra vertical margin for cloth waves
    return {
      panelWidth: frustumW * 0.54,
      panelHeight: frustumH * 1.18,
    };
  }, [camera, size.width, size.height]);

  const leftMatRef = useRef<THREE.ShaderMaterial>(null);
  const rightMatRef = useRef<THREE.ShaderMaterial>(null);
  const forwardVec = useMemo(() => new THREE.Vector3(), []);

  const leftUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uSide: { value: -1 },
      uWidth: { value: panelWidth },
      uHeight: { value: panelHeight },
      uTug: { value: 0 },
    }),
    [panelHeight, panelWidth]
  );

  const rightUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uSide: { value: 1 },
      uWidth: { value: panelWidth },
      uHeight: { value: panelHeight },
      uTug: { value: 0 },
    }),
    [panelHeight, panelWidth]
  );

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) return;

    const open = openProgressRef.current;
    if (open >= 0.995) {
      group.visible = false;
      return;
    }
    group.visible = true;

    // Anchor curtain plane right in front of the camera during the reveal
    state.camera.getWorldDirection(forwardVec);
    group.position.copy(state.camera.position).addScaledVector(forwardVec, curtainDist);
    group.quaternion.copy(state.camera.quaternion);

    const t = state.clock.elapsedTime;
    const tug = tugStrengthRef.current;

    if (leftMatRef.current) {
      leftMatRef.current.uniforms.uTime.value = t;
      leftMatRef.current.uniforms.uOpen.value = open;
      leftMatRef.current.uniforms.uTug.value = tug;
    }

    if (rightMatRef.current) {
      rightMatRef.current.uniforms.uTime.value = t;
      rightMatRef.current.uniforms.uOpen.value = open;
      rightMatRef.current.uniforms.uTug.value = tug;
    }
  });

  // Slight center overlap with clean Z separation so panels never z-fight
  const halfOverlap = panelWidth * 0.492;

  return (
    <group ref={groupRef} renderOrder={2}>
      <mesh position={[-halfOverlap, 0, 0]}>
        <planeGeometry args={[panelWidth, panelHeight, segments[0], segments[1]]} />
        <shaderMaterial
          ref={leftMatRef}
          vertexShader={VERTEX_SHADER}
          fragmentShader={FRAGMENT_SHADER}
          transparent
          depthWrite
          side={THREE.DoubleSide}
          uniforms={leftUniforms}
        />
      </mesh>
      <mesh position={[halfOverlap, 0, 0.025]}>
        <planeGeometry args={[panelWidth, panelHeight, segments[0], segments[1]]} />
        <shaderMaterial
          ref={rightMatRef}
          vertexShader={VERTEX_SHADER}
          fragmentShader={FRAGMENT_SHADER}
          transparent
          depthWrite
          side={THREE.DoubleSide}
          uniforms={rightUniforms}
        />
      </mesh>
    </group>
  );
}
