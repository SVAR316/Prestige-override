using System.Text.RegularExpressions;
using SPTarkov.Common.Models.Logging;
using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Routers;

namespace PrestigeConditionsOverrideServer.Web;

/// <summary>One uploaded PNG; <c>Name</c> is the file name without the extension.</summary>
public sealed record StoredImage(string Name, long Size, DateTime Modified);

public enum ImageSaveResult
{
    Saved,
    /// <summary>Bad name or not a PNG.</summary>
    Invalid,
    TooLarge,
    /// <summary>The name is taken and overwrite was not requested.</summary>
    Conflict,
    /// <summary>The folder already holds the maximum number of files.</summary>
    LimitReached,
    /// <summary>The mod folder is not known yet, or the write failed.</summary>
    Unavailable,
}

/// <summary>
/// The user's own PNGs, kept in <c>images\</c> inside the mod folder (user data: never part of the build
/// output). Every public entry point validates the name first; a path is only ever built from a name
/// that matches <c>[A-Za-z0-9_-]{1,48}</c>, and the result is checked to stay inside the folder.
/// </summary>
[Injectable(InjectionType.Singleton)]
public sealed class ImageStoreService
{
    public const int MaxBytes = 4 * 1024 * 1024;
    public const int MaxFiles = 200;
    public const int MaxNameLength = 48;

    /// <summary>In-game url path of every stored image: <c>/files/prestige/pco/{name}.png</c>.</summary>
    public const string UrlPrefix = "/files/prestige/pco/";

    private const string Extension = ".png";

    private static readonly byte[] PngMagic = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    private static readonly Regex NamePattern = new($"^[A-Za-z0-9_-]{{1,{MaxNameLength}}}$", RegexOptions.CultureInvariant | RegexOptions.Compiled);

