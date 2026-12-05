import type { HousingOption } from "./housing";

export type ReadinessCheckKey =
  | "photos"
  | "description"
  | "rent"
  | "size_m2"
  | "bedrooms"
  | "available_from"
  | "deposit"
  | "amenities";

export type ReadinessCheck = {
  key: ReadinessCheckKey;
  label: string;
  passed: boolean;
  blocksPublish: boolean;
};

export type ListingReadiness = {
  checks: ReadinessCheck[];
  completed: number;
  total: number;
  missing: ReadinessCheck[];
  isReady: boolean;
  canPublish: boolean;
  publishBlocker: string | null;
};

/**
 * Evaluates client-side listing readiness from existing fields.
 * Only missing photos blocks Publish (matching the backend's 409 listing_has_no_images rule);
 * all other items are warnings to help landlords improve listing quality.
 */
export function evaluateListingReadiness(option: HousingOption): ListingReadiness {
  const checks: ReadinessCheck[] = [
    {
      key: "photos",
      label: "photos",
      passed: option.images.length >= 1,
      blocksPublish: true,
    },
    {
      key: "description",
      label: "description",
      passed:
        typeof option.description === "string" &&
        option.description.trim().length > 0,
      blocksPublish: false,
    },
    {
      key: "rent",
      label: "rent",
      passed:
        typeof option.rent === "number" &&
        Number.isFinite(option.rent) &&
        option.rent > 0,
      blocksPublish: false,
    },
    {
      key: "size_m2",
      label: "size",
      passed:
        typeof option.size_m2 === "number" &&
        Number.isFinite(option.size_m2) &&
        option.size_m2 > 0,
      blocksPublish: false,
    },
    {
      key: "bedrooms",
      label: "bedrooms",
      passed:
        typeof option.bedrooms === "number" &&
        Number.isFinite(option.bedrooms) &&
        (option.bedrooms > 0 ||
          (option.housing_type === "studio" && option.bedrooms >= 0)),
      blocksPublish: false,
    },
    {
      key: "available_from",
      label: "available from",
      passed:
        typeof option.available_from === "string" &&
        option.available_from.trim().length > 0,
      blocksPublish: false,
    },
    {
      key: "deposit",
      label: "deposit",
      passed:
        typeof option.deposit === "number" &&
        Number.isFinite(option.deposit) &&
        option.deposit >= 0,
      blocksPublish: false,
    },
    {
      key: "amenities",
      label: "amenities",
      passed: option.amenities.length >= 1,
      blocksPublish: false,
    },
  ];

  const completed = checks.filter((check) => check.passed).length;
  const missing = checks.filter((check) => !check.passed);
  const canPublish = checks.every((check) => !check.blocksPublish || check.passed);

  return {
    checks,
    completed,
    total: checks.length,
    missing,
    isReady: completed === checks.length,
    canPublish,
    publishBlocker: canPublish ? null : "Add at least 1 photo to publish.",
  };
}
