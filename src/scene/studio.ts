import {
  BackSide, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial,
  SphereGeometry, Texture, Vector3, WebGLRenderer,
} from 'three';

// 제품 사진 스튜디오처럼 소프트박스 몇 개로 반사 환경맵을 만든다.
export const KEY_LIGHT_DIR = new Vector3(-0.45, 0.8, 0.4).normalize();

function softbox(scene: Scene, dir: Vector3, w: number, h: number, color: Color, intensity: number) {
  const mat = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { color: { value: color.clone().multiplyScalar(intensity) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 color; varying vec2 vUv;
      void main(){
        vec2 q = abs(vUv - 0.5) * 2.0;
        float m = (1.0 - smoothstep(0.82, 1.0, q.x)) * (1.0 - smoothstep(0.82, 1.0, q.y));
        gl_FragColor = vec4(color * m, 1.0);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(w, h), mat);
  mesh.position.copy(dir).normalize().multiplyScalar(50);
  mesh.lookAt(0, 0, 0);
  scene.add(mesh);
}

export function buildStudioEnv(renderer: WebGLRenderer, size: number): Texture {
  const scene = new Scene();
  const room = new Mesh(
    new SphereGeometry(90, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vD;
        void main(){
          float up = smoothstep(-0.2, 0.9, vD.y);
          vec3 floorC = vec3(0.32, 0.27, 0.22);
          vec3 wall = vec3(0.10, 0.095, 0.09);
          gl_FragColor = vec4(mix(floorC, wall, up), 1.0);
        }`,
    }),
  );
  scene.add(room);
  const warm = new Color(1.0, 0.93, 0.84), cool = new Color(0.88, 0.94, 1.05), white = new Color(1, 1, 1);
  softbox(scene, KEY_LIGHT_DIR, 40, 30, warm, 9); // 주광
  softbox(scene, new Vector3(0.1, 0.95, 0.1), 60, 20, white, 3.5); // 천장 띠
  softbox(scene, new Vector3(0.9, 0.3, -0.3), 8, 50, cool, 6); // 오른쪽 림
  softbox(scene, new Vector3(-0.3, 0.25, 0.95), 50, 14, white, 1.6); // 정면 채움
  softbox(scene, new Vector3(-0.9, 0.2, -0.4), 6, 40, warm, 3); // 왼쪽 뒤 림

  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0, 0.1, 200, { size });
  pmrem.dispose();
  scene.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    (m.material as MeshBasicMaterial | undefined)?.dispose?.();
  });
  return rt.texture;
}
