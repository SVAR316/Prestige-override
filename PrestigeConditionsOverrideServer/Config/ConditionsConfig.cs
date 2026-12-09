namespace PrestigeConditionsOverrideServer.Config;

/// <summary>conditions.json: prestige id -> non-quest requirements.</summary>
public sealed class ConditionsConfig : Dictionary<string, PrestigeNonQuestConfig>
{
    public ConditionsConfig() : base(StringComparer.Ordinal) { }
}
