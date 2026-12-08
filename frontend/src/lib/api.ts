import { getFirebaseAuth } from "@/lib/firebase";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const DISTRICTS = [
  "Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota",
  "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara",
  "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya",
] as const;

export type Role = "citizen" | "officer";
export type Lang = "en" | "si" | "ta";

export type Profile = {
  uid: string;
  role: Role;
  language: Lang;
  district: string | null;
  display_name: string | null;
  is_demo: boolean;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Fetch the backend with the signed-in user's Firebase ID token attached. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = getFirebaseAuth().currentUser;
  const headers = new Headers(init.headers);
  if (user) headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "Couldn't reach the LakCivics server. Check your connection and try again.");
  }
  if (!res.ok) {
    const detail = await res.json().then((b) => b?.detail).catch(() => null);
    throw new ApiError(res.status, typeof detail === "string" ? detail : "Something went wrong. Try again.");
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function homeFor(role: Role): string {
  return role === "officer" ? "/officer" : "/app";
}
