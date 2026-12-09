import OfficerDashboard from "./view";

// Signed-in only: the layout shows a spinner until Firebase auth resolves in the browser,
// so this page is never part of the prerender and can't be checked for instant navigation.
export const instant = false;

export default function Page() {
  return <OfficerDashboard />;
}
