import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Messages unavailable | Ilé",
  description:
    "Guest-to-host messaging is not part of Ilé. Use Notifications for booking updates or contact support.",
  robots: { index: false, follow: false },
};

/** Guest-host messaging removed — redirect to notifications. */
export default function MessagesRemovedPage() {
  redirect("/notifications");
}
