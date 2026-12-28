/**
 * Bliss Garden Three.js world: hills, sky, clouds, beds, greenhouse,
 * saplings, and a stylized human Professor Ginkgo. Geometry, materials,
 * and lights stay in separate groups so a later pass can swap in denser
 * meshes without rewriting the camera or catalog code.
 */

import { altAzToDirection, lightingFromSnapshot } from './garden-sky.js';

const PLOT_LAYOUT = [
  [-6.2, 0, 3.2],
  [0, 0, 3.2],
  [6.2, 0, 3.2],
  [-6.2, 0, 8.0],
  [0, 0, 8.0],
  [6.2, 0, 8.0]
];

/**
 * Tiny canvas grain used as a repeating map on hills and soil.
 * @param {typeof import('three')} THREE
 * @returns {THREE.CanvasTexture}
 */
function makeGrainTexture(THREE) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = 150 + Math.floor(Math.random() * 70);
    image.data[i * 4] = n;
    image.data[i * 4 + 1] = n;
    image.data[i * 4 + 2] = n;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(18, 18);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Rolling-hill height field. Several long sine waves keep the silhouette
 * readable at overlook distance.
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
function hillHeight(x, z) {
  return (
    Math.sin(x * 0.045) * 4.2 +
    Math.cos(z * 0.038) * 3.1 +
    Math.sin((x + z) * 0.02) * 2.0 +
    Math.cos(x * 0.09 - z * 0.05) * 0.7
  );
}

/**
 * Keep the garden and greenhouse on a walkable pad while hills roll around them.
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
function padFlatten(x, z) {
  const gardenDist = Math.hypot(x, z - 5.4);
  const houseDist = Math.hypot(x - 18, z);
  const garden = gardenDist < 16 ? 1 : Math.max(0, 1 - (gardenDist - 16) / 8);
  const house = houseDist < 10 ? 1 : Math.max(0, 1 - (houseDist - 10) / 6);
  return Math.max(garden, house);
}

/**
 * Dispose every geometry, material, and texture under a root.
 * @param {THREE.Object3D} root
 */
export function disposeObject(root) {
  if (!root) return;
  root.traverse(function (node) {
    if (node.geometry) node.geometry.dispose();
    const material = node.material;
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    for (let i = 0; i < list.length; i++) {
      const mat = list[i];
      if (!mat) continue;
      if (mat.map) mat.map.dispose();
      mat.dispose();
    }
  });
}

/**
 * Build one mini skill tree whose height and crown follow mastery stage 0..4.
 * @param {typeof import('three')} THREE
 * @param {number} stage
 * @param {THREE.Material} bark
 * @param {THREE.Material} leaf
 * @returns {THREE.Group}
 */
function buildSaplingMesh(THREE, stage, bark, leaf) {
  const group = new THREE.Group();
  const clamped = Math.max(0, Math.min(4, stage | 0));
  const trunkH = 1.15 + clamped * 0.62;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09 + clamped * 0.025, 0.13 + clamped * 0.03, trunkH, 7),
    bark
  );
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  group.add(trunk);
  const crowns = 1 + clamped;
  for (let i = 0; i < crowns; i++) {
    const radius = 0.34 + clamped * 0.12 - i * 0.04;
    const crown = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.22, radius), 8, 6), leaf);
    crown.position.set((i - 1) * 0.12, trunkH + 0.08 + i * 0.2, (i % 2) * 0.08);
    crown.castShadow = true;
    group.add(crown);
  }
  group.userData.stage = clamped;
  return group;
}

/**
 * Stylized human professor: head, hair, glasses, coat, and limbs.
 * This is a person, not a tree mascot.
 * @param {typeof import('three')} THREE
 * @returns {THREE.Group}
 */
