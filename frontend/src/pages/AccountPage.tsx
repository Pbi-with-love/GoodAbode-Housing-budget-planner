import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useFavorites } from "../favorites/FavoritesContext";
import { BUDGET_SETTINGS_PATH } from "../lib/budget";
import BudgetSettings from "../components/BudgetSettings";
import PasswordSettings from "../components/PasswordSettings";
import Navigation from "../components/Navigation";
import SavedHousingCard from "../components/SavedHousingCard";
import type { Collection } from "../lib/favorites";
import type { HousingOption } from "../lib/housing";
import {
  addToCollection,
  createCollection,
  deleteCollection,
  fetchCollectionItems,
  fetchCollections,
  fetchFavorites,
  removeFavorite,
  removeFromCollection,
  renameCollection,
} from "../services/favoritesService";
import "./AccountPage.css";

type Section = "account" | "favorites" | "collections" | "budget" | "settings";
type LoadStatus = "idle" | "loading" | "ready" | "error";

const SECTION_TITLES: Record<Section, string> = {
  account: "My Account",
  favorites: "My Favorites",
  collections: "Collections",
  budget: "Budget settings",
  settings: "Account settings",
};

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

type IconName =
  | "user"
  | "heart"
  | "collections"
  | "settings"
  | "logout"
  | "plus"
  | "edit"
  | "trash"
  | "back";

function iconContent(name: IconName): ReactNode {
  switch (name) {
    case "user":
      return (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M5 20c0-4 3-6 7-6s7 2 7 6" />
        </>
      );
    case "heart":
      return (
        <path d="M12 21s-7.5-4.9-9.8-9.2C.6 8.6 2.3 5 5.6 5c2 0 3.4 1.1 4.4 2.6C11 6.1 12.4 5 14.4 5c3.3 0 5 3.6 3.4 6.8C19.5 16.1 12 21 12 21z" />
      );
    case "collections":
      return (
        <>
          <path d="M12 3l9 5-9 5-9-5 9-5z" />
          <path d="M3 13l9 5 9-5" />
        </>
      );
    case "settings":
      return (
        <>
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        </>
      );
    case "logout":
      return (
        <>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </>
      );
    case "plus":
      return (
        <>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </>
      );
    case "edit":
      return (
        <>
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
          <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
        </>
      );
    case "trash":
      return (
        <>
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
        </>
      );
    case "back":
      return <polyline points="15 18 9 12 15 6" />;
  }
}

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconContent(name)}
    </svg>
  );
}

