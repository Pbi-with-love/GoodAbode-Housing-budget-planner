import type { HousingOption } from "../lib/housing";
import { affordabilityLabel } from "../lib/affordability";

function HousingAffordability({ option }: { option: HousingOption }) {
  return (
    <p className={`housing-affordability housing-affordability--${option.budget_status}`}>
      {affordabilityLabel(option)}
    </p>
  );
}

export default HousingAffordability;
