import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0;
    const c = hasC ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += alphabet[(n >>> 18) & 63] + alphabet[(n >>> 12) & 63]
      + (hasB ? alphabet[(n >>> 6) & 63] : '=')
      + (hasC ? alphabet[n & 63] : '=');
  }
  return out;
}

function safeFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  return (cleaned || 'edited.swf').toLowerCase().endsWith('.swf') ? (cleaned || 'edited.swf') : `${cleaned || 'edited'}.swf`;
}

export async function saveSWFBytes(bytes: Uint8Array, fileName: string): Promise<string> {
  const name = safeFileName(fileName);
  if (Capacitor.isNativePlatform()) {
    const result = await Filesystem.writeFile({
      path: `Zlash/${name}`,
      directory: Directory.Documents,
      data: bytesToBase64(bytes),
      recursive: true,
    });
    try {
      await Share.share({ title: name, text: 'SWF edited with Zlash Mobile', url: result.uri, dialogTitle: 'Export edited SWF' });
    } catch {
      // The file was already written; users can find it in Documents/Zlash.
    }
    return `Saved to Documents/Zlash/${name}`;
  }

  const blob = new Blob([bytes as BlobPart], { type: 'application/x-shockwave-flash' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return `Downloaded ${name}`;
}
