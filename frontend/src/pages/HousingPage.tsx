import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import HousingForm from "../components/HousingForm";
import Navigation from "../components/Navigation";
import { userRole, type AuthSession } from "../lib/auth";
import {
  money,
  type FormStatus,
  type HousingOption,
  type ListingAction,
  type ListingStatus,
} from "../lib/housing";
import {
  createHousingOption,
  deleteHousingOption,
  fetchMyListings,
  fetchAdminListings,
  listHousingOptions,
  transitionListing,
  updateHousingOption,
  type HousingDraft,
} from "../services/housingService";
import ListingPhotos from "../components/ListingPhotos";
import "./HousingPage.css";

type ListStatus = "loading" | "success" | "error";

type RowError = { id: string; message: string };

const STATUS_LABELS: Record<ListingStatus, string> = {
  draft: "Draft",
  published: "Published",
  rented: "Rented",
  archived: "Archived",
};

const ACTION_LABELS: Record<ListingAction, string> = {
  publish: "Publish",
  "mark-rented": "Mark rented",
  archive: "Archive",
};

// API-PLAN-02 §5: anything outside this table answers 409.
const ALLOWED_ACTIONS: Record<ListingStatus, ListingAction[]> = {
  draft: ["publish", "archive"],
  published: ["mark-rented", "archive"],
  rented: ["publish", "archive"],
  archived: [],
};

// The own-listings endpoint answers 403 for tenants; the page then browses the
// public search instead.
function isForbidden(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status: unknown }).status === 403
  );
}

async function loadListings(
  session: AuthSession | null,
  managesListings: boolean,
  admin = false,
): Promise<HousingOption[]> {
  if (!session || !managesListings) {
    return listHousingOptions();
  }

  try {
    return admin ? await fetchAdminListings(session) : await fetchMyListings(session);
  } catch (error) {
    if (!isForbidden(error)) {
      throw error;
    }

    return listHousingOptions();
  }
}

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
    amenities: option.amenities.map((amenity) => amenity.name),
  };
}

