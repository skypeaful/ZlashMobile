declare module '*.css';
declare interface ImportMetaEnv { readonly DEV?: boolean; readonly PROD?: boolean; readonly MODE?: string; }
declare interface ImportMeta { readonly env: ImportMetaEnv; }
declare module '@capacitor/core' { export const Capacitor: { isNativePlatform(): boolean }; }
declare module '@capacitor/filesystem' {
  export const Directory: { Documents: string };
  export const Filesystem: { writeFile(options: { path: string; directory: string; data: string; recursive?: boolean }): Promise<{ uri: string }> };
}
declare module '@capacitor/share' {
  export const Share: { share(options: { title?: string; text?: string; url?: string; dialogTitle?: string }): Promise<void> };
}
