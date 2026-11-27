// GLSL for DREAMSPEAK: a feedback pass (melting, spiralling trails) and a display pass (kaleidoscope + chromatic aberration).

const VERT = `
attribute vec2 p;
varying vec2 uv;
void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }
`;

const FRAG_FEEDBACK = `
precision highp float;
varying vec2 uv;
uniform sampler2D uPrev, uText;
uniform vec2 uRes, uMouse, uVel;
uniform float uTime, uWarp, uPulse, uSpin, uZoom;

vec3 hue(vec3 c, float a){
  const vec3 k = vec3(.57735);
  float ca = cos(a), sa = sin(a);
  return c * ca + cross(k, c) * sa + k * dot(k, c) * (1. - ca);
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec2 curl(vec2 p){
  float e = .02;
  float a = noise(p + vec2(0, e)) - noise(p - vec2(0, e));
  float b = noise(p + vec2(e, 0)) - noise(p - vec2(e, 0));
  return vec2(a, -b) / (2. * e);
}

void main(){
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - .5) * vec2(asp, 1.);
  vec2 m = (uMouse - .5) * vec2(asp, 1.);
  vec2 d = p - m;
  float r = length(d);
  float speed = length(uVel);

  // rotate + zoom the previous frame, swirl harder near the cursor
  float swirl = exp(-r * r * 9.) * (.5 + speed * 30.);
  float ang = uSpin + swirl * .30;
  float c = cos(ang), s = sin(ang);
  vec2 q = mat2(c, -s, s, c) * p;
  q *= uZoom;

  // liquid melt
  q += curl(p * 2.5 + uTime * .12) * .0022 * uWarp;
  q += curl(p * 6. - uTime * .2) * .0010 * uWarp;

  // shockwave ring
  if (uPulse > 0.){
    float ring = exp(-pow((length(p) - uPulse) * 9., 2.));
    q += normalize(p + 1e-5) * ring * .035;
  }

  vec3 prev = texture2D(uPrev, vec2(q.x / asp, q.y) + .5).rgb;
  prev = hue(prev, .010 + swirl * .03);
  prev = max(prev * .93 - .004, 0.);

  vec3 glow = hue(vec3(1., .25, .55), uTime * .6) * exp(-r * r * 700.) * (.015 + speed * 3.);
  vec3 haze = (.5 + .5 * cos(6.28318 * (noise(p * 2. + uTime * .08) + vec3(0., .33, .67)))) * .004;

  vec3 t = texture2D(uText, uv).rgb;
  vec3 col = prev + t * .11 + glow + haze;
  if (uPulse > 0.) col += vec3(.5, .35, .7) * exp(-pow((length(p) - uPulse) * 9., 2.)) * .03;
  // soft shoulder so bright areas saturate into colour instead of white
  col = col / (1. + max(col - .55, 0.) * 1.6);
  gl_FragColor = vec4(min(col, vec3(1.)), 1.);
}
`;

const FRAG_DISPLAY = `
precision highp float;
varying vec2 uv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime, uK, uAberr;

float mir(float x){ return 1. - abs(1. - mod(x, 2.)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main(){
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - .5) * vec2(asp, 1.);

  if (uK > 1.5){
    float a = atan(p.y, p.x) + uTime * .06;
    float r = length(p);
    float sg = 6.28318 / uK;
    a = abs(mod(a, sg) - sg * .5);
    p = r * vec2(cos(a), sin(a));
  }

  vec2 dir = normalize(p + 1e-5) * uAberr * (.15 + length(p));
  vec2 pr = p + dir, pg = p, pb = p - dir;
  vec3 col = vec3(
    texture2D(uTex, vec2(mir(pr.x / asp + .5), mir(pr.y + .5))).r,
    texture2D(uTex, vec2(mir(pg.x / asp + .5), mir(pg.y + .5))).g,
    texture2D(uTex, vec2(mir(pb.x / asp + .5), mir(pb.y + .5))).b);

  col = pow(col, vec3(.8)) * 1.05;
  float v = smoothstep(1.15, .25, length((uv - .5) * vec2(asp, 1.)));
  col *= mix(.55, 1., v);
  col += (hash(uv * uRes + uTime) - .5) * .035;
  gl_FragColor = vec4(col, 1.);
}
`;
