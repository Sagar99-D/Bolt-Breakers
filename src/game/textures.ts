import * as THREE from 'three';

export interface ProceduralTextureSet {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  wallColor: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  crateColor: THREE.CanvasTexture;
  crateBump: THREE.CanvasTexture;
  hazardColor: THREE.CanvasTexture;
  rampColor: THREE.CanvasTexture;
  rampBump: THREE.CanvasTexture;
  gunKnurlBump: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // 1. Weathered Tactical Concrete Floor (512x512 Color + Bump + Roughness)
  const [floorCanvas, fCtx] = makeCanvas(512, 512);
  const [floorBumpCanvas, fbCtx] = makeCanvas(512, 512);
  fCtx.fillStyle = '#2c333f';
  fCtx.fillRect(0, 0, 512, 512);
  fbCtx.fillStyle = '#828282';
  fbCtx.fillRect(0, 0, 512, 512);

  // Concrete aggregate & subtle mottled oil/weather patches
  for (let i = 0; i < 24; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const pr = 26 + Math.random() * 54;
    const grad = fCtx.createRadialGradient(px, py, 2, px, py, pr);
    const dark = Math.random() < 0.55;
    grad.addColorStop(0, dark ? 'rgba(18, 22, 28, 0.22)' : 'rgba(68, 78, 94, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    fCtx.fillStyle = grad;
    fCtx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 32 + Math.floor(Math.random() * 28);
    fCtx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
    fCtx.fillRect(x, y, 2, 2);

    const bv = 108 + Math.floor(Math.random() * 44);
    fbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    fbCtx.fillRect(x, y, 2, 2);
  }

  // Expansion joint grooves + corner anchor bolts
  fCtx.strokeStyle = '#151921';
  fCtx.lineWidth = 4;
  fCtx.strokeRect(2, 2, 508, 508);
  fbCtx.strokeStyle = '#242424';
  fbCtx.lineWidth = 5;
  fbCtx.strokeRect(2, 2, 508, 508);

  fCtx.lineWidth = 2;
  fbCtx.lineWidth = 3;
  fCtx.beginPath();
  fbCtx.beginPath();
  fCtx.moveTo(256, 0);
  fCtx.lineTo(256, 512);
  fCtx.moveTo(0, 256);
  fCtx.lineTo(512, 256);
  fbCtx.moveTo(256, 0);
  fbCtx.lineTo(256, 512);
  fbCtx.moveTo(0, 256);
  fbCtx.lineTo(512, 256);
  fCtx.stroke();
  fbCtx.stroke();

  // Subtle corner bolts & tactical alignment brackets
  for (const [bx, by] of [
    [14, 14],
    [242, 14],
    [270, 14],
    [498, 14],
    [14, 242],
    [498, 242],
    [14, 270],
    [498, 270],
    [14, 498],
    [498, 498],
  ]) {
    fCtx.fillStyle = '#475569';
    fCtx.beginPath();
    fCtx.arc(bx, by, 3, 0, Math.PI * 2);
    fCtx.fill();
    fbCtx.fillStyle = '#dcdcdc';
    fbCtx.beginPath();
    fbCtx.arc(bx, by, 3.5, 0, Math.PI * 2);
    fbCtx.fill();
  }
  fCtx.fillStyle = 'rgba(245, 158, 11, 0.16)';
  fCtx.fillRect(22, 22, 52, 6);
  fCtx.fillRect(22, 22, 6, 52);

  const floorColor = finalizeTexture(floorCanvas, true, 18, 18, maxAniso);
  const floorBump = finalizeTexture(floorBumpCanvas, false, 18, 18, maxAniso);

  // Floor roughness map (scuffed lanes + matte seams)
  const [fRoughCanvas, frCtx] = makeCanvas(256, 256);
  frCtx.fillStyle = '#c4c4c4';
  frCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 18; i++) {
    const px = Math.random() * 256;
    const py = Math.random() * 256;
    const pr = 18 + Math.random() * 34;
    const g = frCtx.createRadialGradient(px, py, 2, px, py, pr);
    g.addColorStop(0, 'rgba(130, 130, 130, 0.45)');
    g.addColorStop(1, 'rgba(200, 200, 200, 0)');
    frCtx.fillStyle = g;
    frCtx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  for (let i = 0; i < 2400; i++) {
    const v = 160 + Math.floor(Math.random() * 75);
    frCtx.fillStyle = `rgb(${v},${v},${v})`;
    frCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  frCtx.strokeStyle = '#f2f2f2';
  frCtx.lineWidth = 3;
  frCtx.strokeRect(1, 1, 254, 254);
  const floorRoughness = finalizeTexture(fRoughCanvas, false, 18, 18, maxAniso);

  // 2. Reinforced Blast Wall Panel (512x512 Color + Bump)
  const [wallCanvas, wCtx] = makeCanvas(512, 512);
  const [wallBumpCanvas, wbCtx] = makeCanvas(512, 512);
  wCtx.fillStyle = '#313946';
  wCtx.fillRect(0, 0, 512, 512);
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 64) {
    wCtx.fillStyle = y % 128 === 0 ? '#394252' : '#2d3542';
    wCtx.fillRect(0, y, 512, 60);
    wCtx.fillStyle = '#181d25';
    wCtx.fillRect(0, y + 60, 512, 4);

    wbCtx.fillStyle = y % 128 === 0 ? '#9e9e9e' : '#7c7c7c';
    wbCtx.fillRect(0, y, 512, 60);
    wbCtx.fillStyle = '#282828';
    wbCtx.fillRect(0, y + 60, 512, 4);
  }
  // Vertical ribs & rivets
  wCtx.fillStyle = '#212731';
  wCtx.fillRect(0, 0, 16, 512);
  wCtx.fillRect(496, 0, 16, 512);
  wbCtx.fillStyle = '#c8c8c8';
  wbCtx.fillRect(0, 0, 16, 512);
  wbCtx.fillRect(496, 0, 16, 512);

  for (let y = 24; y < 512; y += 64) {
    for (const rx of [28, 256, 484]) {
      wCtx.fillStyle = '#4b5566';
      wCtx.beginPath();
      wCtx.arc(rx, y, 3.2, 0, Math.PI * 2);
      wCtx.fill();
      wbCtx.fillStyle = '#efefef';
      wbCtx.beginPath();
      wbCtx.arc(rx, y, 3.5, 0, Math.PI * 2);
      wbCtx.fill();
    }
  }
  // Subtle grime near floor + amber warning band
  const wallGrime = wCtx.createLinearGradient(0, 360, 0, 512);
  wallGrime.addColorStop(0, 'rgba(12, 15, 22, 0)');
  wallGrime.addColorStop(1, 'rgba(12, 15, 22, 0.55)');
  wCtx.fillStyle = wallGrime;
  wCtx.fillRect(0, 360, 512, 152);
  wCtx.fillStyle = '#b45309';
  wCtx.fillRect(0, 422, 512, 16);

  const wallColor = finalizeTexture(wallCanvas, true, 6, 1, maxAniso);
  const wallBump = finalizeTexture(wallBumpCanvas, false, 6, 1, maxAniso);

  // 3. MIL-SPEC Tactical Supply Container (512x512 Color + Bump)
  const [crateCanvas, cCtx] = makeCanvas(512, 512);
  const [crateBumpCanvas, cbCtx] = makeCanvas(512, 512);
  cCtx.fillStyle = '#425063';
  cCtx.fillRect(0, 0, 512, 512);
  cbCtx.fillStyle = '#909090';
  cbCtx.fillRect(0, 0, 512, 512);

  // Recessed center panel
  cCtx.fillStyle = '#313d4d';
  cCtx.fillRect(36, 36, 440, 440);
  cbCtx.fillStyle = '#5c5c5c';
  cbCtx.fillRect(36, 36, 440, 440);

  // Stamped horizontal ribs
  for (let y = 84; y <= 400; y += 72) {
    cCtx.fillStyle = '#3d4b5e';
    cCtx.fillRect(58, y, 396, 26);
    cCtx.fillStyle = '#202936';
    cCtx.fillRect(58, y + 26, 396, 5);

    cbCtx.fillStyle = '#c8c8c8';
    cbCtx.fillRect(58, y, 396, 26);
    cbCtx.fillStyle = '#303030';
    cbCtx.fillRect(58, y + 26, 396, 5);
  }
  // Diagonal brace & corner gussets
  cCtx.strokeStyle = '#475569';
  cCtx.lineWidth = 22;
  cCtx.beginPath();
  cCtx.moveTo(46, 46);
  cCtx.lineTo(466, 466);
  cCtx.stroke();
  cbCtx.strokeStyle = '#bdbdbd';
  cbCtx.lineWidth = 22;
  cbCtx.beginPath();
  cbCtx.moveTo(46, 46);
  cbCtx.lineTo(466, 466);
  cbCtx.stroke();

  // Outer frame + latch + stencil
  cCtx.strokeStyle = '#1b2430';
  cCtx.lineWidth = 10;
  cCtx.strokeRect(5, 5, 502, 502);
  cCtx.fillStyle = '#f59e0b';
  cCtx.fillRect(56, 408, 126, 22);
  cCtx.fillStyle = '#e2e8f0';
  cCtx.fillRect(194, 412, 54, 14);

  const crateColor = finalizeTexture(crateCanvas, true, 1, 1, maxAniso);
  const crateBump = finalizeTexture(crateBumpCanvas, false, 1, 1, maxAniso);

  // 4. Hazard Stripes (256x256)
  const [hazCanvas, hCtx] = makeCanvas(256, 256);
  hCtx.fillStyle = '#d97706';
  hCtx.fillRect(0, 0, 256, 256);
  hCtx.fillStyle = '#111827';
  for (let i = -256; i < 512; i += 48) {
    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i + 24, 0);
    hCtx.lineTo(i + 280, 256);
    hCtx.lineTo(i + 256, 256);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardColor = finalizeTexture(hazCanvas, true, 3, 1, maxAniso);

  // 5. Diamond Plate Ramp Texture (256x256 Color + Bump)
  const [rampCanvas, rCtx] = makeCanvas(256, 256);
  const [rampBumpCanvas, rbCtx] = makeCanvas(256, 256);
  rCtx.fillStyle = '#3b4554';
  rCtx.fillRect(0, 0, 256, 256);
  rbCtx.fillStyle = '#686868';
  rbCtx.fillRect(0, 0, 256, 256);

  rCtx.fillStyle = '#556477';
  rbCtx.fillStyle = '#dedede';
  for (let y = 8; y < 256; y += 22) {
    for (let x = 8; x < 256; x += 22) {
      rCtx.fillRect(x, y, 8, 4);
      rCtx.fillRect(x + 10, y + 11, 4, 8);
      rbCtx.fillRect(x, y, 8, 4);
      rbCtx.fillRect(x + 10, y + 11, 4, 8);
    }
  }
  rCtx.fillStyle = '#d97706';
  rCtx.fillRect(0, 0, 12, 256);
  rCtx.fillRect(244, 0, 12, 256);
  const rampColor = finalizeTexture(rampCanvas, true, 1, 2, maxAniso);
  const rampBump = finalizeTexture(rampBumpCanvas, false, 1, 2, maxAniso);

  // 6. Polymer Stipple / Gun Knurling Bump (256x256)
  const [knurlCanvas, kCtx] = makeCanvas(256, 256);
  kCtx.fillStyle = '#7a7a7a';
  kCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 6) {
    for (let x = 0; x < 256; x += 6) {
      const shade = ((x + y) / 6) % 2 === 0 ? 155 : 95;
      kCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
      kCtx.fillRect(x, y, 4, 4);
    }
  }
  const gunKnurlBump = finalizeTexture(knurlCanvas, false, 4, 4, maxAniso);

