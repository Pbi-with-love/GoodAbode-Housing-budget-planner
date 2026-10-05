import type { FormEvent } from "react";
import { invalidOptionField, type FormStatus } from "../lib/housing";

export type HousingField = "name" | "rent" | "utilities" | "internet";

type HousingFormProps = {
  name: string;
  rent: string;
  utilities: string;
  internet: string;
  status: FormStatus;
  feedback: string;
  hasOption: boolean;
  onFieldChange: (field: HousingField, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

function HousingForm({
  name,
  rent,
  utilities,
  internet,
  status,
  feedback,
  hasOption,
  onFieldChange,
  onSubmit,
}: HousingFormProps) {
  const invalidField = status === "error" ? invalidOptionField(feedback) : null;

  return (
    <section className="section">
      <h3>Housing option</h3>
      <form onSubmit={onSubmit}>
        <label htmlFor="name">Name</label>
        <input
          id="name"
          name="name"
          type="text"
          placeholder="e.g. Kaleva studio"
          value={name}
          onChange={(event) => onFieldChange("name", event.target.value)}
          aria-invalid={invalidField === "name"}
          aria-describedby={
            invalidField === "name" ? "housing-feedback" : undefined
          }
        />

        <label htmlFor="rent">Rent (€ / month)</label>
        <input
          id="rent"
          name="rent"
          type="number"
          inputMode="decimal"
          step="0.01"
          placeholder="e.g. 650.00"
          value={rent}
          onChange={(event) => onFieldChange("rent", event.target.value)}
          aria-invalid={invalidField === "rent"}
          aria-describedby={
            invalidField === "rent" ? "housing-feedback" : undefined
          }
        />

        <label htmlFor="utilities">Utilities (€ / month, optional)</label>
        <input
          id="utilities"
          name="utilities"
          type="number"
          inputMode="decimal"
          step="0.01"
          placeholder="e.g. 60.00"
          value={utilities}
          onChange={(event) => onFieldChange("utilities", event.target.value)}
          aria-invalid={invalidField === "utilities"}
          aria-describedby={
            invalidField === "utilities" ? "housing-feedback" : undefined
          }
        />

        <label htmlFor="internet">Internet (€ / month, optional)</label>
        <input
          id="internet"
          name="internet"
          type="number"
          inputMode="decimal"
          step="0.01"
          placeholder="e.g. 20.00"
          value={internet}
          onChange={(event) => onFieldChange("internet", event.target.value)}
          aria-invalid={invalidField === "internet"}
          aria-describedby={
            invalidField === "internet" ? "housing-feedback" : undefined
          }
        />

        <button type="submit" disabled={status === "submitting"}>
          {status === "submitting"
            ? "Saving…"
            : hasOption
              ? "Replace option"
              : "Add option"}
        </button>
      </form>

      <p
        id="housing-feedback"
        className={`feedback ${status}`}
        role="status"
        aria-live="polite"
      >
        {feedback}
      </p>
    </section>
  );
}

export default HousingForm;
