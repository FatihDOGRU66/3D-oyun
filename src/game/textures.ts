import * as THREE from 'three';

export function createAsphaltTextures(maxAnisotropy: number) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  cCtx.fillStyle = '#191e28';
  cCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 19341.123) % 1;
    const px = Math.abs(x) * size;
    const py = Math.abs(y) * size;
    const shade = 20 + ((i * 17) % 18);
    cCtx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 8})`;
    cCtx.fillRect(px, py, 2, 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(32, 32);
  map.anisotropy = maxAnisotropy;

  return { map };
}

export function createBeamGradientTexture() {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, 'rgba(220, 242, 255, 0.5)');
  grad.addColorStop(0.45, 'rgba(200, 232, 255, 0.16)');
  grad.addColorStop(1, 'rgba(200, 232, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSidewalkTexture(maxAnisotropy: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, size, size);

  const tile = 32;
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  for (let x = 0; x <= size; x += tile) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  for (let y = 0; y <= size; y += tile) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBuildingFacadeTexture(
  style: 0 | 1 | 2,
  accentHue: number,
  maxAnisotropy: number,
) {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const baseColor =
    style === 0 ? '#1b2436' : style === 1 ? '#2e2a36' : '#1f2b33';
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  const cols = style === 0 ? 8 : 6;
  const rows = style === 0 ? 18 : 14;
  const padX = 6;
  const padY = 8;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hash = Math.abs(Math.sin(r * 19.31 + c * 47.17 + style * 7.3));
      const isLit = hash > 0.44;
      if (isLit) {
        const warm = hash > 0.72;
        ctx.fillStyle = warm
          ? 'rgba(255, 214, 138, 0.85)'
          : `hsla(${accentHue}, 75%, 72%, 0.78)`;
      } else {
        ctx.fillStyle = '#0f1622';
      }
      ctx.fillRect(
        c * cellW + padX * 0.5,
        r * cellH + padY * 0.5,
        cellW - padX,
        cellH - padY,
      );
    }
  }

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * cellH, w, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    8,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.3)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMosqueCarpetTexture(maxAnisotropy: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, size, size);

  // Prayer row bands & Ottoman arch motif
  for (let row = 0; row < 4; row++) {
    const y = row * 64;
    ctx.fillStyle = '#047857';
    ctx.fillRect(0, y + 4, size, 56);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y + 60);
    ctx.lineTo(size, y + 60);
    ctx.stroke();

    for (let col = 0; col < 4; col++) {
      const cx = col * 64 + 32;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.beginPath();
      ctx.arc(cx, y + 26, 16, Math.PI, 0);
      ctx.lineTo(cx + 16, y + 52);
      ctx.lineTo(cx - 16, y + 52);
      ctx.closePath();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSeaWaterTexture(maxAnisotropy: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 180; i++) {
    const x = Math.abs(Math.sin(i * 41.2)) * size;
    const y = Math.abs(Math.cos(i * 73.7)) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.16)' : 'rgba(12, 74, 110, 0.35)';
    ctx.fillRect(x, y, 24, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRunwayTexture(maxAnisotropy: number) {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Grooved dark tarmac base
  ctx.fillStyle = '#1b202b';
  ctx.fillRect(0, 0, w, h);

  // Subtle asphalt aggregate noise & tire rubber tracks
  for (let i = 0; i < 4000; i++) {
    const rx = Math.abs(Math.sin(i * 19.3)) * w;
    const ry = Math.abs(Math.cos(i * 37.7)) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rx, ry, 2, 3);
  }
  ctx.fillStyle = 'rgba(8, 10, 14, 0.35)';
  ctx.fillRect(w * 0.43, 80, 22, h - 160);
  ctx.fillRect(w * 0.57 - 22, 80, 22, h - 160);

  // Outer white boundary stripes & safety shoulders
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(14, 10, 10, h - 20);
  ctx.fillRect(w - 24, 10, 10, h - 20);

  // Yellow shoulder chevrons
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Threshold Piano-Key Bars (both ends)
  const drawThresholdEnd = (yStart: number, numLabel: string, flip: boolean) => {
    ctx.fillStyle = '#f8fafc';
    for (let k = 0; k < 8; k++) {
      const bx = 48 + k * 54;
      ctx.fillRect(bx, yStart, 26, 48);
    }
    ctx.save();
    ctx.translate(w / 2, flip ? yStart - 34 : yStart + 92);
    if (flip) ctx.rotate(Math.PI);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(numLabel, 0, 0);
    ctx.restore();
  };

  drawThresholdEnd(24, '36', true);
  drawThresholdEnd(h - 72, '18', false);

  // Touchdown Zone Aiming Blocks (1000ft markers)
  ctx.fillStyle = '#f1f5f9';
  [185, h - 245].forEach((ty) => {
    ctx.fillRect(92, ty, 34, 62);
    ctx.fillRect(w - 126, ty, 34, 62);
  });

  // Centerline Dashed Spine
  for (let y = 160; y < h - 160; y += 56) {
    ctx.fillRect(w / 2 - 5, y, 10, 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSignTexture(title: string, subtitle: string, accentHex: string) {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, 62);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(subtitle, w / 2, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTvDisplayRig() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const drawFrame = (isOn: boolean, channel: number, t: number) => {
    if (!isOn) {
      ctx.fillStyle = '#05070c';
      ctx.fillRect(0, 0, 256, 144);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TV KAPALI · [E] AÇ', 128, 76);
      texture.needsUpdate = true;
      return;
    }

    const ch = channel % 4;
    if (ch === 0) {
      // Haberler
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 144);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(0, 112, 256, 32);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(72, 62, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('ŞEHİR HABER', 112, 54);
      ctx.font = '12px sans-serif';
      ctx.fillText('FTH Köprüsü Açık!', 112, 76);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('SON DAKİKA · TRAFİK AKICI', 14 + Math.sin(t * 2) * 8, 133);
    } else if (ch === 1) {
      // Yarış Kanalı
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, 256, 144);
      ctx.fillStyle = '#27272a';
      ctx.fillRect(0, 82, 256, 62);
      const carX = ((t * 90) % 280) - 20;
      ctx.fillStyle = '#ef233c';
      ctx.fillRect(carX, 94, 46, 18);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MOTORSPOR TV · CANLI', 128, 34);
    } else if (ch === 2) {
      // Doğa Belgeseli
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, 256, 86);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(0, 86, 256, 58);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(204, 34, 16 + Math.sin(t * 3) * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DOĞA BELGESELİ HD', 128, 118);
    } else {
      // Müzik / Görsel
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(0, 0, 256, 144);
      for (let b = 0; b < 12; b++) {
        const bh = 20 + Math.abs(Math.sin(t * 5 + b * 0.7)) * 75;
        ctx.fillStyle = b % 2 === 0 ? '#00ffcc' : '#f59e0b';
        ctx.fillRect(16 + b * 19, 126 - bh, 12, bh);
      }
    }
    texture.needsUpdate = true;
  };

  drawFrame(false, 0, 0);
  return { texture, drawFrame };
}

export function createGrassTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Base rich green fallback until /textures/grass_turf.jpg finishes loading
  ctx.fillStyle = '#2d6a2e';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    ctx.fillStyle = i % 3 === 0 ? '#3a7d38' : i % 3 === 1 ? '#235725' : '#4a8e3f';
    ctx.fillRect(x, y, 3, 6);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;

  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      ctx.drawImage(img, 0, 0, size, size);
      texture.needsUpdate = true;
    };
    img.src = '/textures/grass_turf.jpg';
  }

  return texture;
}

