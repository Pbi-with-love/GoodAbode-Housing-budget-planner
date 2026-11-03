import { useState, type FormEvent } from "react";
import type { FormStatus } from "../lib/housing";
import type { LocationDraft } from "../lib/location";
import LocationPicker, { type MapPosition } from "./LocationPicker";

type LocationFormProps = {
  initial?: LocationDraft;
  submitLabel: string;
  status: FormStatus;
  errorMessage: string;
  onSubmit: (draft: LocationDraft) => void;
  onCancel?: () => void;
};

function LocationForm({
  initial,
  submitLabel,
  status,
  errorMessage,
  onSubmit,
  onCancel,
}: LocationFormProps) {
  const [address, setAddress] = useState(initial?.address ?? "");
  const [city, setCity] = useState(initial?.city ?? "");
  const [postalCode, setPostalCode] = useState(initial?.postal_code ?? "");
  const [country, setCountry] = useState(initial?.country ?? "");
  const [position, setPosition] = useState<MapPosition | null>(initial ?? null);
  const [positionError, setPositionError] = useState("");

  const submitting = status === "submitting";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!position) {
      setPositionError("Choose a position on the map before saving.");
      return;
    }

    onSubmit({
      address: address.trim(),
      city: city.trim(),
      postal_code: postalCode.trim(),
      country: country.trim(),
      latitude: position.latitude,
      longitude: position.longitude,
    });
  }

  return (
    <form className="location-form" aria-label="Location form" onSubmit={handleSubmit}>
      <div className="location-form__group">
        <div className="location-form__field">
          <label htmlFor="location-address">Address</label>
          <input
            id="location-address"
            name="address"
            type="text"
            autoComplete="street-address"
            required
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </div>

        <div className="location-form__field">
          <label htmlFor="location-city">City</label>
          <input
            id="location-city"
            name="city"
            type="text"
            autoComplete="address-level2"
            required
            value={city}
            onChange={(event) => setCity(event.target.value)}
          />
        </div>

        <div className="location-form__field">
          <label htmlFor="location-postal-code">Postal code</label>
          <input
            id="location-postal-code"
            name="postal_code"
            type="text"
            autoComplete="postal-code"
            required
            value={postalCode}
            onChange={(event) => setPostalCode(event.target.value)}
          />
        </div>

        <div className="location-form__field">
          <label htmlFor="location-country">Country</label>
          <input
            id="location-country"
            name="country"
            type="text"
            autoComplete="country-name"
            required
            value={country}
            onChange={(event) => setCountry(event.target.value)}
          />
        </div>

        <LocationPicker value={position} onChange={(next) => { setPosition(next); setPositionError(""); }} />
      </div>

      {(errorMessage || positionError) && (
        <p className="location-form__error" role="alert">
          {positionError || errorMessage}
        </p>
      )}

      <div className="location-form__actions">
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}

        <button
          type="submit"
          className="location-form__submit"
          disabled={submitting}
        >
          {submitting ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

export default LocationForm;
