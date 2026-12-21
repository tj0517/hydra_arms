import { notFound } from "next/navigation";

// Unknown URLs land here (lowest-priority catch-all) so the 404 renders inside the (main)
// layout with menu and footer, not as Next's bare root 404 (HA-3.18, audit 8).
export default function CatchAllNotFound() {
  notFound();
}
