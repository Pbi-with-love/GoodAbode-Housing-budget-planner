import { Navigate } from "react-router-dom";
import { BUDGET_SETTINGS_PATH } from "../lib/budget";

// Keep existing bookmarks working after moving the editor into Settings.
export default function BudgetPage() {
  return <Navigate to={BUDGET_SETTINGS_PATH} replace />;
}
