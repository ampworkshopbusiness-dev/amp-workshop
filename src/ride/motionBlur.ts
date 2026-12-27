import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Motion blur: the finished picture is copied once and smeared outward from where the bike is
 * heading, more toward the edges. The middle of the picture and the bike itself stay sharp. It is
 * one flat pass over the picture, so its price is the same however much is in the scene.
 */
export function createMotionBlur(T: Three, renderer: THREE.WebGLRenderer) {
  const size = new T.Vector2();
  let shot: THREE.FramebufferTexture | null = null;
  const u = {
    shot: { value: null as THREE.Texture | null },
    middle: { value: new T.Vector2(0.5, 0.55) },
    keep: { value: new T.Vector4(0.5, 0.36, 0.13, 0.3) },
    power: { value: 0 },
    ratio: { value: 1 },
  };
  const mat = new T.ShaderMaterial({
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `uniform sampler2D shot; uniform vec2 middle; uniform vec4 keep; uniform float power; uniform float ratio; varying vec2 vUv;
      void main() {
        vec2 away = vUv - middle;
        float far = length(away * vec2(ratio, 1.0));
        vec2 b = (vUv - keep.xy) / keep.zw;
        float free = smoothstep(0.75, 1.35, length(b));
        float amount = power * smoothstep(0.1, 0.75, far) * free;
        if (amount < 0.0015) { gl_FragColor = texture2D(shot, vUv); return; }
        float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 8; i++) sum += texture2D(shot, vUv - away * amount * ((float(i) + jitter) / 8.0)).rgb;
        gl_FragColor = vec4(sum / 8.0, 1.0);
      }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new T.Scene();
  scene.add(quad);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const ahead = new T.Vector3();
  return {
    /** `power` 0 to 1. `to` is a point far ahead the way the bike is moving; first person keeps the handlebar sharp. */
    draw(power: number, to: { x: number; y: number; z: number }, view: THREE.PerspectiveCamera, first: boolean) {
      if (power < 0.02) return;
      renderer.getDrawingBufferSize(size);
      if (!shot || shot.image.width !== size.x || shot.image.height !== size.y) {
        shot?.dispose();
        shot = new T.FramebufferTexture(size.x, size.y);
        shot.minFilter = shot.magFilter = T.LinearFilter;
        shot.generateMipmaps = false;
        u.shot.value = shot;
      }
      renderer.copyFramebufferToTexture(shot);
      ahead.set(to.x, to.y, to.z).project(view);
      const seen = ahead.z < 1;
      u.middle.value.set(seen ? Math.min(0.9, Math.max(0.1, ahead.x / 2 + 0.5)) : 0.5, seen ? Math.min(0.8, Math.max(0.3, ahead.y / 2 + 0.5)) : 0.55);
      if (first) u.keep.value.set(0.5, 0.05, 0.42, 0.36);
      else u.keep.value.set(0.5, 0.38, 0.11 * Math.max(1, size.y / size.x), 0.27);
      u.power.value = power * 0.26;
      u.ratio.value = size.x / size.y;
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = clear;
    },
    dispose() {
      shot?.dispose();
      quad.geometry.dispose();
      mat.dispose();
    },
  };
}
