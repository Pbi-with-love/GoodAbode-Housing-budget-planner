import type { FormEvent } from "react";
import {
  invalidOptionField,
  type FormStatus,
  type HousingField,
  type HousingFormValues,
} from "../lib/housing";

type HousingFormProps = {
  values: HousingFormValues;
  status: FormStatus;
  feedback: string;
  hasOption: boolean;
  onFieldChange: (field: HousingField, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

type FieldProps = {
  id: HousingField;
  label: string;
  value: string;
  invalidField: HousingField | null;
  hint?: string;
  type?: "text" | "number";
  step?: string;
  min?: string;
  placeholder?: string;
  onFieldChange: (field: HousingField, value: string) => void;
};

function Field({
  id,
  label,
  value,
  invalidField,
  hint,
  type = "text",
  step,
  min,
  placeholder,
  onFieldChange,
}: FieldProps) {
  const invalid = invalidField === id;

  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={id}
        type={type}
        inputMode={type === "number" ? "decimal" : undefined}
        step={step}
        min={min}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onFieldChange(id, event.target.value)}
        aria-invalid={invalid}
        aria-describedby={invalid ? "housing-feedback" : undefined}
      />
      {hint && <p className="field-hint">{hint}</p>}
    </>
  );
}

function HousingForm({
  values,
  status,
  feedback,
  hasOption,
  onFieldChange,
  onSubmit,
}: HousingFormProps) {
  const invalidField = status === "error" ? invalidOptionField(feedback) : null;
  const field = (
    id: HousingField,
    label: string,
    extra: Partial<FieldProps> = {},
  ) => (
    <Field
      key={id}
      id={id}
      label={label}
      value={values[id]}
      invalidField={invalidField}
      onFieldChange={onFieldChange}
      {...extra}
    />
  );

  return (
    <section className="section">
      <h3>Housing option</h3>

      <form onSubmit={onSubmit}>
        <fieldset>
          <legend>Basics</legend>
          {field("name", "Name", { placeholder: "e.g. Kaleva studio" })}
          {field("address", "Address", { placeholder: "e.g. Kalevantie 1" })}
          {field("postal_code", "Postal code", { placeholder: "e.g. 33100" })}
          {field("city", "City")}
          {field("country", "Country")}
        </fieldset>

        <fieldset>
          <legend>Location on the map</legend>
          {field("latitude", "Latitude", {
            type: "number",
            step: "any",
            placeholder: "e.g. 61.4978",
          })}
          {field("longitude", "Longitude", {
            type: "number",
            step: "any",
            placeholder: "e.g. 23.7610",
          })}
          <p className="field-hint">
            Used for the map pin. The defaults point at Tampere city centre.
          </p>
        </fieldset>

        <fieldset>
          <legend>Monthly costs</legend>
          {field("rent", "Rent (€ / month)", {
            type: "number",
            step: "0.01",
            placeholder: "e.g. 650.00",
          })}
          {field("utilities", "Utilities (€ / month, optional)", {
            type: "number",
            step: "0.01",
            placeholder: "e.g. 60.00",
          })}
          {field("internet", "Internet (€ / month, optional)", {
            type: "number",
            step: "0.01",
            placeholder: "e.g. 20.00",
          })}
        </fieldset>

        <fieldset>
          <legend>Home</legend>
          {field("bedrooms", "Bedrooms", {
            type: "number",
            step: "1",
            min: "0",
            placeholder: "e.g. 1",
          })}
          {field("bathrooms", "Bathrooms", {
            type: "number",
            step: "1",
            min: "0",
            placeholder: "e.g. 1",
          })}
          {field("size_m2", "Size (m²)", {
            type: "number",
            step: "0.1",
            min: "0",
            placeholder: "e.g. 35.5",
          })}
        </fieldset>

        <fieldset>
          <legend>Details (optional)</legend>
          {field("amenities", "Amenities", {
            hint: "Comma separated, e.g. sauna, balcony",
          })}
          {field("images", "Image URLs", {
            hint: "Comma separated links to photos",
          })}
          <label htmlFor="description">Description</label>
          <textarea
            id="description"
            name="description"
            rows={3}
            value={values.description}
            onChange={(event) =>
              onFieldChange("description", event.target.value)
            }
            aria-invalid={invalidField === "description"}
            aria-describedby={
              invalidField === "description" ? "housing-feedback" : undefined
            }
          />
        </fieldset>

        <button type="submit" disabled={status === "submitting"}>
          {status === "submitting"
            ? "Saving…"
            : hasOption
              ? "Save changes"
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
