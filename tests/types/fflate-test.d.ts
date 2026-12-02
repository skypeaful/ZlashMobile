declare module 'fflate' {
  export function unzlibSync(data: Uint8Array): Uint8Array;
  export function zlibSync(data: Uint8Array): Uint8Array;
}
interface ImportMetaEnv { readonly BASE_URL: string; readonly MODE: string; }
interface ImportMeta { readonly env: ImportMetaEnv; }
