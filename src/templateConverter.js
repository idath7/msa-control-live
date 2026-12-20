'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

// =========================================================
// PURE-NODE PNG ENCODER (RGBA8 -> PNG Buffer)
// =========================================================
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
}

// =========================================================
// PURE-NODE ADOBE PHOTOSHOP (.PSD) COMPOSITE PARSER -> PNG
// Supports Raw (0) & RLE PackBits (1), 8-bit/16-bit, RGB/RGBA/Grayscale
// =========================================================
function decodePackBitsRow(buf, offset, byteCount, out, outOffset, expectedBytes) {
  const end = offset + byteCount;
  let pos = offset;
  let outPos = outOffset;
  const outLimit = outOffset + expectedBytes;

  while (pos < end && outPos < outLimit) {
    const n = buf.readInt8(pos++);
    if (n >= 0) {
      const count = Math.min(n + 1, end - pos, outLimit - outPos);
      buf.copy(out, outPos, pos, pos + count);
      pos += n + 1;
      outPos += count;
    } else if (n >= -127) {
      const count = Math.min(1 - n, outLimit - outPos);
      const val = pos < end ? buf[pos++] : 0;
      out.fill(val, outPos, outPos + count);
      outPos += count;
    }
    // n === -128 is PackBits no-op
  }
}