function buildProfessor(THREE) {
  const group = new THREE.Group();
  group.name = 'professorGinkgo';
  group.userData.kind = 'professor';
  group.userData.character = 'human-professor';

  const skin = new THREE.MeshLambertMaterial({ color: 0xe0b089 });
  const coat = new THREE.MeshLambertMaterial({ color: 0x3d4f3a });
  const shirt = new THREE.MeshLambertMaterial({ color: 0xf3efe4 });
  const pants = new THREE.MeshLambertMaterial({ color: 0x2c3340 });
  const hair = new THREE.MeshLambertMaterial({ color: 0x3a2a22 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x222831 });

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 1.15, 10), coat);
  torso.position.y = 1.55;
  torso.castShadow = true;
  group.add(torso);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.16), shirt);
  collar.position.set(0, 2.02, 0.28);
  group.add(collar);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), skin);
  head.position.y = 2.42;
  head.castShadow = true;
  group.add(head);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.33, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.7), hair);
  hairCap.position.y = 2.5;
  group.add(hairCap);

  const eyeMat = new THREE.MeshLambertMaterial({ color: 0x1b1f24 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat);
  eyeL.position.set(-0.1, 2.46, 0.28);
  group.add(eyeL);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.1;
  group.add(eyeR);

  const glasses = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.016, 6, 12), glass);
  glasses.position.set(-0.11, 2.46, 0.3);
  group.add(glasses);
  const glassesR = glasses.clone();
  glassesR.position.x = 0.11;
  group.add(glassesR);

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.95, 8), coat);
  armL.position.set(-0.52, 1.55, 0);
  armL.rotation.z = 0.25;
  group.add(armL);
  const armR = armL.clone();
  armR.position.x = 0.52;
  armR.rotation.z = -0.25;
  group.add(armR);

  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.0, 8), pants);
  legL.position.set(-0.16, 0.5, 0);
  group.add(legL);
  const legR = legL.clone();
  legR.position.x = 0.16;
  group.add(legR);

  group.position.set(18, 0, 0.7);
  group.rotation.y = -0.35;
  return group;
}

/**
 * Glass-and-timber greenhouse with a peaked roof.
 * @param {typeof import('three')} THREE
 * @returns {THREE.Group}
 */
function buildGreenhouse(THREE) {
  const group = new THREE.Group();
  group.position.set(18, 0.06, 0);
  const timber = new THREE.MeshLambertMaterial({ color: 0x8a5a32 });
  const glass = new THREE.MeshLambertMaterial({
    color: 0xb9e3ef,
    transparent: true,
    opacity: 0.28,
    depthWrite: false
  });

  const floor = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.14, 5.4), timber);
  floor.position.y = 0.07;
  floor.receiveShadow = true;
  group.add(floor);

  const postGeo = new THREE.BoxGeometry(0.16, 3.3, 0.16);
  const posts = [
    [-3.5, 1.65, -2.5],
    [3.5, 1.65, -2.5],
    [-3.5, 1.65, 2.5],
    [3.5, 1.65, 2.5]
  ];
  for (let i = 0; i < posts.length; i++) {
    const post = new THREE.Mesh(postGeo, timber);
    post.position.set(posts[i][0], posts[i][1], posts[i][2]);
    post.castShadow = true;
    group.add(post);
  }

  const pane = new THREE.Mesh(new THREE.BoxGeometry(7.0, 3.1, 5.0), glass);
  pane.position.y = 1.7;
  group.add(pane);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.0, 1.25, 4), glass);
  roof.position.y = 3.85;
  roof.rotation.y = Math.PI / 4;
  group.add(roof);

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 5.2), timber);
  ridge.position.y = 3.55;
  group.add(ridge);
  return group;
}

/**
 * Create the WebGL renderer, scene graph, and plot anchors.
 * @param {typeof import('three')} THREE
 * @param {HTMLCanvasElement} canvas
 * @returns {object}
 */
