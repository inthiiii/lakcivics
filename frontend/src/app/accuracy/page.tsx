import type { Metadata } from "next";
import AccuracyPage from "./view";

export const metadata: Metadata = { title: "Accuracy · LakCivics" };

export default function Page() {
  return <AccuracyPage />;
}
