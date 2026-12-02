declare module 'lzma1' {
  export interface CompressionOptions {
    level?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
    dictSize?: number;
    lc?: number;
    lp?: number;
    pb?: number;
    mode?: 'fast' | 'normal';
    niceLen?: number;
    matchFinder?: 'hc4' | 'bt4';
    depth?: number;
    endMarker?: boolean;
  }

  export interface RawLzma1Options {
    lc: number;
    lp: number;
    pb: number;
    dictSize: number;
    uncompressedSize?: number;
    memoryLimitKb?: number;
    maxOutputLength?: number;
  }

  export function compress(data: ArrayBuffer | ArrayBufferView, mode?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | CompressionOptions): Uint8Array;
  export function decompressRawLzma1(data: ArrayBuffer | ArrayBufferView, options: RawLzma1Options): Uint8Array;
}
