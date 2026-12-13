import * as THREE from 'three';
import { SledSkinId } from '../types/game';

function buildNormalDataTexture(
  heightMap: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const dx = (heightMap[y * size + xp] - heightMap[y * size + xm]) * strength;
      const dy = (heightMap[yp * size + x] - heightMap[ym * size + x]) * strength;

      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const nx = -dx / len;
      const ny = -dy / len;
      const nz = 1 / len;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createSnowAlbedoTexture(maxAnisotropy: number, powder = false): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f2f7ff';
  ctx.fillRect(0, 0, size, size);

  if (powder) {
    // Tileable wind ripples. Use the same pattern on each run for visual comparisons.
    const pixels = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const v = 2 * Math.PI * y / size;
      for (let x = 0; x < size; x++) {
        const u = 2 * Math.PI * x / size;
        const ripple = 3 * Math.sin(7*u + 3*v + Math.sin(4*v))
          + 2 * Math.sin(19*u - 5*v + 2*Math.sin(5*u + v));
        const grain = ((Math.imul(x + y*size, 1597334677) >>> 24) / 255 - 0.5) * 13;
        const value = ripple + grain;
        const i = (y*size+x)*4;
        pixels.data[i] = 235 + value;
        pixels.data[i+1] = 243 + value;
        pixels.data[i+2] = 253 + value;
        pixels.data[i+3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  } else {
    // Crisp corduroy / groomed ski-slope lines + wind-swept drifts
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? 'rgba(208, 226, 250, 0.30)' : 'rgba(255, 255, 255, 0.38)';
      ctx.fillRect(x, 0, 4, size);
    }

    for (let i = 0; i < 140; i++) {
      const y = Math.random() * size;
      const h = 5 + Math.random() * 16;
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, 'rgba(215, 232, 250, 0.0)');
      grad.addColorStop(0.5, 'rgba(195, 219, 248, 0.34)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, size, h);
    }
  }

  // Micro crystalline glints
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 1.35;
    ctx.fillStyle = Math.random() > 0.28 ? 'rgba(255, 255, 255, 0.88)' : 'rgba(170, 204, 245, 0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 300);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Tangent-space normal map (Linear / NoColorSpace) for wind-rippled snow micro-relief.
 */
export function createSnowNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 256;
  const heightMap = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave1 = Math.sin((y / size) * Math.PI * 10 + Math.sin((x / size) * Math.PI * 4) * 1.4);
      const corduroy = Math.sin((x / size) * Math.PI * 32) * 0.35;
      const grain = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      heightMap[y * size + x] = wave1 * 0.45 + corduroy + grain * 0.12;
    }
  }

  return buildNormalDataTexture(heightMap, size, 2.3, 8, 300, maxAnisotropy);
}

/**
 * Linear roughness map for groomed snow vs icy wind-packed crusts.
 */
export function createSnowRoughnessTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const drift = Math.sin((y / size) * Math.PI * 6 + Math.sin((x / size) * Math.PI * 4)) * 0.5 + 0.5;
      const spark = Math.abs((Math.sin(x * 19.31 + y * 41.7) * 9137.1) % 1);
      // Darker values -> sleeker wind-packed snow (0.42), brighter -> powdery (0.86)
      const val = Math.round((0.46 + drift * 0.32 - (spark > 0.92 ? 0.24 : 0)) * 255);
      const clamped = Math.max(40, Math.min(240, val));
      const idx = (y * size + x) * 4;
      data[idx] = clamped;
      data[idx + 1] = clamped;
      data[idx + 2] = clamped;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 300);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Stratified glacial ice PBR set (canyon cliffs, arches, and crystal caves).
 */
export function createGlacialIceAlbedoTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, '#bfefff');
  baseGrad.addColorStop(0.45, '#67d2f2');
  baseGrad.addColorStop(1, '#1e6e94');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Diagonal strata & frozen air-pocket streaks
  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * size;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(235, 250, 255, 0.38)' : 'rgba(14, 74, 110, 0.24)';
    ctx.lineWidth = 2 + (i % 4);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.35, y + 10, size * 0.7, y - 10, size, y);
    ctx.stroke();
  }

  // Internal frost cracks
  for (let i = 0; i < 64; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 32, y + 18 + Math.random() * 34);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createGlacialIceNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 256;
  const heightMap = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const strata = Math.sin((y / size) * Math.PI * 14 + Math.sin((x / size) * Math.PI * 4) * 0.9) * 0.5;
      const facet = Math.abs(Math.sin((x / size) * Math.PI * 8 + (y / size) * Math.PI * 6)) * 0.65;
      const micro = Math.sin(x * 0.37) * Math.cos(y * 0.41) * 0.18;
      heightMap[y * size + x] = strata + facet + micro;
    }
  }
  return buildNormalDataTexture(heightMap, size, 3.0, 2, 2, maxAnisotropy);
}

export function createGlacialIceRoughnessTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const frost = Math.sin((y / size) * Math.PI * 10 + Math.cos((x / size) * Math.PI * 6)) * 0.5 + 0.5;
      // Sleek 0.08–0.36 ice roughness
      const val = Math.round((0.08 + frost * 0.28) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Stratified Alpine Granite Rock PBR set (boulders and cliff faces).
 */
export function createRockAlbedoTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 45; i++) {
    const y = Math.random() * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(30, 41, 59, 0.38)' : 'rgba(148, 163, 184, 0.24)';
    ctx.fillRect(0, y, size, 3 + Math.random() * 8);
  }

  for (let i = 0; i < 700; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(203, 213, 225, 0.22)' : 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRockNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 256;
  const heightMap = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const layer = Math.sin((y / size) * Math.PI * 16 + Math.sin((x / size) * Math.PI * 4)) * 0.45;
      const crag =
        Math.sin((x / size) * Math.PI * 10) * Math.cos((y / size) * Math.PI * 10) * 0.5 +
        ((Math.sin(x * 17.3 + y * 51.7) * 43758.54) % 1) * 0.22;
      heightMap[y * size + x] = layer + crag;
    }
  }
  return buildNormalDataTexture(heightMap, size, 3.2, 1, 1, maxAnisotropy);
}

/**
 * Carved Alpine Timber PBR set (chalets, village archways, wooden fence rails).
 */
export function createTimberAlbedoTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6e472b';
  ctx.fillRect(0, 0, size, size);

  // Horizontal log/plank bands + joinery seams
  const plankH = 32;
  for (let py = 0; py < size; py += plankH) {
    ctx.fillStyle = (py / plankH) % 2 === 0 ? 'rgba(122, 81, 50, 0.35)' : 'rgba(92, 56, 33, 0.35)';
    ctx.fillRect(0, py, size, plankH);

    // Wood grain fibers
    for (let g = 0; g < 9; g++) {
      const gy = py + 3 + Math.random() * (plankH - 6);
      ctx.strokeStyle = g % 2 === 0 ? 'rgba(54, 30, 14, 0.32)' : 'rgba(168, 118, 78, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.35, gy + 2.5, size * 0.65, gy - 2.5, size, gy);
      ctx.stroke();
    }

    // Dark plank seam
    ctx.fillStyle = 'rgba(34, 18, 8, 0.72)';
    ctx.fillRect(0, py, size, 2.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTimberNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 256;
  const heightMap = new Float32Array(size * size);
  const plankH = 32;
  for (let y = 0; y < size; y++) {
    const localY = y % plankH;
    const seam = localY < 2 || localY > plankH - 2 ? -1.0 : 0.0;
    const logRound = Math.sin((localY / plankH) * Math.PI) * 0.45;
    for (let x = 0; x < size; x++) {
      const grain = Math.sin((y + Math.sin(x * 0.08) * 3) * 0.85) * 0.14;
      heightMap[y * size + x] = seam + logRound + grain;
    }
  }
  return buildNormalDataTexture(heightMap, size, 2.8, 2, 2, maxAnisotropy);
}

export function createIceRutTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(14, 165, 233, 0.0)');
  grad.addColorStop(0.14, 'rgba(56, 189, 248, 0.6)');
  grad.addColorStop(0.3, 'rgba(186, 230, 253, 0.94)');
  grad.addColorStop(0.5, 'rgba(224, 242, 254, 0.98)');
  grad.addColorStop(0.7, 'rgba(186, 230, 253, 0.94)');
  grad.addColorStop(0.86, 'rgba(56, 189, 248, 0.6)');
  grad.addColorStop(1, 'rgba(14, 165, 233, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp twin carved sled runner grooves
  const grooves = [w * 0.32, w * 0.36, w * 0.64, w * 0.68];
  grooves.forEach((gx) => {
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.72)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(gx + 2.5, 0);
    ctx.lineTo(gx + 2.5, h);
    ctx.stroke();
  });

  // Glacial specular fracture lines
  for (let i = 0; i < 60; i++) {
    const x = 36 + Math.random() * (w - 72);
    const y = Math.random() * h;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 24, y + 30 + Math.random() * 48);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 350);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHullDetailTexture(skinId: SledSkinId, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (skinId === 'classic_wood') {
    ctx.fillStyle = '#9a4e26';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 48; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(67, 29, 10, 0.32)' : 'rgba(227, 148, 96, 0.22)';
      ctx.lineWidth = 2 + Math.random() * 3;
      ctx.beginPath();
      ctx.moveTo(i * 6, 0);
      ctx.bezierCurveTo(i * 6 + 4, size * 0.33, i * 6 - 4, size * 0.66, i * 6, size);
      ctx.stroke();
    }
  } else if (skinId === 'arctic_carbon') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0f172a';
    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        if ((x + y) % 16 === 0) {
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }
  } else {
    ctx.fillStyle = skinId === 'olympic_gold' ? '#d97706' : '#0f172a';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 160; i++) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 1;
      const x = Math.random() * size;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHullNormalTexture(
  skinId: SledSkinId,
  maxAnisotropy: number
): THREE.DataTexture {
  const size = 128;
  const heightMap = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (skinId === 'arctic_carbon') {
        const weave = ((x >> 2) + (y >> 2)) % 2 === 0 ? 0.6 : -0.6;
        heightMap[y * size + x] = weave * 0.45;
      } else if (skinId === 'classic_wood') {
        const grain = Math.sin(x * 0.65 + Math.sin(y * 0.08) * 3.0) * 0.42;
        heightMap[y * size + x] = grain;
      } else {
        const brushed = Math.sin(x * 1.1) * 0.18;
        heightMap[y * size + x] = brushed;
      }
    }
  }
  return buildNormalDataTexture(heightMap, size, 1.8, 2, 2, maxAnisotropy);
}

