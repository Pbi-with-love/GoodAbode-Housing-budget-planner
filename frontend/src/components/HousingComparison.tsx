import { useEffect, useRef, useState } from "react";
import { money, type HousingOption } from "../lib/housing";
import HousingAffordability from "./HousingAffordability";
import "./HousingComparison.css";

type Props = {
  options: HousingOption[];
  budgetAmount: number | null;
  onRemove: (id: string) => void;
  onClear: () => void;
};

function HousingComparison({ options, budgetAmount, onRemove, onClear }: Props) {
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const clear = useRef<HTMLButtonElement>(null);
  const visible = expanded && options.length >= 2;

  useEffect(() => {
    const element = dialog.current;
    const returnTarget = trigger.current;
    const clearTarget = clear.current;
    if (!visible || !element) return;
    element.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      if (!returnTarget?.disabled) returnTarget?.focus();
      else clearTarget?.focus();
    };
  }, [visible]);

  if (options.length === 0) return null;

  function remove(id: string) {
    if (options.length <= 2) setExpanded(false);
    onRemove(id);
  }

  function removeButton(option: HousingOption) {
    return <button type="button" className="comparison-icon" title={`Remove ${option.name}`} aria-label={`Remove ${option.name} from comparison`} onClick={() => remove(option.id)}><span aria-hidden="true">×</span></button>;
  }

  return (
    <>
      <section className="housing-comparison" aria-label="Selected housing comparison">
        <div className="housing-comparison__bar">
          <p role="status">{options.length} of 3 homes selected</p>
          <ul className="housing-comparison__selected">
            {options.map((option) => <li key={option.id}><span title={option.name}>{option.name}</span>{removeButton(option)}</li>)}
          </ul>
          <button ref={trigger} className="comparison-open" type="button" aria-haspopup="dialog" disabled={options.length < 2} onClick={() => setExpanded(true)}>Compare selected homes</button>
          <button ref={clear} type="button" onClick={() => { setExpanded(false); onClear(); }}>Clear all</button>
        </div>
      </section>
      <dialog ref={dialog} className="comparison-dialog" aria-labelledby="comparison-title" onCancel={() => setExpanded(false)} onClose={() => setExpanded(false)}>
        <header className="comparison-dialog__header">
          <div>
            <h2 id="comparison-title">Compare housing costs</h2>
            <p>{budgetAmount === null ? "Housing budget not set or unavailable" : `Your monthly housing budget: ${money(budgetAmount)}`}</p>
            <p>Rent, utilities and internet per month. Food, transport and moving costs are excluded.</p>
          </div>
          <button type="button" className="comparison-icon" title="Close comparison" aria-label="Close comparison" autoFocus onClick={() => setExpanded(false)}>×</button>
        </header>
        <div className="housing-comparison__scroll" role="region" aria-label="Housing cost comparison" tabIndex={0}>
          <table>
            <caption className="visually-hidden">Monthly housing cost comparison</caption>
            <thead><tr><th scope="col">Monthly costs</th>{options.map((option) => <th scope="col" key={option.id}><div className="comparison-home"><span>{option.name}</span>{removeButton(option)}</div></th>)}</tr></thead>
            <tbody>
              <tr className="comparison-total"><th scope="row">Monthly housing total</th>{options.map((option) => <td key={option.id}>{money(option.total)}</td>)}</tr>
              <tr className="comparison-difference"><th scope="row">Budget difference</th>{options.map((option) => <td key={option.id}>{budgetAmount === null ? "Set a housing budget to compare" : <HousingAffordability option={option} />}</td>)}</tr>
              {([
                ["Rent", (o) => money(o.rent)],
                ["Utilities", (o) => money(o.utilities)],
                ["Internet", (o) => money(o.internet)],
                ["Location", (o) => `${o.location.address}, ${o.location.city}`],
                ["Bedrooms", (o) => String(o.bedrooms)],
                ["Size", (o) => `${o.size_m2} m²`],
              ] satisfies [string, (option: HousingOption) => string][]).map(([label, value]) => (
                <tr key={label}><th scope="row">{label}</th>{options.map((option) => <td key={option.id}>{value(option)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </dialog>
    </>
  );
}

export default HousingComparison;
