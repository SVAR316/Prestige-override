using PrestigeConditionsOverrideServer.Web;

namespace PrestigeConditionsOverrideServer.Apply;

/// <summary>Result of one apply pass; serialises as <c>{ conditionChanges, questChanges, rewardChanges, levelChanges, warnings[] }</c>.</summary>
public sealed record ApplyReport(
    int ConditionChanges,
    int QuestChanges,
    int RewardChanges,
    int LevelChanges,
    IReadOnlyList<LocalizedText> Warnings)
{
    public static ApplyReport Empty { get; } = new(0, 0, 0, 0, []);
}

/// <summary>Shared state of one apply pass: warning collector and the verbose-log sink.</summary>
public sealed class ApplyContext(bool verbose, Action<string> logInfo)
{
    public List<LocalizedText> Warnings { get; } = [];

    /// <summary>Per-change line, only emitted when mod.json verboseLogging is on.</summary>
    public void Info(string message)
    {
        if (verbose)
        {
            logInfo($"[PrestigeConditionsOverride] {message}");
        }
    }

    public void Warn(string en, string ru) => Warnings.Add(new LocalizedText(en, ru));
}
