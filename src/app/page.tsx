import Image from "next/image";
import SearchBar from "@/components/SearchBar";
import DestinationTile from "@/components/DestinationTile";
import HostCTA from "@/components/HostCTA";
import StaysExplorer from "@/components/StaysExplorer";
import { getPublishedProperties } from "@/../backend/src/modules/properties/properties.service";
import { Property } from "@/types";
import { Download, Home, Eye, ShieldCheck } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let stays: Property[] = [];
  try {
    const result = await getPublishedProperties({ limit: 50, offset: 0 });
    if (result && Array.isArray(result.properties)) {
      stays = result.properties as unknown as Property[];
    }
  } catch (err) {
    console.warn("[HomePage] DB properties load failed — showing empty marketplace:", err);
  }

  const abujaStays = stays.filter((s) => (s.city || "").toLowerCase() === "abuja");
  const lagosStays = stays.filter((s) => (s.city || "").toLowerCase() === "lagos");

  const uniqueAreas = (list: Property[]) =>
    Array.from(new Set(list.map((s) => s.neighborhood).filter(Boolean))).slice(0, 4);

  const destinations = [
    {
      id: "abuja",
      name: "Abuja",
      state: "FCT",
      tagline:
        "From Maitama and Wuse to Jabi and Guzape, discover places to stay across Nigeria's capital.",
      image:
        "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1400&q=85",
      stayCount: abujaStays.length,
      neighborhoods: uniqueAreas(abujaStays),
    },
    {
      id: "lagos",
      name: "Lagos",
      state: "Lagos State",
      tagline:
        "From Victoria Island to Ikoyi and beyond, find a comfortable base for your time in Lagos.",
      image:
        "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1400&q=85",
      stayCount: lagosStays.length,
      neighborhoods: uniqueAreas(lagosStays),
    },
  ];

  const benefits = [
    {
      icon: Home,
      title: "Stays worth coming home to",
      body: "Explore selected apartments with clear photos and useful details before you book.",
    },
    {
      icon: Eye,
      title: "Know what to expect",
      body: "See important amenities, location details and property information upfront.",
    },
    {
      icon: ShieldCheck,
      title: "Book with greater confidence",
      body: "We review properties before they join Ilé, helping you make a more informed choice.",
    },
  ];

  return (
    <div className="w-full">
      {/* 1. Hero Section */}
      <section className="relative w-full min-h-[580px] sm:min-h-[650px] lg:min-h-[700px] flex items-center justify-center z-20">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <Image
            src="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=2400&q=85"
            alt="Comfortable modern short-stay apartment interior"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.56)_0%,rgba(0,0,0,0.26)_60%,rgba(0,0,0,0.18)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/40 to-transparent" />
        </div>

        <div className="relative z-20 w-full max-w-6xl mx-auto px-6 sm:px-8 lg:px-12 py-16 sm:py-24 text-center flex flex-col items-center">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs sm:text-sm uppercase tracking-[0.2em] text-white/90 font-medium [text-shadow:0_1px_6px_rgba(0,0,0,0.65)]">
              Your Home Away From Home
            </p>
            <h1 className="font-display text-[38px] sm:text-[52px] lg:text-[62px] text-white font-normal leading-[1.08] tracking-tight text-balance [text-shadow:0_2px_14px_rgba(0,0,0,0.7)]">
              Find a place that feels like home.
            </h1>
            <p className="text-[16px] sm:text-[18px] text-white/95 max-w-2xl mx-auto font-light leading-relaxed text-pretty [text-shadow:0_1px_8px_rgba(0,0,0,0.7)]">
              Discover comfortable, carefully selected apartments in Abuja and Lagos. Whether you&apos;re travelling for work, visiting family or taking a break, find a stay that feels right.
            </p>
          </div>

          <div className="mt-10 sm:mt-12 w-full">
            <SearchBar
              initialDestination="Abuja"
              initialPropertyType="All Types"
              initialGuests={2}
            />
          </div>

          <p className="mt-6 text-[13.5px] sm:text-[14.5px] text-white/90 font-normal tracking-wide [text-shadow:0_1px_6px_rgba(0,0,0,0.75)]">
            Carefully selected stays. Clear details. A more confident way to book.
          </p>
        </div>
      </section>

      {/* 2. Featured Stays (Live Backend Inventory) */}
      <section className="bg-white py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
          <StaysExplorer initialProperties={stays} />
        </div>
      </section>

      {/* 3. Why Stay with Ilé */}
      <section className="ile-section-atmosphere py-16 sm:py-24 border-t border-border">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 space-y-10 sm:space-y-12">
          <div className="max-w-2xl space-y-2">
            <span className="text-xs uppercase tracking-wider text-[#8B8B86] font-semibold">
              Why stay with Ilé
            </span>
            <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl text-[#171717] font-normal tracking-tight">
              Feel at home, wherever you go.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
            {benefits.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="bg-white rounded-[12px] border border-[#E7E5E0] p-7 sm:p-8 space-y-3"
              >
                <div className="w-10 h-10 rounded-lg bg-[#EDF3F0] text-[#0B5D45] flex items-center justify-center">
                  <Icon size={20} aria-hidden="true" />
                </div>
                <h3 className="text-[18px] font-semibold text-[#171717] tracking-tight">
                  {title}
                </h3>
                <p className="text-[15px] text-[#4A4A45] leading-relaxed">
                  {body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Destinations */}
      <section
        id="destinations"
        className="bg-white py-16 sm:py-24 border-t border-border scroll-mt-20"
      >
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 space-y-8 sm:space-y-10">
          <div className="flex items-end justify-between">
            <div>
              <span className="text-xs uppercase tracking-wider text-[#8B8B86] font-semibold">
                Destinations
              </span>
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl text-[#171717] font-normal mt-1">
                Where would you like to stay?
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
            {destinations.map((dest) => (
              <DestinationTile
                key={dest.id}
                id={dest.id}
                name={dest.name}
                state={dest.state}
                tagline={dest.tagline}
                image={dest.image}
                stayCount={dest.stayCount}
                neighborhoods={dest.neighborhoods}
              />
            ))}
          </div>
        </div>
      </section>

      {/* 5. Ilé App Promotion */}
      <section
        aria-label="Ilé mobile app"
        className="bg-white py-14 sm:py-20 lg:py-24 border-t border-border"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12">
          <div className="max-w-6xl mx-auto">
            <Image
              src="/images/ile-app-promotion.png"
              alt="Ilé mobile app: discover stays, manage bookings and keep travel plans close. The promotion shows the Ilé Host dashboard and guest property discovery screens."
              width={1536}
              height={1024}
              sizes="(max-width: 640px) calc(100vw - 32px), (max-width: 1280px) calc(100vw - 64px), 1152px"
              className="block h-auto w-full"
            />
          </div>
          <div className="mt-7 flex justify-center">
            <a
              href="https://dl.ilestays.ng/app-release.apk"
              download="ile-app.apk"
              aria-label="Get the Ilé Android app"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0B5D45] px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[#084936] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5D45] focus-visible:ring-offset-2"
            >
              <Download size={18} aria-hidden="true" />
              Get The App
            </a>
          </div>
        </div>
      </section>

      {/* 6. Hosting with Ilé */}
      <div className="ile-section-atmosphere py-8 sm:py-12 border-t border-border">
        <HostCTA />
      </div>
    </div>
  );
}
