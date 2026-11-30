// Мінімальний ZIP без стиснення (method 0) без залежностей. Файли віддаємо потоком по одному — пам'ять не росте.
const enc = new TextEncoder();

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

export type ZipEntry = { name: string; data: () => Promise<Uint8Array | null> | Uint8Array | null };

/** Безпечне ім'я файлу в архіві: без шляхів, керуючих символів і .. */
export function safeName(s: string, fallback = "file"): string {
  const x = s.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^\.+/, "").trim().slice(0, 120);
  return x || fallback;
}

export function zipStream(entries: ZipEntry[]): ReadableStream<Uint8Array> {
  let i = 0, offset = 0;
  const central: Uint8Array[] = [];
  const { time, date } = dosDateTime(new Date());

  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      if (i < entries.length) {
        const e = entries[i++];
        let data: Uint8Array | null = null;
        try { data = await e.data(); } catch { data = null; }
        if (!data) return; // пропускаємо недоступний файл
        const name = enc.encode(e.name);
        const crc = crc32(data);
        const size = data.length;
        const lh = new DataView(new ArrayBuffer(30));
        lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); // UTF-8 імена
        lh.setUint16(8, 0, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
        lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
        lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
        const cd = new DataView(new ArrayBuffer(46));
        cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
        cd.setUint16(10, 0, true); cd.setUint16(12, time, true); cd.setUint16(14, date, true);
        cd.setUint32(16, crc, true); cd.setUint32(20, size, true); cd.setUint32(24, size, true);
        cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
        const cdBytes = new Uint8Array(46 + name.length);
        cdBytes.set(new Uint8Array(cd.buffer), 0); cdBytes.set(name, 46);
        central.push(cdBytes);
        ctrl.enqueue(new Uint8Array(lh.buffer)); ctrl.enqueue(name); ctrl.enqueue(data);
        offset += 30 + name.length + size;
        return;
      }
      const cdSize = central.reduce((s, b) => s + b.length, 0);
      for (const b of central) ctrl.enqueue(b);
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true); end.setUint16(8, central.length, true); end.setUint16(10, central.length, true);
      end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
      ctrl.enqueue(new Uint8Array(end.buffer));
      ctrl.close();
    },
  });
}
