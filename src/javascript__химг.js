/**
 * .XIMG Codec Library v10.5
 * Чистая математика без UI и Web Workers.
 * Поддерживает DCT 8x8 (с потерями) и Lossless (YCoCg-R).
 * 
 * Использование:
 * import { XIMG } from './ximg.js';
 * const bytes = await XIMG.encode(imageData, { mode: 'dct', quality: 73 });
 * const imageData = await XIMG.decode(bytes);
 */

export class XIMG {
  // ==========================================
  // 1. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ (DEFLATE / INFLATE)
  // ==========================================
  static async compressBytes(u8) {
    if (typeof CompressionStream !== 'undefined') {
      try {
        const cs = new CompressionStream('deflate');
        const writer = cs.writable.getWriter(); writer.write(u8); writer.close();
        const reader = cs.readable.getReader();
        const chunks = []; let total = 0;
        while (true) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); total += value.length; }
        const res = new Uint8Array(total); let off = 0;
        for (const c of chunks) { res.set(c, off); off += c.length; }
        return res;
      } catch (e) { return u8; }
    }
    return u8;
  }

  static async decompressBytes(u8) {
    if (typeof DecompressionStream !== 'undefined') {
      try {
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter(); writer.write(u8); writer.close();
        const reader = ds.readable.getReader();
        const chunks = []; let total = 0;
        while (true) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); total += value.length; }
        const res = new Uint8Array(total); let off = 0;
        for (const c of chunks) { res.set(c, off); off += c.length; }
        return res;
      } catch (e) { return u8; }
    }
    return u8;
  }

  // ==========================================
  // 2. ЦВЕТОВЫЕ ПРОСТРАНСТВА И ПРЕДИКТОРЫ
  // ==========================================
  static rgbToYCoCgR(r, g, b) {
    const co = r - b; const t = b + (co >> 1); const cg = g - t; const y = t + (cg >> 1);
    return [y, co, cg];
  }

  static yCoCgRToRgb(y, co, cg) {
    const t = y - (cg >> 1); const g = cg + t; const b = t - (co >> 1); const r = b + co;
    return [r < 0 ? 0 : (r > 255 ? 255 : r), g < 0 ? 0 : (g > 255 ? 255 : g), b < 0 ? 0 : (b > 255 ? 255 : b)];
  }

  static locoPredict(a, b, c) {
    const minAB = a < b ? a : b, maxAB = a > b ? a : b;
    if (c >= maxAB) return minAB; if (c <= minAB) return maxAB;
    return a + b - c;
  }

  static zigZagEncode16(val) { return (val << 1) ^ (val >> 31); }
  static zigZagDecode16(zz) { return (zz >>> 1) ^ -(zz & 1); }

  // ==========================================
  // 3. DCT МАТЕМАТИКА
  // ==========================================
  static COS_TABLE = new Float64Array(64);
  static {
    for (let u = 0; u < 8; u++) {
      const au = u === 0 ? 0.3535533905932738 : 0.5;
      for (let x = 0; x < 8; x++) this.COS_TABLE[u * 8 + x] = au * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
    }
  }

  static fdct8x8(block, out) {
    const tmp = new Float64Array(64);
    for (let r = 0; r < 8; r++) {
      for (let u = 0; u < 8; u++) {
        let sum = 0; for (let x = 0; x < 8; x++) sum += block[r * 8 + x] * this.COS_TABLE[u * 8 + x];
        tmp[r * 8 + u] = sum;
      }
    }
    for (let c = 0; c < 8; c++) {
      for (let v = 0; v < 8; v++) {
        let sum = 0; for (let y = 0; y < 8; y++) sum += tmp[y * 8 + c] * this.COS_TABLE[v * 8 + y];
        out[v * 8 + c] = sum;
      }
    }
  }

  static idct8x8(coeff, out) {
    const tmp = new Float64Array(64);
    for (let r = 0; r < 8; r++) {
      for (let x = 0; x < 8; x++) {
        let sum = 0; for (let u = 0; u < 8; u++) sum += coeff[r * 8 + u] * this.COS_TABLE[u * 8 + x];
        tmp[r * 8 + x] = sum;
      }
    }
    for (let c = 0; c < 8; c++) {
      for (let y = 0; y < 8; y++) {
        let sum = 0; for (let v = 0; v < 8; v++) sum += tmp[v * 8 + c] * this.COS_TABLE[v * 8 + y];
        out[y * 8 + c] = sum;
      }
    }
  }

  static ZIGZAG = new Uint8Array([0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63]);
  static BASE_LUMA_Q = new Uint8Array([16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99]);
  static BASE_CHROMA_Q = new Uint8Array([17,18,24,47,99,99,99,99,18,21,26,66,99,99,99,99,24,26,56,99,99,99,99,99,47,66,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99]);

  static buildQuantTable(baseTable, quality, extraScale = 1.0) {
    const q = Math.max(1, Math.min(100, quality));
    let scale;
    if (q === 100) scale = 0.08;
    else if (q >= 50) scale = (100 - q) / 50;
    else scale = 50 / q;
    scale *= extraScale;
    const out = new Float64Array(64);
    for (let i = 0; i < 64; i++) {
      let val = Math.round(baseTable[i] * scale);
      if (val < 1) val = 1; if (val > 255) val = 255;
      out[i] = val;
    }
    return out;
  }

  static deblockPlane(plane, pw, ph, q) {
    const strength = Math.max(2, Math.min(24, (100 - q) * 0.25));
    for (let y = 0; y < ph; y++) {
      const row = y * pw;
      for (let x = 8; x < pw; x += 8) {
        if (x + 1 >= pw || x - 2 < 0) continue;
        const p0 = plane[row + x - 1], q0 = plane[row + x];
        const diff = q0 - p0;
        if (Math.abs(diff) < strength) {
          const delta = diff * 0.28;
          plane[row + x - 1] += delta; plane[row + x] -= delta;
          plane[row + x - 2] += delta * 0.4; plane[row + x + 1] -= delta * 0.4;
        }
      }
    }
    for (let y = 8; y < ph; y += 8) {
      if (y + 1 >= ph || y - 2 < 0) continue;
      for (let x = 0; x < pw; x++) {
        const p0 = plane[(y - 1) * pw + x], q0 = plane[y * pw + x];
        const diff = q0 - p0;
        if (Math.abs(diff) < strength) {
          const delta = diff * 0.28;
          plane[(y - 1) * pw + x] += delta; plane[y * pw + x] -= delta;
          plane[(y - 2) * pw + x] += delta * 0.4; plane[(y + 1) * pw + x] -= delta * 0.4;
        }
      }
    }
  }

  // ==========================================
  // 4. ОСНОВНОЙ МЕТОД: КОДИРОВАНИЕ
  // ==========================================
  static async encode(imageData, options = {}) {
    const mode = options.mode || 'dct';
    const quality = options.quality !== undefined ? options.quality : 73;
    const chroma = options.chroma || '420';
    const chromaScale = options.chromaScale || 1.4;
    const applyDeblock = options.deblock !== undefined ? options.deblock : true;

    const w = imageData.width, h = imageData.height;
    const rgba = imageData.data;
    const totalPixels = w * h;
    let hasAlpha = false;
    for (let i = 3; i < rgba.length; i += 4) { if (rgba[i] !== 255) { hasAlpha = true; break; } }

    // --- LOSSLESS ---
    if (mode === 'lossless') {
      const yPlane = new Int16Array(totalPixels), coPlane = new Int16Array(totalPixels), cgPlane = new Int16Array(totalPixels);
      const aPlane = hasAlpha ? new Uint8Array(totalPixels) : null;
      for (let i = 0; i < totalPixels; i++) {
        const p = i * 4;
        const [y, co, cg] = this.rgbToYCoCgR(rgba[p], rgba[p + 1], rgba[p + 2]);
        yPlane[i] = y; coPlane[i] = co; cgPlane[i] = cg;
        if (hasAlpha) aPlane[i] = rgba[p + 3];
      }
      const rawBuf = new Uint8Array(totalPixels * (hasAlpha ? 7 : 6));
      let offset = 0;
      
      const encodeChannelLOCO = (plane) => {
        const loBytes = new Uint8Array(totalPixels), hiBytes = new Uint8Array(totalPixels);
        for (let y = 0; y < h; y++) {
          const row = y * w;
          for (let x = 0; x < w; x++) {
            const idx = row + x;
            const a = x > 0 ? plane[idx - 1] : 0, b = y > 0 ? plane[idx - w] : 0, c = (x > 0 && y > 0) ? plane[idx - w - 1] : 0;
            const err = plane[idx] - this.locoPredict(a, b, c);
            const zz = this.zigZagEncode16(err);
            loBytes[idx] = zz & 0xFF; hiBytes[idx] = (zz >>> 8) & 0xFF;
          }
        }
        rawBuf.set(loBytes, offset); offset += totalPixels;
        rawBuf.set(hiBytes, offset); offset += totalPixels;
      };
      
      encodeChannelLOCO(yPlane); encodeChannelLOCO(coPlane); encodeChannelLOCO(cgPlane);
      
      if (hasAlpha) {
        for (let y = 0; y < h; y++) {
          const row = y * w;
          for (let x = 0; x < w; x++) {
            const idx = row + x;
            const a = x > 0 ? aPlane[idx - 1] : 0, b = y > 0 ? aPlane[idx - w] : 0, c = (x > 0 && y > 0) ? aPlane[idx - w - 1] : 0;
            rawBuf[offset++] = (aPlane[idx] - this.locoPredict(a, b, c)) & 0xFF;
          }
        }
      }
      const compressed = await this.compressBytes(rawBuf);
      const out = new Uint8Array(16 + compressed.length);
      const dv = new DataView(out.buffer);
      out[0] = 88; out[1] = 73; out[2] = 77; out[3] = 71; out[4] = 84; out[5] = 0; out[6] = hasAlpha ? 1 : 0; out[7] = 0;
      dv.setUint32(8, w, true); dv.setUint32(12, h, true);
      out.set(compressed, 16);
      return out;
    }

    // --- DCT MODE ---
    const is420 = chroma === '420';
    const yFull = new Float64Array(totalPixels), coFull = new Float64Array(totalPixels), cgFull = new Float64Array(totalPixels);
    for (let i = 0; i < totalPixels; i++) {
      const p = i * 4, r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
      yFull[i] = 0.299 * r + 0.587 * g + 0.114 * b - 128.0;
      coFull[i] = -0.168736 * r - 0.331264 * g + 0.5 * b;
      cgFull[i] = 0.5 * r - 0.418688 * g - 0.081312 * b;
    }
    let cw = w, ch = h, cbPlane = coFull, crPlane = cgFull;
    if (is420) {
      cw = Math.ceil(w / 2); ch = Math.ceil(h / 2);
      cbPlane = new Float64Array(cw * ch); crPlane = new Float64Array(cw * ch);
      for (let cy = 0; cy < ch; cy++) {
        const y0 = cy * 2, y1 = Math.min(y0 + 1, h - 1);
        for (let cx = 0; cx < cw; cx++) {
          const x0 = cx * 2, x1 = Math.min(x0 + 1, w - 1);
          const i00 = y0*w+x0, i01 = y0*w+x1, i10 = y1*w+x0, i11 = y1*w+x1;
          cbPlane[cy*cw+cx] = (coFull[i00] + coFull[i01] + coFull[i10] + coFull[i11]) * 0.25;
          crPlane[cy*cw+cx] = (cgFull[i00] + cgFull[i01] + cgFull[i10] + cgFull[i11]) * 0.25;
        }
      }
    }
    const qLuma = this.buildQuantTable(this.BASE_LUMA_Q, quality, 1.0);
    const qChroma = this.buildQuantTable(this.BASE_CHROMA_Q, quality, chromaScale);
    const deadzoneFactor = quality >= 95 ? 0.0 : (100 - quality) / 220.0;

    const encodePlaneDCT = (plane, pw, ph, qTable) => {
      const bxCount = Math.ceil(pw / 8), byCount = Math.ceil(ph / 8);
      const numBlocks = bxCount * byCount;
      const bands = new Int16Array(64 * numBlocks);
      const block = new Float64Array(64), dct = new Float64Array(64);
      let prevDC = 0, bIdx = 0;
      for (let by = 0; by < byCount; by++) {
        for (let bx = 0; bx < bxCount; bx++) {
          for (let y = 0; y < 8; y++) {
            const sy = Math.min(by * 8 + y, ph - 1), row = sy * pw, dstRow = y * 8;
            for (let x = 0; x < 8; x++) block[dstRow + x] = plane[row + Math.min(bx * 8 + x, pw - 1)];
          }
          this.fdct8x8(block, dct);
          for (let k = 0; k < 64; k++) {
            const zIdx = this.ZIGZAG[k], qStep = qTable[zIdx], rawVal = dct[zIdx] / qStep;
            let qVal;
            if (k === 0) { qVal = Math.round(rawVal); bands[bIdx] = qVal - prevDC; prevDC = qVal; }
            else {
              if (quality <= 2) qVal = 0;
              else { const absVal = Math.abs(rawVal); qVal = absVal < (0.5 + deadzoneFactor) ? 0 : Math.round(rawVal); }
              bands[k * numBlocks + bIdx] = qVal;
            }
          }
          bIdx++;
        }
      }
      const totalCoeffs = bands.length;
      const outBytes = new Uint8Array(totalCoeffs * 2);
      for (let i = 0; i < totalCoeffs; i++) {
        const zz = this.zigZagEncode16(bands[i]);
        outBytes[i] = zz & 0xFF; outBytes[totalCoeffs + i] = (zz >>> 8) & 0xFF;
      }
      return outBytes;
    };

    const yEncoded = encodePlaneDCT(yFull, w, h, qLuma);
    const cbEncoded = encodePlaneDCT(cbPlane, cw, ch, qChroma);
    const crEncoded = encodePlaneDCT(crPlane, cw, ch, qChroma);
    const combined = new Uint8Array(yEncoded.length + cbEncoded.length + crEncoded.length);
    combined.set(yEncoded, 0); combined.set(cbEncoded, yEncoded.length); combined.set(crEncoded, yEncoded.length + cbEncoded.length);
    const compressed = await this.compressBytes(combined);
    const out = new Uint8Array(20 + compressed.length);
    const dv = new DataView(out.buffer);
    out[0] = 88; out[1] = 73; out[2] = 77; out[3] = 71; out[4] = 84; out[5] = 1; out[6] = is420 ? 0 : 1; out[7] = quality;
    dv.setUint32(8, w, true); dv.setUint32(12, h, true);
    dv.setUint16(16, Math.round(chromaScale * 10), true); dv.setUint16(18, 0, true);
    out.set(compressed, 20);
    return out;
  }

  // ==========================================
  // 5. ОСНОВНОЙ МЕТОД: ДЕКОДИРОВАНИЕ
  // ==========================================
  static async decode(ximgBytes, applyDeblock = true) {
    const dv = new DataView(ximgBytes.buffer, ximgBytes.byteOffset, ximgBytes.byteLength);
    const mode = ximgBytes[5], w = dv.getUint32(8, true), h = dv.getUint32(12, true);
    const totalPixels = w * h;
    const rgba = new Uint8ClampedArray(totalPixels * 4);

    // --- LOSSLESS DECODE ---
    if (mode === 0) {
      const hasAlpha = ximgBytes[6] === 1;
      const rawBuf = await this.decompressBytes(ximgBytes.subarray(16));
      let offset = 0;
      
      const decodeChannelLOCO = () => {
        const loBytes = rawBuf.subarray(offset, offset + totalPixels); offset += totalPixels;
        const hiBytes = rawBuf.subarray(offset, offset + totalPixels); offset += totalPixels;
        const plane = new Int16Array(totalPixels);
        for (let y = 0; y < h; y++) {
          const row = y * w;
          for (let x = 0; x < w; x++) {
            const idx = row + x;
            const zz = loBytes[idx] | (hiBytes[idx] << 8);
            const err = this.zigZagDecode16(zz);
            const a = x > 0 ? plane[idx - 1] : 0, b = y > 0 ? plane[idx - w] : 0, c = (x > 0 && y > 0) ? plane[idx - w - 1] : 0;
            plane[idx] = this.locoPredict(a, b, c) + err;
          }
        }
        return plane;
      };
      
      const yPlane = decodeChannelLOCO(), coPlane = decodeChannelLOCO(), cgPlane = decodeChannelLOCO();
      const aPlane = hasAlpha ? new Uint8Array(totalPixels) : null;
      if (hasAlpha) {
        for (let y = 0; y < h; y++) {
          const row = y * w;
          for (let x = 0; x < w; x++) {
            const idx = row + x;
            const a = x > 0 ? aPlane[idx - 1] : 0, b = y > 0 ? aPlane[idx - w] : 0, c = (x > 0 && y > 0) ? aPlane[idx - w - 1] : 0;
            aPlane[idx] = (this.locoPredict(a, b, c) + rawBuf[offset++]) & 0xFF;
          }
        }
      }
      for (let i = 0; i < totalPixels; i++) {
        const [r, g, b] = this.yCoCgRToRgb(yPlane[i], coPlane[i], cgPlane[i]);
        const p = i * 4;
        rgba[p] = r; rgba[p + 1] = g; rgba[p + 2] = b; rgba[p + 3] = hasAlpha ? aPlane[i] : 255;
      }
      return new ImageData(rgba, w, h);
    }

    // --- DCT DECODE ---
    const is420 = ximgBytes[6] === 0, quality = ximgBytes[7], chromaScale = dv.getUint16(16, true) / 10.0;
    const combined = await this.decompressBytes(ximgBytes.subarray(20));
    const cw = is420 ? Math.ceil(w / 2) : w, ch = is420 ? Math.ceil(h / 2) : h;
    const qLuma = this.buildQuantTable(this.BASE_LUMA_Q, quality, 1.0), qChroma = this.buildQuantTable(this.BASE_CHROMA_Q, quality, chromaScale);
    let offset = 0;

    const decodePlaneDCT = (pw, ph, qTable) => {
      const bxCount = Math.ceil(pw / 8), byCount = Math.ceil(ph / 8);
      const numBlocks = bxCount * byCount, totalCoeffs = 64 * numBlocks;
      const bands = new Int16Array(totalCoeffs);
      for (let i = 0; i < totalCoeffs; i++) {
        const zz = combined[offset + i] | (combined[offset + totalCoeffs + i] << 8);
        bands[i] = this.zigZagDecode16(zz);
      }
      offset += totalCoeffs * 2;
      const plane = new Float64Array(pw * ph);
      const coeff = new Float64Array(64), block = new Float64Array(64);
      let prevDC = 0, bIdx = 0;
      for (let by = 0; by < byCount; by++) {
        for (let bx = 0; bx < bxCount; bx++) {
          for (let k = 0; k < 64; k++) {
            const zIdx = this.ZIGZAG[k]; let qVal = bands[k * numBlocks + bIdx];
            if (k === 0) { qVal += prevDC; prevDC = qVal; }
            coeff[zIdx] = qVal * qTable[zIdx];
          }
          this.idct8x8(coeff, block);
          for (let y = 0; y < 8; y++) {
            const py = by * 8 + y; if (py >= ph) break;
            const dstRow = py * pw, srcRow = y * 8;
            for (let x = 0; x < 8; x++) {
              const px = bx * 8 + x; if (px >= pw) break;
              plane[dstRow + px] = block[srcRow + x];
            }
          }
          bIdx++;
        }
      }
      if (applyDeblock && quality < 95) this.deblockPlane(plane, pw, ph, quality);
      return plane;
    };

    const yFull = decodePlaneDCT(w, h, qLuma), cbPlane = decodePlaneDCT(cw, ch, qChroma), crPlane = decodePlaneDCT(cw, ch, qChroma);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x, Y = yFull[idx] + 128.0;
        let Cb, Cr;
        if (is420) {
          const fx = Math.max(0, Math.min(cw - 1, (x - 0.5) * 0.5)), fy = Math.max(0, Math.min(ch - 1, (y - 0.5) * 0.5));
          const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(cw - 1, x0 + 1), y1 = Math.min(ch - 1, y0 + 1);
          const wx = fx - x0, wy = fy - y0;
          const w00 = (1 - wx) * (1 - wy), w10 = wx * (1 - wy), w01 = (1 - wx) * wy, w11 = wx * wy;
          Cb = cbPlane[y0*cw+x0]*w00 + cbPlane[y0*cw+x1]*w10 + cbPlane[y1*cw+x0]*w01 + cbPlane[y1*cw+x1]*w11;
          Cr = crPlane[y0*cw+x0]*w00 + crPlane[y0*cw+x1]*w10 + crPlane[y1*cw+x0]*w01 + crPlane[y1*cw+x1]*w11;
        } else { Cb = cbPlane[idx]; Cr = crPlane[idx]; }
        const p = idx * 4;
        rgba[p] = Y + 1.402 * Cr; rgba[p + 1] = Y - 0.344136 * Cb - 0.714136 * Cr; rgba[p + 2] = Y + 1.772 * Cb; rgba[p + 3] = 255;
      }
    }
    return new ImageData(rgba, w, h);
  }
}