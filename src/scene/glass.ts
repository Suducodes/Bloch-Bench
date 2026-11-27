// Thin glass and its etched graticule.
// Glass: a standard material whose alpha follows a Fresnel curve, so the shell is nearly invisible
// face-on and catches the room at the rim. Drawn back faces first, then front faces.
// Graticule: lines of latitude and longitude every 15°, antialiased with fwidth; the far side is
// dimmer and dashed like a hidden line on a technical drawing.
import * as THREE from 'three';

export function glassMaterial(side: THREE.Side): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: '#dfe9ee', roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, side,
    envMapIntensity: 1.6,
  });
  const front = side === THREE.FrontSide;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <tonemapping_fragment>', `
      {
        vec3 nv = normalize(normal);
        float fr = pow(1.0 - abs(dot(nv, normalize(vViewPosition))), 3.2);
        gl_FragColor.a = clamp(${front ? '0.035' : '0.02'} + fr * ${front ? '0.62' : '0.28'}, 0.0, 1.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 1.25 + vec3(0.03, 0.045, 0.05), fr);
      }
      #include <tonemapping_fragment>`);
  };
  m.customProgramCacheKey = () => `glass-${front}`;
  return m;
}

export function graticuleMaterial(side: THREE.Side): THREE.ShaderMaterial {
  const back = side === THREE.BackSide;
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side,
    uniforms: { uOpacity: { value: 1 }, uColor: { value: new THREE.Color('#e8e2d2') } },
    vertexShader: /* glsl */`
      varying vec3 vP;
      void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec3 vP;
      uniform float uOpacity; uniform vec3 uColor;
      const float PI = 3.141592653589793;
      float lineAA(float coord, float deriv, float stp, float width) {
        float c = coord / stp;
        float d = abs(fract(c - 0.5) - 0.5) / max(deriv / stp, 1e-6);
        return 1.0 - smoothstep(width - 0.5, width + 0.5, d);
      }
      void main() {
        vec3 p = normalize(vP);
        // three y-up: physics z = p.y; physics x = p.z, physics y = p.x
        float lat = asin(clamp(p.y, -1.0, 1.0));          // −π/2..π/2
        float lon = atan(p.x, p.z);                        // physics φ
        // seam-safe derivative: the second atan has its seam on the opposite side
        float dLon = min(fwidth(lon), fwidth(atan(-p.x, -p.z)));
        float dLat = fwidth(lat);
        float stp = PI / 12.0;                             // 15°
        float latL = lineAA(lat, dLat, stp, 0.55);
        float lonL = lineAA(lon, dLon, stp, 0.55) * smoothstep(0.0, 0.08, cos(lat)); // fade at poles
        float eq = lineAA(lat, dLat, PI, 0.9);
        float a = max(max(latL, lonL) * 0.55, eq);
        ${back ? `
        // hidden lines: dashed along the line direction
        float dashLat = step(0.5, fract(lon * 36.0 / PI));
        float dashLon = step(0.5, fract(lat * 36.0 / PI));
        a = max(max(latL, eq) * dashLat, lonL * dashLon) * 0.55;
        a *= 0.42;` : ''}
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a * uOpacity * ${back ? '0.5' : '0.42'});
      }`,
  });
}
