import * as THREE from 'three';

export interface ProceduralTextureSet {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  wallColor: THREE.CanvasTexture;
  crateColor: THREE.CanvasTexture;
  hazardColor: THREE.CanvasTexture;
  rampColor: THREE.CanvasTexture;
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

  // 1. Industrial Concrete Floor Tile (512x512)
  const [floorCanvas, fCtx] = makeCanvas(512, 512);
  fCtx.fillStyle = '#2b323d';
  fCtx.fillRect(0, 0, 512, 512);
  // Subtle aggregate speckle
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 36 + Math.floor(Math.random() * 24);
    fCtx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
    fCtx.fillRect(x, y, 2, 2);
  }
  // Slab seams
  fCtx.strokeStyle = '#181c24';
  fCtx.lineWidth = 4;
  fCtx.strokeRect(2, 2, 508, 508);
  fCtx.lineWidth = 2;
  fCtx.beginPath();
  fCtx.moveTo(256, 0);
  fCtx.lineTo(256, 512);
  fCtx.moveTo(0, 256);
  fCtx.lineTo(512, 256);
  fCtx.stroke();
  // Tactical markings
  fCtx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  fCtx.fillRect(24, 24, 48, 6);
  fCtx.fillRect(24, 24, 6, 48);
  const floorColor = finalizeTexture(floorCanvas, true, 18, 18, maxAniso);

  // Floor roughness map (linear NoColorSpace)
  const [fRoughCanvas, frCtx] = makeCanvas(256, 256);
  frCtx.fillStyle = '#c8c8c8';
  frCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const v = 160 + Math.floor(Math.random() * 75);
    frCtx.fillStyle = `rgb(${v},${v},${v})`;
    frCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  frCtx.strokeStyle = '#ffffff';
  frCtx.lineWidth = 3;
  frCtx.strokeRect(1, 1, 254, 254);
  const floorRoughness = finalizeTexture(fRoughCanvas, false, 18, 18, maxAniso);

  // 2. Reinforced Perimeter Wall Panel (512x512)
  const [wallCanvas, wCtx] = makeCanvas(512, 512);
  wCtx.fillStyle = '#333b48';
  wCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    wCtx.fillStyle = y % 128 === 0 ? '#3a4352' : '#2d3541';
    wCtx.fillRect(0, y, 512, 62);
    wCtx.fillStyle = '#1b2029';
    wCtx.fillRect(0, y + 62, 512, 2);
  }
  // Vertical ribs
  wCtx.fillStyle = '#222832';
  wCtx.fillRect(0, 0, 14, 512);
  wCtx.fillRect(498, 0, 14, 512);
  // Subtle amber warning band near bottom
  wCtx.fillStyle = '#b45309';
  wCtx.fillRect(0, 420, 512, 18);
  const wallColor = finalizeTexture(wallCanvas, true, 6, 1, maxAniso);

  // 3. Industrial Supply Crate (256x256)
  const [crateCanvas, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = '#475569';
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.fillStyle = '#334155';
  cCtx.fillRect(18, 18, 220, 220);
  // Diagonal brace
  cCtx.strokeStyle = '#475569';
  cCtx.lineWidth = 18;
  cCtx.beginPath();
  cCtx.moveTo(26, 26);
  cCtx.lineTo(230, 230);
  cCtx.stroke();
  // Stencil
  cCtx.fillStyle = '#f59e0b';
  cCtx.fillRect(30, 200, 74, 14);
  cCtx.strokeStyle = '#1e293b';
  cCtx.lineWidth = 6;
  cCtx.strokeRect(3, 3, 250, 250);
  const crateColor = finalizeTexture(crateCanvas, true, 1, 1, maxAniso);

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

  // 5. Diamond Plate Ramp Texture (256x256)
  const [rampCanvas, rCtx] = makeCanvas(256, 256);
  rCtx.fillStyle = '#3f4956';
  rCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = '#526071';
  for (let y = 8; y < 256; y += 24) {
    for (let x = 8; x < 256; x += 24) {
      rCtx.fillRect(x, y, 8, 4);
      rCtx.fillRect(x + 10, y + 12, 4, 8);
    }
  }
  // Yellow side edge rails
  rCtx.fillStyle = '#d97706';
  rCtx.fillRect(0, 0, 12, 256);
  rCtx.fillRect(244, 0, 12, 256);
  const rampColor = finalizeTexture(rampCanvas, true, 1, 2, maxAniso);

  // 6. Soft Radial Contact Shadow (128x128)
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
    wallColor,
    crateColor,
    hazardColor,
    rampColor,
    contactShadow,
    dispose: () => {
      floorColor.dispose();
      floorRoughness.dispose();
      wallColor.dispose();
      crateColor.dispose();
      hazardColor.dispose();
      rampColor.dispose();
      contactShadow.dispose();
    },
  };
}