export default function AccountPage() {
  const { user, session, logout, updateProfile } = useAuth();
  const { refresh } = useFavorites();
  const navigate = useNavigate();

  const [searchParams] = useSearchParams();
  const location = useLocation();
  const requestedSection = searchParams.get("section");
  const legacyBudgetLink = requestedSection === "settings" && location.hash === "#housing-budget";
  const section: Section = legacyBudgetLink ? "budget" : requestedSection === "budget" || requestedSection === "settings" || requestedSection === "favorites" || requestedSection === "collections" ? requestedSection : "account";
  function setSection(next: Section) {
    const updated = new URLSearchParams(searchParams);
    if (next === "account") updated.delete("section");
    else updated.set("section", next);
    navigate({ pathname: "/account", search: updated.toString(), hash: next === "budget" ? "#housing-budget" : "" });
  }
  useEffect(() => {
    if (legacyBudgetLink) navigate(BUDGET_SETTINGS_PATH, { replace: true });
    if (section !== "budget" || location.hash !== "#housing-budget") return;
    const target = document.getElementById("housing-budget");
    target?.scrollIntoView?.({ block: "start" });
    target?.focus({ preventScroll: true });
  }, [section, location.hash, user, legacyBudgetLink, navigate]);
  const [favorites, setFavorites] = useState<HousingOption[] | null>(null);
  const [favoritesStatus, setFavoritesStatus] = useState<LoadStatus>("loading");
  const [collections, setCollections] = useState<Collection[] | null>(null);
  const [collectionsStatus, setCollectionsStatus] =
    useState<LoadStatus>("loading");
  const [openCollection, setOpenCollection] = useState<Collection | null>(null);
  const [collectionItems, setCollectionItems] = useState<HousingOption[] | null>(
    null,
  );
  const [collectionItemsStatus, setCollectionItemsStatus] =
    useState<LoadStatus>("idle");

  const [actionError, setActionError] = useState<string | null>(null);
  const [removingFavorites, setRemovingFavorites] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [removingFromCollection, setRemovingFromCollection] = useState<
    ReadonlySet<string>
  >(new Set());
  const [collectionAdding, setCollectionAdding] = useState(false);
  const [collectionName, setCollectionName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const [profileName, setProfileName] = useState(user?.name ?? "");
  const [savingName, setSavingName] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (!session) {
        setFavorites(null);
        setFavoritesStatus("idle");
        setCollections(null);
        setCollectionsStatus("idle");
        return;
      }

      setFavoritesStatus("loading");
      setCollectionsStatus("loading");

      // Load favorites and collections independently so a failure in one
      // (e.g. the collections table has not been migrated yet) never hides
      // the other.
      try {
        const loadedFavorites = await fetchFavorites(session);
        if (!cancelled) {
          setFavorites(loadedFavorites);
          setFavoritesStatus("ready");
        }
      } catch {
        if (!cancelled) {
          setFavoritesStatus("error");
        }
      }

      try {
        const loadedCollections = await fetchCollections(session);
        if (!cancelled) {
          setCollections(loadedCollections);
          setCollectionsStatus("ready");
        }
      } catch {
        if (!cancelled) {
          setCollectionsStatus("error");
        }
      }
    }

    void loadData();
    return () => {
      cancelled = true;
    };
  }, [session, reloadToken]);

  const loadCollections = useCallback(async () => {
    if (!session) {
      setCollections(null);
      setCollectionsStatus("idle");
      return;
    }

    setCollectionsStatus("loading");
    try {
      setCollections(await fetchCollections(session));
      setCollectionsStatus("ready");
    } catch {
      setCollectionsStatus("error");
    }
  }, [session]);

  const loadCollectionItems = useCallback(
    async (id: string) => {
      if (!session) {
        return;
      }

      setCollectionItemsStatus("loading");
      setCollectionItems(null);
      try {
        setCollectionItems(await fetchCollectionItems(session, id));
        setCollectionItemsStatus("ready");
      } catch {
        setCollectionItemsStatus("error");
      }
    },
    [session],
  );

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  async function handleRemoveFavorite(id: string) {
    if (!session) {
      return;
    }

    setActionError(null);
    setRemovingFavorites((current) => new Set(current).add(id));
    try {
      await removeFavorite(session, id);
      setFavorites((current) =>
        current ? current.filter((option) => option.id !== id) : current,
      );
      await refresh();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not remove the home.",
      );
    } finally {
      setRemovingFavorites((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  async function handleAddToCollection(collectionId: string, housingId: string) {
    if (!session) {
      return;
    }

    setActionError(null);
    try {
      await addToCollection(session, collectionId, housingId);
      await loadCollections();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not update the collection.",
      );
    }
  }

  async function handleRemoveFromCollection(housingId: string) {
    if (!session || !openCollection) {
      return;
    }

    setActionError(null);
    setRemovingFromCollection((current) => new Set(current).add(housingId));
    try {
      await removeFromCollection(session, openCollection.id, housingId);
      setCollectionItems((current) =>
        current ? current.filter((option) => option.id !== housingId) : current,
      );
      setOpenCollection((current) =>
        current ? { ...current, item_count: Math.max(0, current.item_count - 1) } : current,
      );
      await loadCollections();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not remove the home.",
      );
    } finally {
      setRemovingFromCollection((current) => {
        const next = new Set(current);
        next.delete(housingId);
        return next;
      });
    }
  }

  async function handleCreateCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }

    const name = collectionName.trim();
    if (!name) {
      return;
    }

    setActionError(null);
    setCollectionAdding(true);
    try {
      await createCollection(session, name);
      setCollectionName("");
      await loadCollections();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not create the collection.",
      );
    } finally {
      setCollectionAdding(false);
    }
  }

  function startRename(collection: Collection) {
    setRenamingId(collection.id);
    setRenameValue(collection.name);
  }

  async function submitRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !renamingId) {
      return;
    }

    const name = renameValue.trim();
    if (!name) {
      return;
    }

    setActionError(null);
    try {
      await renameCollection(session, renamingId, name);
      if (openCollection?.id === renamingId) {
        setOpenCollection((current) => (current ? { ...current, name } : current));
      }
      setRenamingId(null);
      await loadCollections();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not rename the collection.",
      );
    }
  }

  async function handleDeleteCollection(id: string) {
    if (!session) {
      return;
    }

    setActionError(null);
    try {
      await deleteCollection(session, id);
      if (openCollection?.id === id) {
        setOpenCollection(null);
        setCollectionItems(null);
        setCollectionItemsStatus("idle");
      }
      await loadCollections();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not delete the collection.",
      );
    }
  }

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }

    const name = profileName.trim();
    if (!name) {
      return;
    }

    setActionError(null);
    setProfileSaved(false);
    setSavingName(true);
    try {
      await updateProfile(name);
      setProfileSaved(true);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not update your profile.",
      );
    } finally {
      setSavingName(false);
    }
  }

  function openCollectionView(collection: Collection) {
    setOpenCollection(collection);
    void loadCollectionItems(collection.id);
  }

  function closeCollectionView() {
    setOpenCollection(null);
    setCollectionItems(null);
    setCollectionItemsStatus("idle");
  }

  if (!user || !session) {
    return (
      <div className="account-page">
        <Navigation />

        <main className="account-page__main">
          <div className="account-card">
            <p className="eyebrow">Account</p>
            <h1>You are not signed in</h1>
            <p className="account-card__description">
              Log in to view your favorites, collections and settings.
            </p>
            <Link className="account-card__link" to="/login" state={{ from: location.pathname + location.search + location.hash }}>
              Log in
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const currentUser = user;

  function navItemClass(target: Section): string {
    return `account-nav__item${section === target ? " account-nav__item--active" : ""}`;
  }

  function renderFavorites() {
    if (favoritesStatus === "loading") {
      return <p className="account-state">Loading your favorites…</p>;
    }

    if (favoritesStatus === "error") {
      return (
        <div className="account-state">
          <p>Could not load your favorites.</p>
          <button
            type="button"
            className="secondary"
            onClick={() => setReloadToken((current) => current + 1)}
          >
            Try again
          </button>
        </div>
      );
    }

    if (!favorites || favorites.length === 0) {
      return (
        <div className="account-empty">
          <h3>No saved homes yet</h3>
          <p>Tap the heart on any listing to save it here.</p>
          <Link className="account-link" to="/explore">
            Explore homes
          </Link>
        </div>
      );
    }

    return (
      <div className="account-grid">
        {favorites.map((option) => (
          <SavedHousingCard
            key={option.id}
            option={option}
            removeLabel="Remove from favorites"
            onRemove={() => void handleRemoveFavorite(option.id)}
            removing={removingFavorites.has(option.id)}
            collections={collections ?? []}
            onAddToCollection={(collectionId) =>
              void handleAddToCollection(collectionId, option.id)
            }
          />
        ))}
      </div>
    );
  }

  function renderCollectionList() {
    return (
      <>
        <form className="account-create-collection" onSubmit={handleCreateCollection}>
          <input
            type="text"
            value={collectionName}
            onChange={(event) => setCollectionName(event.target.value)}
            placeholder="New collection name, e.g. Near TAMK"
            aria-label="New collection name"
            maxLength={100}
          />
          <button type="submit" disabled={collectionAdding || !collectionName.trim()}>
            {collectionAdding ? "Creating…" : "Create"}
          </button>
        </form>

        {collectionsStatus === "loading" && (
          <p className="account-state">Loading collections…</p>
        )}

        {collectionsStatus === "error" && (
          <div className="account-state">
            <p>Could not load your collections.</p>
            <button
              type="button"
              className="secondary"
              onClick={() => void loadCollections()}
            >
              Try again
            </button>
          </div>
        )}

        {collectionsStatus === "ready" &&
          collections &&
          collections.length === 0 && (
            <div className="account-empty">
              <h3>No collections yet</h3>
              <p>Create one above to organise your saved homes.</p>
            </div>
          )}

        {collectionsStatus === "ready" && collections && collections.length > 0 && (
          <ul className="account-collections">
            {collections.map((collection) => (
              <li key={collection.id} className="account-collection">
                {renamingId === collection.id ? (
                  <form className="account-collection__rename" onSubmit={submitRename}>
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      aria-label={`Rename ${collection.name}`}
                      maxLength={100}
                      autoFocus
                    />
                    <button type="submit">Save</button>
                    <button type="button" onClick={() => setRenamingId(null)}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      className="account-collection__open"
                      onClick={() => openCollectionView(collection)}
                    >
                      <span className="account-collection__name">{collection.name}</span>
                      <span className="account-collection__count">
                        {collection.item_count}{" "}
                        {collection.item_count === 1 ? "home" : "homes"}
                      </span>
                    </button>
                    <div className="account-collection__actions">
                      <button
                        type="button"
                        className="account-icon-button"
                        aria-label={`Rename ${collection.name}`}
                        title="Rename"
                        onClick={() => startRename(collection)}
                      >
                        <Icon name="edit" />
                      </button>
                      <button
                        type="button"
                        className="account-icon-button account-icon-button--danger"
                        aria-label={`Delete ${collection.name}`}
                        title="Delete"
                        onClick={() => void handleDeleteCollection(collection.id)}
                      >
                        <Icon name="trash" />
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  function renderCollectionDetail() {
    if (!openCollection) {
      return null;
    }

    return (
      <>
        <button type="button" className="account-back" onClick={closeCollectionView}>
          <Icon name="back" />
          All collections
        </button>

        <div className="account-collection__detail-header">
          <h3>{openCollection.name}</h3>
          <span>
            {openCollection.item_count}{" "}
            {openCollection.item_count === 1 ? "home" : "homes"}
          </span>
        </div>

        {collectionItemsStatus === "loading" && (
          <p className="account-state">Loading collection…</p>
        )}

        {collectionItemsStatus === "error" && (
          <div className="account-state">
            <p>Could not load this collection.</p>
            <button
              type="button"
              className="secondary"
              onClick={() => void loadCollectionItems(openCollection.id)}
            >
              Try again
            </button>
          </div>
        )}

        {collectionItemsStatus === "ready" &&
          collectionItems &&
          collectionItems.length === 0 && (
            <div className="account-empty">
              <h3>This collection is empty</h3>
              <p>Add saved homes from your favorites.</p>
            </div>
          )}

        {collectionItemsStatus === "ready" &&
          collectionItems &&
          collectionItems.length > 0 && (
            <div className="account-grid">
              {collectionItems.map((option) => (
                <SavedHousingCard
                  key={option.id}
                  option={option}
                  removeLabel="Remove from collection"
                  onRemove={() => void handleRemoveFromCollection(option.id)}
                  removing={removingFromCollection.has(option.id)}
                />
              ))}
            </div>
          )}
      </>
    );
  }

  function renderSection() {
    switch (section) {
      case "favorites":
        return (
          <section className="account-panel">
            <p className="account-panel__intro">Homes you have saved.</p>
            {renderFavorites()}
          </section>
        );
      case "collections":
        return (
          <section className="account-panel">
            <p className="account-panel__intro">Group your saved homes.</p>
            {openCollection ? renderCollectionDetail() : renderCollectionList()}
          </section>
        );
      case "budget":
        return <section className="account-panel account-panel--budget"><BudgetSettings key={`budget-${session?.access_token}`} /></section>;
      case "settings":
        return (
          <section className="account-panel">
            <p className="account-panel__intro">Manage your profile.</p>

            <form className="account-form" onSubmit={handleSaveProfile}>
              <div className="account-form__field">
                <label htmlFor="profile-name">Display name</label>
                <input
                  id="profile-name"
                  type="text"
                  value={profileName}
                  onChange={(event) => setProfileName(event.target.value)}
                  maxLength={100}
                />
              </div>

              <div className="account-form__field">
                <label htmlFor="profile-email">Email</label>
                <input
                  id="profile-email"
                  type="email"
                  value={currentUser.email}
                  readOnly
                />
                <p className="account-form__hint">
                  Your email address is used to sign in and cannot be changed here.
                </p>
              </div>

              {profileSaved && (
                <p role="status" className="account-success">
                  Profile updated.
                </p>
              )}

              <button
                type="submit"
                className="account-primary"
                disabled={savingName || !profileName.trim()}
              >
                {savingName ? "Saving…" : "Save changes"}
              </button>
            </form>

            <PasswordSettings key={session?.access_token} />
          </section>
        );
      case "account":
      default:
        return (
          <section className="account-panel">
            <p className="account-panel__intro">Your personal details.</p>

            <dl className="account-fields">
              <div>
                <dt>Name</dt>
                <dd>{currentUser.name}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{currentUser.email}</dd>
              </div>
              <div>
                <dt>Member since</dt>
                <dd>{formatDate(currentUser.created_at)}</dd>
              </div>
            </dl>

            <button
              type="button"
              className="account-primary account-panel__edit"
              onClick={() => setSection("settings")}
            >
              Edit details
            </button>
          </section>
        );
    }
  }

  return (
    <div className="account-page">
      <Navigation />

      <main className="account-dashboard">
        <aside className="account-nav">
          <div className="account-nav__profile">
            <div className="account-nav__avatar">
              {currentUser.name.charAt(0).toUpperCase()}
            </div>
            <div className="account-nav__identity">
              <strong>{currentUser.name}</strong>
              <span>{currentUser.email}</span>
            </div>
          </div>

          <nav className="account-nav__sections" aria-label="Account sections">
            <button
              type="button"
              className={navItemClass("account")}
              aria-current={section === "account" ? "page" : undefined}
              onClick={() => setSection("account")}
            >
              <Icon name="user" />
              My Account
            </button>
            <button
              type="button"
              className={navItemClass("favorites")}
              aria-current={section === "favorites" ? "page" : undefined}
              onClick={() => setSection("favorites")}
            >
              <Icon name="heart" />
              My Favorites
            </button>
            <button
              type="button"
              className={navItemClass("collections")}
              aria-current={section === "collections" ? "page" : undefined}
              onClick={() => setSection("collections")}
            >
              <Icon name="collections" />
              Collections
            </button>
            <button type="button" className={navItemClass("budget")} aria-current={section === "budget" ? "page" : undefined} onClick={() => setSection("budget")}>
              <span aria-hidden="true">€</span>
              Budget settings
            </button>
            <button
              type="button"
              className={navItemClass("settings")}
              aria-current={section === "settings" ? "page" : undefined}
              onClick={() => setSection("settings")}
            >
              <Icon name="settings" />
              Account settings
            </button>
          </nav>

          <button
            type="button"
            className="account-nav__logout"
            onClick={() => void handleLogout()}
          >
            <Icon name="logout" />
            Log out
          </button>
        </aside>

        <div className="account-content">
          <h1 className="account-content__title">{SECTION_TITLES[section]}</h1>
          {actionError && (
            <p role="alert" className="account-error">
              {actionError}
            </p>
          )}
          {renderSection()}
        </div>
      </main>
    </div>
  );
}
