import { useState, type FormEvent } from "react";
import { HOUSING_TYPES, type FormStatus } from "../lib/housing";
import type { HousingDraft } from "../services/housingService";

type HousingFormProps = {
  initial?: HousingDraft;
  submitLabel: string;
  status: FormStatus;
  errorMessage: string;
  onSubmit: (draft: HousingDraft) => void;
  onCancel?: () => void;
};

function HousingForm({
  initial,
  submitLabel,
  status,
  errorMessage,
  onSubmit,
  onCancel,
}: HousingFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [address, setAddress] = useState(initial?.location.address ?? "");
  const [city, setCity] = useState(initial?.location.city ?? "");
  const [postalCode, setPostalCode] = useState(
    initial?.location.postal_code ?? "",
  );
  const [country, setCountry] = useState(initial?.location.country ?? "");
  const [latitude, setLatitude] = useState(
    initial ? String(initial.location.latitude) : "",
  );
  const [longitude, setLongitude] = useState(
    initial ? String(initial.location.longitude) : "",
  );
  const [rent, setRent] = useState(initial ? String(initial.rent) : "");
  const [utilities, setUtilities] = useState(
    initial ? String(initial.utilities) : "0",
  );
  const [internet, setInternet] = useState(
    initial ? String(initial.internet) : "0",
  );
  const [bedrooms, setBedrooms] = useState(
    initial ? String(initial.bedrooms) : "0",
  );
  const [bathrooms, setBathrooms] = useState(
    initial ? String(initial.bathrooms) : "0",
  );
  const [sizeM2, setSizeM2] = useState(initial ? String(initial.size_m2) : "");
  const [housingType, setHousingType] = useState(
    initial?.housing_type ?? "studio",
  );
  const [images, setImages] = useState(initial ? initial.images.join("\n") : "");
  const [amenities, setAmenities] = useState(
    initial ? initial.amenities.join("\n") : "",
  );

  const submitting = status === "submitting";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    onSubmit({
      location: {
        address: address.trim(),
        city: city.trim(),
        postal_code: postalCode.trim(),
        country: country.trim(),
        latitude: Number(latitude),
        longitude: Number(longitude),
      },
      name: name.trim(),
      rent: Number(rent),
      utilities: Number(utilities),
      internet: Number(internet),
      bedrooms: Number(bedrooms),
      bathrooms: Number(bathrooms),
      size_m2: Number(sizeM2),
      housing_type: housingType,
      description: description.trim() || undefined,
      images: images
        .split("\n")
        .map((image) => image.trim())
        .filter(Boolean),
      amenities: amenities
        .split("\n")
        .map((amenity) => amenity.trim())
        .filter(Boolean),
    });
  }

  return (
    <form
      className="housing-form"
      aria-label="Housing option form"
      onSubmit={handleSubmit}
    >
      <div className="housing-form__group">
        <div className="housing-form__field housing-form__field--full">
          <label htmlFor="housing-name">Name</label>
          <input
            id="housing-name"
            name="name"
            type="text"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="housing-form__field housing-form__field--full">
          <label htmlFor="housing-description">Description</label>
          <textarea
            id="housing-description"
            name="description"
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-address">Address</label>
          <input
            id="housing-address"
            name="address"
            type="text"
            autoComplete="street-address"
            required
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-city">City</label>
          <input
            id="housing-city"
            name="city"
            type="text"
            autoComplete="address-level2"
            required
            value={city}
            onChange={(event) => setCity(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-postal-code">Postal code</label>
          <input
            id="housing-postal-code"
            name="postal_code"
            type="text"
            autoComplete="postal-code"
            required
            value={postalCode}
            onChange={(event) => setPostalCode(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-country">Country</label>
          <input
            id="housing-country"
            name="country"
            type="text"
            autoComplete="country-name"
            required
            value={country}
            onChange={(event) => setCountry(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-latitude">Latitude</label>
          <input
            id="housing-latitude"
            name="latitude"
            type="number"
            inputMode="decimal"
            step="any"
            min="-90"
            max="90"
            required
            value={latitude}
            onChange={(event) => setLatitude(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-longitude">Longitude</label>
          <input
            id="housing-longitude"
            name="longitude"
            type="number"
            inputMode="decimal"
            step="any"
            min="-180"
            max="180"
            required
            value={longitude}
            onChange={(event) => setLongitude(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-rent">Rent</label>
          <input
            id="housing-rent"
            name="rent"
            type="number"
            inputMode="decimal"
            step="any"
            min="0.01"
            required
            value={rent}
            onChange={(event) => setRent(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-utilities">Utilities</label>
          <input
            id="housing-utilities"
            name="utilities"
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            required
            value={utilities}
            onChange={(event) => setUtilities(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-internet">Internet</label>
          <input
            id="housing-internet"
            name="internet"
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            required
            value={internet}
            onChange={(event) => setInternet(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-bedrooms">Bedrooms</label>
          <input
            id="housing-bedrooms"
            name="bedrooms"
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            required
            value={bedrooms}
            onChange={(event) => setBedrooms(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-bathrooms">Bathrooms</label>
          <input
            id="housing-bathrooms"
            name="bathrooms"
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            required
            value={bathrooms}
            onChange={(event) => setBathrooms(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-size">Size (m²)</label>
          <input
            id="housing-size"
            name="size_m2"
            type="number"
            inputMode="decimal"
            step="any"
            min="0.01"
            required
            value={sizeM2}
            onChange={(event) => setSizeM2(event.target.value)}
          />
        </div>

        <div className="housing-form__field">
          <label htmlFor="housing-type">Housing type</label>
          <select
            id="housing-type"
            name="housing_type"
            required
            value={housingType}
            onChange={(event) =>
              setHousingType(event.target.value as typeof housingType)
            }
          >
            {HOUSING_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </div>

        <div className="housing-form__field housing-form__field--full">
          <label htmlFor="housing-images">Image URLs (one per line)</label>
          <textarea
            id="housing-images"
            name="images"
            rows={3}
            value={images}
            onChange={(event) => setImages(event.target.value)}
          />
        </div>

        <div className="housing-form__field housing-form__field--full">
          <label htmlFor="housing-amenities">Amenities (one per line)</label>
          <textarea
            id="housing-amenities"
            name="amenities"
            rows={3}
            value={amenities}
            onChange={(event) => setAmenities(event.target.value)}
          />
        </div>
      </div>

      {errorMessage && (
        <p className="housing-form__error" role="alert">
          {errorMessage}
        </p>
      )}

      <div className="housing-form__actions">
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}

        <button
          type="submit"
          className="housing-form__submit"
          disabled={submitting}
        >
          {submitting ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

export default HousingForm;
