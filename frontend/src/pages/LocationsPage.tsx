import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { userRole } from "../lib/auth";
import { useAuth } from "../auth/AuthContext";
import LocationForm from "../components/LocationForm";
import Navigation from "../components/Navigation";
import type { FormStatus } from "../lib/housing";
import type { Location, LocationDraft } from "../lib/location";
import {
  createLocation,
  deleteLocation,
  listLocations,
  updateLocation,
} from "../services/locationService";
import "./LocationsPage.css";

type ListStatus = "loading" | "success" | "error";

function LocationsPage() {
  const { session, user } = useAuth();
  const isAdmin = session !== null && userRole(user) === "admin";
  const [locations, setLocations] = useState<Location[]>([]);
  const [listStatus, setListStatus] = useState<ListStatus>("loading");
  const [listError, setListError] = useState("");

  const [editing, setEditing] = useState<Location | null>(null);
  const [formStatus, setFormStatus] = useState<FormStatus>("idle");
  const [formError, setFormError] = useState("");

  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;

    listLocations()
      .then((loaded) => {
        if (cancelled) {
          return;
        }

        setLocations(loaded);
        setListStatus("success");
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }

        setLocations([]);
        setListError(
          error instanceof Error ? error.message : "Unable to load locations.",
        );
        setListStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  async function retryLoadLocations() {
    setListStatus("loading");
    setListError("");

    try {
      const loaded = await listLocations();

      setLocations(loaded);
      setListStatus("success");
    } catch (error) {
      setLocations([]);
      setListError(
        error instanceof Error ? error.message : "Unable to load locations.",
      );
      setListStatus("error");
    }
  }

  function resetForm() {
    setEditing(null);
    setFormStatus("idle");
    setFormError("");
  }

  async function handleSubmit(draft: LocationDraft) {
    setFormStatus("submitting");
    setFormError("");

    try {
      if (!session) {
        throw new Error("You must be logged in to save a location.");
      }

      if (editing) {
        await updateLocation(session, editing.id, draft);
      } else {
        await createLocation(session, draft);
      }

      setLocations(await listLocations());
      resetForm();
    } catch (error) {
      setFormStatus("error");
      setFormError(
        error instanceof Error ? error.message : "Unable to save location.",
      );
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setListError("");

    try {
      if (!session) {
        throw new Error("You must be logged in to delete a location.");
      }

      await deleteLocation(session, id);
      setLocations((current) =>
        current.filter((location) => location.id !== id),
      );

      if (editing?.id === id) {
        resetForm();
      }
    } catch (error) {
      setListError(
        error instanceof Error ? error.message : "Unable to delete location.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  if (!isAdmin) return <div className="locations-page"><Navigation /><main className="locations-page__main"><h1>Admin access required</h1><p>Address maintenance is available to administrators.</p></main></div>;
  return (
    <div className="locations-page">
      <Navigation />

      <main className="locations-page__main">
        <p className="housing-admin-tools"><Link to="/admin">Back to apartment dashboard</Link></p>
        <header className="locations-heading">
          <p className="eyebrow">Locations</p>
          <h1>Address maintenance</h1>
          <p className="locations-heading__description">
            Manage address records used by apartments. Addresses linked to a listing cannot be deleted. To edit or delete an apartment, use the apartment dashboard.
          </p>
        </header>

        <section
          className="location-editor"
          aria-labelledby="location-editor-title"
        >
          <h2 id="location-editor-title">
            {editing ? "Edit location" : "Add a location"}
          </h2>

          <LocationForm
            key={editing?.id ?? "new"}
            initial={editing ?? undefined}
            submitLabel={editing ? "Save changes" : "Add location"}
            status={formStatus}
            errorMessage={formError}
            onCancel={editing ? resetForm : undefined}
            onSubmit={(draft) => {
              void handleSubmit(draft);
            }}
          />
        </section>

        <section
          className="location-list-section"
          aria-labelledby="location-list-title"
        >
          <div className="location-list-section__heading">
            <p className="eyebrow">All locations</p>
            <h2 id="location-list-title">
              {listStatus === "success"
                ? locations.length === 1
                  ? "1 location"
                  : `${locations.length} locations`
                : "Locations"}
            </h2>
          </div>

          {listStatus === "loading" && (
            <p className="location-list-section__message" role="status">
              Loading locations…
            </p>
          )}

          {listStatus === "error" && (
            <div className="location-list-section__message" role="alert">
              <p>{listError || "Unable to load locations."}</p>

              <button
                type="button"
                className="secondary"
                onClick={() => {
                  void retryLoadLocations();
                }}
              >
                Try again
              </button>
            </div>
          )}

          {listStatus === "success" && locations.length === 0 && (
            <p className="location-list-section__message">
              No locations yet. Add the first one above.
            </p>
          )}

          {listStatus === "success" && locations.length > 0 && (
            <ul className="location-list">
              {locations.map((location) => (
                <li key={location.id} className="location-list__item">
                  <div className="location-list__summary">
                    <h3>{location.address}</h3>
                    <p>
                      {[location.postal_code, location.city, location.country]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>

                  <div className="location-list__actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setEditing(location);
                        setFormStatus("idle");
                        setFormError("");
                      }}
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      className="location-list__delete"
                      disabled={deletingId === location.id}
                      onClick={() => {
                        void handleDelete(location.id);
                      }}
                    >
                      {deletingId === location.id ? "Deleting…" : "Delete"}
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

export default LocationsPage;
