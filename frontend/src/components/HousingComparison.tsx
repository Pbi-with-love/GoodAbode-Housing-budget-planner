import { useRef, useState } from "react";
import { money, type HousingOption } from "../lib/housing";
import HousingAffordability from "./HousingAffordability";

type Props = {
  options: HousingOption[];
  budgetAmount: number | null;
  onRemove: (id: string) => void;
  onClear: () => void;
};

function HousingComparison({ options, budgetAmount, onRemove, onClear }: Props) {
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const visible = expanded && options.length >= 2;

  if (options.length === 0) return null;

  function remove(id: string) {
    if (options.length <= 2) {
      setExpanded(false);
      trigger.current?.focus();
    }
    onRemove(id);
  }

  return (
    <section className="housing-comparison" aria-label="Selected housing comparison">
      <div className="housing-comparison__bar">
        <p role="status">{options.length} of 3 homes selected</p>
        <ul className="housing-comparison__selected">
          {options.map((option) => (
            <li key={option.id}>
              {option.name}
              <button type="button" aria-label={`Remove ${option.name} from comparison`} onClick={() => remove(option.id)}>Remove</button>
            </li>
          ))}
        </ul>
        <button ref={trigger} type="button" aria-expanded={visible} aria-controls="housing-comparison-table" disabled={options.length < 2} onClick={() => setExpanded(!visible)}>
          {visible ? "Close comparison" : "Compare selected homes"}
        </button>
        <button type="button" onClick={() => { setExpanded(false); onClear(); }}>Clear comparison</button>
      </div>
      {visible && (
        <div className="housing-comparison__scroll" role="region" aria-label="Housing cost comparison" tabIndex={0}>
          <table id="housing-comparison-table">
            <caption>Monthly housing costs. Transport, food, deposits and furniture are excluded.</caption>
            <thead><tr><th scope="col">Cost or detail</th>{options.map((option) => <th scope="col" key={option.id}>{option.name}</th>)}</tr></thead>
            <tbody>
              {([
                ["Location", (o) => `${o.location.address}, ${o.location.city}`],
                ["Rent", (o) => money(o.rent)],
                ["Utilities", (o) => money(o.utilities)],
                ["Internet", (o) => money(o.internet)],
                ["Monthly housing total", (o) => money(o.total)],
                ["Bedrooms", (o) => String(o.bedrooms)],
                ["Size", (o) => `${o.size_m2} m²`],
              ] satisfies [string, (option: HousingOption) => string][]).map(([label, value]) => (
                <tr key={label}><th scope="row">{label}</th>{options.map((option) => <td key={option.id}>{value(option)}</td>)}</tr>
              ))}
              <tr><th scope="row">Monthly housing budget</th>{options.map((option) => <td key={option.id}>{budgetAmount === null ? "Not set or unavailable" : money(budgetAmount)}</td>)}</tr>
              <tr><th scope="row">Budget difference</th>{options.map((option) => <td key={option.id}>{budgetAmount === null ? "Set a housing budget to compare" : <HousingAffordability option={option} />}</td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default HousingComparison;