  // 7. Ballistic Ripstop Fabric Bump (256x256)
  const [fabCanvas, fabCtx] = makeCanvas(256, 256);
  fabCtx.fillStyle = '#808080';
  fabCtx.fillRect(0, 0, 256, 256);
  fabCtx.strokeStyle = '#9c9c9c';
  fabCtx.lineWidth = 1;
  for (let i = 0; i < 256; i += 8) {
    fabCtx.beginPath();
    fabCtx.moveTo(i, 0);
    fabCtx.lineTo(i, 256);
    fabCtx.moveTo(0, i);
    fabCtx.lineTo(256, i);
    fabCtx.stroke();
  }
  for (let i = 0; i < 1600; i++) {
    const v = 112 + Math.floor(Math.random() * 32);
    fabCtx.fillStyle = `rgb(${v},${v},${v})`;
    fabCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const fabricBump = finalizeTexture(fabCanvas, false, 3, 3, maxAniso);

  // 8. Soft Radial Contact Shadow (128x128)
  const [shadowCanvas, sCtx] = makeCanvas(128, 128);
  const grad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  return {
    floorColor,
    floorRoughness,
    floorBump,
    wallColor,
    wallBump,
    crateColor,
    crateBump,
    hazardColor,
    rampColor,
    rampBump,
    gunKnurlBump,
    fabricBump,
    contactShadow,
    dispose: () => {
      floorColor.dispose();
      floorRoughness.dispose();
      floorBump.dispose();
      wallColor.dispose();
      wallBump.dispose();
      crateColor.dispose();
      crateBump.dispose();
      hazardColor.dispose();
      rampColor.dispose();
      rampBump.dispose();
      gunKnurlBump.dispose();
      fabricBump.dispose();
      contactShadow.dispose();
    },
  };
}
