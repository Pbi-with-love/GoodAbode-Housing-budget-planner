import { money, type HousingOption } from "../lib/housing";
import BudgetStatus from "./BudgetStatus";

type HousingSummaryProps = {
  option: HousingOption;
  budget: number | null;
  removing: boolean;
  onRemove: () => void;
};

function HousingSummary({
  option,
  budget,
  removing,
  onRemove,
}: HousingSummaryProps) {
  return (
    <section className="section" aria-label="Housing summary">
      <h3>Housing summary</h3>
      <div className={`summary ${option.status}`}>
        <h4>{option.name}</h4>
        <dl>
          <dt>Rent</dt>
          <dd>{money(option.rent)}</dd>
          <dt>Utilities</dt>
          <dd>{money(option.utilities)}</dd>
          <dt>Internet</dt>
          <dd>{money(option.internet)}</dd>
        </dl>
        <p className="total">
          {money(option.total)} <span className="total__period">/ month</span>
        </p>
        <BudgetStatus option={option} budget={budget} />
        <button
          type="button"
          className="secondary"
          onClick={onRemove}
          disabled={removing}
        >
          Remove option
        </button>
      </div>
    </section>
  );
}

export default HousingSummary;
