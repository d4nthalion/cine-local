-- Reescalado con RTX Video Super Resolution (gráficas NVIDIA RTX): el filtro d3d11vpp de mpv, en modo «nvidia»,
-- agranda cada fotograma hasta el tamaño al que se ve en pantalla. Lo carga CineLocal con --scripts-append
-- sólo si en Ajustes está elegido «RTX Super Resolution».
-- Necesita que el vídeo se decodifique con d3d11va: si no (códecs que la gráfica no decodifica, como AV1 en
-- una RTX 20, o MPEG-4 antiguo), no se pone y se queda el reescalado de alta calidad de mpv.

local LABEL = '@cinelocal-rtx'
local applied = nil   -- factor puesto ahora (nil: sin filtro)
local timer = nil

local function remove()
  if applied then
    mp.command_native({ 'vf', 'remove', LABEL })
    applied = nil
  end
end

local function update()
  timer = nil
  local hw = mp.get_property('hwdec-current', 'no')
  local vp = mp.get_property_native('video-params')
  local osd = mp.get_property_native('osd-dimensions')
  if hw ~= 'd3d11va' or not vp or not vp.h or vp.h == 0 or not osd or not osd.h then return remove() end
  -- alto al que se dibuja el vídeo (sin las bandas negras)
  local drawn = osd.h - (osd.mt or 0) - (osd.mb or 0)
  local f = drawn / vp.h
  if f < 1.1 then return remove() end            -- ya se ve a su tamaño o más pequeño: no hace falta
  f = math.min(f, 4)
  if applied and math.abs(applied - f) / f < 0.05 then return end   -- casi igual: no se toca (cambiar el filtro da un tirón)
  remove()
  local ok = mp.command_native({ 'vf', 'add', string.format('%s:d3d11vpp=scale=%.4f:scaling-mode=nvidia', LABEL, f) })
  if ok ~= false then
    applied = f
    mp.msg.info(string.format('RTX Super Resolution: %dp → %dp (x%.2f)', vp.h, math.floor(vp.h * f + 0.5), f))
  end
end

-- los cambios de tamaño llegan seguidos (pantalla completa, ventana que se ajusta): se espera a que paren
local function later()
  if timer then timer:kill() end
  timer = mp.add_timeout(0.4, update)
end

mp.observe_property('hwdec-current', 'string', later)
mp.observe_property('video-params', 'native', later)
mp.observe_property('osd-dimensions', 'native', later)
mp.register_event('file-loaded', later)
