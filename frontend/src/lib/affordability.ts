import { money, type HousingOption } from "./housing";

export function affordabilityLabel(option: HousingOption): string {
  if (option.budget_status === "within" && typeof option.remaining === "number" && Number.isFinite(option.remaining)) {
    return `${money(option.remaining)} below housing budget`;
  }
  if (option.budget_status === "over" && typeof option.over_by === "number" && Number.isFinite(option.over_by)) {
    return option.over_by === 0
      ? "Exactly matches your housing budget"
      : `${money(option.over_by)} over housing budget`;
  }
  return "Budget comparison unavailable";
}
