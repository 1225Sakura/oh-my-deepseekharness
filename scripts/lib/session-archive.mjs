// scripts/lib/session-archive.mjs
// Phase 3 read-only helpers for local DSH v4 session archives. No network, no writes, no content logging.
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

export const SESSION_FILE_RE = /^session\.v4\.jsonl(\.zstd)?$/
const ZSTD_MAGIC = 0xfd2fb528

/** Known host/test temp locations (normalized path); used only to exclude synthetic test corpora by default. */
export function isTempSessionPath(file) {
  const p = String(file ?? '').replace(/\\/g, '/').toLowerCase()
  return p.includes('/appdata/local/temp/') || p.includes('-appdata-local-temp-') || p.includes('/tmp/') || p.includes('/var/folders/')
}

/** Recursively list v4 session archives under root. Missing root is an empty corpus (no throw). Paths stay local. */
export function listSessionArchives(root) {
  const out = []
  const walk = (dir) => {
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (SESSION_FILE_RE.test(e.name)) {
        try { const st = statSync(p); out.push({ path: p, size: st.size, mtimeMs: st.mtimeMs }) } catch { /* 读不到该文件：跳过，不阻断其余 */ }
      }
    }
  }
  walk(root)
  out.sort((a, b) => a.path.localeCompare(b.path))
  return out
}

/** Structural frame scan（对齐宿主 dsh-session-persistence-jsonl/src/zstd.ts scanZstdFrames，不按压缩载荷里的魔数字节切）。
 * 只依赖帧头/块头长度即可找到完整帧；EOF 落在最后一帧内时返回 tornStart，调用方保留此前完整帧并单独计数。
 * 完整结构非法（非魔数/保留位/保留块类型）抛错。 */
export function scanZstdFrames(buffer) {
  const frames = []
  let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) return { frames, tornStart: start }
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error('corrupt Zstandard session log: invalid frame magic at byte ' + offset)
    offset += 4
    if (offset === buffer.length) return { frames, tornStart: start }
    const descriptor = buffer.readUInt8(offset); offset += 1
    if ((descriptor & 0x18) !== 0) throw new Error('corrupt Zstandard session log: reserved frame-header bit at byte ' + (offset - 1))
    const contentSizeFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictionaryFlag = descriptor & 0x03
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes
    if (buffer.length - offset < remainingHeaderBytes) return { frames, tornStart: start }
    offset += remainingHeaderBytes
    for (;;) {
      if (buffer.length - offset < 3) return { frames, tornStart: start }
      const blockHeader = buffer.readUIntLE(offset, 3); offset += 3
      const lastBlock = (blockHeader & 1) !== 0
      const blockType = (blockHeader >>> 1) & 0x03
      const blockSize = blockHeader >>> 3
      if (blockType === 0x03) throw new Error('corrupt Zstandard session log: reserved block type at byte ' + (offset - 3))
      const payloadBytes = blockType === 0x01 ? 1 : blockSize
      if (buffer.length - offset < payloadBytes) return { frames, tornStart: start }
      offset += payloadBytes
      if (lastBlock) break
    }
    if (checksum) {
      if (buffer.length - offset < 4) return { frames, tornStart: start }
      offset += 4
    }
    frames.push({ start, end: offset })
  }
  return { frames }
}

/** Decode plain JSONL or structurally complete zstd frames. A torn final frame is ignored (never fails earlier good frames).
 * @param {Buffer} buf - archive bytes
 * @param {{zstd?: boolean | null}} [opts] - force compression by file suffix when known; null auto-detects leading magic
 * @returns {{text:string, frames:number, tornStart:number|undefined}} */
export function decodeSessionBufferDetailed(buf, { zstd = null } = {}) {
  const looksZstd = buf.length >= 4 && buf.readUInt32LE(0) === ZSTD_MAGIC
  if (zstd === true || (zstd === null && looksZstd)) {
    const { frames, tornStart } = scanZstdFrames(buf)
    const parts = frames.map(({ start, end }) => zstdDecompressSync(buf.subarray(start, end)))
    return { text: Buffer.concat(parts).toString('utf8'), frames: frames.length, tornStart }
  }
  return { text: buf.toString('utf8'), frames: 0, tornStart: undefined }
}

export function decodeSessionBuffer(buf, opts) { return decodeSessionBufferDetailed(buf, opts).text }

/** Iterate valid JSON records without surfacing raw lines/content. Bad lines are counted, not printed. */
export function scanJsonLines(raw, onRecord) {
  let parsed = 0, invalid = 0
  for (const line of String(raw ?? '').split('\n')) {
    if (!line) continue
    let rec
    try { rec = JSON.parse(line) } catch { invalid++; continue }
    parsed++
    onRecord(rec)
  }
  return { parsed, invalid }
}
