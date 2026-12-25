-- ========================================================================
-- 一键批量导出：把 ase_out/*.aseprite (+ stages/*.png) 转成 Phaser 3 可直接加载资源
-- 输出目录（自动创建于 public/assets/ 下）：
--   1. public/assets/game_sprites/*.png + *.json + manifest.json
--   2. public/assets/game_stages/*.png
--
-- 使用方法：
--   在 Aseprite 中打开 public/assets/ase_out/ 下任意一个 .aseprite 文件
--   -> 顶部菜单 [文件] -> [脚本] -> [Export_All_To_Phaser]
-- ========================================================================

local curSpr = app.activeSprite
if not curSpr or not curSpr.filename or curSpr.filename == "" then
  app.alert("请先打开 public/assets/ase_out/ 目录中的任意一个 .aseprite 文件（例如 casey.aseprite）！")
  return
end

local function trimTrailingSlash(p)
  return (string.gsub(p, "[/\\]+$", ""))
end

local function normalizeExt(fn)
  return string.lower(string.gsub(app.fs.fileExtension(fn) or "", "^%.", ""))
end

local function safeKey(title)
  local k = string.lower(title or "")
  k = string.gsub(k, "[^a-z0-9_]+", "_")
  k = string.gsub(k, "^_+", "")
  k = string.gsub(k, "_+$", "")
  if k == "" then k = "sprite" end
  return k
end

local function jsonEscape(s)
  s = tostring(s or "")
  s = string.gsub(s, "\\", "\\\\")
  s = string.gsub(s, '"', '\\"')
  s = string.gsub(s, "\r", "\\r")
  s = string.gsub(s, "\n", "\\n")
  s = string.gsub(s, "\t", "\\t")
  return s
end

local function copyBinary(src, dst)
  local fin = io.open(src, "rb")
  if not fin then return false end
  local data = fin:read("*a")
  fin:close()
  local fout = io.open(dst, "wb")
  if not fout then return false end
  fout:write(data)
  fout:close()
  return true
end

-- 优先从 idle/walk 标签帧估算角色站立像素中位高度（避免文本/特效/倒地帧干扰跨游戏体型缩放）
local function measureAvgBodyHeight(spr)
  local n = #spr.frames
  if n == 0 then return spr.height end
  local w, h = spr.width, spr.height
  local rgbaA = app.pixelColor.rgbaA
  local spec = ImageSpec{ width=w, height=h, colorMode=ColorMode.RGB }
  local tmp = Image(spec)

  local sampleFrames = {}
  for _, tg in ipairs(spr.tags) do
    local tn = string.lower(tg.name or "")
    if tn == "idle" or tn == "stand" then
      local f0 = tg.fromFrame.frameNumber or 1
      local f1 = tg.toFrame.frameNumber or f0
      for fi = f0, math.min(n, f1) do
        table.insert(sampleFrames, fi)
      end
      break
    end
  end

  if #sampleFrames == 0 then
    local stepF = math.max(1, math.floor(n / 16))
    for fi = 1, n, stepF do
      table.insert(sampleFrames, fi)
    end
  end

  local heights = {}
  local maxSeen = 0
  for _, fi in ipairs(sampleFrames) do
    tmp:clear()
    tmp:drawSprite(spr, spr.frames[fi])
    local minY, maxY = h, -1
    for y = 0, h - 1 do
      local found = false
      for x = 0, w - 1, 2 do
        if rgbaA(tmp:getPixel(x, y)) >= 20 then
          found = true
          break
        end
      end
      if found then
        if y < minY then minY = y end
        if y > maxY then maxY = y end
      end
    end
    if maxY >= minY then
      local bh = maxY - minY + 1
      table.insert(heights, bh)
      if bh > maxSeen then maxSeen = bh end
    end
  end

  if #heights == 0 then return math.floor(h * 0.72) end
  local filtered = {}
  local minKeep = math.max(20, math.floor(maxSeen * 0.45))
  for _, bh in ipairs(heights) do
    if bh >= minKeep then table.insert(filtered, bh) end
  end
  if #filtered == 0 then filtered = heights end
  table.sort(filtered)
  return filtered[math.floor((#filtered + 1) / 2)]
end

local aseDir = trimTrailingSlash(app.fs.filePath(curSpr.filename))
local assetsDir = trimTrailingSlash(app.fs.filePath(aseDir))
if assetsDir == "" or assetsDir == aseDir then
  assetsDir = aseDir
end

local outSpritesDir = app.fs.joinPath(assetsDir, "game_sprites")
local outStagesDir  = app.fs.joinPath(assetsDir, "game_stages")
local srcStagesDir  = app.fs.joinPath(aseDir, "stages")

app.fs.makeAllDirectories(outSpritesDir)
app.fs.makeAllDirectories(outStagesDir)

local files = app.fs.listFiles(aseDir)
table.sort(files)

-- 先记录所有存在的 _fx key
local fxExists = {}
local aseFiles = {}
for _, fn in ipairs(files) do
  local full = app.fs.joinPath(aseDir, fn)
  if app.fs.isFile(full) and normalizeExt(fn) == "aseprite" then
    local title = app.fs.fileTitle(fn)
    local key = safeKey(title)
    if string.sub(key, -3) == "_fx" then
      local base = string.sub(key, 1, -4)
      fxExists[base] = true
    end
    table.insert(aseFiles, { fn=fn, full=full, key=key })
  end
end

local dlg = Dialog("一键导出至 Phaser 3 (game_sprites)")
dlg
  :label{ text="检测到 " .. #aseFiles .. " 个 .aseprite 文件" }
  :label{ text="输出到: " .. outSpritesDir }
  :check{ id="copyStages", label="同时复制 ase_out/stages/*.png 到 game_stages/", selected=true }
  :check{ id="onlyMissing", label="跳过已存在的同名 PNG+JSON (取消勾选=全部覆盖)", selected=false }
  :button{ id="ok", text="开始全部导出", focus=true }
  :button{ id="cancel", text="取消" }
  :show()

local ui = dlg.data
if not ui.ok then return end

local origPath = curSpr.filename
local norm = function(p) return string.lower(string.gsub(p or "", "\\", "/")) end

local fighterEntries = {}
local okCount, fxCount, failCount = 0, 0, 0
local errors = {}

for _, item in ipairs(aseFiles) do
  local pngPath  = app.fs.joinPath(outSpritesDir, item.key .. ".png")
  local jsonPath = app.fs.joinPath(outSpritesDir, item.key .. ".json")
  local isFx     = (string.sub(item.key, -3) == "_fx")
  local isOrig   = (norm(item.full) == norm(origPath))

  local ok, err = pcall(function()
    local s = isOrig and curSpr or Sprite{ fromFile=item.full }
    if s.colorMode ~= ColorMode.RGB then
      app.activeSprite = s
      app.command.ChangePixelFormat{ format="rgb" }
    end

    local shouldExport = true
    if ui.onlyMissing and app.fs.isFile(pngPath) and app.fs.isFile(jsonPath) then
      shouldExport = false
    end

    if shouldExport then
      app.activeSprite = s
      app.command.ExportSpriteSheet{
        ui = false,
        type = SpriteSheetType.PACKED,
        bestFit = true,
        textureFilename = pngPath,
        dataFilename = jsonPath,
        dataFormat = SpriteSheetDataFormat.JSON_ARRAY,
        borderPadding = 1,
        shapePadding = 1,
        innerPadding = 0,
        trim = false,
        extrude = false,
        openGenerated = false,
        listLayers = false,
        listTags = true,
        listSlices = false,
      }
    end

    if not isFx then
      local tagParts = {}
      for _, tg in ipairs(s.tags) do
        local fFrom = (tg.fromFrame.frameNumber or 1) - 1
        local fTo   = (tg.toFrame.frameNumber or 1) - 1
        local dirStr = "forward"
        if tg.aniDir == AniDir.PING_PONG then dirStr = "pingpong"
        elseif tg.aniDir == AniDir.REVERSE then dirStr = "reverse"
        end
        table.insert(tagParts, string.format(
          '{"name":"%s","from":%d,"to":%d,"dir":"%s"}',
          jsonEscape(tg.name), fFrom, fTo, dirStr
        ))
      end

      local avgH = measureAvgBodyHeight(s)
      local hasFxStr = fxExists[item.key] and "true" or "false"
      table.insert(fighterEntries, string.format(
        '    {"key":"%s","width":%d,"height":%d,"frameCount":%d,"avgBodyH":%d,"hasFx":%s,"tags":[%s]}',
        jsonEscape(item.key), s.width, s.height, #s.frames, avgH, hasFxStr, table.concat(tagParts, ",")
      ))
      okCount = okCount + 1
    else
      fxCount = fxCount + 1
    end

    if not isOrig then s:close() end
  end)

  if not ok then
    failCount = failCount + 1
    table.insert(errors, item.fn .. ": " .. tostring(err))
  end
end

-- 复制干净场景 PNG
local stageEntries = {}
local stageCount = 0
if ui.copyStages and app.fs.isDirectory(srcStagesDir) then
  local stFiles = app.fs.listFiles(srcStagesDir)
  table.sort(stFiles)
  for _, sf in ipairs(stFiles) do
    local sFull = app.fs.joinPath(srcStagesDir, sf)
    if app.fs.isFile(sFull) and normalizeExt(sf) == "png" then
      local dstFull = app.fs.joinPath(outStagesDir, sf)
      if copyBinary(sFull, dstFull) then
        table.insert(stageEntries, '    "' .. jsonEscape(sf) .. '"')
        stageCount = stageCount + 1
      end
    end
  end
end

-- 生成 manifest.json
local manifestJson = "{\n" ..
  '  "version": 1,\n' ..
  '  "fighters": [\n' ..
  table.concat(fighterEntries, ",\n") .. "\n" ..
  "  ],\n" ..
  '  "stages": [\n' ..
  table.concat(stageEntries, ",\n") .. "\n" ..
  "  ]\n" ..
  "}\n"

local manifestPath = app.fs.joinPath(outSpritesDir, "manifest.json")
local mf = io.open(manifestPath, "w")
if mf then
  mf:write(manifestJson)
  mf:close()
end

app.activeSprite = curSpr

local msg = "全部导出完成！\n" ..
  "--------------------\n" ..
  "人物图集 (PNG+JSON): " .. okCount .. " 个\n" ..
  "特效图集 (_fx): " .. fxCount .. " 个\n" ..
  "场景图 (PNG): " .. stageCount .. " 张\n" ..
  "失败: " .. failCount .. " 个\n\n" ..
  "已生成索引: " .. manifestPath
if #errors > 0 then
  msg = msg .. "\n\n错误明细:\n" .. table.concat(errors, "\n")
end
app.alert(msg)
