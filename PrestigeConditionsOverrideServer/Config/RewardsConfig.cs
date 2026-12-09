using System.Text.Json.Serialization;

namespace PrestigeConditionsOverrideServer.Config;

/// <summary>rewards.json: prestige id -> opt-in replacement of the reward list.</summary>
public sealed class RewardsConfig : Dictionary<string, PrestigeRewardsConfig>
{
    public RewardsConfig() : base(StringComparer.Ordinal) { }
}

public sealed class PrestigeRewardsConfig
{
    [JsonPropertyName("override")]
    public bool Override { get; set; }

    [JsonPropertyName("rewards")]
    public List<RewardEntry> Rewards { get; set; } = [];
}

public sealed class RewardEntry
{
    /// <summary>Existing reward id: the snapshot reward is cloned and the other fields applied on top.</summary>
    [JsonPropertyName("id")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Id { get; set; }

    /// <summary>RewardType enum name.</summary>
    [JsonPropertyName("type")]
    public string Type { get; set; } = string.Empty;

    [JsonPropertyName("target")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Target { get; set; }

    /// <summary>Item template id (Item rewards).</summary>
    [JsonPropertyName("tpl")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Tpl { get; set; }

    /// <summary>Stack size (Item rewards).</summary>
    [JsonPropertyName("count")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public long? Count { get; set; }

    [JsonPropertyName("value")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public double? Value { get; set; }

    [JsonPropertyName("findInRaid")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? FindInRaid { get; set; }

    /// <summary>Illustration small image (an in-game url, e.g. <c>/files/prestige/pco/name.png</c>). Unset: leave the reward's own.</summary>
    [JsonPropertyName("image")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Image { get; set; }

    /// <summary>Illustration big image. Unset: leave the reward's own.</summary>
    [JsonPropertyName("bigImage")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? BigImage { get; set; }

    /// <summary>Whether the tile shows the big illustration. Unset: leave the reward's own.</summary>
    [JsonPropertyName("isBigImage")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? IsBigImage { get; set; }
}
