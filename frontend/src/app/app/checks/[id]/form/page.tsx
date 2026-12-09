import FormPage from "./view";

// Signed-in only and reads this tab's sessionStorage, so it is never prerendered.
export const instant = false;

export default function Page() {
  return <FormPage />;
}
