import { lua, lauxlib, lualib, to_jsstring, to_luastring } from 'fengari';

export interface LuaCompileResult {
  bytes: Uint8Array;
  assembly: string;
  messages: string[];
}

export interface LuaResultText {
  text: string;
  messages: string[];
}

const LUA_COMPAT = String.raw`
arg = arg or {}
arg[0] = nil
if not table.getn then table.getn = function(t) return #t end end
if not unpack then unpack = table.unpack end
if not loadstring then loadstring = load end

-- Lua 5.1 getfenv/setfenv compatibility for the Zlash namespace loader.
function getfenv(f)
  if f == nil then f = 2 end
  local fn
  if type(f) == "number" then
    local info = debug.getinfo(f + 1, "f")
    fn = info and info.func
  else
    fn = f
  end
  if not fn then return _G end
  local i = 1
  while true do
    local name, value = debug.getupvalue(fn, i)
    if not name then break end
    if name == "_ENV" then return value end
    i = i + 1
  end
  return _G
end
function setfenv(f, env)
  local fn
  if type(f) == "number" then
    local info = debug.getinfo(f + 1, "f")
    fn = info and info.func
  else
    fn = f
  end
  if not fn then return f end
  local i = 1
  while true do
    local name = debug.getupvalue(fn, i)
    if not name then break end
    if name == "_ENV" then debug.setupvalue(fn, i, env); break end
    i = i + 1
  end
  return f
end

function swfToChar(v)
  return string.char((math.floor(tonumber(v) or 0) % 256))
end
function swfToShort(v)
  local n = math.floor(tonumber(v) or 0) % 65536
  return string.char(n % 256, math.floor(n / 256))
end
function swfToInt(v)
  local n = math.floor(tonumber(v) or 0) % 4294967296
  return string.pack("<I4", n)
end
function swfToFloat(v) return string.pack("<f", tonumber(v) or 0) end
function swfToDouble(v) return string.pack("<d", tonumber(v) or 0) end
function swfGetInt(s) return (string.unpack("<i4", s)) end
function swfGetFloat(s) return (string.unpack("<f", s)) end
function swfGetDouble(s) return (string.unpack("<d", s)) end
function swfGetPreload(flags)
  local map = {
    {"this", 1}, {"arguments", 4}, {"super", 16},
    {"_root", 64}, {"_parent", 128}, {"_global", 256}
  }
  local out, reg = {}, 1
  flags = tonumber(flags) or 0
  for _, entry in ipairs(map) do
    local bit = entry[2]
    if math.floor(flags / bit) % 2 == 1 then
      table.insert(out, "r:" .. reg .. "='" .. entry[1] .. "'")
      reg = reg + 1
    end
  end
  return table.concat(out, " ")
end

zlash_messages = {}
zlash_vfs = {}
function zlash_log(msg) table.insert(zlash_messages, tostring(msg)) end
function print(...)
  local parts = {}
  for i = 1, select("#", ...) do parts[i] = tostring(select(i, ...)) end
  zlash_log(table.concat(parts, "\t"))
end
function zlash_set_module(name, source) zlash_vfs[tostring(name)] = tostring(source) end
function zlash_get_logs() return table.concat(zlash_messages, "\n") end
function zlash_begin() zlash_messages = {} end

local function zlash_io_for_env()
  local ioenv = {}
  local function get_virtual(name)
    return zlash_vfs[tostring(name)] or zlash_vfs[string.gsub(tostring(name), "^.*[/\\\\]", "")]
  end
  local function make_handle(content)
    local pos = 1
    return {
      read = function(_, fmt)
        if fmt == "*l" or fmt == "l" then
          if pos > #content then return nil end
          local e = string.find(content, "\n", pos, true)
          local line = string.sub(content, pos, (e or (#content + 1)) - 1)
          pos = e and (e + 1) or (#content + 1)
          return string.gsub(line, "\r$", "")
        elseif type(fmt) == "number" then
          if pos > #content then return nil end
          local out = string.sub(content, pos, pos + fmt - 1)
          pos = pos + #out
          return out
        end
        if pos > #content then return nil end
        local out = string.sub(content, pos)
        pos = #content + 1
        return out
      end,
      close = function() return true end,
      lines = function(self)
        return function() return self:read("*l") end
      end,
    }
  end
  ioenv.open = function(name, mode)
    if mode and not string.find(mode, "r", 1, true) then return nil, "mobile VFS is read-only" end
    local content = get_virtual(name)
    if content == nil then return nil, "file not found in mobile VFS: " .. tostring(name) end
    return make_handle(content)
  end
  ioenv.stderr = { write = function(_, ...) for i = 1, select("#", ...) do zlash_log(select(i, ...)) end; return true end }
  ioenv.stdout = { write = function() return true end }
  ioenv.stdin = make_handle("")
  ioenv.read = function() return nil end
  ioenv.write = function(...) for i = 1, select("#", ...) do zlash_log(select(i, ...)) end; return true end
  return ioenv
end

local function zlash_make_env()
  local env = {}
  for k, v in pairs(_G) do env[k] = v end
  env.arg = {}
  env.io = zlash_io_for_env()
  env.loadfile = function(name, mode)
    local key = tostring(name)
    local source = zlash_vfs[key] or zlash_vfs[string.gsub(key, "^.*[/\\\\]", "")]
    if source == nil then return nil, "file not found in mobile Lua assets: " .. key end
    return load(source, "@" .. key, mode or "t", env)
  end
  env.dofile = function(name)
    local chunk, err = env.loadfile(name)
    if not chunk then error(err) end
    return chunk()
  end
  return env
end

zlash_flac_source = nil
zlash_deflac_source = nil
zlash_flac_env = nil
zlash_deflac_env = nil
function zlash_load_flac(source)
  zlash_flac_source = source
  local env = zlash_make_env()
  -- The desktop launcher supplies arg[0], which switches the compiler to file IO.
  -- Keep the mobile compiler explicitly in buffer mode for every isolated instance.
  env.arg = {}
  env.arg[0] = nil
  env.standalone = nil
  local chunk, err = load(source, "@flac.lua", "t", env)
  if not chunk then error(err) end
  local ok, result = pcall(chunk)
  if not ok then error(result) end
  if type(env.flac) ~= "table" or type(env.flac.flac) ~= "function" then
    error("flac.lua did not create the expected flac.flac compiler function")
  end
  zlash_flac_env = env
  -- Keep the outer module table exactly as Zlash's loadmodule() did: flac.flac is
  -- the namespace table and flac.flac.flac is the ActionScript compiler function.
  flac = env
end
function zlash_load_deflac(source)
  zlash_deflac_source = source
  local env = zlash_make_env()
  env.arg = {}
  env.arg[0] = nil
  env.standalone = nil
  env.debug = nil
  local chunk, err = load(source, "@deflac.lua", "t", env)
  if not chunk then error(err) end
  local ok, result = pcall(chunk)
  if not ok then error(result) end
  if type(env.deflac) ~= "function" then error("deflac.lua did not define deflac()") end
  zlash_deflac_env = env
end

function zlash_disassemble(code)
  local parsed = ActionsDesa(code)
  local rows = ActionsPrint(parsed)
  return table.concat(rows, "\n")
end
function zlash_assemble(source, optimize)
  zlash_begin()
  local chunks = ActionsAssemble(source, optimize and 1 or nil)
  if not chunks then return nil, zlash_get_logs() end
  local bytes = table.concat(chunks)
  if #bytes == 0 or string.byte(bytes, -1) ~= 0 then bytes = bytes .. "\000" end
  return bytes, zlash_get_logs()
end
function zlash_compile_as(source, targetVersion, optimize)
  zlash_begin()
  if not zlash_flac_source then return nil, "", "The original flac.lua module did not load." end
  -- Reload FLAC into a clean Lua namespace for every compile: the original CLI compiler
  -- keeps a large amount of parser/label/register state in globals between runs.
  zlash_load_flac(zlash_flac_source)
  if type(flac) ~= "table" or type(flac.flac) ~= "table" or type(flac.flac.flac) ~= "function" then
    return nil, "", "FLAC namespace initialization failed: expected flac.flac.flac()."
  end
  flac.flac.version = tonumber(targetVersion) or 6
  flac.flac.gBuffer = source
  local rows = flac.flac.flac()
  if not rows or flac.flac.hasError then return nil, "", zlash_get_logs() end
  local assembly = table.concat(rows, "\n")
  local chunks = ActionsAssemble(assembly, optimize and 1 or nil)
  if not chunks then return nil, assembly, zlash_get_logs() end
  local bytes = table.concat(chunks)
  if #bytes == 0 or string.byte(bytes, -1) ~= 0 then bytes = bytes .. "\000" end
  return bytes, assembly, zlash_get_logs()
end
function zlash_decompile_as(code)
  zlash_begin()
  if not zlash_deflac_source then return nil, "The original deflac.lua module did not load." end
  -- A fresh environment prevents stack, label and output buffers from leaking between runs.
  zlash_load_deflac(zlash_deflac_source)
  if type(zlash_deflac_env.deflac) ~= "function" then
    return nil, "DeFLAC namespace initialization failed: expected deflac()."
  end
  local parsed = ActionsDesa(code)
  local rows = zlash_deflac_env.deflac(parsed)
  if not rows then return nil, zlash_get_logs() end
  return table.concat(rows, "\n"), zlash_get_logs()
end
`

