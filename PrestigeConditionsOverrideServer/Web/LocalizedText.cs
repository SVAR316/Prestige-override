namespace PrestigeConditionsOverrideServer.Web;

/// <summary>A message in both UI languages; serialises as <c>{ en, ru }</c>.</summary>
public record LocalizedText(string En, string Ru)
{
    public static LocalizedText Same(string text) => new(text, text);
}

/// <summary>A validation failure carrying its bilingual message.</summary>
public sealed class LocalizedException(LocalizedText text) : Exception(text.En)
{
    public LocalizedText Text { get; } = text;
}