function HousingPage({ admin = false }: { admin?: boolean }) {
  const { session, user } = useAuth();
  const role = userRole(user);
  const managesListings =
    session !== null && (role === "landlord" || role === "admin");
  const [options, setOptions] = useState<HousingOption[]>([]);
  const [listStatus, setListStatus] = useState<ListStatus>("loading");
  const [listError, setListError] = useState("");

  const [showEditor, setShowEditor] = useState(!admin);
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [editing, setEditing] = useState<HousingOption | null>(null);
  const [formStatus, setFormStatus] = useState<FormStatus>("idle");
  const [formError, setFormError] = useState("");

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<RowError | null>(null);

  useEffect(() => {
    let cancelled = false;

    loadListings(session, managesListings, admin)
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
  }, [session, managesListings, admin]);

  async function retryLoadHousing() {
    setListStatus("loading");
    setListError("");

    try {
      setOptions(await loadListings(session, managesListings, admin));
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
    if (admin) setShowEditor(false);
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

      setOptions(await loadListings(session, managesListings, admin));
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

  function canManage(option: HousingOption): boolean {
    return managesListings && (role === "admin" || option.owner?.id === user?.id);
  }

  function actionsFor(option: HousingOption): ListingAction[] {
    if (!option.status) {
      return [];
    }

    const ownsListing =
      option.owner?.id === user?.id;

    if (!managesListings || (role !== "admin" && !ownsListing)) {
      return [];
    }

    return ALLOWED_ACTIONS[option.status];
  }

  async function handleTransition(id: string, action: ListingAction) {
    setTransitioningId(id);
    setRowError(null);

    try {
      if (!session) {
        throw new Error("You must be logged in to update a listing.");
      }

      const updated = await transitionListing(session, id, action);
      setOptions((current) =>
        current.map((option) => (option.id === updated.id ? updated : option)),
      );
    } catch (error) {
      setRowError({
        id,
        message:
          error instanceof Error
            ? error.message
            : "Unable to update the listing.",
      });
    } finally {
      setTransitioningId(null);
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

  if (admin && role !== "admin") return <div className="housing-page"><Navigation /><main className="housing-page__main"><h1>Admin access required</h1><p>Sign in with an administrator account to manage all apartments.</p></main></div>;
  const visibleOptions = options.filter(option => (!statusFilter || option.status === statusFilter) &&
    [option.name, option.location.address, option.owner?.name].join(" ").toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="housing-page">
      <Navigation />

      <main className="housing-page__main">
        <header className="housing-heading">
          <p className="eyebrow">Housing</p>
          <h1>{admin ? "Apartment dashboard" : managesListings ? "Manage housing options" : "Browse housing options"}</h1>
          <p className="housing-heading__description">
            {admin ? "Create apartments and manage listings from every landlord. Only published listings appear in Explore." : managesListings ? "Create drafts, add photos and publish your housing listings." : "View shared housing options. Listing management is available to landlords and administrators."}
          </p>
        </header>

        {admin && <p className="housing-admin-tools"><Link to="/admin/locations">Manage address records</Link></p>}
        {admin && <button type="button" className="secondary" onClick={() => { resetForm(); setShowEditor(!showEditor); }}>{showEditor ? "Close apartment form" : "Create apartment"}</button>}
        {managesListings && showEditor && <section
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
        </section>}

        {admin && <section className="housing-dashboard" aria-label="Listing overview">
          <div className="housing-dashboard__counts">{Object.entries(STATUS_LABELS).map(([status, label]) => <div key={status}><strong>{options.filter(o => o.status === status).length}</strong><span>{label}</span></div>)}</div>
          <label>Search apartments<input value={filter} onChange={e => setFilter(e.target.value)} type="search" /></label>
          <label>Listing status<select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="">All statuses</option>{Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </section>}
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

          {listStatus === "success" && options.length > 0 && visibleOptions.length === 0 && <p>No apartments match these filters.</p>}
          {listStatus === "success" && options.length > 0 && (
            <ul className="housing-option-list">
              {visibleOptions.map((option) => (
                <li
                  key={option.id}
                  className="housing-option-list__item"
                  aria-busy={transitioningId === option.id}
                >
                  <div className="housing-option-list__summary">
                    <div className="housing-option-list__title">
                      <h3>{option.name}</h3>
                      {option.status && (
                        <span
                          className={`housing-option-list__badge housing-option-list__badge--${option.status}`}
                        >
                          {STATUS_LABELS[option.status]}
                        </span>
                      )}
                    </div>
                    <p>
                      {option.location.address}, {option.location.city}
                    </p>
                    {admin && <p>Owner: {option.owner?.name ?? "Unassigned"}</p>}
                    <p className="housing-option-list__total">
                      {money(option.total)} / month
                    </p>

                    {rowError?.id === option.id && (
                      <p
                        className="housing-option-list__error"
                        role="alert"
                      >
                        {rowError.message}
                      </p>
                    )}
                  </div>

                  {canManage(option) && session && <ListingPhotos option={option} session={session} onChanged={async () => setOptions(await loadListings(session, managesListings, admin))} />}
                  {canManage(option) && <div className="housing-option-list__actions">
                    {actionsFor(option).map((action) => (
                      <button
                        key={action}
                        type="button"
                        className="secondary"
                        disabled={transitioningId === option.id}
                        onClick={() => {
                          void handleTransition(option.id, action);
                        }}
                      >
                        {ACTION_LABELS[action]}
                      </button>
                    ))}

                    <button
                      type="button"
                      className="secondary"
                      disabled={transitioningId === option.id}
                      onClick={() => {
                        setShowEditor(true);
                        setEditing(option);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                        setFormStatus("idle");
                        setFormError("");
                      }}
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      className="housing-option-list__delete"
                      disabled={
                        deletingId === option.id || transitioningId === option.id
                      }
                      onClick={() => {
                        void handleDelete(option.id);
                      }}
                    >
                      {deletingId === option.id ? "Deleting…" : "Delete"}
                    </button>
                  </div>}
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