function convertPsdBufferToPng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 26) {
    throw new Error('File PSD tidak valid atau terpotong');
  }
  const sig = buf.toString('ascii', 0, 4);
  if (sig !== '8BPS') {
    throw new Error('Header file bukan format Adobe Photoshop (.psd) yang valid');
  }

  const version = buf.readUInt16BE(4);
  if (version !== 1) {
    throw new Error('Format PSB (Large Document >2GB) belum didukung; simpan sebagai .PSD standar atau ekspor PNG');
  }

  const channels = buf.readUInt16BE(12);
  const height = buf.readUInt32BE(14);
  const width = buf.readUInt32BE(18);
  const depth = buf.readUInt16BE(22);
  const colorMode = buf.readUInt16BE(24);

  if (width === 0 || height === 0 || width > 8192 || height > 8192) {
    throw new Error(`Dimensi PSD tidak didukung (${width}x${height}). Gunakan resolusi maks 8192px (rekomendasi 1920x1080).`);
  }
  if (depth !== 8 && depth !== 16) {
    throw new Error(`Kedalaman warna PSD ${depth}-bit belum didukung; gunakan 8-bit/channel (RGB).`);
  }
  if (colorMode !== 3 && colorMode !== 1) {
    throw new Error('Mode warna PSD harus RGB (Image → Mode → RGB Color di Photoshop).');
  }

  let offset = 26;

  // Section 2: Color Mode Data
  const colorDataLen = buf.readUInt32BE(offset);
  offset += 4 + colorDataLen;

  // Section 3: Image Resources
  const resourcesLen = buf.readUInt32BE(offset);
  offset += 4 + resourcesLen;

  // Section 4: Layer and Mask Information
  const layerMaskLen = buf.readUInt32BE(offset);
  const layerSectionStart = offset + 4;
  let hasMergedTransparency = false;
  if (layerMaskLen >= 6 && layerSectionStart + 6 <= buf.length) {
    const layerInfoLen = buf.readUInt32BE(layerSectionStart);
    if (layerInfoLen >= 2 && layerSectionStart + 6 <= buf.length) {
      const layerCount = buf.readInt16BE(layerSectionStart + 4);
      // Per Adobe PSD spec: negative layer count indicates first alpha channel is merged transparency
      if (layerCount < 0) hasMergedTransparency = true;
    }
  }
  offset = layerSectionStart + layerMaskLen;

  if (offset + 2 > buf.length) {
    throw new Error('PSD tidak memiliki data composite image (pastikan "Maximize Compatibility" aktif saat Save di Photoshop).');
  }

  // Section 5: Image Data (merged composite)
  const compression = buf.readUInt16BE(offset);
  offset += 2;

  const bytesPerSample = depth / 8;
  const rowBytes = width * bytesPerSample;
  const planeBytes = rowBytes * height;
  const neededChannels = colorMode === 1 ? Math.min(channels, 2) : Math.min(channels, 4);
  const planes = Array.from({ length: neededChannels }, () => Buffer.alloc(planeBytes));

  if (compression === 0) {
    // Raw uncompressed planar data
    for (let ch = 0; ch < neededChannels; ch++) {
      const srcStart = offset + ch * planeBytes;
      if (srcStart + planeBytes > buf.length) {
        throw new Error('Data pixel PSD tidak lengkap');
      }
      buf.copy(planes[ch], 0, srcStart, srcStart + planeBytes);
    }
  } else if (compression === 1) {
    // RLE PackBits compressed
    const totalRows = channels * height;
    const countsTableBytes = totalRows * 2;
    if (offset + countsTableBytes > buf.length) {
      throw new Error('Tabel RLE PackBits PSD rusak');
    }
    const rowCounts = new Uint16Array(totalRows);
    for (let i = 0; i < totalRows; i++) {
      rowCounts[i] = buf.readUInt16BE(offset + i * 2);
    }
    offset += countsTableBytes;

    for (let ch = 0; ch < channels; ch++) {
      for (let y = 0; y < height; y++) {
        const byteCount = rowCounts[ch * height + y];
        if (ch < neededChannels) {
          decodePackBitsRow(buf, offset, byteCount, planes[ch], y * rowBytes, rowBytes);
        }
        offset += byteCount;
      }
    }
  } else {
    throw new Error(`Kompresi PSD tipe ${compression} belum didukung. Simpan ulang PSD standar atau ekspor ke PNG.`);
  }

  // Interleave channels into RGBA8
  const pixels = width * height;
  const rgba = Buffer.alloc(pixels * 4);
  const sampleAt = (plane, idx) => (bytesPerSample === 2 ? plane[idx * 2] : plane[idx]);

  if (colorMode === 1) {
    // Grayscale (+ optional alpha)
    const hasAlpha = neededChannels >= 2;
    for (let i = 0; i < pixels; i++) {
      const g = sampleAt(planes[0], i);
      const a = hasAlpha ? sampleAt(planes[1], i) : 255;
      const o = i * 4;
      rgba[o] = g;
      rgba[o + 1] = g;
      rgba[o + 2] = g;
      rgba[o + 3] = a;
    }
  } else {
    // RGB (+ optional alpha)
    const hasAlpha = neededChannels >= 4;
    for (let i = 0; i < pixels; i++) {
      let r = sampleAt(planes[0], i);
      let g = sampleAt(planes[1], i);
      let b = sampleAt(planes[2], i);
      const a = hasAlpha ? sampleAt(planes[3], i) : 255;

      // Un-matte white background when Photoshop stores merged transparency
      if (hasAlpha && hasMergedTransparency) {
        if (a === 0) {
          r = 0;
          g = 0;
          b = 0;
        } else if (a < 255) {
          const whiteBg = 255 * (255 - a);
          r = Math.max(0, Math.min(255, Math.round((r * 255 - whiteBg) / a)));
          g = Math.max(0, Math.min(255, Math.round((g * 255 - whiteBg) / a)));
          b = Math.max(0, Math.min(255, Math.round((b * 255 - whiteBg) / a)));
        }
      }

      const o = i * 4;
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = a;
    }
  }

  return {
    pngBuffer: encodeRgbaToPng(width, height, rgba),
    width,
    height,
    hasAlpha: neededChannels >= 4 || (colorMode === 1 && neededChannels >= 2)
  };
}

// =========================================================
// OPTIONAL EXTERNAL CLI CONVERTER FOR .AI (Adobe Illustrator)
// Checks Inkscape, Ghostscript, ImageMagick if installed on host
// =========================================================
function tryConvertAiFile(inputPath, outBasePath) {
  // 1. Try Inkscape -> SVG (best quality, pure vector + transparent!)
  const svgOut = `${outBasePath}.svg`;
  try {
    execFileSync('inkscape', [inputPath, '--export-type=svg', `--export-filename=${svgOut}`], {
      timeout: 25000,
      stdio: 'ignore'
    });
    if (fs.existsSync(svgOut) && fs.statSync(svgOut).size > 100) {
      return { outputPath: svgOut, ext: 'svg', method: 'Inkscape Vector SVG' };
    }
  } catch {
    // Not installed or failed
  }

  // 2. Try Ghostscript (gswin64c / gs) -> transparent PNG
  const pngOut = `${outBasePath}.png`;
  for (const gsCmd of ['gswin64c', 'gswin32c', 'gs']) {
    try {
      execFileSync(
        gsCmd,
        ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pngalpha', '-r150', '-dFirstPage=1', '-dLastPage=1', `-sOutputFile=${pngOut}`, inputPath],
        { timeout: 25000, stdio: 'ignore' }
      );
      if (fs.existsSync(pngOut) && fs.statSync(pngOut).size > 100) {
        return { outputPath: pngOut, ext: 'png', method: `Ghostscript (${gsCmd})` };
      }
    } catch {
      // Continue
    }
  }

  // 3. Try ImageMagick -> transparent PNG
  try {
    execFileSync('magick', ['-density', '150', `${inputPath}[0]`, '-background', 'none', pngOut], {
      timeout: 25000,
      stdio: 'ignore'
    });
    if (fs.existsSync(pngOut) && fs.statSync(pngOut).size > 100) {
      return { outputPath: pngOut, ext: 'png', method: 'ImageMagick' };
    }
  } catch {
    // Continue
  }

  return null;
}