export class ZlashLuaRuntime {
  private readonly L: any;
  private initialized = false;
  private disposed = false;

  constructor() {
    this.L = lauxlib.luaL_newstate();
    if (!this.L) throw new Error('Unable to create the Lua VM.');
    lualib.luaL_openlibs(this.L);
  }

  async initialize(basePath = `${import.meta.env.BASE_URL}lua/`): Promise<void> {
    if (this.initialized) return;
    if (this.disposed) throw new Error('Lua runtime has already been disposed.');
    this.execChunk(LUA_COMPAT, 'zlash-compat.lua');

    const [actions, flac, deflac, basic] = await Promise.all([
      this.fetchText(`${basePath}actions.lua`),
      this.fetchText(`${basePath}flac.lua`),
      this.fetchText(`${basePath}deflac.lua`),
      this.fetchText(`${basePath}basic.lua`),
    ]);

    this.execChunk(actions, 'actions.lua');
    this.call('zlash_set_module', ['basic.lua', basic], 0, true);
    this.call('zlash_load_flac', [flac], 0, true);
    this.call('zlash_load_deflac', [deflac], 0, true);
    this.initialized = true;
  }

  private async fetchText(path: string): Promise<string> {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Cannot load ${path} (${response.status}).`);
    return response.text();
  }

  private execChunk(source: string, name: string): void {
    const bytes = to_luastring(source);
    const loaded = lauxlib.luaL_loadbuffer(this.L, bytes, bytes.length, to_luastring(name));
    if (loaded !== lua.LUA_OK) throw new Error(this.readLuaError());
    const status = lua.lua_pcall(this.L, 0, 0, 0);
    if (status !== lua.LUA_OK) throw new Error(this.readLuaError());
  }

  private readLuaError(): string {
    const raw = lua.lua_tostring(this.L, -1);
    const message = raw ? to_jsstring(raw) : 'Unknown Lua VM error.';
    lua.lua_settop(this.L, 0);
    return message;
  }

  private pushBinary(bytes: Uint8Array): void {
    lua.lua_pushlstring(this.L, bytes, bytes.length);
  }

  private pushText(text: string): void {
    const bytes = to_luastring(text);
    lua.lua_pushlstring(this.L, bytes, bytes.length);
  }

  private call(
    name: string,
    args: Array<string | Uint8Array | number | boolean>,
    results: number,
    allowDuringInitialization = false,
  ): unknown[] {
    if (!this.initialized && !allowDuringInitialization) throw new Error('Lua runtime is not initialized.');
    lua.lua_settop(this.L, 0);
    lua.lua_getglobal(this.L, to_luastring(name));
    for (const value of args) {
      if (value instanceof Uint8Array) this.pushBinary(value);
      else if (typeof value === 'string') this.pushText(value);
      else if (typeof value === 'number') lua.lua_pushnumber(this.L, value);
      else lua.lua_pushboolean(this.L, value ? 1 : 0);
    }
    const status = lua.lua_pcall(this.L, args.length, results, 0);
    if (status !== lua.LUA_OK) throw new Error(this.readLuaError());
    const out: unknown[] = [];
    const first = -results;
    for (let i = 0; i < results; i++) {
      const index = first + i;
      if (lua.lua_isnil(this.L, index)) out.push(null);
      else {
        const raw = lua.lua_tolstring(this.L, index);
        out.push(raw ? raw : lua.lua_tonumber(this.L, index));
      }
    }
    return out;
  }

  private luaString(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (value instanceof Uint8Array) return to_jsstring(value);
    return String(value);
  }

  private luaBytes(value: unknown): Uint8Array {
    if (value === null || value === undefined) return new Uint8Array(0);
    if (value instanceof Uint8Array) return value.slice();
    return to_luastring(String(value));
  }

  disassemble(code: Uint8Array): string {
    const [value] = this.call('zlash_disassemble', [code], 1);
    return this.luaString(value);
  }

  assemble(source: string, optimize = false): { bytes: Uint8Array; messages: string[] } {
    const [raw, log] = this.call('zlash_assemble', [source, optimize], 2);
    if (raw === null) throw new Error(this.luaString(log) || 'Bytecode assembler returned no output.');
    return { bytes: this.luaBytes(raw), messages: this.luaString(log).split('\n').filter(Boolean) };
  }

  compileActionScript(source: string, targetVersion = 7, optimize = false): LuaCompileResult {
    const [raw, assembly, log] = this.call('zlash_compile_as', [source, targetVersion, optimize], 3);
    if (raw === null) throw new Error(this.luaString(log) || 'ActionScript compiler returned no bytecode.');
    return {
      bytes: this.luaBytes(raw),
      assembly: this.luaString(assembly),
      messages: this.luaString(log).split('\n').filter(Boolean),
    };
  }

  decompileActionScript(code: Uint8Array): LuaResultText {
    const [text, log] = this.call('zlash_decompile_as', [code], 2);
    if (text === null) throw new Error(this.luaString(log) || 'ActionScript decompiler returned no source.');
    return { text: this.luaString(text), messages: this.luaString(log).split('\n').filter(Boolean) };
  }

  dispose(): void {
    if (!this.disposed) {
      lua.lua_close(this.L);
      this.disposed = true;
    }
  }
}