export function createRacingClubBannerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, w, 0);
  bg.addColorStop(0, '#07111f');
  bg.addColorStop(0.5, '#0f2740');
  bg.addColorStop(1, '#07111f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cell = 24;
  for (let x = 0; x < w; x += cell) {
    ctx.fillStyle = (x / cell) % 2 === 0 ? '#facc15' : '#0f172a';
    ctx.fillRect(x, 0, cell, cell);
    ctx.fillRect(x, h - cell, cell, cell);
  }

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
  ctx.lineWidth = 5;
  ctx.strokeRect(18, 30, w - 36, h - 60);

  const foxX = 106;
  const foxY = h / 2;
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.moveTo(foxX - 42, foxY - 8);
  ctx.lineTo(foxX - 24, foxY - 52);
  ctx.lineTo(foxX - 8, foxY - 18);
  ctx.lineTo(foxX + 8, foxY - 18);
  ctx.lineTo(foxX + 24, foxY - 52);
  ctx.lineTo(foxX + 42, foxY - 8);
  ctx.quadraticCurveTo(foxX + 34, foxY + 36, foxX, foxY + 46);
  ctx.quadraticCurveTo(foxX - 34, foxY + 36, foxX - 42, foxY - 8);
  ctx.fill();
  ctx.fillStyle = '#fff7ed';
  ctx.beginPath();
  ctx.moveTo(foxX - 20, foxY + 12);
  ctx.quadraticCurveTo(foxX, foxY + 42, foxX + 20, foxY + 12);
  ctx.quadraticCurveTo(foxX, foxY + 28, foxX - 20, foxY + 12);
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(foxX - 15, foxY - 4, 4, 0, Math.PI * 2);
  ctx.arc(foxX + 15, foxY - 4, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 58px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ICE CHUTE RACING CLUB', w / 2 + 55, h / 2 - 8);
  ctx.fillStyle = '#67e8f9';
  ctx.font = '700 28px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText('FOX ALPINE SERIES', w / 2 + 55, h / 2 + 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createFinishBannerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#091224';
  ctx.fillRect(0, 0, w, h);

  // Checkered alpine racing edge strips
  const cell = 24;
  for (let x = 0; x < w; x += cell) {
    const col = (x / cell) % 2 === 0 ? '#facc15' : '#0f172a';
    ctx.fillStyle = col;
    ctx.fillRect(x, 0, cell, cell);
    ctx.fillRect(x, h - cell, cell, cell);
  }

  // Subtle gold inner border
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 30, w - 36, h - 60);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 76px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ФИНИШ  ·  ЛЕДЯНОЙ ЖЕЛОБ', w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSnowParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(224, 242, 254, 0.85)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.62)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.28)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
