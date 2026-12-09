using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Spt.Tables;

namespace PrestigeConditionsOverrideServer.Web;

/// <summary>
/// Display names of the prestige levels this mod creates. The client reads a prestige's name from the
/// locale key "{prestigeId} Name", so that single entry per language is all a new level needs.
/// </summary>
/// <remarks>
/// <c>LazyLoad&lt;T&gt;.Value</c> deserialises the locale again on every read and then runs its transformers,
/// so nothing is cached on the SPT side. One transformer per language is therefore enough: it reads this
/// service's own dictionary, which is all that changes when the names are replaced. There is nothing to
/// write into an already "built" locale.
/// </remarks>
[Injectable(InjectionType.Singleton)]
public sealed class PrestigeLocaleService(LocaleTable locales)
{
    private readonly object _gate = new();
    private readonly Dictionary<string, Dictionary<string, string>> _byLang = new(StringComparer.Ordinal);
    private bool _registered;

    /// <summary>
    /// Replaces every name this service serves. <paramref name="names"/>: prestige id -> language -> text.
    /// A language without its own text gets "en"; "ru" gets "ru", falling back to "en" as well.
    /// </summary>
    public void Replace(IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> names)
    {
        lock (_gate)
        {
            if (!_registered)
            {
                if (names.Count == 0)
                {
                    return;
                }

                // Once per language, never again: re-applying only changes the dictionaries below.
                foreach (var (lang, lazy) in locales.Global)
                {
                    var key = lang;
                    _byLang[key] = new Dictionary<string, string>(StringComparer.Ordinal);
                    lazy.AddTransformer(d => Transform(key, d));
                }

                _registered = true;
            }

            foreach (var (lang, entries) in _byLang)
            {
                entries.Clear();
                foreach (var (id, text) in names)
                {
                    if (text.TryGetValue(lang, out var own) && !string.IsNullOrWhiteSpace(own))
                    {
                        entries[$"{id} Name"] = own;
                    }
                    else if (text.TryGetValue("en", out var en) && !string.IsNullOrWhiteSpace(en))
                    {
                        entries[$"{id} Name"] = en;
                    }
                }
            }
        }
    }

    private GlobalLocaleDictionary? Transform(string lang, GlobalLocaleDictionary? dictionary)
    {
        if (dictionary is null)
        {
            return null;
        }

        lock (_gate)
        {
            if (_byLang.TryGetValue(lang, out var mine))
            {
                foreach (var (key, value) in mine)
                {
                    dictionary[key] = value;
                }
            }
        }

        return dictionary;
    }
}
