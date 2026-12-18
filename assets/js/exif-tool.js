/**
 * PIXNIVO EXIF Metadata Viewer & Remover Engine
 * 100% Client-Side Browser Processing — Zero Server Uploads, Zero Paid APIs
 *
 * Uses MIT-licensed open-source libraries:
 *  - exifr (MIT) for reading JPEG, PNG, WebP, TIFF, HEIC/HEIF metadata
 *  - piexifjs (MIT) for lossless selective JPEG EXIF manipulation
 * Plus native binary segment/chunk strippers for lossless JPEG, PNG, and WebP cleaning.
 */
(function (global) {
  'use strict';

  const MAX_FILE_SIZE_BYTES = 80 * 1024 * 1024; // 80 MB safety limit

  const SUPPORTED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff', 'heic', 'heif'];
  const SUPPORTED_MIMES = [
    'image/jpeg', 'image/jpg', 'image/png', 'image/webp',
    'image/tiff', 'image/heic', 'image/heif'
  ];

  // =========================================================================
  // BINARY FORMAT HELPERS (100% LOCAL, LOSSLESS STRIPPING)
  // =========================================================================

  function detectFormatFromBytes(bytes, fileName, mimeType) {
    if (bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
      return { format: 'JPEG', mime: 'image/jpeg', ext: 'jpg', canStrip: true, selectiveStrip: true, lossless: true };
    }
    if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
        bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) {
      return { format: 'PNG', mime: 'image/png', ext: 'png', canStrip: true, selectiveStrip: false, lossless: true };
    }
    if (bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
      return { format: 'WebP', mime: 'image/webp', ext: 'webp', canStrip: true, selectiveStrip: false, lossless: true };
    }
    if (bytes.length >= 4 &&
        ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2A && bytes[3] === 0x00) ||
         (bytes[0] === 0x4D && bytes[1] === 0x4D && bytes[2] === 0x00 && bytes[3] === 0x2A))) {
      return { format: 'TIFF', mime: 'image/tiff', ext: 'tiff', canStrip: false, selectiveStrip: false, lossless: false };
    }
    if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
      if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heif'].includes(brand)) {
        return { format: 'HEIC / HEIF', mime: 'image/heic', ext: 'heic', canStrip: false, selectiveStrip: false, lossless: false };
      }
    }
    const ext = (fileName || '').split('.').pop().toLowerCase();
    if (SUPPORTED_EXTENSIONS.includes(ext) || SUPPORTED_MIMES.includes((mimeType || '').toLowerCase())) {
      return { format: ext.toUpperCase() || 'Unknown', mime: mimeType || 'application/octet-stream', ext: ext || 'bin', canStrip: false, selectiveStrip: false, lossless: false, corrupted: true };
    }
    return null;
  }

  function bytesToBinaryString(uint8) {
    let result = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < uint8.length; i += chunkSize) {
      result += String.fromCharCode.apply(null, uint8.subarray(i, i + chunkSize));
    }
    return result;
  }

  function binaryStringToUint8(binStr) {
    const len = binStr.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = binStr.charCodeAt(i) & 0xFF;
    }
    return out;
  }

  /**
   * Losslessly strip ALL metadata segments from a JPEG binary (APP1 EXIF/XMP, APP13 IPTC, COM comments)
   * without decoding or re-encoding the image pixel data.
   */
  function stripAllJpegMetadataLossless(bytes) {
    if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) {
      throw new Error('Invalid JPEG header');
    }
    const chunks = [bytes.subarray(0, 2)]; // SOI
    let offset = 2;

    while (offset < bytes.length) {
      if (bytes[offset] !== 0xFF) {
        // Remaining entropy-coded scan data
        chunks.push(bytes.subarray(offset));
        break;
      }
      // Skip fill 0xFF bytes
      while (offset < bytes.length && bytes[offset] === 0xFF) offset++;
      if (offset >= bytes.length) break;
      const marker = bytes[offset];
      const markerStart = offset - 1;
      offset++;

      // SOS (Start of Scan 0xDA) — copy remainder of file untouched (all compressed pixel data)
      if (marker === 0xDA) {
        chunks.push(bytes.subarray(markerStart));
        break;
      }
      // Standalone markers without length (RST0-RST7, EOI, TEM)
      if (marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
        chunks.push(bytes.subarray(markerStart, offset));
        if (marker === 0xD9) break;
        continue;
      }
      if (offset + 2 > bytes.length) {
        chunks.push(bytes.subarray(markerStart));
        break;
      }
      const segLen = (bytes[offset] << 8) | bytes[offset + 1];
      const segEnd = offset + segLen;
      if (segLen < 2 || segEnd > bytes.length) {
        chunks.push(bytes.subarray(markerStart));
        break;
      }

      // Drop APP1 (0xE1: EXIF & XMP), APP13 (0xED: IPTC/Photoshop), COM (0xFE: Comments), APP12 (0xEC: Ducky)
      const isMetadataSegment = (marker === 0xE1 || marker === 0xED || marker === 0xFE || marker === 0xEC);
      if (!isMetadataSegment) {
        chunks.push(bytes.subarray(markerStart, segEnd));
      }
      offset = segEnd;
    }

    const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
    const output = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of chunks) {
      output.set(c, pos);
      pos += c.length;
    }
    return output;
  }

  /**
   * Selectively strip specific EXIF categories from a JPEG losslessly using piexifjs.
   */
  function stripSelectiveJpegMetadataLossless(bytes, options) {
    if (options.removeAll) {
      return stripAllJpegMetadataLossless(bytes);
    }

    if (typeof global.piexif === 'undefined') {
      throw new Error('piexifjs library is not loaded.');
    }

    const binStr = bytesToBinaryString(bytes);
    let exifObj;
    try {
      exifObj = global.piexif.load(binStr);
    } catch (e) {
      // No EXIF APP1 present or malformed EXIF; if removing all/other, strip metadata segments safely
      if (options.removeOther) return stripAllJpegMetadataLossless(bytes);
      return bytes.slice();
    }

    const IFD0 = global.piexif.ImageIFD;
    const EXIF = global.piexif.ExifIFD;

    // 1. GPS location information
    if (options.removeGps) {
      exifObj['GPS'] = {};
      if (exifObj['0th']) delete exifObj['0th'][IFD0.GPSTag];
    }

    // 2. Camera & lens information
    if (options.removeCamera) {
      if (exifObj['0th']) {
        delete exifObj['0th'][IFD0.Make];
        delete exifObj['0th'][IFD0.Model];
        delete exifObj['0th'][IFD0.Artist];
        delete exifObj['0th'][IFD0.Copyright];
        delete exifObj['0th'][IFD0.HostComputer];
        delete exifObj['0th'][IFD0.ImageDescription];
      }
      if (exifObj['Exif']) {
        delete exifObj['Exif'][EXIF.LensMake];
        delete exifObj['Exif'][EXIF.LensModel];
        delete exifObj['Exif'][EXIF.LensSpecification];
        delete exifObj['Exif'][EXIF.LensSerialNumber];
        delete exifObj['Exif'][EXIF.BodySerialNumber];
        delete exifObj['Exif'][EXIF.CameraOwnerName];
        delete exifObj['Exif'][EXIF.MakerNote];
      }
    }

    // 3. Date & time information
    if (options.removeDateTime) {
      if (exifObj['0th']) {
        delete exifObj['0th'][IFD0.DateTime];
      }
      if (exifObj['Exif']) {
        delete exifObj['Exif'][EXIF.DateTimeOriginal];
        delete exifObj['Exif'][EXIF.DateTimeDigitized];
        delete exifObj['Exif'][EXIF.SubSecTime];
        delete exifObj['Exif'][EXIF.SubSecTimeOriginal];
        delete exifObj['Exif'][EXIF.SubSecTimeDigitized];
        delete exifObj['Exif'][EXIF.OffsetTime];
        delete exifObj['Exif'][EXIF.OffsetTimeOriginal];
        delete exifObj['Exif'][EXIF.OffsetTimeDigitized];
      }
    }

    // 4. Software information
    if (options.removeSoftware) {
      if (exifObj['0th']) {
        delete exifObj['0th'][IFD0.Software];
        delete exifObj['0th'][IFD0.ProcessingSoftware];
        delete exifObj['0th'][IFD0.HostComputer];
      }
    }

    // 5. Other EXIF fields (photography settings, thumbnail, user comments, interop)
    if (options.removeOther) {
      // Keep only Orientation in 0th if camera/software/datetime weren't all cleared
      const keep0th = {};
      const keepExif = {};
      const keepGps = options.removeGps ? {} : (exifObj['GPS'] || {});

      if (!options.removeCamera && exifObj['0th']) {
        if (exifObj['0th'][IFD0.Make] !== undefined) keep0th[IFD0.Make] = exifObj['0th'][IFD0.Make];
        if (exifObj['0th'][IFD0.Model] !== undefined) keep0th[IFD0.Model] = exifObj['0th'][IFD0.Model];
      }
      if (!options.removeSoftware && exifObj['0th'] && exifObj['0th'][IFD0.Software] !== undefined) {
        keep0th[IFD0.Software] = exifObj['0th'][IFD0.Software];
      }
      if (!options.removeDateTime && exifObj['0th'] && exifObj['0th'][IFD0.DateTime] !== undefined) {
        keep0th[IFD0.DateTime] = exifObj['0th'][IFD0.DateTime];
      }
      if (!options.removeDateTime && exifObj['Exif']) {
        if (exifObj['Exif'][EXIF.DateTimeOriginal] !== undefined) keepExif[EXIF.DateTimeOriginal] = exifObj['Exif'][EXIF.DateTimeOriginal];
        if (exifObj['Exif'][EXIF.DateTimeDigitized] !== undefined) keepExif[EXIF.DateTimeDigitized] = exifObj['Exif'][EXIF.DateTimeDigitized];
      }
      if (!options.removeCamera && exifObj['Exif']) {
        if (exifObj['Exif'][EXIF.LensModel] !== undefined) keepExif[EXIF.LensModel] = exifObj['Exif'][EXIF.LensModel];
      }
      if (exifObj['0th'] && exifObj['0th'][IFD0.Orientation] !== undefined) {
        keep0th[IFD0.Orientation] = exifObj['0th'][IFD0.Orientation];
      }

      exifObj = { '0th': keep0th, 'Exif': keepExif, 'GPS': keepGps, 'Interop': {}, '1st': {}, thumbnail: null };
    }

    // Check if anything meaningful remains in EXIF
    const hasRemaining =
      (exifObj['0th'] && Object.keys(exifObj['0th']).length > 0) ||
      (exifObj['Exif'] && Object.keys(exifObj['Exif']).length > 0) ||
      (exifObj['GPS'] && Object.keys(exifObj['GPS']).length > 0);

    if (!hasRemaining) {
      return stripAllJpegMetadataLossless(bytes);
    }

    const strippedBin = global.piexif.remove(binStr);
    const dumpedExif = global.piexif.dump(exifObj);
    const updatedBin = global.piexif.insert(dumpedExif, strippedBin);
    return binaryStringToUint8(updatedBin);
  }

  /**
   * Losslessly strip PNG metadata chunks (eXIf, tEXt, iTXt, zTXt, tIME)
   * while preserving 100% of pixel data, transparency, ICC profiles, and APNG animation frames.
   */
  function stripPngMetadataLossless(bytes) {
    if (bytes.length < 8) throw new Error('Invalid PNG file');
    const chunks = [bytes.subarray(0, 8)]; // PNG signature
    const metadataTypes = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);
    let offset = 8;

    while (offset + 12 <= bytes.length) {
      const len = ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
      const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
      const chunkEnd = offset + 12 + len;
      if (chunkEnd > bytes.length) {
        chunks.push(bytes.subarray(offset));
        break;
      }
      if (!metadataTypes.has(type)) {
        chunks.push(bytes.subarray(offset, chunkEnd));
      }
      offset = chunkEnd;
      if (type === 'IEND') break;
    }

    const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
    const output = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of chunks) {
      output.set(c, pos);
      pos += c.length;
    }
    return output;
  }

  /**
   * Losslessly strip WebP RIFF metadata chunks ('EXIF', 'XMP ')
   * while preserving VP8/VP8L pixel data, alpha transparency, and animation frames.
   */
  function stripWebpMetadataLossless(bytes) {
    if (bytes.length < 12) throw new Error('Invalid WebP file');
    const keptChunks = [];
    let offset = 12;

    while (offset + 8 <= bytes.length) {
      const fourCC = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      const chunkSize = (bytes[offset + 4] | (bytes[offset + 5] << 8) | (bytes[offset + 6] << 16) | (bytes[offset + 7] << 24)) >>> 0;
      const paddedSize = chunkSize + (chunkSize % 2);
      const chunkEnd = offset + 8 + paddedSize;
      if (offset + 8 + chunkSize > bytes.length) {
        keptChunks.push(bytes.subarray(offset));
        break;
      }

      if (fourCC !== 'EXIF' && fourCC !== 'XMP ') {
        const chunkCopy = bytes.slice(offset, Math.min(chunkEnd, bytes.length));
        // Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) flags in VP8X header if present
        if (fourCC === 'VP8X' && chunkCopy.length >= 12) {
          chunkCopy[8] = chunkCopy[8] & ~(0x08 | 0x04);
        }
        keptChunks.push(chunkCopy);
      }
      offset = chunkEnd;
    }

    const payloadLen = 4 + keptChunks.reduce((sum, c) => sum + c.length, 0);
    const output = new Uint8Array(8 + payloadLen);
    output.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    output[4] = payloadLen & 0xFF;
    output[5] = (payloadLen >>> 8) & 0xFF;
    output[6] = (payloadLen >>> 16) & 0xFF;
    output[7] = (payloadLen >>> 24) & 0xFF;
    output.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP

    let pos = 12;
    for (const c of keptChunks) {
      output.set(c, pos);
      pos += c.length;
    }
    return output;
  }

  /**
   * Parse PNG text chunks (tEXt / iTXt) directly so PNG software/comments/author metadata
   * is always displayed even when no eXIf chunk exists.
   */
  function readPngTextChunks(bytes) {
    const out = {};
    if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return out;
    let offset = 8;
    const decoder = new TextDecoder('utf-8', { fatal: false });
    while (offset + 12 <= bytes.length) {
      const len = ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
      const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
      const dataStart = offset + 8;
      const dataEnd = dataStart + len;
      if (dataEnd > bytes.length) break;

      if (type === 'tEXt' && len > 0) {
        const chunkData = bytes.subarray(dataStart, dataEnd);
        const nullIdx = chunkData.indexOf(0);
        if (nullIdx > 0) {
          const key = decoder.decode(chunkData.subarray(0, nullIdx)).trim();
          const val = decoder.decode(chunkData.subarray(nullIdx + 1)).trim();
          if (key && val) out[key] = val;
        }
      } else if (type === 'iTXt' && len > 4) {
        const chunkData = bytes.subarray(dataStart, dataEnd);
        const nullIdx = chunkData.indexOf(0);
        if (nullIdx > 0 && nullIdx + 3 < chunkData.length) {
          const key = decoder.decode(chunkData.subarray(0, nullIdx)).trim();
          const compFlag = chunkData[nullIdx + 1];
          if (compFlag === 0) {
            // Skip compression flag, method, language tag\0, translated keyword\0
            let p = nullIdx + 3;
            const langEnd = chunkData.indexOf(0, p);
            if (langEnd >= 0) {
              const transEnd = chunkData.indexOf(0, langEnd + 1);
              if (transEnd >= 0) {
                const val = decoder.decode(chunkData.subarray(transEnd + 1)).trim();
                if (key && val) out[key] = val.length > 500 ? val.slice(0, 500) + '…' : val;
              }
            }
          }
        }
      }
      offset = dataEnd + 4;
      if (type === 'IEND') break;
    }
    return out;
  }

  // =========================================================================
  // FORMATTING UTILITIES
  // =========================================================================

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return 'Not available';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatExposureTime(val) {
    if (val === undefined || val === null || val === '') return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return String(val);
    if (n >= 1) return `${Number(n.toFixed(2))} s`;
    const denom = Math.round(1 / n);
    return `1/${denom} s`;
  }

  function formatAperture(val) {
    if (val === undefined || val === null || val === '') return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return String(val);
    return `f/${Number(n.toFixed(1))}`;
  }

  function formatFocalLength(fl, fl35) {
    if (fl === undefined || fl === null || fl === '') return null;
    const n = Number(fl);
    const base = Number.isFinite(n) ? `${Number(n.toFixed(1))} mm` : String(fl);
    if (fl35 && Number.isFinite(Number(fl35))) {
      return `${base} (${Math.round(Number(fl35))} mm equiv.)`;
    }
    return base;
  }

  function formatDms(decimal, isLat) {
    if (!Number.isFinite(decimal)) return null;
    const dir = isLat ? (decimal >= 0 ? 'N' : 'S') : (decimal >= 0 ? 'E' : 'W');
    const abs = Math.abs(decimal);
    const deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = ((minFloat - min) * 60).toFixed(2);
    return `${deg}° ${min}' ${sec}" ${dir} (${decimal.toFixed(6)})`;
  }

  function formatExifDate(val) {
    if (!val) return null;
    if (val instanceof Date && !isNaN(val.getTime())) {
      return val.toISOString().replace('T', ' ').slice(0, 19);
    }
    const s = String(val).trim();
    // Standard EXIF format: YYYY:MM:DD HH:MM:SS
    const m = s.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}:\d{2}:\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}`;
    return s;
  }

  function gcd(a, b) {
    let x = Math.abs(a), y = Math.abs(b);
    while (y) { const t = y; y = x % y; x = t; }
    return x || 1;
  }

  function safeStr(val) {
    if (val === undefined || val === null || val === '') return null;
    if (val instanceof Uint8Array || ArrayBuffer.isView(val)) {
      return `[Binary data: ${val.byteLength} bytes]`;
    }
    if (Array.isArray(val)) {
      const joined = val.map(v => (typeof v === 'number' ? Number(v.toFixed(4)) : String(v))).join(', ');
      return joined || null;
    }
    if (typeof val === 'object') {
      try {
        const s = JSON.stringify(val);
        return s.length > 220 ? s.slice(0, 220) + '…' : s;
      } catch (e) {
        return String(val);
      }
    }
    const str = String(val).replace(/\0/g, '').trim();
    return str.length ? str : null;
  }

  // =========================================================================
  // METADATA EXTRACTION ENGINE
  // =========================================================================

  async function extractMetadata(fileOrBlob, fileName, dimensions) {
    const arrayBuffer = await fileOrBlob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const fmt = detectFormatFromBytes(bytes, fileName, fileOrBlob.type);

    if (!fmt) {
      throw new Error('Unsupported file type. Please select a JPG, PNG, WebP, TIFF, or HEIC/HEIF image.');
    }
    if (fmt.corrupted) {
      throw new Error('This file appears damaged or does not match a valid image header.');
    }

    let parsed = {};
    let gps = null;
    let exifrError = null;

    if (typeof global.exifr !== 'undefined') {
      try {
        parsed = (await global.exifr.parse(bytes, {
          tiff: true,
          exif: true,
          gps: true,
          iptc: true,
          xmp: true,
          icc: true,
          jfif: true,
          ihdr: true,
          translateKeys: true,
          translateValues: true,
          reviveValues: false,
          mergeOutput: true
        })) || {};
      } catch (err) {
        exifrError = err;
        parsed = {};
      }

      try {
        gps = await global.exifr.gps(bytes);
      } catch (e) {
        gps = null;
      }
    }

    // Merge PNG text chunks if PNG
    const pngText = fmt.format === 'PNG' ? readPngTextChunks(bytes) : {};
    for (const [k, v] of Object.entries(pngText)) {
      if (parsed[k] === undefined) parsed[k] = v;
    }

    // Dimensions (prefer decoded browser image dimensions, fallback to EXIF/IHDR)
    const width = (dimensions && dimensions.width) || parsed.ImageWidth || parsed.ExifImageWidth || parsed.PixelXDimension || null;
    const height = (dimensions && dimensions.height) || parsed.ImageHeight || parsed.ExifImageHeight || parsed.PixelYDimension || null;
    let dimStr = null;
    if (width && height) {
      const mp = ((width * height) / 1e6).toFixed(2);
      const d = gcd(width, height);
      const ar = `${Math.round(width / d)}:${Math.round(height / d)}`;
      dimStr = `${width} × ${height} px (${mp} MP, ${ar})`;
    }

    // Color info
    const colorParts = [];
    if (parsed.ColorSpace) colorParts.push(safeStr(parsed.ColorSpace));
    if (parsed.ProfileDescription) colorParts.push(safeStr(parsed.ProfileDescription));
    if (parsed.ColorType) colorParts.push(safeStr(parsed.ColorType));
    if (parsed.BitDepth) colorParts.push(`${parsed.BitDepth}-bit`);
    const colorInfo = colorParts.filter(Boolean).join(' · ') || null;

    // GPS extraction
    const lat = (gps && Number.isFinite(gps.latitude)) ? gps.latitude : (Number.isFinite(parsed.latitude) ? parsed.latitude : null);
    const lon = (gps && Number.isFinite(gps.longitude)) ? gps.longitude : (Number.isFinite(parsed.longitude) ? parsed.longitude : null);
    const hasGps = Number.isFinite(lat) && Number.isFinite(lon);
    const altitude = parsed.GPSAltitude !== undefined && parsed.GPSAltitude !== null
      ? `${Number(Number(parsed.GPSAltitude).toFixed(1))} m${parsed.GPSAltitudeRef === 1 ? ' below sea level' : ' above sea level'}`
      : null;
    const coordsStr = hasGps ? `${lat.toFixed(6)}, ${lon.toFixed(6)}` : null;

    // Structured Sections (A–E)
    const sections = {
      basic: {
        id: 'basic',
        title: 'Basic Image Information',
        fields: [
          { key: 'File Name', value: fileName || 'image.' + fmt.ext },
          { key: 'File Format', value: `${fmt.format} (${fmt.mime})` },
          { key: 'File Size', value: `${formatBytes(bytes.length)} (${bytes.length.toLocaleString()} bytes)` },
          { key: 'Image Width', value: width ? `${width} px` : null },
          { key: 'Image Height', value: height ? `${height} px` : null },
          { key: 'Image Dimensions', value: dimStr },
          { key: 'Color Information', value: colorInfo }
        ]
      },
      camera: {
        id: 'camera',
        title: 'Camera Information',
        fields: [
          { key: 'Camera Manufacturer', value: safeStr(parsed.Make) },
          { key: 'Camera Model', value: safeStr(parsed.Model) },
          { key: 'Lens Model', value: safeStr(parsed.LensModel || parsed.Lens || parsed.LensInfo) },
          { key: 'Software Used', value: safeStr(parsed.Software || parsed.CreatorTool || pngText.Software) },
          { key: 'Camera Serial Number', value: safeStr(parsed.SerialNumber || parsed.BodySerialNumber || parsed.InternalSerialNumber) }
        ]
      },
      settings: {
        id: 'settings',
        title: 'Photography Settings',
        fields: [
          { key: 'ISO', value: safeStr(parsed.ISO || parsed.ISOSpeedRatings || parsed.PhotographicSensitivity) },
          { key: 'Shutter Speed', value: formatExposureTime(parsed.ExposureTime) },
          { key: 'Aperture', value: formatAperture(parsed.FNumber) },
          { key: 'Focal Length', value: formatFocalLength(parsed.FocalLength, parsed.FocalLengthIn35mmFormat) },
          { key: 'Exposure Mode', value: safeStr(parsed.ExposureMode || parsed.ExposureProgram) },
          { key: 'White Balance', value: safeStr(parsed.WhiteBalance) },
          { key: 'Flash Information', value: safeStr(parsed.Flash) },
          { key: 'Orientation', value: safeStr(parsed.Orientation) }
        ]
      },
      datetime: {
        id: 'datetime',
        title: 'Date & Time',
        fields: [
          { key: 'Date Photo Taken', value: formatExifDate(parsed.DateTimeOriginal) },
          { key: 'Date Digitized', value: formatExifDate(parsed.CreateDate || parsed.DateTimeDigitized) },
          { key: 'Date Metadata Modified', value: formatExifDate(parsed.ModifyDate) },
          { key: 'Time Offset / Sub-Second', value: safeStr(parsed.OffsetTimeOriginal || parsed.OffsetTime || parsed.SubSecTimeOriginal) }
        ]
      },
      gps: {
        id: 'gps',
        title: 'GPS & Location Information',
        hasGps,
        coordinates: coordsStr,
        latitude: lat,
        longitude: lon,
        fields: [
          { key: 'GPS Metadata Status', value: hasGps ? 'GPS location data detected' : 'No GPS location data found' },
          { key: 'GPS Latitude', value: hasGps ? formatDms(lat, true) : null },
          { key: 'GPS Longitude', value: hasGps ? formatDms(lon, false) : null },
          { key: 'GPS Altitude', value: altitude },
          { key: 'GPS Coordinates', value: coordsStr }
        ]
      }
    };

    // Build flat raw tags list (excluding huge binary buffers)
    const rawTags = [];
    const skipKeys = new Set(['MakerNote', 'UserComment', 'ThumbnailImage', 'ICCProfile', 'ProfileCMMType']);
    for (const [k, v] of Object.entries(parsed)) {
      if (skipKeys.has(k)) continue;
      if (v instanceof Uint8Array && v.byteLength > 64) continue;
      const str = safeStr(v);
      if (str !== null) rawTags.push({ key: k, value: str });
    }
    rawTags.sort((a, b) => a.key.localeCompare(b.key));

    // Presence flags for removal UI
    const hasCamera = Boolean(parsed.Make || parsed.Model || parsed.LensModel || parsed.SerialNumber || parsed.BodySerialNumber);
    const hasDateTime = Boolean(parsed.DateTimeOriginal || parsed.CreateDate || parsed.DateTimeDigitized || parsed.ModifyDate);
    const hasSoftware = Boolean(parsed.Software || parsed.CreatorTool || pngText.Software);
    const hasExifSettings = Boolean(parsed.ISO || parsed.ExposureTime || parsed.FNumber || parsed.FocalLength || parsed.Flash || parsed.WhiteBalance || parsed.ExposureMode);
    const nonRemovableHeaderKeys = new Set([
      'ImageWidth', 'ImageHeight', 'BitDepth', 'ColorType', 'Compression', 'Filter', 'Interlace',
      'JFIFVersion', 'ResolutionUnit', 'XResolution', 'YResolution', 'ThumbnailWidth', 'ThumbnailHeight',
      'ProfileVersion', 'ProfileClass', 'ColorSpaceData', 'ProfileConnectionSpace', 'ProfileDateTime',
      'ProfileFileSignature', 'PrimaryPlatform', 'CMMFlags', 'DeviceManufacturer', 'DeviceModel',
      'DeviceAttributes', 'RenderingIntent', 'ConnectionSpaceIlluminant', 'ProfileCreator',
      'ProfileDescription', 'ProfileCopyright', 'MediaWhitePoint', 'ChromaticAdaptation',
      'RedMatrixColumn', 'GreenMatrixColumn', 'BlueMatrixColumn', 'RedTRC', 'GreenTRC', 'BlueTRC',
      'ProfileID', 'ViewingCondDesc', 'Luminance', 'MeasurementObserver', 'MeasurementBacking',
      'MeasurementGeometry', 'MeasurementFlare', 'MeasurementIlluminant', 'Technology'
    ]);
    const removableTagCount = rawTags.filter(t => !nonRemovableHeaderKeys.has(t.key) && !t.key.startsWith('Profile')).length;

    return {
      formatInfo: fmt,
      bytes,
      width,
      height,
      sections,
      rawTags,
      flags: {
        hasGps,
        hasCamera,
        hasDateTime,
        hasSoftware,
        hasExifSettings,
        hasAnyRemovable: hasGps || hasCamera || hasDateTime || hasSoftware || hasExifSettings || removableTagCount > 0,
        removableTagCount
      },
      exifrError: exifrError ? exifrError.message : null
    };
  }

  // =========================================================================
  // METADATA REMOVAL + POST-CLEAN VERIFICATION
  // =========================================================================

  async function removeAndVerify(extracted, options) {
    const fmt = extracted.formatInfo;
    if (!fmt.canStrip) {
      throw new Error(`Lossless in-browser metadata stripping is supported for JPEG, PNG, and WebP. ${fmt.format} files can be inspected here, but removing metadata without format conversion is not supported in-browser.`);
    }

    let cleanedBytes;
    if (fmt.format === 'JPEG') {
      cleanedBytes = stripSelectiveJpegMetadataLossless(extracted.bytes, options);
    } else if (fmt.format === 'PNG') {
      cleanedBytes = stripPngMetadataLossless(extracted.bytes);
    } else if (fmt.format === 'WebP') {
      cleanedBytes = stripWebpMetadataLossless(extracted.bytes);
    } else {
      throw new Error(`Unsupported format for stripping: ${fmt.format}`);
    }

    const cleanedBlob = new Blob([cleanedBytes], { type: fmt.mime });
    const cleanFileName = buildCleanFileName(extracted.sections.basic.fields[0].value, fmt.ext);

    // Re-inspect the generated output to VERIFY targeted metadata is genuinely gone
    const verified = await extractMetadata(cleanedBlob, cleanFileName, {
      width: extracted.width,
      height: extracted.height
    });

    const failures = [];
    if ((options.removeAll || options.removeGps) && verified.flags.hasGps) {
      failures.push('GPS location data still detected');
    }
    if ((options.removeAll || options.removeCamera) && verified.flags.hasCamera) {
      failures.push('Camera information still detected');
    }
    if ((options.removeAll || options.removeDateTime) && verified.flags.hasDateTime) {
      failures.push('Date & time metadata still detected');
    }
    if ((options.removeAll || options.removeSoftware) && verified.flags.hasSoftware) {
      failures.push('Software metadata still detected');
    }
    if (options.removeAll && verified.flags.hasExifSettings) {
      failures.push('EXIF photography settings still detected');
    }

    return {
      verified: failures.length === 0,
      failures,
      cleanedBlob,
      cleanedBytes,
      cleanFileName,
      beforeSize: extracted.bytes.length,
      afterSize: cleanedBytes.length,
      bytesSaved: Math.max(0, extracted.bytes.length - cleanedBytes.length),
      beforeRemovableCount: extracted.flags.removableTagCount,
      afterRemovableCount: verified.flags.removableTagCount,
      verifiedReport: verified,
      lossless: fmt.lossless,
      format: fmt.format,
      mime: fmt.mime
    };
  }

  function buildCleanFileName(originalName, ext) {
    const base = (originalName || 'photo').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '_');
    return `${base}_no_exif.${ext}`;
  }

  // Expose testable API on window.PixnivoExif
  global.PixnivoExif = {
    extractMetadata,
    removeAndVerify,
    stripAllJpegMetadataLossless,
    stripSelectiveJpegMetadataLossless,
    stripPngMetadataLossless,
    stripWebpMetadataLossless,
    detectFormatFromBytes,
    formatBytes,
    MAX_FILE_SIZE_BYTES
  };

  // =========================================================================
  // UI CONTROLLER (DOM WIRING)
  // =========================================================================

  function initUI() {
    const dropZone = document.getElementById('exifDropZone');
    const fileInput = document.getElementById('exifFileInput');
    if (!dropZone || !fileInput) return;

    const browseBtn = document.getElementById('exifBrowseBtn');
    const workspace = document.getElementById('exifWorkspace');
    const loadingBox = document.getElementById('exifLoading');
    const errorBox = document.getElementById('exifError');
    const errorMsg = document.getElementById('exifErrorMsg');

    const previewImg = document.getElementById('exifPreviewImg');
    const previewFallback = document.getElementById('exifPreviewFallback');
    const summaryBadges = document.getElementById('exifSummaryBadges');
    const gpsAlert = document.getElementById('exifGpsAlert');
    const gpsAlertCoords = document.getElementById('exifGpsAlertCoords');
    const btnCopyGpsAlert = document.getElementById('btnCopyGpsAlert');

    const searchInput = document.getElementById('exifSearchInput');
    const btnCopyAll = document.getElementById('btnCopyAllMeta');
    const btnToggleAll = document.getElementById('btnToggleAllSections');
    const btnReset = document.getElementById('btnResetExif');
    const sectionsContainer = document.getElementById('exifSectionsContainer');

    // Remover controls
    const chkAll = document.getElementById('chkRemoveAll');
    const chkGps = document.getElementById('chkRemoveGps');
    const chkCamera = document.getElementById('chkRemoveCamera');
    const chkDate = document.getElementById('chkRemoveDateTime');
    const chkSoft = document.getElementById('chkRemoveSoftware');
    const chkOther = document.getElementById('chkRemoveOther');
    const selectiveChecks = [chkGps, chkCamera, chkDate, chkSoft, chkOther];
    const removerFormatNote = document.getElementById('exifRemoverFormatNote');
    const btnRemove = document.getElementById('btnRemoveMetadata');
    const cleanResultCard = document.getElementById('exifCleanResult');
    const cleanResultDetails = document.getElementById('exifCleanDetails');
    const btnDownloadClean = document.getElementById('btnDownloadClean');
    const btnInspectClean = document.getElementById('btnInspectClean');

    let currentState = null;
    let currentPreviewUrl = null;
    let currentCleanUrl = null;
    let lastCleanResult = null;
    let allExpanded = true;

    function showToast(msg) {
      let toast = document.getElementById('exifToast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'exifToast';
        toast.className = 'exif-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
      }
      toast.textContent = msg;
      toast.classList.add('visible');
      clearTimeout(toast._timer);
      toast._timer = setTimeout(() => toast.classList.remove('visible'), 2400);
    }

    async function copyText(text, label) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(label ? `Copied ${label}` : 'Copied to clipboard');
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast(label ? `Copied ${label}` : 'Copied to clipboard');
      }
    }

    function revokeUrls() {
      if (currentPreviewUrl) { URL.revokeObjectURL(currentPreviewUrl); currentPreviewUrl = null; }
      if (currentCleanUrl) { URL.revokeObjectURL(currentCleanUrl); currentCleanUrl = null; }
    }

    function showError(message) {
      errorMsg.textContent = message;
      errorBox.hidden = false;
      loadingBox.hidden = true;
    }

    function hideError() {
      errorBox.hidden = true;
    }

    function resetTool() {
      revokeUrls();
      currentState = null;
      lastCleanResult = null;
      fileInput.value = '';
      workspace.hidden = true;
      cleanResultCard.hidden = true;
      hideError();
      loadingBox.hidden = true;
      dropZone.hidden = false;
      if (searchInput) searchInput.value = '';
    }

    function loadImageDimensions(blobUrl) {
      return new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight, previewable: true });
        img.onerror = () => resolve({ width: null, height: null, previewable: false });
        img.src = blobUrl;
      });
    }

    async function handleFile(file) {
      if (!file) return;
      hideError();
      if (file.size === 0) {
        showError('This file is empty (0 bytes). Please choose a valid image file.');
        return;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        showError(`This file is ${formatBytes(file.size)}, which exceeds the 80 MB browser processing limit.`);
        return;
      }

      loadingBox.hidden = false;
      cleanResultCard.hidden = true;
      revokeUrls();

      try {
        currentPreviewUrl = URL.createObjectURL(file);
        const dims = await loadImageDimensions(currentPreviewUrl);
        const extracted = await extractMetadata(file, file.name, dims);
        currentState = { file, extracted, previewable: dims.previewable };

        renderWorkspace();
        loadingBox.hidden = true;
        dropZone.hidden = false;
        workspace.hidden = false;
        workspace.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) {
        revokeUrls();
        workspace.hidden = true;
        showError(err && err.message ? err.message : 'Unable to read this file. It may be unsupported or corrupted.');
      }
    }

    function renderWorkspace() {
      const { extracted, previewable } = currentState;
      const { formatInfo, sections, flags } = extracted;

      // Preview
      if (previewable && currentPreviewUrl) {
        previewImg.src = currentPreviewUrl;
        previewImg.alt = `Preview of ${sections.basic.fields[0].value}`;
        previewImg.hidden = false;
        previewFallback.hidden = true;
      } else {
        previewImg.hidden = true;
        previewFallback.hidden = false;
        previewFallback.textContent = `${formatInfo.format} preview is not natively rendered by this browser, but all embedded metadata was read locally below.`;
      }

      // Summary badges
      const badgeHtml = [];
      badgeHtml.push(`<span class="exif-pill exif-pill-neutral">${formatInfo.format}</span>`);
      badgeHtml.push(`<span class="exif-pill exif-pill-neutral">${formatBytes(extracted.bytes.length)}</span>`);
      if (extracted.width && extracted.height) {
        badgeHtml.push(`<span class="exif-pill exif-pill-neutral">${extracted.width} × ${extracted.height} px</span>`);
      }
      if (flags.hasGps) {
        badgeHtml.push(`<span class="exif-pill exif-pill-danger">GPS Location Found</span>`);
      } else {
        badgeHtml.push(`<span class="exif-pill exif-pill-safe">No GPS Found</span>`);
      }
      if (flags.hasAnyRemovable) {
        badgeHtml.push(`<span class="exif-pill exif-pill-warn">${flags.removableTagCount} Metadata Tag${flags.removableTagCount === 1 ? '' : 's'}</span>`);
      } else {
        badgeHtml.push(`<span class="exif-pill exif-pill-safe">No EXIF Metadata</span>`);
      }
      summaryBadges.innerHTML = badgeHtml.join('');

      // GPS privacy warning banner
      if (flags.hasGps && sections.gps.coordinates) {
        gpsAlert.hidden = false;
        gpsAlertCoords.textContent = sections.gps.coordinates;
      } else {
        gpsAlert.hidden = true;
      }

      // Configure Remover panel for format capabilities
      if (!formatInfo.canStrip) {
        btnRemove.disabled = true;
        chkAll.disabled = true;
        selectiveChecks.forEach(c => { c.disabled = true; });
        removerFormatNote.innerHTML = `<strong>${formatInfo.format} inspection mode:</strong> Viewing metadata is fully supported. In-browser lossless metadata stripping without format conversion is available for <strong>JPEG, PNG, and WebP</strong>.`;
      } else if (!formatInfo.selectiveStrip) {
        btnRemove.disabled = false;
        chkAll.disabled = false;
        chkAll.checked = true;
        selectiveChecks.forEach(c => { c.checked = true; c.disabled = true; });
        removerFormatNote.innerHTML = `<strong>Lossless ${formatInfo.format} stripping:</strong> Removes metadata chunks directly without re-encoding pixels, preserving transparency and animation where present.`;
      } else {
        btnRemove.disabled = false;
        chkAll.disabled = false;
        chkAll.checked = true;
        selectiveChecks.forEach(c => { c.checked = true; c.disabled = false; });
        removerFormatNote.innerHTML = `<strong>Lossless JPEG stripping:</strong> Modifies or removes metadata segments directly without re-encoding image pixels—100% original visual quality preserved.`;
      }

      renderSections('');
    }

    function escapeHtml(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function renderSections(filterQuery) {
      if (!currentState) return;
      const q = (filterQuery || '').trim().toLowerCase();
      const { sections, rawTags } = currentState.extracted;
      const ordered = [sections.basic, sections.camera, sections.settings, sections.datetime, sections.gps];

      const htmlParts = [];
      let totalMatches = 0;

      for (const sec of ordered) {
        const filteredFields = sec.fields.filter(f => {
          if (!q) return true;
          return f.key.toLowerCase().includes(q) || (f.value && String(f.value).toLowerCase().includes(q));
        });
        if (q && filteredFields.length === 0) continue;
        totalMatches += filteredFields.length;

        const populatedCount = sec.fields.filter(f => f.value !== null && f.value !== 'No GPS location data found').length;
        const rows = filteredFields.map(f => {
          const isMissing = f.value === null;
          const displayVal = isMissing ? 'Not available' : f.value;
          const copyBtn = isMissing
            ? ''
            : `<button type="button" class="exif-copy-btn" data-copy-val="${escapeHtml(displayVal)}" data-copy-label="${escapeHtml(f.key)}" title="Copy ${escapeHtml(f.key)}" aria-label="Copy ${escapeHtml(f.key)}">Copy</button>`;
          return `
            <div class="exif-row">
              <div class="exif-key">${escapeHtml(f.key)}</div>
              <div class="exif-val${isMissing ? ' is-missing' : ''}">
                <span>${escapeHtml(displayVal)}</span>
                ${copyBtn}
              </div>
            </div>`;
        }).join('');

        const gpsNotice = sec.id === 'gps'
          ? `<p class="exif-gps-note"><strong>Privacy notice:</strong> GPS coordinates embedded in photos can pinpoint the exact home, office, or street where a picture was taken. Always check and strip GPS data before posting images publicly.</p>`
          : '';

        htmlParts.push(`
          <details class="exif-card" ${allExpanded ? 'open' : ''}>
            <summary class="exif-card-head">
              <span class="exif-card-title">${escapeHtml(sec.title)}</span>
              <span class="exif-card-count">${populatedCount} / ${sec.fields.length} present</span>
            </summary>
            <div class="exif-card-body">
              ${gpsNotice}
              ${rows}
            </div>
          </details>`);
      }

      // Raw / All Detected Tags collapsible section
      const filteredRaw = rawTags.filter(t => !q || t.key.toLowerCase().includes(q) || t.value.toLowerCase().includes(q));
      if (rawTags.length > 0 && (!q || filteredRaw.length > 0)) {
        totalMatches += filteredRaw.length;
        const rawRows = filteredRaw.map(t => `
          <div class="exif-row">
            <div class="exif-key">${escapeHtml(t.key)}</div>
            <div class="exif-val">
              <span>${escapeHtml(t.value)}</span>
              <button type="button" class="exif-copy-btn" data-copy-val="${escapeHtml(t.value)}" data-copy-label="${escapeHtml(t.key)}">Copy</button>
            </div>
          </div>`).join('');
        htmlParts.push(`
          <details class="exif-card" ${q ? 'open' : ''}>
            <summary class="exif-card-head">
              <span class="exif-card-title">All Detected Raw Metadata Tags (EXIF / IPTC / XMP)</span>
              <span class="exif-card-count">${filteredRaw.length} tags</span>
            </summary>
            <div class="exif-card-body">${rawRows}</div>
          </details>`);
      }

      if (q && totalMatches === 0) {
        sectionsContainer.innerHTML = `<div class="exif-empty-search">No metadata fields matched "<strong>${escapeHtml(q)}</strong>".</div>`;
      } else {
        sectionsContainer.innerHTML = htmlParts.join('');
      }
    }

    // Event bindings
    browseBtn?.addEventListener('click', e => {
      e.stopPropagation();
      fileInput.click();
    });

    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });

    fileInput.addEventListener('change', e => {
      if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
    });

    ['dragenter', 'dragover'].forEach(evt => {
      dropZone.addEventListener(evt, e => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(evt => {
      dropZone.addEventListener(evt, e => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('is-dragover');
      });
    });
    dropZone.addEventListener('drop', e => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f);
    });

    // Individual copy buttons (event delegation)
    sectionsContainer.addEventListener('click', e => {
      const btn = e.target.closest('.exif-copy-btn');
      if (!btn) return;
      copyText(btn.getAttribute('data-copy-val') || '', btn.getAttribute('data-copy-label') || 'value');
    });

    btnCopyGpsAlert?.addEventListener('click', () => {
      if (currentState && currentState.extracted.sections.gps.coordinates) {
        copyText(currentState.extracted.sections.gps.coordinates, 'GPS coordinates');
      }
    });

    searchInput?.addEventListener('input', e => renderSections(e.target.value));

    btnCopyAll?.addEventListener('click', () => {
      if (!currentState) return;
      const { sections } = currentState.extracted;
      const lines = [];
      for (const sec of [sections.basic, sections.camera, sections.settings, sections.datetime, sections.gps]) {
        lines.push(`=== ${sec.title} ===`);
        for (const f of sec.fields) {
          lines.push(`${f.key}: ${f.value === null ? 'Not available' : f.value}`);
        }
        lines.push('');
      }
      copyText(lines.join('\n').trim(), 'all metadata');
    });

    btnToggleAll?.addEventListener('click', () => {
      allExpanded = !allExpanded;
      sectionsContainer.querySelectorAll('details.exif-card').forEach(d => { d.open = allExpanded; });
      btnToggleAll.textContent = allExpanded ? 'Collapse All' : 'Expand All';
    });

    btnReset?.addEventListener('click', resetTool);

    // Checkbox sync: Remove All <-> selective checkboxes
    chkAll?.addEventListener('change', () => {
      if (!currentState || !currentState.extracted.formatInfo.selectiveStrip) return;
      selectiveChecks.forEach(c => { c.checked = chkAll.checked; });
    });
    selectiveChecks.forEach(c => {
      c.addEventListener('change', () => {
        chkAll.checked = selectiveChecks.every(x => x.checked);
      });
    });

    // Execute metadata removal + verification
    btnRemove?.addEventListener('click', async () => {
      if (!currentState) return;
      const options = {
        removeAll: chkAll.checked,
        removeGps: chkGps.checked,
        removeCamera: chkCamera.checked,
        removeDateTime: chkDate.checked,
        removeSoftware: chkSoft.checked,
        removeOther: chkOther.checked
      };
      if (!options.removeAll && !options.removeGps && !options.removeCamera && !options.removeDateTime && !options.removeSoftware && !options.removeOther) {
        showToast('Select at least one metadata category to remove.');
        return;
      }

      btnRemove.disabled = true;
      btnRemove.textContent = 'Removing & Verifying…';
      try {
        const res = await removeAndVerify(currentState.extracted, options);
        lastCleanResult = res;
        if (currentCleanUrl) URL.revokeObjectURL(currentCleanUrl);
        currentCleanUrl = URL.createObjectURL(res.cleanedBlob);

        if (res.verified) {
          cleanResultCard.classList.remove('is-warning');
          cleanResultDetails.innerHTML = `
            <div class="exif-verify-badge">Verified Clean — Re-inspected after removal</div>
            <p class="exif-clean-meta">
              <strong>Output:</strong> ${escapeHtml(res.cleanFileName)} &middot;
              <strong>Format:</strong> ${escapeHtml(res.format)} (lossless, no re-encoding) &middot;
              <strong>Size:</strong> ${formatBytes(res.afterSize)} (${res.bytesSaved > 0 ? formatBytes(res.bytesSaved) + ' metadata removed' : 'unchanged'})
              ${currentState.extracted.width ? ` &middot; <strong>Dimensions:</strong> ${currentState.extracted.width} × ${currentState.extracted.height} px` : ''}
            </p>
            <p class="exif-clean-sub">Your original file on your device was not modified. Remaining removable tags: <strong>${res.afterRemovableCount}</strong> (was ${res.beforeRemovableCount}).</p>`;
        } else {
          cleanResultCard.classList.add('is-warning');
          cleanResultDetails.innerHTML = `
            <div class="exif-verify-badge is-warn">Verification Warning</div>
            <p class="exif-clean-meta">Some targeted metadata could not be verified as removed: ${escapeHtml(res.failures.join('; '))}.</p>`;
        }
        cleanResultCard.hidden = false;
      } catch (err) {
        showError(err && err.message ? err.message : 'Metadata removal failed.');
      } finally {
        btnRemove.disabled = false;
        btnRemove.textContent = 'Remove Selected Metadata';
      }
    });

    btnDownloadClean?.addEventListener('click', () => {
      if (!lastCleanResult || !currentCleanUrl) return;
      const a = document.createElement('a');
      a.href = currentCleanUrl;
      a.download = lastCleanResult.cleanFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast(`Downloaded ${lastCleanResult.cleanFileName}`);
    });

    btnInspectClean?.addEventListener('click', () => {
      if (!lastCleanResult) return;
      const cleanFile = new File([lastCleanResult.cleanedBlob], lastCleanResult.cleanFileName, { type: lastCleanResult.mime });
      handleFile(cleanFile);
      showToast('Re-opened cleaned file for full inspection');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }
})(window);