    // A file called CON.png still opens the console device on Windows, so these never become a file name.
    private static readonly HashSet<string> ReservedNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    };

    private readonly ISptLogger<ImageStoreService>? _logger;
    private readonly Func<string?> _folder;
    private readonly object _gate = new();
    // Route keys already handed to the router (key -> file), so a repeated apply adds nothing.
    private readonly Dictionary<string, string> _registered = new(StringComparer.Ordinal);

    public ImageStoreService(ISptLogger<ImageStoreService> logger, ConfigManager configManager)
        : this(logger, () => string.IsNullOrEmpty(configManager.ModPath) ? null : Path.Combine(configManager.ModPath, "images"))
    {
    }

    private ImageStoreService(ISptLogger<ImageStoreService>? logger, Func<string?> folder)
    {
        _logger = logger;
        _folder = folder;
    }

    /// <summary>A store over a fixed folder, without the server around it (sanity runs).</summary>
    public static ImageStoreService ForFolder(string folder) => new(null, () => folder);

    // ---- naming -------------------------------------------------------------------------------

    /// <summary>True when the name is safe to put into a file name: strict allow-list, no reserved device names.</summary>
    public static bool IsValidName(string? name) =>
        name is not null && NamePattern.IsMatch(name) && !ReservedNames.Contains(name);

    /// <summary>The in-game path for a stored image.</summary>
    public string UrlFor(string name) => $"{UrlPrefix}{name}{Extension}";

    /// <summary>
    /// True when <paramref name="url"/> points into this store (<c>/files/prestige/pco/…</c>); <paramref name="name"/>
    /// is then the file name without the extension, or empty when the rest is not a valid name.
    /// </summary>
    public static bool IsStoreUrl(string? url, out string name)
    {
        name = string.Empty;
        if (url is null || !url.StartsWith(UrlPrefix, StringComparison.Ordinal))
        {
            return false;
        }

        var rest = url[UrlPrefix.Length..];
        if (rest.EndsWith(Extension, StringComparison.Ordinal))
        {
            rest = rest[..^Extension.Length];
        }

        name = IsValidName(rest) ? rest : string.Empty;
        return true;
    }

    /// <summary>True when the url points into the store but no such file exists.</summary>
    public bool IsMissing(string? url) =>
        IsStoreUrl(url, out var name) && (name.Length == 0 || !TryGetPath(name, out _));

    // ---- read ---------------------------------------------------------------------------------

    public IReadOnlyList<StoredImage> List()
    {
        lock (_gate)
        {
            return ListLocked();
        }
    }

    public StoredImage? Get(string name) =>
        IsValidName(name) ? List().FirstOrDefault(i => string.Equals(i.Name, name, StringComparison.OrdinalIgnoreCase)) : null;

    public bool Exists(string name) => Get(name) is not null;

    /// <summary>The absolute path of an existing image. The caller's value is only ever compared against the folder listing.</summary>
    public bool TryGetPath(string name, out string path)
    {
        path = string.Empty;
        var folder = Folder();
        if (folder is null || !IsValidName(name))
        {
            return false;
        }

        var existing = Get(name);
        if (existing is null)
        {
            return false;
        }

        return TryBuildPath(folder, existing.Name, out path) && File.Exists(path);
    }

    // ---- write --------------------------------------------------------------------------------

    public bool TrySave(string name, Stream content, bool overwrite, out LocalizedText error) =>
        Save(name, content, overwrite, out error) == ImageSaveResult.Saved;

    public ImageSaveResult Save(string name, Stream content, bool overwrite, out LocalizedText error)
    {
        error = LocalizedText.Same(string.Empty);

        if (!IsValidName(name))
        {
            error = new LocalizedText(
                $"The name must be 1 to {MaxNameLength} characters: letters, digits, '_' or '-' (and not a reserved system name).",
                $"Имя должно содержать от 1 до {MaxNameLength} символов: латинские буквы, цифры, '_' или '-' (и не быть зарезервированным системным именем).");
            return ImageSaveResult.Invalid;
        }

        var folder = Folder();
        if (folder is null)
        {
            error = new LocalizedText(
                "The mod folder is not known yet, nothing was saved.",
                "Папка мода ещё неизвестна, ничего не сохранено.");
            return ImageSaveResult.Unavailable;
        }

        // Never read more than the cap plus one byte, whatever the caller claims about the size.
        var buffer = new MemoryStream();
        var chunk = new byte[16 * 1024];
        int read;
        while ((read = content.Read(chunk, 0, chunk.Length)) > 0)
        {
            if (buffer.Length + read > MaxBytes)
            {
                error = new LocalizedText(
                    $"The file is larger than {MaxBytes / (1024 * 1024)} MB.",
                    $"Файл больше {MaxBytes / (1024 * 1024)} МБ.");
                return ImageSaveResult.TooLarge;
            }

            buffer.Write(chunk, 0, read);
        }

        var bytes = buffer.GetBuffer().AsSpan(0, (int)buffer.Length);
        if (bytes.Length < PngMagic.Length || !bytes[..PngMagic.Length].SequenceEqual(PngMagic))
        {
            error = new LocalizedText(
                "The file is not a PNG image.",
                "Файл не является изображением PNG.");
            return ImageSaveResult.Invalid;
        }

        lock (_gate)
        {
            var all = ListLocked();
            var existing = all.FirstOrDefault(i => string.Equals(i.Name, name, StringComparison.OrdinalIgnoreCase));

            if (existing is not null && !overwrite)
            {
                error = new LocalizedText(
                    $"An image named '{existing.Name}' already exists. Pick another name or confirm the overwrite.",
                    $"Изображение с именем '{existing.Name}' уже есть. Выберите другое имя или подтвердите перезапись.");
                return ImageSaveResult.Conflict;
            }

            if (existing is null && all.Count >= MaxFiles)
            {
                error = new LocalizedText(
                    $"The image folder is full ({MaxFiles} files). Delete one first.",
                    $"Папка изображений заполнена ({MaxFiles} файлов). Сначала удалите одно.");
                return ImageSaveResult.LimitReached;
            }

            // Overwriting keeps the spelling already on disk, so the same image never exists under two cases.
            if (!TryBuildPath(folder, existing?.Name ?? name, out var path))
            {
                error = new LocalizedText("The name does not resolve inside the image folder.", "Имя указывает за пределы папки изображений.");
                return ImageSaveResult.Invalid;
            }

            var temp = Path.Combine(folder, $".upload-{Guid.NewGuid():N}.tmp");
            try
            {
                Directory.CreateDirectory(folder);
                File.WriteAllBytes(temp, bytes.ToArray());
                File.Move(temp, path, overwrite: true);
            }
            catch (Exception ex)
            {
                try { File.Delete(temp); } catch { /* best effort */ }
                _logger?.Error($"[PrestigeConditionsOverride] Saving image '{name}' failed: {ex.Message}", ex);
                error = new LocalizedText($"Could not write the file: {ex.Message}", $"Не удалось записать файл: {ex.Message}");
                return ImageSaveResult.Unavailable;
            }
        }

        return ImageSaveResult.Saved;
    }

    public bool TryDelete(string name)
    {
        var folder = Folder();
        if (folder is null || !IsValidName(name))
        {
            return false;
        }

        lock (_gate)
        {
            var existing = ListLocked().FirstOrDefault(i => string.Equals(i.Name, name, StringComparison.OrdinalIgnoreCase));
            if (existing is null || !TryBuildPath(folder, existing.Name, out var path))
            {
                return false;
            }

            try
            {
                File.Delete(path);
                return true;
            }
            catch (Exception ex)
            {
                _logger?.Error($"[PrestigeConditionsOverride] Deleting image '{name}' failed: {ex.Message}", ex);
                return false;
            }
        }
    }

    // ---- routes -------------------------------------------------------------------------------

    /// <summary>
    /// Makes every stored image reachable under its in-game url. The router has no remove, so a deleted
    /// file keeps a route that no longer resolves to a file. Both spellings of the key are added (with
    /// and without the extension), since the router's convention is not documented.
    /// </summary>
    public void RegisterRoutes(ImageRouter router)
    {
        foreach (var image in List())
        {
            if (!TryGetPath(image.Name, out var path))
            {
                continue;
            }

            var withExtension = UrlFor(image.Name);
            // ImageRouter.AddRoute lower-cases the key itself (checked), so mixed-case names need no extra care.
            foreach (var key in new[] { withExtension, withExtension[..^Extension.Length] })
            {
                lock (_registered)
                {
                    if (_registered.TryGetValue(key, out var known) && string.Equals(known, path, StringComparison.Ordinal))
                    {
                        continue;
                    }
                }

                try
                {
                    router.AddRoute(key, path);
                    lock (_registered)
                    {
                        _registered[key] = path;
                    }
                }
                catch (Exception ex)
                {
                    _logger?.Warning($"[PrestigeConditionsOverride] Could not register the image route {key}: {ex.Message}");
                }
            }
        }
    }

    // ---- internals ----------------------------------------------------------------------------

    private string? Folder() => _folder();

    private List<StoredImage> ListLocked()
    {
        var folder = Folder();
        var result = new List<StoredImage>();
        if (folder is null || !Directory.Exists(folder))
        {
            return result;
        }

        foreach (var file in new DirectoryInfo(folder).EnumerateFiles("*" + Extension))
        {
            // "*.png" also matches longer extensions on Windows; only exact .png files with a valid name count.
            if (!string.Equals(file.Extension, Extension, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var name = Path.GetFileNameWithoutExtension(file.Name);
            if (IsValidName(name))
            {
                result.Add(new StoredImage(name, file.Length, file.LastWriteTimeUtc));
            }
        }

        result.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase));
        return result;
    }

    /// <summary>Folder + name + ".png", only for a valid name, and only when it still lies directly inside the folder.</summary>
    private static bool TryBuildPath(string folder, string name, out string path)
    {
        path = string.Empty;
        if (!IsValidName(name))
        {
            return false;
        }

        var root = Path.GetFullPath(folder);
        var full = Path.GetFullPath(Path.Combine(root, name + Extension));
        if (!string.Equals(Path.GetDirectoryName(full), root.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        path = full;
        return true;
    }
}
