using System.Text.Json.Serialization;

namespace PrestigeConditionsOverrideServer.Config;

public sealed class QuestsConfig
{
    /// <summary>Quest id -> prestige ids whose "complete this quest" condition is removed.</summary>
    [JsonPropertyName("blacklist")]
    public Dictionary<string, List<string>> Blacklist { get; set; } = new(StringComparer.Ordinal);

    /// <summary>Quest id -> new start level / expected prestige level.</summary>
    [JsonPropertyName("startOverrides")]
    public Dictionary<string, QuestStartOverrideConfig> StartOverrides { get; set; } = new(StringComparer.Ordinal);
}
