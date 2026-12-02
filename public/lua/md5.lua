local path = "./md5/libmd5.so"
if not md5 then
  assert(loadlib(path, "luaopen_md5"))()
end
function md5.sumhexa(k)
  k = md5.sum(k)
  return (string.gsub(k, ".", function(c)
    return string.format("%02x", string.byte(c))
  end))
end
return md5
