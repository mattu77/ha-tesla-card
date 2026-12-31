// esbuild tools/three-entry.js --bundle --format=esm --minify --legal-comments=inline
//   --alias:three=<three>/build/three.module.js --alias:three/examples=<three>/examples
//   --outfile=custom_components/tesla_card/frontend/vendor/three-0.188.0-2.min.js
export {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, AnimationMixer, AnimationClip, Color, Mesh, PlaneGeometry,
  MeshBasicMaterial, MeshStandardMaterial, CanvasTexture, Box3, Vector3, Quaternion, Matrix4, SRGBColorSpace,
  NeutralToneMapping, MathUtils, Group, CylinderGeometry, CapsuleGeometry, TubeGeometry, CatmullRomCurve3,
} from "three";
export { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
export { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
export { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
