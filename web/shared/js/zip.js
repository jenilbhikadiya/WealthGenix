/* ==========================================================================
   NJ WealthGenix — ZIP reader (no dependencies)
   Opens a .zip inside the browser with the built-in DecompressionStream, so
   statements packed in an archive are never uploaded either. Handles stored
   and deflated entries, skips folders and OS junk (__MACOSX, .DS_Store), opens
   one level of nested zips, and refuses encrypted archives or zip bombs.
   ========================================================================== */
(function (root) {
  "use strict";
  const LIMITS = { files: 60, bytes: 150 * 1024 * 1024, depth: 2 };

  class ZipError extends Error { constructor(code) { super(code); this.name = "ZipError"; this.code = code; } }

  const isZip = buf => { const b = new Uint8Array(buf, 0, Math.min(4, buf.byteLength)); return b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6); };
  const ext = n => (/\.([a-z0-9]+)$/i.exec(n) || [0, ""])[1].toLowerCase();
  const junk = n => /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)|(^|\/)\._/i.test(n);

  async function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") throw new ZipError("unsupported-browser");
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  const decodeName = bytes => new TextDecoder("utf-8").decode(bytes);

  // List entries from the central directory (the only reliable index).
  function directory(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new ZipError("corrupt");
    const count = v.getUint16(eocd + 10, true);
    let p = v.getUint32(eocd + 16, true);
    if (count === 0xffff || p === 0xffffffff) throw new ZipError("zip64");
    const out = [];
    for (let i = 0; i < count; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new ZipError("corrupt");
      const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true);
      const csize = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true);
      const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      const name = decodeName(u8.subarray(p + 46, p + 46 + nlen));
      out.push({ name, method, csize, size, local, encrypted: !!(flags & 1) });
      p += 46 + nlen + xlen + clen;
    }
    return out;
  }

  async function entryData(buf, e) {
    const v = new DataView(buf);
    if (v.getUint32(e.local, true) !== 0x04034b50) throw new ZipError("corrupt");
    const start = e.local + 30 + v.getUint16(e.local + 26, true) + v.getUint16(e.local + 28, true);
    const raw = new Uint8Array(buf, start, e.csize);
    if (e.method === 0) return raw.slice();
    if (e.method === 8) return inflate(raw);
    throw new ZipError("method");
  }

  /**
   * Unpack a zip. Returns { files: [{ name, ext, data: ArrayBuffer }], skipped: [{ name, reason }] }.
   * `want(ext)` decides which files to extract; the rest are listed as skipped ("format").
   */
  async function unpack(buf, want, depth = 1, prefix = "", acc = { files: [], skipped: [], bytes: 0 }) {
    const list = directory(buf);
    if (list.length && list.every(e => e.encrypted)) throw new ZipError("encrypted");
    for (const e of list) {
      const name = prefix + e.name;
      if (e.name.endsWith("/") || junk(e.name)) continue;
      const x = ext(e.name);
      if (e.encrypted) { acc.skipped.push({ name, reason: "encrypted" }); continue; }
      if (x !== "zip" && !want(x)) { acc.skipped.push({ name, reason: "format" }); continue; }
      if (acc.files.length >= LIMITS.files) { acc.skipped.push({ name, reason: "too-many" }); continue; }
      if (acc.bytes + e.size > LIMITS.bytes) { acc.skipped.push({ name, reason: "too-big" }); continue; }
      let data;
      try { data = await entryData(buf, e); } catch (err) { acc.skipped.push({ name, reason: err.code || "corrupt" }); continue; }
      acc.bytes += data.byteLength;
      const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      if (x === "zip") {
        if (depth >= LIMITS.depth) { acc.skipped.push({ name, reason: "nested" }); continue; }
        try { await unpack(ab, want, depth + 1, name + "/", acc); } catch (err) { acc.skipped.push({ name, reason: err.code || "corrupt" }); }
        continue;
      }
      acc.files.push({ name, ext: x, data: ab });
    }
    return acc;
  }

  root.XRayZip = { unpack, isZip, ext, ZipError };
})(window);
