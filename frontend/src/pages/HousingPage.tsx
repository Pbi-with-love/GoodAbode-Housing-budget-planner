import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import HousingForm from "../components/HousingForm";
import Navigation from "../components/Navigation";
import { money, type FormStatus, type HousingOption } from "../lib/housing";
import {
  createHousingOption,
  deleteHousingOption,
  listHousingOptions,
  updateHousingOption,
  type HousingDraft,
} from "../services/housingService";
import "./HousingPage.css";

type ListStatus = "loading" | "success" | "error";

function optionToDraft(option: HousingOption): HousingDraft {
  return {
    location: {
      address: option.location.address,
      city: option.location.city,
      postal_code: option.location.postal_code,
      country: option.location.country,
      latitude: option.location.latitude,
      longitude: option.location.longitude,
    },
    name: option.name,
    rent: option.rent,
    utilities: option.utilities,
    internet: option.internet,
    bedrooms: option.bedrooms,
    bathrooms: option.bathrooms,
    size_m2: option.size_m2,
    housing_type: option.housing_type,
    description: option.description ?? undefined,
    images: option.images.map((image) => image.image_url),
    amenities: option.amenities.map((amenity) => amenity.name),
  };
}

function HousingPage() {
  const { session } = useAuth();
  const [options, setOptions] = useState<HousingOption[]>([]);
  const [listStatus, setListStatus] = useState<ListStatus>("loading");
  const [listError, setListError] = useState("");

  const [editing, setEditing] = useState<HousingOption | null>(null);
  const [formStatus, setFormStatus] = useState<FormStatus>("idle");
  const [formError, setFormError] = useState("");

  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    listHousingOptions()
      .then((loaded) => {
        if (cancelled) {
          return;
        }

        setOptions(loaded);
        setListStatus("success");
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }

        setOptions([]);
        setListError(
          error instanceof Error
            ? error.message
            : "Unable to load housing options.",
        );
        setListStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function retryLoadHousing() {
    setListStatus("loading");
    setListError("");

    try {
      setOptions(await listHousingOptions());
      setListStatus("success");
    } catch (error) {
      setOptions([]);
      setListError(
        error instanceof Error
          ? error.message
          : "Unable to load housing options.",
      );
      setListStatus("error");
    }
  }

  function resetForm() {
    setEditing(null);
    setFormStatus("idle");
    setFormError("");
  }

  async function handleSubmit(draft: HousingDraft) {
    setFormStatus("submitting");
    setFormError("");

    try {
      if (!session) {
        throw new Error("You must be logged in to save a housing option.");
      }

      if (editing) {
        await updateHousingOption(session, { id: editing.id, ...draft });
      } else {
        await createHousingOption(session, draft);
      }

      setOptions(await listHousingOptions());
      resetForm();
    } catch (error) {
      setFormStatus("error");
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to save housing option.",
      );
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setListError("");

    try {
      if (!session) {
        throw new Error("You must be logged in to delete a housing option.");
      }

      await deleteHousingOption(session, id);
      setOptions((current) =>
        current.filter((option) => option.id !== id),
      );

      if (editing?.id === id) {
        resetForm();
      }
    } catch (error) {
      setListError(
        error instanceof Error
          ? error.message
          : "Unable to delete housing option.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="housing-page">
      <Navigation />

      <main className="housing-page__main">
        <header className="housing-heading">
          <p className="eyebrow">Housing</p>
          <h1>Manage housing options</h1>
          <p className="housing-heading__description">
            Add, edit, and remove the housing options shown in the explorer.
          </p>
        </header>

        <section
          className="housing-editor"
          aria-labelledby="housing-editor-title"
        >
          <h2 id="housing-editor-title">
            {editing ? "Edit housing option" : "Add a housing option"}
          </h2>

          <HousingForm
            key={editing?.id ?? "new"}
            initial={editing ? optionToDraft(editing) : undefined}
            submitLabel={editing ? "Save changes" : "Add housing option"}
            status={formStatus}
            errorMessage={formError}
            onCancel={editing ? resetForm : undefined}
            onSubmit={(draft) => {
              void handleSubmit(draft);
            }}
          />
        </section>

        <section
          className="housing-list-section"
          aria-labelledby="housing-list-title"
        >
          <div className="housing-list-section__heading">
            <p className="eyebrow">All housing options</p>
            <h2 id="housing-list-title">
              {listStatus === "success"
                ? options.length === 1
                  ? "1 housing option"
                  : `${options.length} housing options`
                : "Housing options"}
            </h2>
          </div>

          {listStatus === "loading" && (
            <p className="housing-list-section__message" role="status">
              Loading housing options…
            </p>
          )}

          {listStatus === "error" && (
            <div className="housing-list-section__message" role="alert">
              <p>{listError || "Unable to load housing options."}</p>

              <button
                type="button"
                className="secondary"
                onClick={() => {
                  void retryLoadHousing();
                }}
              >
                Try again
              </button>
            </div>
          )}

          {listStatus === "success" && options.length === 0 && (
            <p className="housing-list-section__message">
              No housing options yet. Add the first one above.
            </p>
          )}

          {listStatus === "success" && options.length > 0 && (
            <ul className="housing-option-list">
              {options.map((option) => (
                <li key={option.id} className="housing-option-list__item">
                  <div className="housing-option-list__summary">
                    <h3>{option.name}</h3>
                    <p>
                      {option.location.address}, {option.location.city}
                    </p>
                    <p className="housing-option-list__total">
                      {money(option.total)} / month
                    </p>
                  </div>

                  <div className="housing-option-list__actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setEditing(option);
                        setFormStatus("idle");
                        setFormError("");
                      }}
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      className="housing-option-list__delete"
                      disabled={deletingId === option.id}
                      onClick={() => {
                        void handleDelete(option.id);
                      }}
                    >
                      {deletingId === option.id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

export default HousingPage;
