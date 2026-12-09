using System.Text.Json.Serialization;

namespace PrestigeConditionsOverrideServer.Config;

public sealed class ModConfig
{
    [JsonPropertyName("enabled")]
    public bool Enabled { get; set; } = true;

    [JsonPropertyName("enableConditions")]
    public bool EnableConditions { get; set; } = true;

    [JsonPropertyName("enableLevels")]
    public bool EnableLevels { get; set; } = true;

    [JsonPropertyName("enableQuestPatches")]
    public bool EnableQuestPatches { get; set; } = true;

    [JsonPropertyName("enableRewards")]
    public bool EnableRewards { get; set; } = true;

    /// <summary>Log every single change the patchers make (Info level).</summary>
    [JsonPropertyName("verboseLogging")]
    public bool VerboseLogging { get; set; }
}