function sanitizeSvg(buf) {
  const str = buf.toString('utf8');
  if (!str.toLowerCase().includes('<svg')) {
    throw new Error('File SVG tidak valid (tidak ditemukan tag <svg>)');
  }
  const cleaned = str.replace(/<script[\s\S]*?<\/script>/gi, '');
  return Buffer.from(cleaned, 'utf8');
}

function processTemplateUpload(buffer, originalFilename, templatesDir) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('File kosong');
  }

  const ext = path.extname(String(originalFilename || '')).toLowerCase();
  const baseClean =
    path
      .basename(String(originalFilename || 'template'), ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 32) || 'template';
  const uniquePrefix = `${baseClean}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  fs.mkdirSync(templatesDir, { recursive: true });

  // PNG / JPG / WebP / GIF
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
    const outExt = ext === '.jpeg' ? '.jpg' : ext;
    const outName = `${uniquePrefix}${outExt}`;
    fs.writeFileSync(path.join(templatesDir, outName), buffer);
    return {
      url: `/uploads/templates/${outName}`,
      filename: outName,
      sourceFormat: outExt.slice(1).toUpperCase(),
      meta: `${originalFilename} (${outExt.slice(1).toUpperCase()})`
    };
  }

  // SVG
  if (ext === '.svg') {
    const cleanBuf = sanitizeSvg(buffer);
    const outName = `${uniquePrefix}.svg`;
    fs.writeFileSync(path.join(templatesDir, outName), cleanBuf);
    return {
      url: `/uploads/templates/${outName}`,
      filename: outName,
      sourceFormat: 'SVG',
      meta: `${originalFilename} (Vector SVG)`
    };
  }

  // Adobe Photoshop (.PSD) -> native conversion to transparent PNG
  if (ext === '.psd') {
    const { pngBuffer, width, height } = convertPsdBufferToPng(buffer);
    const outName = `${uniquePrefix}.png`;
    fs.writeFileSync(path.join(templatesDir, outName), pngBuffer);
    return {
      url: `/uploads/templates/${outName}`,
      filename: outName,
      sourceFormat: 'PSD',
      width,
      height,
      meta: `${originalFilename} (PSD → PNG ${width}×${height})`
    };
  }

  // Adobe Illustrator (.AI) -> auto-convert if Inkscape/Ghostscript/ImageMagick is installed
  if (ext === '.ai') {
    const tmpAi = path.join(templatesDir, `${uniquePrefix}.src.ai`);
    const outBase = path.join(templatesDir, uniquePrefix);
    fs.writeFileSync(tmpAi, buffer);
    try {
      const converted = tryConvertAiFile(tmpAi, outBase);
      if (converted) {
        const outName = path.basename(converted.outputPath);
        return {
          url: `/uploads/templates/${outName}`,
          filename: outName,
          sourceFormat: 'AI',
          meta: `${originalFilename} (AI → ${converted.method})`
        };
      }
    } finally {
      if (fs.existsSync(tmpAi)) fs.unlinkSync(tmpAi);
    }
    throw new Error(
      'File .AI membutuhkan konverter eksternal (Inkscape / Ghostscript / ImageMagick) yang belum terpasang di PC ini. Cara paling cepat & tajam: di Adobe Illustrator pilih File → Export → Export As → SVG atau PNG (1920×1080, Background Transparent), lalu upload hasilnya di sini.'
    );
  }

  throw new Error('Format file tidak didukung. Gunakan PNG, SVG, PSD, AI, WebP, atau JPG.');
}

module.exports = {
  encodeRgbaToPng,
  convertPsdBufferToPng,
  processTemplateUpload
};
