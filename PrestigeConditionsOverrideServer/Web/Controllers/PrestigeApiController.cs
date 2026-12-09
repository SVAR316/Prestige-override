using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using SPTarkov.Common.Models.Logging;
using SPTarkov.Server.Core.Models.Spt.Tables;
using SPTarkov.Server.Core.Utils;
using PrestigeConditionsOverrideServer.Apply;

namespace PrestigeConditionsOverrideServer.Web.Controllers;

[ApiController]
[Route("prestigeoverride/api")]
public class PrestigeApiController(
    ISptLogger<PrestigeApiController> logger,
    ConfigManager configManager,
    PrestigeApplyService applyService,
    PrestigeViewService viewService,
    CatalogService catalog,
    ImageStoreService imageStore,
    TemplateTable templates) : ControllerBase
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,
    };

    private static JsonResult Json(object value, int status = 200) =>
        new(value, JsonOptions) { StatusCode = status };

    private static JsonResult Error(int status, LocalizedText text) => Json(new { error = text }, status);

    [HttpGet("overview")]
    public IActionResult Overview() => Json(new
    {
        enabled = configManager.Mod.Enabled,
        prestigeCount = templates.Prestige?.Elements.Count ?? 0,
        overriddenRewards = configManager.Rewards.Values.Count(r => r.Override),
        lastApply = applyService.LastReport,
        sptVersion = ProgramStatics.SPT_VERSION().ToString(),
        modVersion = PrestigeConditionsOverrideModMetadata.AssemblyVersion,
    });

    [HttpGet("config")]
    public IActionResult ListConfigs() => Json(new { configs = configManager.ConfigNames });

    [HttpGet("config/{name}")]
    public IActionResult GetConfig(string name)
    {
        try
        {
            return Json(configManager.GetConfigObject(name));
        }
        catch (ArgumentException)
        {
            return Error(404, new LocalizedText($"Unknown config '{name}'", $"Неизвестный конфиг '{name}'"));
        }
    }

    [HttpPost("config/{name}")]
    public IActionResult SaveConfig(string name, [FromBody] JsonElement body)
    {
        if (!configManager.TrySaveConfig(name, body, out var error, out var restartRecommended))
        {
            return Error(400, error!);
        }

        if (!TryApply(out var report, out var warning))
        {
            return Json(new { ok = true, restartRecommended, warning });
        }

        return Json(new { ok = true, restartRecommended, report });
    }

    [HttpPost("apply")]
    public IActionResult Apply()
    {
        if (!TryApply(out var report, out var warning))
        {
            return Error(500, warning!);
        }

        return Json(new { ok = true, report });
    }

    [HttpPost("reload")]
    public IActionResult Reload()
    {
        try
        {
            configManager.ReloadFromDisk();
        }
        catch (Exception ex)
        {
            logger.Error($"[PrestigeConditionsOverride] Reload failed: {ex.Message}", ex);
            return Error(500, new LocalizedText($"Reload failed: {ex.Message}", $"Не удалось перечитать конфиги: {ex.Message}"));
        }

        if (!TryApply(out var report, out var warning))
        {
            return Error(500, warning!);
        }

        return Json(new { ok = true, report });
    }

    [HttpGet("prestiges")]
    public IActionResult Prestiges() => Json(viewService.Build());

    [HttpGet("items")]
    public IActionResult Items()
    {
        var blob = catalog.GetItems();

        Response.Headers.ETag = blob.ETag;
        Response.Headers.CacheControl = "private, max-age=0, must-revalidate";
        Response.Headers.Vary = "Accept-Encoding";

        if (Request.Headers.IfNoneMatch.Any(v => v is not null && v.Contains(blob.ETag, StringComparison.Ordinal)))
        {
            return StatusCode(StatusCodes.Status304NotModified);
        }

        // Pre-compressed once at build time; sending it ourselves does not depend on the host's
        // response compression being configured.
        var acceptsGzip = Request.Headers.AcceptEncoding.Any(v => v is not null && v.Contains("gzip", StringComparison.OrdinalIgnoreCase));
        if (acceptsGzip)
        {
            Response.Headers.ContentEncoding = "gzip";
            return File(blob.Gzip, "application/json");
        }

        return File(blob.Json, "application/json");
    }

    [HttpGet("items/{tpl}/icon")]
    public IActionResult ItemIcon(string tpl)
    {
        if (!catalog.TryGetIcon(tpl, out var path))
        {
            return NotFound();
        }

        FileInfo info;
        try
        {
            info = new FileInfo(path);
            if (!info.Exists)
            {
                return NotFound();
            }
        }
        catch
        {
            return NotFound();
        }

        var etag = $"\"{info.Length:x}-{info.LastWriteTimeUtc.Ticks:x}\"";
        Response.Headers.ETag = etag;
        Response.Headers.CacheControl = "private, max-age=604800";

        if (Request.Headers.IfNoneMatch.Any(v => v is not null && v.Contains(etag, StringComparison.Ordinal)))
        {
            return StatusCode(StatusCodes.Status304NotModified);
        }

        return PhysicalFile(path, "image/png");
    }

    [HttpGet("catalog/customization")]
    public IActionResult CatalogCustomization() => Json(catalog.GetCustomization());

    [HttpGet("catalog/traders")]
    public IActionResult CatalogTraders() => Json(catalog.GetTraders());

    [HttpGet("catalog/quests")]
    public IActionResult CatalogQuests() => Json(catalog.GetQuests());

    [HttpGet("catalog/skills")]
    public IActionResult CatalogSkills() => Json(catalog.GetSkills());

    [HttpGet("catalog/hideout")]
    public IActionResult CatalogHideout() => Json(catalog.GetHideout());

    /// <summary>Room for the multipart envelope around a file of the maximum size.</summary>
    private const long UploadBodyLimit = ImageStoreService.MaxBytes + 64 * 1024;

    private object ImageDto(StoredImage i) => new { name = i.Name, size = i.Size, modified = i.Modified, url = imageStore.UrlFor(i.Name) };

    [HttpGet("images")]
    public IActionResult Images() => Json(imageStore.List().Select(ImageDto).ToList());

    [HttpPost("images")]
    [RequestSizeLimit(UploadBodyLimit)]
    [RequestFormLimits(MultipartBodyLengthLimit = UploadBodyLimit)]
    public async Task<IActionResult> UploadImage()
    {
        if (!Request.HasFormContentType)
        {
            return Error(400, new LocalizedText("Expected a multipart form with a 'file' part.", "Ожидалась multipart-форма с частью 'file'."));
        }

        IFormCollection form;
        try
        {
            form = await Request.ReadFormAsync();
        }
        catch (Exception ex) when (ex is InvalidDataException or BadHttpRequestException or IOException)
        {
            return Error(413, new LocalizedText(
                $"The upload is too large or malformed (the limit is {ImageStoreService.MaxBytes / (1024 * 1024)} MB).",
                $"Загрузка слишком большая или повреждена (лимит {ImageStoreService.MaxBytes / (1024 * 1024)} МБ)."));
        }

        var file = form.Files.GetFile("file");
        if (file is null || file.Length == 0)
        {
            return Error(400, new LocalizedText("No file was sent.", "Файл не передан."));
        }

        if (file.Length > ImageStoreService.MaxBytes)
        {
            return Error(413, new LocalizedText(
                $"The file is larger than {ImageStoreService.MaxBytes / (1024 * 1024)} MB.",
                $"Файл больше {ImageStoreService.MaxBytes / (1024 * 1024)} МБ."));
        }

        // The name is checked as-is by the store. Only a missing name is derived from the client's file
        // name, and the result goes through the same check.
        var requested = form.TryGetValue("name", out var nameValue) ? nameValue.ToString() : string.Empty;
        var name = string.IsNullOrEmpty(requested) ? Path.GetFileNameWithoutExtension(file.FileName) : requested;
        var overwrite = form.TryGetValue("overwrite", out var flag)
            && flag.ToString().Trim().ToLowerInvariant() is "true" or "1" or "on" or "yes";

        ImageSaveResult result;
        LocalizedText error;
        await using (var stream = file.OpenReadStream())
        {
            result = imageStore.Save(name, stream, overwrite, out error);
        }

        if (result != ImageSaveResult.Saved)
        {
            return Error(result switch
            {
                ImageSaveResult.TooLarge => 413,
                ImageSaveResult.Conflict => 409,
                ImageSaveResult.LimitReached => 409,
                ImageSaveResult.Unavailable => 500,
                _ => 400,
            }, error);
        }

        var saved = imageStore.Get(name);
        logger.Info($"[PrestigeConditionsOverride] Image uploaded: {name}");

        // Applying registers the image's route with the game's image router.
        if (!TryApply(out var report, out var warning))
        {
            return Json(new { ok = true, image = saved is null ? null : ImageDto(saved), warning });
        }

        return Json(new { ok = true, image = saved is null ? null : ImageDto(saved), report });
    }

    [HttpDelete("images/{name}")]
    public IActionResult DeleteImage(string name)
    {
        if (!imageStore.TryDelete(name))
        {
            return Error(404, new LocalizedText($"Unknown image '{name}'", $"Неизвестное изображение '{name}'"));
        }

        logger.Info($"[PrestigeConditionsOverride] Image deleted: {name}");

        // Levels and rewards that pointed at it fall back on the next apply.
        if (!TryApply(out var report, out var warning))
        {
            return Json(new { ok = true, warning });
        }

        return Json(new { ok = true, report });
    }

    [HttpGet("images/{name}/raw")]
    public IActionResult ImageRaw(string name)
    {
        if (!imageStore.TryGetPath(name, out var path))
        {
            return NotFound();
        }

        FileInfo info;
        try
        {
            info = new FileInfo(path);
            if (!info.Exists)
            {
                return NotFound();
            }
        }
        catch
        {
            return NotFound();
        }

        // Uploads can be replaced under the same name, so the browser revalidates every time.
        var etag = $"\"{info.Length:x}-{info.LastWriteTimeUtc.Ticks:x}\"";
        Response.Headers.ETag = etag;
        Response.Headers.CacheControl = "private, max-age=0, must-revalidate";

        if (Request.Headers.IfNoneMatch.Any(v => v is not null && v.Contains(etag, StringComparison.Ordinal)))
        {
            return StatusCode(StatusCodes.Status304NotModified);
        }

        return PhysicalFile(path, "image/png");
    }

    private bool TryApply(out ApplyReport? report, out LocalizedText? warning)
    {
        try
        {
            report = applyService.ApplyAll();
            warning = null;
            return true;
        }
        catch (Exception ex)
        {
            logger.Error($"[PrestigeConditionsOverride] Apply failed: {ex.Message}", ex);
            report = null;
            warning = new LocalizedText(
                $"The config was saved, but applying it failed: {ex.Message}",
                $"Конфиг сохранён, но применить его не удалось: {ex.Message}");
            return false;
        }
    }
}
