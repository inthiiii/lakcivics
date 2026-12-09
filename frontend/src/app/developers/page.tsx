import type { Metadata } from "next";
import DevelopersPage from "./view";

export const metadata: Metadata = { title: "Public rules API · LakCivics" };

export default function Page() {
  return <DevelopersPage />;
}
