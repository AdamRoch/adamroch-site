export const VERTEX_SHADER = `#version 300 es
precision highp float;

const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);

out vec2 vUv;

void main() {
  vec2 p = POS[gl_VertexID];
  vUv = 0.5 * (p + 1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSky;
uniform vec2 uSkySize;
uniform vec2 uResolution;
uniform float uTime;

// Camera / pan-zoom on the real Roman Galactic Center plate
uniform vec2 uPan;        // normalized plate center [0..1]
uniform float uZoom;      // 1.0 = cover fit

// Lens configuration (aspect-normalized viewport coordinates)
uniform vec2 uLens1;      // primary mass position
uniform vec2 uLens2;      // secondary companion mass position
uniform float uThetaE1;   // Einstein radius of primary (in viewport height units)
uniform float uThetaE2;   // Einstein radius of secondary (0 when single lens)
uniform float uRingGlow;  // analytic Moffat critical-curve ring intensity
uniform float uCausticOverlay; // 0..1 subtle scientific critical-curve highlight

// Real Roman WFI filter weights: (composite, F062+F106 blue, F158 green, F184+F213 red)
uniform vec4 uBandWeights;
uniform float uExposure;

// Mirror-wrap UV gently if a strongly deflected ray glances past the texture border
vec2 mirrorUv(vec2 uv) {
  vec2 m = mod(uv, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}

// Fast 4-bilinear-tap Catmull-Rom bicubic sampling so magnified stars near the
// Einstein ring stay razor-sharp instead of turning blocky.
vec3 sampleSkyBicubic(vec2 uv) {
  vec2 texSize = max(uSkySize, vec2(1.0));
  vec2 invTexSize = 1.0 / texSize;
  vec2 samplePos = mirrorUv(uv) * texSize;
  vec2 tc1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - tc1;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;

  vec2 w0 = f2 - 0.5 * (f3 + f);
  vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
  vec2 w3 = 0.5 * (f3 - f2);
  vec2 w2 = 1.0 - w0 - w1 - w3;

  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(w12, vec2(1e-5));

  vec2 tc0 = (tc1 - 1.0) * invTexSize;
  vec2 tc3 = (tc1 + 2.0) * invTexSize;
  vec2 tc12 = (tc1 + offset12) * invTexSize;

  vec3 s00 = texture(uSky, vec2(tc0.x,  tc0.y )).rgb;
  vec3 s10 = texture(uSky, vec2(tc12.x, tc0.y )).rgb;
  vec3 s20 = texture(uSky, vec2(tc3.x,  tc0.y )).rgb;

  vec3 s01 = texture(uSky, vec2(tc0.x,  tc12.y)).rgb;
  vec3 s11 = texture(uSky, vec2(tc12.x, tc12.y)).rgb;
  vec3 s21 = texture(uSky, vec2(tc3.x,  tc12.y)).rgb;

  vec3 s02 = texture(uSky, vec2(tc0.x,  tc3.y )).rgb;
  vec3 s12 = texture(uSky, vec2(tc12.x, tc3.y )).rgb;
  vec3 s22 = texture(uSky, vec2(tc3.x,  tc3.y )).rgb;

  vec3 row0 = s00 * w0.x + s10 * w12.x + s20 * w3.x;
  vec3 row1 = s01 * w0.x + s11 * w12.x + s21 * w3.x;
  vec3 row2 = s02 * w0.x + s12 * w12.x + s22 * w3.x;

  return max(row0 * w0.y + row1 * w12.y + row2 * w3.y, vec3(0.0));
}

// Convert isotropic viewport coordinate into cover-fitted sky texture UV
// Image pixels are uploaded with UNPACK_FLIP_Y_WEBGL = 0, so texture y=0 is top of image.
vec2 skyCoordToUv(vec2 p, float viewAspect, float skyAspect) {
  vec2 norm = vec2(p.x / viewAspect, -p.y);
  vec2 coverScale = viewAspect > skyAspect
    ? vec2(1.0, skyAspect / viewAspect)
    : vec2(viewAspect / skyAspect, 1.0);
  return uPan + (norm * coverScale) / max(uZoom, 0.25);
}

// Apply real Roman WFI channel selection (STScI official channel mapping):
// Blue = F062+F106 (0.62-1.06 um), Green = F158 (1.58 um), Red = F184+F213 (1.84-2.13 um)
vec3 gradeRomanChannels(vec3 srgb) {
  // Linearize slightly for physically clean optical blending & dust depth
  vec3 lin = pow(max(srgb, vec3(0.0)), vec3(1.95));

  // Full composite: preserve Roman's amber core & icy blue foreground stars while
  // pulling the deepest Milky Way dust filaments cleanly into obsidian #07080a
  vec3 comp = lin;
  float luma = dot(comp, vec3(0.26, 0.58, 0.16));
  comp = mix(comp * 0.72, comp * 1.18, smoothstep(0.03, 0.42, luma));

  // Individual real WFI bands rendered as high-contrast calibrated astronomical plates
  float bVal = pow(srgb.b, 1.45);
  vec3 bandBlue = vec3(0.76, 0.87, 1.00) * bVal * 1.45;

  float gVal = pow(srgb.g, 1.55);
  vec3 bandGreen = vec3(0.95, 0.91, 0.84) * gVal * 1.18;

  float rVal = pow(srgb.r, 1.50);
  vec3 bandRed = vec3(1.00, 0.68, 0.36) * rVal * 1.18;

  vec3 mixed =
    comp      * uBandWeights.x +
    bandBlue  * uBandWeights.y +
    bandGreen * uBandWeights.z +
    bandRed   * uBandWeights.w;

  return mixed;
}

void main() {
  float viewAspect = uResolution.x / max(uResolution.y, 1.0);
  float skyAspect = uSkySize.x / max(uSkySize.y, 1.0);

  // Isotropic viewport coordinates centered at (0, 0), height = 1.0
  vec2 theta = (vUv - 0.5) * vec2(viewAspect, 1.0);

  // Thin-lens gravitational deflection + analytic Jacobian A = d(beta)/d(theta)
  const float EPS2 = 0.00018;
  vec2 alpha = vec2(0.0);
  float Axx = 1.0;
  float Ayy = 1.0;
  float Axy = 0.0;

  // Mass 1
  {
    vec2 d = theta - uLens1;
    float r2 = dot(d, d) + EPS2;
    float invR2 = 1.0 / r2;
    float invR4 = invR2 * invR2;
    float te2 = uThetaE1 * uThetaE1;
    alpha += te2 * d * invR2;
    Axx -= te2 * (invR2 - 2.0 * d.x * d.x * invR4);
    Ayy -= te2 * (invR2 - 2.0 * d.y * d.y * invR4);
    Axy -= te2 * (-2.0 * d.x * d.y * invR4);
  }

  // Mass 2 (binary companion)
  if (uThetaE2 > 0.001) {
    vec2 d = theta - uLens2;
    float r2 = dot(d, d) + EPS2;
    float invR2 = 1.0 / r2;
    float invR4 = invR2 * invR2;
    float te2 = uThetaE2 * uThetaE2;
    alpha += te2 * d * invR2;
    Axx -= te2 * (invR2 - 2.0 * d.x * d.x * invR4);
    Ayy -= te2 * (invR2 - 2.0 * d.y * d.y * invR4);
    Axy -= te2 * (-2.0 * d.x * d.y * invR4);
  }

  vec2 beta = theta - alpha;
  float detA = Axx * Ayy - Axy * Axy;
  float absDet = abs(detA);

  // Sample the real Nancy Grace Roman Galactic Center mosaic at deflected ray beta
  vec2 skyUv = skyCoordToUv(beta, viewAspect, skyAspect);
  vec3 rawSky = sampleSkyBicubic(skyUv);
  vec3 col = gradeRomanChannels(rawSky);

  // Subtle physical gravitational magnification boost near critical curves
  // (clamped softly so star arcs glow luminous without blowing out)
  float mag = 1.0 / (absDet + 0.16);
  float arcBoost = 1.0 + 0.24 * log(1.0 + 0.65 * mag);
  col *= arcBoost;

  // Subtle chromatic dispersion across the Einstein ring (tiny optical shimmer)
  float dispMask = smoothstep(0.45, 0.0, absDet);
  if (dispMask > 0.01 && uBandWeights.x > 0.5) {
    vec2 dir = normalize(alpha + vec2(1e-5));
    vec3 rShift = sampleSkyBicubic(skyCoordToUv(beta + dir * 0.0018, viewAspect, skyAspect));
    vec3 bShift = sampleSkyBicubic(skyCoordToUv(beta - dir * 0.0018, viewAspect, skyAspect));
    vec3 chromatic = vec3(
      gradeRomanChannels(rShift).r,
      col.g,
      gradeRomanChannels(bShift).b
    );
    col = mix(col, chromatic, dispMask * 0.28);
  }

  // Soft interior shadow gradient right at the compact lens core (subtle, never harsh black disc)
  float r1 = length(theta - uLens1) / max(uThetaE1, 0.001);
  float r2 = 1e6;
  float innerShade = mix(0.68, 1.0, smoothstep(0.08, 0.92, r1));
  if (uThetaE2 > 0.001) {
    r2 = length(theta - uLens2) / max(uThetaE2, 0.001);
    innerShade *= mix(0.72, 1.0, smoothstep(0.08, 0.92, r2));
  }
  col *= innerShade;

  // Analytic two-term Moffat photon ring tracing the exact critical curve |det(A)| = 0
  // (inspired directly by Closest Approach's crisp warm-ivory core + ember shoulders).
  // Mask out the tiny numerical EPS2 softening zero-crossing right at each mass center.
  float minCoreDist = uThetaE2 > 0.001 ? min(r1, r2) : r1;
  float outerCurveMask = smoothstep(0.18, 0.42, minCoreDist);
  float gradDet = length(vec2(dFdx(detA), dFdy(detA)));
  float pxDist = absDet / max(gradDet, 1e-4); // distance to critical curve in screen pixels!
  float coreRing = pow(1.0 + (pxDist * pxDist) / 2.2, -2.1) * outerCurveMask;
  float shoulderRing = pow(1.0 + (pxDist * pxDist) / 68.0, -1.35) * outerCurveMask;

  // Modulate the photon ring slightly with local starlight so it catches real stars!
  float localStarlight = clamp(dot(col, vec3(0.35, 0.5, 0.15)), 0.0, 1.6);
  float ringSignal = uRingGlow * (0.72 + 0.55 * localStarlight);

  vec3 ringCoreTint = mix(vec3(1.00, 0.94, 0.85), vec3(0.84, 0.92, 1.00), uBandWeights.y);
  vec3 ringShoulderTint = mix(vec3(0.86, 0.52, 0.28), vec3(0.42, 0.62, 0.95), uBandWeights.y);

  col += ringCoreTint * coreRing * 0.68 * ringSignal;
  col += ringShoulderTint * shoulderRing * 0.24 * ringSignal;

  // Optional crisp scientific critical-curve contour overlay
  if (uCausticOverlay > 0.01) {
    float hairline = smoothstep(1.35, 0.35, pxDist) * outerCurveMask;
    col = mix(col, vec3(0.92, 0.95, 1.0), hairline * 0.55 * uCausticOverlay);
  }

  // Gentle editorial vignette so corner telemetry stays ultra-legible over bright star clouds
  vec2 vigUv = vUv * 2.0 - 1.0;
  float vig = 1.0 - 0.34 * dot(vigUv * vec2(0.82, 0.95), vigUv * vec2(0.82, 0.95));
  col *= clamp(vig, 0.55, 1.0);

  // Film-like asinh highlight rolloff -> clean sRGB output
  col *= uExposure;
  col = asinh(col * 1.45) / asinh(1.45);
  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.05));

  // Micro film-dither to prevent 8-bit banding in dark dust lanes
  float dither = fract(sin(dot(gl_FragCoord.xy + uTime * 0.01, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  col += dither / 255.0;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
