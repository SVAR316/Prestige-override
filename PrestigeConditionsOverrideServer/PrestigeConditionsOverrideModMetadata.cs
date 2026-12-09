using SPTarkov.Server.Core.Models.Spt.Mod;
using SPTarkov.Server.Web;
using Range = SemanticVersioning.Range;
using Version = SemanticVersioning.Version;

namespace PrestigeConditionsOverrideServer;

public record PrestigeConditionsOverrideModMetadata : IModMetadata, IModBlazorMetadata
{
    // Keep this literal in step with <Version> in the csproj. It must stay a plain literal:
    // the Forge verification container reads the mod version out of this constructor's IL.
    public const string AssemblyVersion = "1.1.0";

    public string ModGuid { get; init; } = "com.zloymolodoy.prestigeconditionoverride";
    public string Name { get; init; } = "Prestige Conditions Override";
    public string Author { get; init; } = "ZloyMolodoy";
    public List<string>? Contributors { get; init; } = [];
    public Version Version { get; init; } = new("1.1.0");
    public Range SptVersion { get; init; } = new("~4.1.0");
    public bool HasPrepatcher { get; init; } = false;
    public List<string>? Incompatibilities { get; init; } = [];
    public Dictionary<string, Range>? ModDependencies { get; init; } =
        new()
        {
            // Prestige 5/6 content moved into WTT-ContentBackport itself in 4.1,
            // the separate wtf.archangel.contentbackportprestiges mod is gone.
            ["com.wtt.contentbackport"] = new Range("^2.0.0"),
            ["com.wtt.commonlib"] = new Range("^3.0.0"),
        };
    public string? Url { get; init; } = "https://sp-mod.com/mod/2716/the-balance-of-gaining-prestige";
    public string License { get; init; } = "MIT";

    // SPT maps wwwroot to /prestigeoverride and shows a card on the server landing page.
    public string? WWWRootUrl { get; init; } = "prestigeoverride";
    public string? HomePage { get; init; } = "/prestigeoverride/app.html";
    public string? HomePageDescription { get; init; } =
        "Edit prestige conditions, quest start levels and rewards.";
}