export function createGardenScene(THREE, canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc9e7ff, 70, 180);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 240);
  const grain = makeGrainTexture(THREE);

  const hemi = new THREE.HemisphereLight(0xb9dcff, 0x3eae58, 0.55);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0xffffff, 0.28);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff1d0, 1.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 120;
  sun.shadow.camera.left = -30;
  sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30;
  sun.shadow.camera.bottom = -30;
  scene.add(sun);
  scene.add(sun.target);
  const moonLight = new THREE.DirectionalLight(0xc5d4ff, 0.05);
  scene.add(moonLight);

  const skyGeo = new THREE.SphereGeometry(140, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      zenith: { value: new THREE.Color('#4ea3ea') },
      horizon: { value: new THREE.Color('#c9e7ff') }
    },
    vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 zenith; uniform vec3 horizon; varying vec3 vPos; void main(){ float h = clamp(normalize(vPos).y, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, zenith, pow(h, 0.65)), 1.0); }'
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);

  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe08a })
  );
  scene.add(sunDisc);
  const moonDisc = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xe6eefc })
  );
  scene.add(moonDisc);

  const starGeo = new THREE.BufferGeometry();
  const starCount = 280;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = 120;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.85 + 8;
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.7, transparent: true, opacity: 0 })
  );
  scene.add(stars);

  const hillsGeo = new THREE.PlaneGeometry(160, 160, 72, 72);
  hillsGeo.rotateX(-Math.PI / 2);
  const hillPos = hillsGeo.attributes.position;
  for (let i = 0; i < hillPos.count; i++) {
    const x = hillPos.getX(i);
    const z = hillPos.getZ(i);
    const flatten = padFlatten(x, z);
    hillPos.setY(i, hillHeight(x, z) * (1 - flatten) + 0.05);
  }
  hillsGeo.computeVertexNormals();
  const hillsMat = new THREE.MeshLambertMaterial({ color: 0x4caf5a, map: grain });
  const hills = new THREE.Mesh(hillsGeo, hillsMat);
  hills.receiveShadow = true;
  scene.add(hills);

  const clearing = new THREE.Mesh(
    new THREE.CircleGeometry(16.2, 28),
    new THREE.MeshLambertMaterial({ color: 0x6f9a45 })
  );
  clearing.rotation.x = -Math.PI / 2;
  clearing.position.set(0, 0.08, 5.4);
  clearing.receiveShadow = true;
  scene.add(clearing);

  const housePad = new THREE.Mesh(
    new THREE.CircleGeometry(8.2, 24),
    new THREE.MeshLambertMaterial({ color: 0x6aa34c })
  );
  housePad.rotation.x = -Math.PI / 2;
  housePad.position.set(18, 0.08, 0);
  housePad.receiveShadow = true;
  scene.add(housePad);

  const cloudMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.82
  });
  const clouds = new THREE.Group();
  const cloudSpots = [
    [-18, 16, -22],
    [8, 18, -28],
    [22, 15, -16],
    [-6, 17, -34],
    [30, 19, -8]
  ];
  for (let i = 0; i < cloudSpots.length; i++) {
    const puff = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(2.4 + k * 0.45, 8, 6), cloudMat);
      blob.position.set(k * 2.0 - 2.0, (k % 2) * 0.4, 0);
      puff.add(blob);
    }
    puff.position.set(cloudSpots[i][0], cloudSpots[i][1], cloudSpots[i][2]);
    clouds.add(puff);
  }
  scene.add(clouds);

  const soilMat = new THREE.MeshLambertMaterial({ color: 0x5c3a22, map: grain });
  const bedMat = new THREE.MeshLambertMaterial({ color: 0x7a4e2c });
  const barkMat = new THREE.MeshLambertMaterial({ color: 0x6a4328 });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x2f9a45 });
  const plotsGroup = new THREE.Group();
  const plotNodes = [];
  for (let i = 0; i < PLOT_LAYOUT.length; i++) {
    const plot = new THREE.Group();
    plot.position.set(PLOT_LAYOUT[i][0], 0.1, PLOT_LAYOUT[i][2]);
    plot.userData.kind = 'plot';
    plot.userData.plotId = 'plot-' + (i + 1);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.42, 3.6), bedMat);
    bed.position.y = 0.21;
    bed.receiveShadow = true;
    bed.userData.kind = 'plot';
    bed.userData.plotId = plot.userData.plotId;
    plot.add(bed);
    const soil = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.14, 3.1), soilMat);
    soil.position.y = 0.46;
    soil.receiveShadow = true;
    soil.userData.kind = 'plot';
    soil.userData.plotId = plot.userData.plotId;
    plot.add(soil);
    plotsGroup.add(plot);
    plotNodes.push(plot);
  }
  scene.add(plotsGroup);

  const greenhouse = buildGreenhouse(THREE);
  scene.add(greenhouse);
  const professor = buildProfessor(THREE);
  scene.add(professor);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  /**
   * Replace sapling meshes from garden plot state and mastery stages.
   * @param {object[]} plots
   * @param {function(object): number} stageOf
   */
  function syncSaplings(plots, stageOf) {
    for (let i = 0; i < plotNodes.length; i++) {
      const node = plotNodes[i];
      const existing = node.getObjectByName('sapling');
      if (existing) {
        node.remove(existing);
        disposeObject(existing);
      }
      const plot = plots[i];
      if (!plot || !plot.sapling) continue;
      const stage = stageOf(plot);
      const mesh = buildSaplingMesh(THREE, stage, barkMat, leafMat);
      mesh.name = 'sapling';
      mesh.position.y = 0.52;
      mesh.userData.kind = 'sapling';
      mesh.userData.plotId = plot.id;
      mesh.traverse(function (child) {
        child.userData.kind = 'sapling';
        child.userData.plotId = plot.id;
      });
      node.add(mesh);
    }
  }

  /**
   * Apply astronomical lighting and body positions from a sky snapshot.
   * @param {object} snap
   */
  function applySky(snap) {
    const lights = lightingFromSnapshot(snap);
    skyMat.uniforms.zenith.value.set(lights.zenith);
    skyMat.uniforms.horizon.value.set(lights.horizon);
    scene.fog.color.set(lights.horizon);
    renderer.setClearColor(lights.horizon, 1);
    sun.intensity = lights.sunIntensity;
    hemi.intensity = lights.hemiIntensity;
    ambient.intensity = lights.ambient;
    moonLight.intensity = lights.moonIntensity;
    hillsMat.color.set(lights.groundFill);
    cloudMat.opacity = Math.max(0.05, lights.cloudOpacity);
    clouds.visible = lights.cloudOpacity > 0.02;
    stars.material.opacity = lights.starOpacity;
    stars.visible = lights.starOpacity > 0.02;

    const sunDir = altAzToDirection(snap.sun.alt, snap.sun.az);
    sun.position.set(sunDir.x * 60, Math.max(2, sunDir.y * 60), sunDir.z * 60);
    sun.target.position.set(0, 0, 0);
    sunDisc.position.set(sunDir.x * 90, sunDir.y * 90, sunDir.z * 90);
    sunDisc.visible = snap.sun.alt > -1;

    const moonDir = altAzToDirection(snap.moon.alt, snap.moon.az);
    moonLight.position.set(moonDir.x * 50, Math.max(2, moonDir.y * 50), moonDir.z * 50);
    moonDisc.position.set(moonDir.x * 88, moonDir.y * 88, moonDir.z * 88);
    moonDisc.visible = snap.moon.alt > -1;
  }

  /**
   * Hit-test a canvas click against plots, saplings, and the professor.
   * @param {number} clientX
   * @param {number} clientY
   * @returns {object | null}
   */
  function hitAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(scene.children, true);
    for (let i = 0; i < hits.length; i++) {
      const object = hits[i].object;
      const material = object.material;
      const mats = Array.isArray(material) ? material : [material];
      const glass = mats.some(function (mat) {
        return mat && mat.transparent && mat.depthWrite === false;
      });
      if (glass) continue;
      let node = object;
      while (node) {
        if (node.userData && node.userData.kind) {
          return {
            kind: node.userData.kind,
            plotId: node.userData.plotId || null
          };
        }
        node = node.parent;
      }
      return null;
    }
    return null;
  }

  function render() {
    renderer.render(scene, camera);
  }

  function teardown() {
    disposeObject(scene);
    grain.dispose();
    renderer.dispose();
  }

  resize();

  return {
    THREE: THREE,
    renderer: renderer,
    scene: scene,
    camera: camera,
    plotLayout: PLOT_LAYOUT,
    professor: professor,
    resize: resize,
    render: render,
    applySky: applySky,
    syncSaplings: syncSaplings,
    hitAt: hitAt,
    teardown: teardown,
    sunDirection: function () {
      return { x: sun.position.x, y: sun.position.y, z: sun.position.z };
    }
  };
}

/**
 * Viewpoint looking at one plot from a short garden distance.
 * @param {number[]} plotPos
 * @returns {{ position: number[], lookAt: number[] }}
 */
export function saplingViewpoint(plotPos) {
  return {
    position: [plotPos[0] + 0.3, 3.1, plotPos[2] + 5.6],
    lookAt: [plotPos[0], 1.4, plotPos[2]]
  };
}
