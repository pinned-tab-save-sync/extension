import { useId } from "react";
import type { StartupPreference } from "@/lib/storage/keys";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";

interface StartupGroupSelectProps {
  /** The id of the element that labels the control. */
  labelledBy: string;
  /** Saved group names, in display order. */
  groupNames: string[];
  startupPreference: StartupPreference;
  onStartupPreferenceChange: (preference: StartupPreference) => void;
}

const LAST_USED_VALUE = "lastUsed";
const NONE_VALUE = "none";
/** Prefixed, so a group named "none" or "lastUsed" cannot be mistaken for those options. */
const GROUP_VALUE_PREFIX = "group:";

function toSelectValue(preference: StartupPreference): string {
  return preference.kind === "group" ? `${GROUP_VALUE_PREFIX}${preference.name}` : preference.kind;
}

function toStartupPreference(selectValue: string): StartupPreference {
  if (selectValue.startsWith(GROUP_VALUE_PREFIX)) {
    return { kind: "group", name: selectValue.slice(GROUP_VALUE_PREFIX.length) };
  }

  return selectValue === NONE_VALUE ? { kind: "none" } : { kind: "lastUsed" };
}

/** Drop-down for what a browser launch opens: the last used group, no group, or one of the saved groups. */
export function StartupGroupSelect({ labelledBy, groupNames, startupPreference, onStartupPreferenceChange }: StartupGroupSelectProps) {
  const triggerId = useId();

  return (
    <Select value={toSelectValue(startupPreference)} onValueChange={(selectValue) => onStartupPreferenceChange(toStartupPreference(selectValue))}>
      {/* Named by the label and then its own text, so the current choice is read out too */}
      <SelectTrigger id={triggerId} aria-labelledby={`${labelledBy} ${triggerId}`} className="w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value={LAST_USED_VALUE}>Reopen last used group</SelectItem>
        <SelectItem value={NONE_VALUE}>Don't load a group</SelectItem>
        {groupNames.length > 0 && <SelectSeparator />}
        {groupNames.map((name) => (
          <SelectItem key={name} value={`${GROUP_VALUE_PREFIX}${name}`}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
