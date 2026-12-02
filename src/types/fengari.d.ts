declare module 'fengari' {
  export type LuaState = unknown;

  export const lua: {
    readonly LUA_OK: number;
    lua_close(state: LuaState): void;
    lua_pcall(state: LuaState, argumentCount: number, resultCount: number, errorFunction: number): number;
    lua_getglobal(state: LuaState, name: Uint8Array): number;
    lua_pushlstring(state: LuaState, value: Uint8Array, length: number): unknown;
    lua_pushnumber(state: LuaState, value: number): void;
    lua_pushboolean(state: LuaState, value: number): void;
    lua_settop(state: LuaState, index: number): void;
    lua_tostring(state: LuaState, index: number): Uint8Array | null;
    lua_tolstring(state: LuaState, index: number): Uint8Array | null;
    lua_isnil(state: LuaState, index: number): boolean;
    lua_tonumber(state: LuaState, index: number): number;
  };

  export const lauxlib: {
    luaL_newstate(): LuaState | null;
    luaL_loadbuffer(state: LuaState, buffer: Uint8Array, length: number, name: Uint8Array): number;
  };

  export const lualib: {
    luaL_openlibs(state: LuaState): void;
  };

  export function to_jsstring(value: Uint8Array): string;
  export function to_luastring(value: string): Uint8Array;
}
